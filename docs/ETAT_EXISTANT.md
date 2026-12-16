# État du projet avant les LAB 6 et 7

Ce document décrit le point de départ. L'audit de finalisation a retrouvé les sources d'équipe, le contrat et les preuves décrites ci-dessous. Les [résultats actuels](VALIDATION.md) et les [diagrammes Compose](RAPPORT_LAB6.md#architecture-sous-docker-compose) et [Kubernetes](RAPPORT_LAB7.md#architecture-sous-kubernetes) décrivent les étapes ultérieures.

## Périmètre et provenance

- Le dépôt local `order-service` à `cdb5e99` contient Orders et un seul commit. `package.json` et `package-lock.json` étaient déjà modifiés pour ajouter les bibliothèques gRPC. Le fichier local non suivi et les données SQLite existantes sont hors du périmètre des modifications.
- Le dépôt de l'équipe `mohamedassab1-etu-lgtm/MSOA-E-com-8` a été récupéré en lecture à `5d5cb81`. Son `CONTRACT.md` documente les six services REST. Les branches des membres et la copie locale `MSOA-E-com-8-publication` complètent l'historique.
- `orders-clean` documente le LAB 4 (`f1818ed`) et contient une première conteneurisation avec découverte (`30d752b`). `MSOA-E-com-8-publication` contient le Gateway du LAB 5 (`a159104` et deux fichiers modifiés localement), deux bases de test gRPC ainsi que le frontend.
- Le Compose historique se trouve dans `../compose/compose.yaml`. Les neuf références applicatives `1.0` répondent sur Docker Hub. Leur disponibilité au registre et leur fonctionnement sont deux vérifications distinctes.

## Chronologie

| LAB | Éléments vérifiés | Limites de la preuve |
|---|---|---|
| 1 | Sujet sur les choix d'architecture, et diagramme PDF disponible dans le dossier parent | Aucun rapport de réponses attribué au LAB 1 retrouvé |
| 2 | Frontend React du sujet avec modes mock/REST et découpage métier. L'historique du frontend et les commits d'intégration de l'équipe retracent la connexion des services | Le sujet fixe un résultat attendu. L'existence des routes ne démontre pas les scénarios de bout en bout |
| 3 | Six implémentations issues des branches des membres, contrat TP3 et bases SQLite distinctes. Fusion des branches dans le dépôt d'équipe | Énoncé LAB 3 et ancien rapport de validation non retrouvés |
| 4 | Client Orders gRPC, proto et tests historiques. Kafka ProductViewed et consommateur Java dans `5d5cb81`. Compose historique configuré également pour Payments–RabbitMQ–Shipping et Auth–Kafka | Le serveur Inventory du `main` historique est REST. L'intégration avec l'image Inventory publiée doit être mesurée séparément |
| 5 | Gateway Express, routes et registre `Map` consultable par HTTP. Copie locale dynamique liée à `127.0.0.1`, avec seulement quatre préfixes. Orders possède un client d'inscription dans `orders-clean` | Le Gateway est absent du `main` distant. La copie locale et l'image distribuée peuvent diverger |

## Inventaire avant conteneurisation

| Composant | Runtime, point d'entrée, ports | Données et configuration |
|---|---|---|
| Authentication | Node/Express, `server.js`, 8081. bcryptjs, JWT, better-sqlite3 | SQLite `DB_FILE`; `PORT`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `FRONTEND_URL`. Image historique configurée avec registre et Kafka |
| Catalog | Java 17, Spring Boot 3.4.5, JDBC SQLite, 8082 | `data/catalog.db`; configuration Spring du port, SQLite, CORS, Kafka et événement ProductViewed. SQL de schéma et amorçage disponibles |
| Inventory | Node/Express et better-sqlite3, `src/server.js`, 8083; 50051 gRPC dans le Compose historique | `DB_FILE`, `FRONTEND_URL`, `CATALOG_SERVICE_URL`, `ORDERS_SERVICE_URL`. SQLite sous `db/` |
| Orders | Node >=18, Node 22.16.0 installé, Express 4, dotenv, cors et better-sqlite3, `src/server.js`, 8084 | `DB_PATH` SQLite/WAL, `PORT`, `FRONTEND_ORIGIN`, `HTTP_TIMEOUT_MS`, `CATALOG_MODE/URL`, `INVENTORY_MODE/URL`, `SHIPPING_MODE/URL`. Variante historique gRPC et registre |
| Payments | Java 17, Jakarta EE 10, Payara Micro, SQLite JDBC, 8085 | `DB_URL`, `FRONTEND_URL`, `ORDERS_SERVICE_URL`. Image historique configurée pour RabbitMQ et registre |
| Shipping | Node/Express 5, helmet, JWT, sqlite3, `src/server.js`, 8086 | SQLite, `PORT`, `HOST`, `JWT_SECRET`, `ORDERS_URL`, `FRONTEND_ORIGIN`. Image historique configurée pour RabbitMQ et registre |
| Gateway / découverte | Node/Express, http-proxy-middleware, `src/index.js`, 8080 | Registre en mémoire, `GET /registry/services`, `POST /registry/register`. Health et routage proxy |
| Frontend | React, Vite, MUI; `src/main.jsx`, 5173 en développement | Config d'API dans `src/config/backend.js`; modes mock/REST, aucun stockage serveur |
| Analytics | Java, Maven, classe `AnalyticsConsumerApplication` | Consommateur Kafka, aucune API publique |
| RabbitMQ / Kafka | AMQP 5672, Kafka 9092 et contrôleur KRaft 9093 dans le Compose historique | Files/messages et logs/offsets persistants; interface RabbitMQ 15672 publiée dans l'ancien Compose |

| Service | Contrats relevés |
|---|---|
| Auth | `POST /api/auth/{register,login,logout}`, `GET /api/auth/me` |
| Catalog | `GET /products`, `GET /products/:id` |
| Inventory | `GET /health`, `GET /api/inventory/:productId`, `POST /api/inventory/{check,reserve,release}`; proto Orders avec GetStock, CheckAvailability, ReserveStock, ReleaseStock |
| Orders | `GET /health`, `GET /api/orders?userId=`, `GET /api/orders/:id`, `POST /api/orders`, `PATCH /api/orders/:id/status`, `POST /api/orders/:id/cancel` |
| Payments | `GET/POST /api/payments`, `GET /api/payments/order/:orderId` dans le contrat d'équipe |
| Shipping | `GET /health`, `GET/POST /api/shipments`, `GET /api/shipments/order/:orderId`, `PATCH /api/shipments/:id/status` |

## Architecture logique retrouvée

```mermaid
flowchart LR
    UI[React et Vite] -->|REST| GW[Gateway Express LAB 5]
    GW --- REG[(Registre en mémoire)]
    UI -. REST direct du contrat TP3 .-> O[Orders]
    GW --> A[Auth]
    GW --> C[Catalog]
    GW --> I[Inventory]
    GW --> O
    GW -. configuration publiée .-> P[Payments]
    GW -. configuration publiée .-> S[Shipping]
    O -->|prix REST| C
    O -->|réserver et libérer REST ou gRPC| I
    I -->|produit REST| C
    O -->|vérifier expédition REST| S
    P -->|statut REST| O
    S -->|statut REST| O
    P -. événement historique .-> R[RabbitMQ]
    R -. demande expédition .-> S
    C -->|ProductViewed| K[Kafka]
    A -. publication historique .-> K
    K --> AN[Analytics]
    A --- DA[(auth.db)]
    C --- DC[(catalog.db)]
    I --- DI[(inventory.db)]
    O --- DO[(orders.db)]
    P --- DP[(payments.db)]
    S --- DS[(shipping.db)]
```

Les pointillés indiquent une variante ou un raccord observé dans la configuration distribuée. La copie locale d'Orders démarre en mode stub pour les trois clients si les modes sont omis.

## Référence initiale et plan

- `npm test` dans le dépôt ouvert sous Node 22.16.0 **8 réussis, 0 échec**. Les tests injectent des dépendances de test et utilisent une base temporaire.
- Docker Desktop 4.103.0, Engine 29.10.2, Compose 5.8.1. Cluster `docker-desktop` accessible, un nœud `Ready` Kubernetes v1.36.1. Un contexte Minikube existe aussi.
- LAB 6. Récupérer le code d'équipe dans le dépôt ouvert en gardant Orders à sa racine. Rétablir les extensions historiques gRPC et découverte, préparer les Dockerfiles puis valider les images et la pile avec des volumes isolés.
- LAB 7. Garder une instance pour chaque base SQLite modifiable. Pour l'expérience Catalog, vérifier que le catalogue peut utiliser trois copies locales des mêmes données de référence. Valider le déploiement, la répartition réelle puis la réparation d'un Pod.

## Traçabilité de la finalisation

La [matrice](MATRICE_CONFORMITE.md) rattache chaque question des deux sujets à une preuve ou à une limite. Le [registre](REGISTRE.md) identifie séparément les images distribuées, utiles lorsque leurs binaires ne correspondent pas exactement au dépôt historique. Les points sans rapport d'origine restent identifiés comme tels.
