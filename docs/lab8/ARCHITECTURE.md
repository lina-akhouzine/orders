# Architecture Orders

```mermaid
flowchart LR
  subgraph Avant
    A[Orders A] --> X[(SQLite A)]
    B[Orders B] --> Y[(SQLite B)]
  end
  subgraph LAB8
    C[Orders A] --> P[pg.Pool A]
    D[Orders B] --> Q[pg.Pool B]
    P --> DB[(CockroachDB commun)]
    Q --> DB
    DB --> V[cockroach_data]
  end
```

Compose joint host.docker.internal sur 26257. Dans Kubernetes le Service ExternalName cockroachdb résout ce même hôte Docker Desktop. Les instances normales ciblent orders_db. Les démonstrations ciblent orders_lab8_test. L'ancien PVC Orders reste archivé hors Kustomization.

## Schéma

|Table|Colonnes et contraintes|Index secondaires|
|---|---|---|
|orders|id texte PK, user_id, customer_name, customer_address, customer_city, total FLOAT8 ≥ 0, status limité aux cinq états, created_at ISO texte|idx_orders_user|
|order_items|id INT8 identité PK, order_id FK vers orders.id, product_id INT8, name, price FLOAT8 ≥ 0, quantity INT8 > 0|idx_items_order|

Toutes les colonnes sont obligatoires. [DDL constaté](preuves/sql.txt) et [initialisation](../../scripts/lab8.sql). Les prix flottants et l'arrondi à deux décimales conservent le contrat historique. Les INT8 exposés sont convertis en Number, dans les limites des entiers sûrs JavaScript.

## Parcours et échecs

- GET /health signale le processus actif. GET /api/orders filtre par userId. GET /api/orders/:id conserve la recherche par identifiant. Le filtre de liste ne remplace pas une autorisation d'accès.
- POST /api/orders consulte Catalog, réserve via Inventory puis insère commande et articles dans une transaction. Une erreur certaine déclenche une tentative de restitution. Une réponse COMMIT perdue impose une vérification de la commande et du stock avant intervention.
- PATCH /api/orders/:id/status permet PENDING_PAYMENT → PAID → SHIPPED → DELIVERED. POST /api/orders/:id/cancel vérifie Shipping et accepte les deux premiers états. Une seule écriture conditionnelle réussit. Si la restitution échoue, le service tente de rétablir le statut précédent.
- BEGIN, lectures et écritures, COMMIT ou ROLLBACK utilisent le même client. Les erreurs 40001 entraînent au plus cinq tentatives, espacées de 50, 100, 200 puis 400 ms. Une connexion douteuse est écartée. Les appels externes ne sont jamais rejoués par cette boucle.
- Ces garanties SQL ne couvrent pas une panne entre deux appels à des services distincts. La réconciliation reste manuelle. Le registre, Catalog, Inventory et Shipping conservent leurs clients historiques.
