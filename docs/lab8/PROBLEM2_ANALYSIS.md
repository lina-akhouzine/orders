# LAB 8 · Problème 2 · Question 9 — Transactions distribuées

**Orders · Référence 3832f25**
Une commande créée avec succès est en attente de paiement. Son enregistrement ne prouve ni l’encaissement ni la livraison. Les sections suivantes distinguent les effets observables dans Orders des engagements à confirmer par chaque propriétaire de service.

## 9.a — Participants et scénario nominal

Le client obtient son identité avant de commander. Le Gateway peut acheminer la requête. Pendant le POST, Orders consulte Catalog, réserve auprès d’Inventory puis écrit dans sa base. Payments et Shipping interviennent ensuite dans le cycle métier. Le diagramme représente le parcours attendu, dont les appels entrants ont été testés avec les identités de l’équipe et un client curl.

~~~mermaid
sequenceDiagram
    participant C as Client via Gateway
    participant O as Orders
    participant K as Catalog
    participant I as Inventory
    participant D as CockroachDB
    participant P as Payments
    participant S as Shipping
    C->>O: POST /api/orders sur 8084 avec JWT
    O->>K: Lire chaque produit par REST
    K-->>O: Noms et prix
    O->>I: ReserveStock par gRPC
    I-->>O: Réservation acceptée
    O->>D: Insérer commande et lignes puis COMMIT
    D-->>O: Succès
    O-->>C: 201 PENDING_PAYMENT
    P->>O: PATCH interne PAID par mTLS sur 8444
    O->>D: PENDING_PAYMENT vers PAID si état attendu
    S->>O: PATCH interne SHIPPED par mTLS
    O->>D: PAID vers SHIPPED si état attendu
    S->>O: PATCH interne DELIVERED par mTLS
    O->>D: SHIPPED vers DELIVERED si état attendu
~~~

Le parcours historique prévoit une demande d’expédition de Payments vers Shipping via RabbitMQ, file `shipping_requests`. La version collective doit confirmer le déclencheur, l’ordre par rapport à PAID et les reprises. Orders ne consomme pas cette file.

## 9.b — Transactions locales et frontières de responsabilité

| Participant | Ce que le dépôt Orders établit | Effet local à confirmer ailleurs |
|---|---|---|
| Authentication et Gateway | Orders vérifie localement le JWT RS256 et déduit le propriétaire du sujet. Aucune écriture de commande nécessaire chez eux. | Émission du jeton, routage et transmission des identifiants de requête. |
| Catalog | Lecture des produits. Orders recalcule le total et conserve les prix constatés. | Politique de validité des prix. Aucune compensation de lecture. |
| Inventory | Appels ReserveStock et ReleaseStock avec articles et quantités. Le contrat actuel ne porte pas d’identifiant de réservation. | Contrôle et réservation atomiques de toutes les lignes, restitution unique, possibilité d’interroger une réservation. |
| Orders | Une transaction SQL crée la ligne orders et les lignes order_items. Chaque transition ultérieure est une écriture conditionnelle distincte. | Aucune transaction SQL Orders ne peut annuler un effet distant déjà validé. |
| Payments | Le certificat Payments autorise PAID. Aucun appel de remboursement ni notification de refus dans Orders. | Enregistrement de la tentative, autorisation ou capture, refus définitif, remboursement et référence de paiement. |
| Shipping | Consultation REST de l’expédition avant annulation. Le certificat Shipping autorise SHIPPED puis DELIVERED. | Création du colis, arrêt de la préparation, point de départ irréversible et confirmation d’annulation. |

Le [repository SQL](../../src/orderRepositoryCockroach.js) retente une erreur de sérialisation 40001 jusqu’à cinq tentatives. Les appels distants doivent rester hors de cette boucle. Le contrôle conditionnel sur le statut protège une transition concurrente. Il ne déduplique pas une réservation ni un remboursement.

## 9.c et 9.d — Conséquences des échecs et compensations

Une compensation est une nouvelle opération métier. Elle peut échouer à son tour. Une réponse perdue laisse le résultat incertain et exige une vérification avant de décider du sens de la correction.

| Incident | Comportement actuel et risque | Compensation ou reprise proposée |
|---|---|---|
| Catalog indisponible ou produit absent | La création s’arrête avant réservation. | Aucune correction de stock. Réessayer la lecture si la panne est temporaire. |
| Stock refusé | Le refus précède l’insertion. Une réservation partielle resterait invisible. | Confirmer le tout-ou-rien avec Inventory ou libérer uniquement les lignes effectivement réservées. |
| Réservation sans réponse ou arrêt du pod juste après | L’UUID est actuellement créé après la réservation. Une réservation sans commande peut subsister. | Persister une intention et une référence avant l’appel, interroger Inventory puis reprendre ou libérer une seule fois. |
| Échec SQL certain après réservation | Le rollback local évite les lignes partielles. Orders tente release mais ignore son éventuelle erreur. | Conserver une tâche de restitution jusqu’à confirmation. Si la base est inaccessible, reprendre depuis l’intention déjà persistée. |
| Réponse COMMIT perdue | commitUnknown évite une restitution prématurée. Aucun rapprochement automatique. | Rechercher la commande par identifiant stable. Continuer si validée, compenser si l’échec est établi, maintenir en attente sinon. |
| Paiement refusé définitivement | Aucun traitement négatif. La commande peut immobiliser le stock. | Vérifier la tentative concernée et la politique de nouvel essai. À la clôture, empêcher un paiement concurrent, libérer puis confirmer l’annulation. |
| Abandon, timeout ou notification PAID perdue | L’absence de réponse ne prouve pas un refus. Un débit tardif reste possible. | À échéance, rapprocher avec Payments. Confirmer PAID si débité et commande active. Sinon fermer la tentative ou rembourser un débit tardif sur commande annulée. |
| Annulation avant paiement | Orders vérifie Shipping, passe conditionnellement à CANCELLED puis libère. En cas d’erreur, il tente de restaurer le statut. Une réponse perdue peut masquer une libération réussie. | Vérifier la libération par référence avant toute nouvelle action. Conserver une annulation en cours tant que les effets restent incertains. |
| Annulation après paiement | PAID est annulable. Aucun remboursement ni arrêt effectif de la préparation. Une lecture PREPARING peut être dépassée immédiatement. | Obtenir un arrêt confirmé de Shipping et neutraliser les demandes tardives. Annuler l’autorisation ou rembourser la capture, puis restituer le stock. Suivre chaque confirmation séparément. |
| Colis déjà parti | SHIPPED et DELIVERED ne sont pas annulables. | Refuser l’annulation simple. Traiter un retour séparément selon la politique collective. |
| Service indisponible, double notification ou deux pods concurrents | Un second PATCH peut donner 409. Un POST rejoué peut créer deux commandes. | Dédupliquer par opération et propriétaire, rejouer le résultat acquis, borner les reprises et signaler les cas non résolus. |

### Exemple de reprise proposée après réservation

~~~mermaid
flowchart TD
    R[Stock réservé] --> D{Résultat SQL}
    D -->|Validé| P[Attendre le paiement]
    D -->|Échec certain| L[Restituer par référence]
    D -->|Inconnu| V[Relire et rapprocher]
    V -->|Commande présente| P
    V -->|Échec établi| L
    V -->|Toujours incertain| A[Reprise différée ou intervention]
    L -->|Confirmée| F[Clôturer la compensation]
    L -->|Sans confirmation| A
~~~

### Preuves et limites

Le [service métier](../../src/orderService.js), le [contrat Inventory](../../proto/inventory.proto) et les [permissions internes](../../src/internalApp.js) décrivent l’existant. Les [tests CockroachDB](../../scripts/lab8.test.cjs) couvrent notamment l’annulation concurrente, la compensation après échec SQL et la perte de réponse COMMIT. Les [preuves mTLS](../lab9/evidence/team/mtls.txt) vérifient les permissions. Aucune de ces preuves ne démontre une reprise distribuée après panne réelle des applications partenaires.

Suite de l’analyse dans la [question 10](PROBLEM2_SAGA_CHOICE.md).
