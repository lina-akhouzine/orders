# Question 11 — Fondations locales de la Saga Orders

Proposition d’orchestration à confirmer avec le groupe. Le périmètre couvre création et restitution de stock. Aucun nouveau contrat distant. Voir [analyse](PROBLEM2_ANALYSIS.md), [choix](PROBLEM2_SAGA_CHOICE.md) et [validation](PROBLEM2_VALIDATION.md).

## Activation réversible

Appliquer scripts/lab8-saga.sql sur la base cible. ORDERS_SAGA_ENABLED=true active le chemin CockroachDB au démarrage. Par défaut la fonctionnalité reste éteinte. Aucun changement des manifestes, des permissions JWT ou mTLS. Avant de changer de mode, suspendre les écritures, rapprocher les opérations ouvertes et aligner tous les pods. Un déploiement mixte contournerait la déduplication. Désactiver le drapeau conserve le journal.

Le POST accepte une Idempotency-Key facultative (1 à 128 caractères ASCII visibles). Utiliser une valeur unique par intention et la conserver lors des retries. Le hash associe clé et propriétaire issu du JWT. Un second hash compare le contenu validé, ordre des articles compris. Une création acquise renvoie la commande actuelle, un conflit ou une tentative non aboutie renvoie 409. Sans clé, deux POST distincts restent deux intentions. Aucun JWT dans le journal.

~~~mermaid
flowchart TD
  P[PRICING] -->|échec catalogue| F[PRICE_FAILED]
  P --> R[RESERVING]
  R -->|409| X[REJECTED]
  R -->|réponse incertaine| U[RESERVE_UNKNOWN]
  R --> V[RESERVED]
  V -->|transaction commande et progression| C[CREATED]
  V -->|commit ambigu sans preuve| A[COMMIT_UNKNOWN]
  V -->|échec SQL certain| L[RELEASE_PENDING]
  N[Annulation conditionnelle] --> L
  L --> B[RELEASING]
  B -->|non envoyé prouvé| L
  B -->|réponse ambiguë| Q[RELEASE_UNKNOWN]
  B --> D[RELEASED]
  Q -->|confirmation externe uniquement| D
~~~

## Garanties et limites

order_sagas stocke UUID stable avant Catalog, lignes de stock, historique JSON, motifs techniques et compteur de tentatives Inventory. Les transitions conditionnelles et la contrainte unique arbitrent la concurrence. Le même UUID sert de référence de création et de commande. L’annulation a sa propre opération unique par commande. Le contrôle Shipping en lecture reste préalable. CANCELLED et l’intention de restitution sont atomiques. CANCELLED seul ne garantit donc pas une restitution terminée. Le mode historique journalise désormais un échec de compensation de création.

La création SQL et CREATED partagent une transaction, avec retry 40001. Aucun appel réseau métier dans la boucle SQL. Après perte de réponse, CREATED permet de retrouver une commande validée. Une issue indéterminée ne déclenche aucune restitution aveugle.

~~~mermaid
sequenceDiagram
  participant A as Coordinateur A
  participant B as Coordinateur B
  participant D as CockroachDB
  participant I as Inventory
  A->>D: Prendre RELEASE_PENDING par écriture conditionnelle
  D-->>A: RELEASING
  B->>D: Tenter la même prise
  D-->>B: Déjà prise
  A->>I: ReleaseStock
  I--xA: Réponse perdue
  A->>D: RELEASE_UNKNOWN
~~~

## Reprise supervisée

~~~sql
SELECT operation_id, order_id, state, attempts, updated_at
FROM order_sagas
WHERE state NOT IN ('CREATED','RELEASED','PRICE_FAILED','REJECTED')
ORDER BY updated_at;
~~~

Après redémarrage, le module interne src/sagaWorker.js expose recover(pool, inventory, operationId) uniquement pour RELEASE_PENDING. Pas de tâche périodique. Seul un signal explicite notDispatched permet de revenir à cet état après une erreur. Ce signal est simulé dans les tests. Les adaptateurs actuels restent conservateurs. confirmRelease(pool, operationId) clôt RELEASE_UNKNOWN après vérification indépendante de la restitution. Aucun endpoint public.

Une panne brutale peut laisser un état intermédiaire. Vérifier que le pod ne travaille plus et rapprocher les journaux Orders, les lignes SQL et les effets chez Inventory. Sans preuve, conserver le blocage. Les états RESERVING, RESERVED, RELEASING et COMMIT_UNKNOWN ne disposent pas d’une reprise automatique. Les identifiants restent locaux.

## Accords nécessaires

Inventory doit confirmer le refus atomique, la recherche par référence et les réservations et restitutions idempotentes. Payments doit distinguer refus définitif, abandon, capture tardive et remboursement. Shipping doit confirmer l’arrêt du colis et gérer les demandes tardives. Définir un seul émetteur RabbitMQ pour shipping_requests. Ne pas assimiler l’annulation actuelle de PAID à un remboursement. Aucun de ces nouveaux comportements n’est activé.
