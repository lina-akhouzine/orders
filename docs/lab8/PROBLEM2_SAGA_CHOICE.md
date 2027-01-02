# LAB 8 · Question 10 — Choix de la Saga pour Orders

**Proposition à soumettre à l’équipe**
Je recommande une orchestration du cycle de commande par Orders. La décision collective reste ouverte. Ce document prolonge les [scénarios de la question 9](PROBLEM2_ANALYSIS.md). Il ne met en œuvre aucun changement de contrat.

## Deux façons de traiter une commande

En orchestration, un coordinateur conserve la progression, demande les opérations et décide de la suite selon les résultats. Chaque participant reste responsable de sa transaction locale. Le paiement peut toujours être initié par le client et son résultat transmis ultérieurement.

En chorégraphie, chaque participant réagit aux événements qui le concernent. Par exemple, un refus définitif de paiement pourrait déclencher la clôture de la commande puis la restitution du stock. Les règles de reprise et la corrélation des événements doivent être partagées par les participants.

| Critère | Orchestration par Orders | Chorégraphie |
|---|---|---|
| Parcours existant | Réutilise les décisions de création, transition et annulation déjà réunies dans Orders. | Répartit ces décisions entre consommateurs et requiert des événements métier communs. |
| Communications | Conserve REST vers Catalog et Shipping, gRPC vers Inventory et retours mTLS de Payments et Shipping. | Peut exploiter la messagerie existante. La file d’expédition seule ne décrit pas toutes les étapes. |
| Paiement tardif après annulation | Orders rapproche la tentative et exige une correction si nécessaire. | Payments doit connaître la clôture et Orders doit reconnaître une notification tardive, quel que soit l’ordre de réception. |
| Compensation | Un dossier de commande indique les actions restantes et leurs confirmations. | Chaque service suit ses propres corrections. Le diagnostic global exige une corrélation interservices. |
| Disponibilité | Un arrêt d’Orders retarde les décisions. La reprise dépend du stockage durable et de la coordination des réplicas. | Des participants peuvent progresser indépendamment. Il faut maîtriser les doublons, les retards et les événements manquants. |
| Coût d’évolution | Le coordinateur connaît les étapes et leurs dépendances. Son périmètre doit rester limité au cycle de commande. | L’ajout de réactions autonomes est souple. Une évolution du scénario commun peut exiger plusieurs déploiements coordonnés. |

## Pourquoi proposer Orders

Orders connaît le montant, le propriétaire et le statut courant. Il consulte déjà le catalogue, réserve le stock et contrôle l’annulation. CockroachDB fournit une base partagée pour sauvegarder la progression dans la même transaction locale que la transition métier. Le point critique est la reprise après un effet distant dont la confirmation a été perdue.

Avec le HPA de 1 à 6 pods à 70 %, le coordinateur est un rôle logique. Aucun pod ne doit être l’unique détenteur de l’état. Une prise en charge conditionnelle limitée dans le temps et une version de progression permettraient à un autre pod de reprendre après panne. Même avec ce verrou, le partenaire doit reconnaître un identifiant d’opération déjà traité si le premier pod s’arrête après l’appel.

Les appels distants doivent rester hors des transactions SQL rejouables. Orders enregistre d’abord l’intention, appelle le partenaire puis enregistre le résultat. Une réponse ambiguë appelle un rapprochement. Une compensation confirmée ne doit plus être rejouée.

### Parcours proposé, soumis à validation

~~~mermaid
sequenceDiagram
    participant O as Orders
    participant D as CockroachDB
    participant I as Inventory
    participant P as Payments
    participant S as Shipping
    O->>D: Enregistrer intention et référence stable
    O->>I: Réserver avec référence
    I-->>O: Réservation confirmée
    O->>D: Valider commande et progression
    alt Paiement confirmé
        P->>O: Confirmation PAID authentifiée
        O->>D: Enregistrer le paiement une fois
        S->>O: SHIPPED puis DELIVERED
    else Refus définitif avant expédition
        P-->>O: Résultat négatif à contractualiser
        O->>D: Enregistrer compensation attendue
        O->>I: Libérer la réservation
        I-->>O: Restitution confirmée
        O->>D: Clôturer l’annulation
    else Délai dépassé
        O->>P: Vérifier le sort de la tentative
        P-->>O: Capturée, clôturée ou encore incertaine
        O->>D: Enregistrer la décision ou la prochaine vérification
    end
~~~

Le déclenchement du colis doit avoir un seul responsable. Si Payments conserve la publication RabbitMQ, Orders ne doit pas émettre une deuxième demande. Shipping doit pouvoir traiter une annulation arrivée avant la demande d’expédition. Si le groupe dispose déjà d’un protocole complet d’événements avec ces garanties, réévaluer la chorégraphie avant de retenir l’orchestration.

## Décisions collectives préalables

| Responsable | Accord attendu |
|---|---|
| Équipe et intégration | Choix de Saga, propriétaire du déclenchement Shipping, délais et procédure d’intervention. |
| Inventory | Référence stable, réservation atomique, restitution idempotente, consultation et durée de validité. |
| Payments | Référence de tentative, refus définitif ou réessayable, échéance, débit tardif, annulation d’autorisation et remboursement. |
| Shipping | Arrêt confirmé de la préparation, traitement des demandes tardives et seuil irréversible. |
| Authentication et Gateway | Transmission de la clé d’idempotence, autorisations des nouveaux échanges et identité utilisée pour les reprises sans JWT utilisateur actif. |
| Orders | Distinguer progression interne et statut public. Convenir du comportement des clients pendant une compensation en attente. |

## Plan conditionnel pour la question 11

1. Valider les contrats et rédiger des tests de comportement avec doubles de services avant toute modification d’interface.
2. Ajouter un stockage de progression dans CockroachDB sans remigrer SQLite. Associer chaque création au propriétaire, à une clé de requête et à une empreinte du contenu. Refuser la réutilisation de la clé avec un panier différent.
3. Rendre la réservation et la création récupérables. Tester les coupures avant et après COMMIT ainsi que l’arrêt d’un pod après réservation.
4. Traiter les résultats de paiement et les annulations. Tester refus, abandon, débit tardif et concurrence entre expédition et remboursement.
5. Tester les reprises à plusieurs pods, les notifications répétées et les indisponibilités. Vérifier une seule commande, une seule restitution et au plus un remboursement par opération.
6. Rejouer les 69 contrôles de référence, les tests HTTP et mTLS puis les parcours avec les applications partenaires. Conserver le port public 8084, RS256 et la limite de 48 h du laboratoire, les contrôles de propriétaire et le port interne 8444. Les droits actuels restent limités à PAID pour Payments et SHIPPED ou DELIVERED pour Shipping. Toute nouvelle action exige une autorisation explicite.
