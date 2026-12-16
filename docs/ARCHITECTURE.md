# Architecture du projet e-commerce

Le [diagramme historique](ETAT_EXISTANT.md#architecture-logique-retrouvée) décrit les versions précédant Docker. Orders reste à la racine du dépôt. Les autres composants utilisent leurs images d’équipe. Leurs rôles et leurs échanges sont décrits dans [l’état de référence](ETAT_EXISTANT.md) et les références déployées dans [l’audit du registre](REGISTRE.md).

```mermaid
flowchart LR
    U[Navigateur] --> F[Frontend]
    U --> G[API Gateway]
    F --> G
    G --- R[(Registre d'adresses)]
    G --> Auth
    G --> Catalog
    G --> Inventory
    G --> Orders
    G --> Payments
    G --> Shipping
    Orders -->|REST| Catalog
    Inventory -->|REST| Catalog
    Orders -->|gRPC HTTP/2 50051| Inventory
    Orders -->|REST et JWT pour l'annulation| Shipping
    Payments -->|REST| Orders
    Payments -->|demande d'expédition AMQP| RabbitMQ
    RabbitMQ --> Shipping
    Shipping -->|REST| Orders
    Auth -->|évènements users| Kafka
    Catalog -->|ProductViewed| Kafka
    Kafka --> Analytics
```

| Composant | Port interne | Données |
|---|---:|---|
| Gateway | 8080 | Registre en mémoire initialisé par chaque Pod |
| Auth | 8081 | SQLite et JWT configuré à l'exécution |
| Catalog | 8082 | SQLite. En Kubernetes, même instantané dans chaque image, ouvert en lecture seule |
| Inventory | 8083 et 50051 | SQLite mutable, REST et gRPC vers le même stockage |
| Orders | 8084 | SQLite mutable en WAL |
| Payments | 8085 | SQLite mutable sous Payara Micro |
| Shipping | 8086 | SQLite mutable et consommateur AMQP |
| RabbitMQ | 5672 | Identité de nœud stable et volume |
| Kafka | 9092 et contrôleur 9093 | KRaft mononœud avec volume |
| Frontend | 80 | Fichiers statiques |
| Analytics | Aucun | Offsets conservés par Kafka |

Compose publie 8080 et 5173 sur loopback. Kubernetes fournit des Services ClusterIP. Les clients utilisent le DNS de l'environnement. NGINX permet l'expérience Catalog et transmet les autres routes au Gateway. Voir [le guide](GUIDE_EXECUTION.md).
