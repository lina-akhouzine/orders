# LAB 7 · Kubernetes Orchestration & NGINX

**Module** Microservice-oriented Architectures\
**Professeur** Zouheir BANOU\
**Formation** Master Big Data & Data Science

L'objectif est de redéployer les images d'équipe LAB 6 et d'observer le comportement réel des Deployments, du Service Discovery et de NGINX après une panne.

## 1. Serveur initial et disponibilité

Le serveur A concentre les clients, les applications, les bases et les brokers. Une hausse de trafic peut saturer les cœurs, les connexions et le stockage SQLite. Le gaspillage RAM, la pression sur le cache et les files d'attente de Kafka/RabbitMQ peuvent s'additionner. Une panne d'alimentation, réseau, disque ou OS coupe l'accès à tous les composants hébergés sur A. A est donc un point unique de défaillance.

| Serveur | CPU | RAM | SSD | Exemple de rôle selon mesures |
|---|---:|---:|---:|---|
| A | 4 | 8 Go | 256 Go | Faible charge ou tâches légères |
| B | 8 | 16 Go | 512 Go | Réplicas à charge modérée |
| C | 12 | 24 Go | 512 Go | Réplicas métier et lecture |
| D | 16 | 32 Go | 1 To | Services à charge soutenue |
| E | 24 | 48 Go | 2 To | Charge élevée, avec répartition des composants critiques sur d'autres nœuds |

Kubernetes maintient l'état désiré via Deployment et ReplicaSet. Il programme les Pods selon leurs requests, redémarre les processus défaillants et remplace les Pods perdus. Les Services sélectionnent les endpoints prêts. En production, répartir les réplicas avec des contraintes de topologie et traiter séparément la haute disponibilité du plan de contrôle, du stockage, de Kafka et de RabbitMQ. Le cluster Docker Desktop testé dispose d'un nœud. La panne de ce nœud n'a pas été testée.

## 2. Deployment

Les fichiers `k8s/<composant>/deployment.yaml` utilisent `apps/v1`, `Deployment`, un nom unique, des sélecteurs correspondant aux labels et les références d'images du LAB 6, avec le tag correctif Orders `1.0-labs67`. Le Gateway amorce son registre par Pod à partir des DNS internes. Les identifiants JWT et RabbitMQ dépendent du Secret `msoa-runtime`.

| Composants | Réplicas | Requests CPU / RAM | Limits CPU / RAM |
|---|---:|---|---|
| Catalog | 3 | 150m / 384Mi | 700m / 768Mi |
| Gateway et frontend | 3 chacun | 75m / 96Mi | 400m / 256Mi |
| Analytics | 3, groupe Kafka existant | 100m / 256Mi | 500m / 512Mi |
| Auth, Inventory, Orders et Shipping | 1 chacun | 75m / 96Mi | 400m / 256Mi |
| Payments | 1 | 250m / 512Mi | 1000m / 1200Mi |
| RabbitMQ | 1 | 150m / 256Mi | 700m / 700Mi |
| Kafka | 1 | 250m / 768Mi | 1200m / 1800Mi |

Ce sont des estimations de lab. Les processus Node et NGINX réservent moins que les JVM Spring, Payara ou Kafka. Les limits laissent une marge au démarrage et au traitement. Pour dimensionner en production, mesurer CPU, mémoire, débits, erreurs et latences sous charge. Les readiness probes retirent les Pods qui perdent la disponibilité. Les startup probes laissent du temps aux JVM. Les liveness probes vérifient le listener.

### SQLite et trois réplicas

Catalog expose des lectures SQL. Chaque Pod ouvre l'instantané fourni par la même image en mode lecture seule et peut publier les événements de consultation Kafka. Toute évolution du catalogue nécessite une image ou un instantané versionné distribué de façon cohérente. Auth, Inventory, Orders, Payments et Shipping modifient SQLite. Un seul Pod et une stratégie `Recreate` protègent chaque base. Le PVC RWO est attaché à un nœud. Le nombre de Pods et la stratégie de mise à jour empêchent les écritures concurrentes pendant un déploiement normal. Inventory amorce sa table sur PVC neuf via un initContainer sans écraser les lignes existantes.

Pour atteindre trois réplicas actifs pour les écritures, de futures validations doivent choisir une source de vérité transactionnelle commune, préparer une migration et éprouver copie des données, rollback, concurrence et idempotence. Cette migration est une décision d'architecture à valider en équipe. La Q2c reste bloquée pour Auth, Inventory, Orders, Payments et Shipping. Le mode RWO limite le montage à un nœud, pas à un Pod. La stratégie actuelle combine PVC, un réplica et `Recreate`. [Analyse SQLite service par service](PERSISTANCE_SQLITE.md)

## 3. Service

Chaque composant réseau a un `Service` `apiVersion: v1`, `type: ClusterIP`, sélecteur correspondant et ports vers les ports nommés du conteneur. Inventory conserve HTTP et gRPC. Analytics consomme Kafka en sortie et n'expose pas de port. Le Gateway et NGINX sont accessibles temporairement par port-forward.

## 4. Application et validation

```powershell
kubectl --context docker-desktop cluster-info
kubectl --context docker-desktop get nodes
kubectl --context docker-desktop apply -f k8s/namespace.yaml
# Créer msoa-runtime comme indiqué dans le guide.
kubectl --context docker-desktop apply --dry-run=server -k k8s
kubectl --context docker-desktop apply -k k8s
kubectl --context docker-desktop -n msoa-labs get deployments,services,pvc
kubectl --context docker-desktop -n msoa-labs get pods -o wide
kubectl --context docker-desktop -n msoa-labs rollout status deployment/catalog-service
kubectl --context docker-desktop -n msoa-labs port-forward service/api-gateway 18081:8080
```

L'image distribuée d'Inventory attendait une table dans un PVC vide. L'initContainer rétablit un démarrage reproductible. Pour KRaft mononœud, le contrôleur est atteint sur le loopback du Pod et les consommateurs continuent de joindre le DNS Kafka. Voir [Validation](VALIDATION.md) pour les résultats de terrain.

## 5. Stratégie de répartition

| Stratégie | Règle de sélection | Usage |
|---|---|---|
| Round Robin | Distribution cyclique à poids égaux | Pods et requêtes aux coûts proches |
| Weighted Round Robin | Part proportionnelle aux poids de capacité | Charges similaires, capacités hétérogènes et mesurables |
| Least Connections | Moins de connexions actives, avec poids éventuels | Durées de requête ou de connexion très variables |
| IP Hash | Affectation d'un client par son IP à un backend | Affinité utile, mais NAT et cache client peuvent déplacer la charge |

La pondération convient aux cinq serveurs si les capacités allouées aux Pods diffèrent réellement. Les poids de laboratoire 1, 2 et 3 correspondent à 16,67 %, 33,33 % et 50 %. Ils sont expérimentaux. Les trois Pods tournent sur le même nœud local et reçoivent les mêmes requests. [Module upstream NGINX](https://nginx.org/en/docs/http/ngx_http_upstream_module.html)

## 6. Intégration et mesure

`k8s/nginx/weighted.conf.template` définit l'expérience. `scripts/Test-Nginx.ps1` obtient les trois IP du cluster, génère la configuration dans `docs/preuves-nginx/nginx.conf` et crée une ConfigMap. L'image officielle NGINX monte la configuration. Le Service fournit un port de test via port-forward. Le journal `$upstream_addr` et un identifiant de lot permettent de compter les réponses 200. Chaque lot envoie au moins 120 GET. Le CSV présente les parts théoriques, les parts observées et les écarts en points de pourcentage. Les 120 requêtes de référence se répartissent en 20, 40 et 60 réponses HTTP 200, soit 16,67 %, 33,33 % et 50,00 %. L'écart est de 0 point sur chaque Pod.

## 7. Panne et récupération

Le script conserve l'état et les Pods avant/après. Il supprime uniquement un Pod prêt du Deployment Catalog dans le namespace du lab et attend le retour à trois réplicas. Le ReplicaSet remplace le Pod. NGINX conserve l'adresse initiale dans sa configuration expérimentale. Une nouvelle IP rend l'entrée statique obsolète. Selon la réutilisation de l'IP, le délai et l'état du routage, cela peut conduire à des erreurs ou à une charge reportée sur deux Pods seulement.

Dans le lot statique après la panne, les deux survivants ont répondu 38 et 76 fois. L'ancienne IP a renvoyé 6 HTTP 504. Le lot robuste a retourné 120 HTTP 200. Les noms et IP réels sont dans [Validation](VALIDATION.md#mesures-nginx).

Le mode robuste remplace la liste par le Service ClusterIP `catalog-service`. Le DNS résout ici le ClusterIP `10.96.133.10`, et Kubernetes actualise les EndpointSlices avec les Pods prêts. Le choix du backend se fait côté réseau Kubernetes au niveau de la connexion, sans pondération NGINX 1/2/3 par Pod ni mesure de part individuelle dans ces logs. Les 120 succès établissent la disponibilité pendant le lot. La pondération individuelle exigerait une découverte dynamique des Pods et un proxy qui applique des poids, ou un routage explicite vers plusieurs Services distincts. Les chemins autres que `/products` passent par le Gateway. [Services et adresses virtuelles](https://kubernetes.io/docs/reference/networking/virtual-ips/)

## 8. Consommation des ressources

Supposons trois Pods Catalog et les mêmes requests pour les deux versions, 150m de CPU et 384Mi de mémoire par Pod. La base de comparaison est 450m et 1 152Mi. Les chiffres ci-dessous sont un budget théorique du seul service, pas des mesures. Les limites, les brokers, le stockage, les caches et l'infrastructure commune restent à budgéter séparément.

| Stratégie | Pic nominal de Pods | Requests CPU et RAM en transition |
|---|---:|---|
| Rolling Update, `maxSurge: 1`, `maxUnavailable: 0` | 4 | 600m et 1 536Mi. Des Pods en terminaison peuvent encore occuper des ressources |
| Blue/Green | 6 si chaque couleur a trois Pods | 900m et 2 304Mi tant que les deux versions restent prêtes |
| Canary avec un Pod v2 au départ | 4 | 600m et 1 536Mi au premier palier; augmente si le groupe v2 grossit avant le retrait de v1 |

## 9. Distribution du trafic

| Stratégie | Répartition pendant la transition |
|---|---|
| Rolling Update | Un Service peut sélectionner des Pods v1 et v2 prêts à mesure qu'ils se remplacent. Le nombre de Pods donne un ordre de grandeur, sans garantie exacte par requête à cause des connexions, du routage et des durées différentes. |
| Blue/Green | Blue reçoit le trafic de production jusqu'à ce que Green soit prêt et validé. La destination du Service ou du proxy bascule alors vers Green. Le drainage des connexions Blue fait partie de la bascule. |
| Canary | Deux Services versionnés alimentent un proxy qui attribue une part explicite, par exemple 95/5, puis 80/20, 50/50, et enfin 0/100. Avec trois Pods v1 et un v2 derrière un seul Service, on ne commande pas un palier de 5 %. |

## 10. Défaut et rollback

| Stratégie | Impact et retour |
|---|---|
| Rolling Update | Un défaut hors des probes touche les clients des Pods v2 prêts. Suspendre la progression, puis `kubectl rollout undo deployment/<nom>` si l'historique permet de restaurer la révision. Le rollback est progressif et conserve le besoin de capacité et de readiness. |
| Blue/Green | Après la bascule, un défaut de Green peut affecter tout le nouveau trafic. Rebasculer vers Blue tant qu'il est prêt, puis drainer Green. Le temps de retour dépend du mécanisme de routage et des connexions ouvertes. |
| Canary | Un défaut au premier palier concerne la fraction envoyée à v2, sous réserve des effets éventuels sur les dépendances communes. Ramener le poids de v2 à zéro, garder v1 à pleine capacité, isoler les journaux puis retirer ou corriger v2. |

Revenir à une image ou à un routage antérieur ne restaure pas les données transformées. Préparer des changements de schéma compatibles avec les deux versions, ou une procédure de restauration dédiée. Les SQLite mono-Pod en `Recreate` subissent une interruption de remplacement. Aucun déploiement ou rollback v2.0 n'a été exécuté.



## 11. Choix et transition

Choisir un Canary pour Catalog et les autres composants répliqués. A (4 CPU, 8 Go) peut porter des tâches légères si ses mesures laissent de la marge. Garder des réplicas v1 répartis sur B et C, et de la réserve sur D et E, en ajoutant un canari sur un autre domaine de panne si sa capacité le permet. E (24 CPU, 48 Go) ne doit pas concentrer à lui seul les instances ou le stockage. Le placement est un exemple pour les cinq serveurs du sujet, pas une mesure du cluster. Les poids doivent évoluer selon la capacité effectivement allouée, la latence et le débit observés. Avancer uniquement si les seuils d'erreur, de latence et de conformité métier, définis avant l'essai, restent stables pendant le palier. Revenir à 100 % v1 si le canari les enfreint. Pour tout canari d'écriture SQLite, traiter d'abord la [stratégie de données](PERSISTANCE_SQLITE.md). Aucune v2.0 fonctionnelle n'ayant été identifiée, le diagramme est un scénario de conception.

```mermaid
flowchart LR
    U[Clients] --> R[Proxy et routage versionné]
    R -->|95 pour cent au départ| V1[Service v1.0]
    R -->|5 pour cent au départ| V2[Service canari v2.0]
    V1 --> M[Latence, erreurs et contrôle métier]
    V2 --> M
    M -->|critères respectés| P[Paliers puis v2.0 à 100 pour cent]
    M -->|régression détectée| B[Rollback trafic vers v1.0]
    B --> R
```

Le test Kubernetes utilise l'infrastructure locale et les images du LAB 6, dont le correctif Orders `1.0-labs67`. Le tableau des preuves permet de comparer l'état désiré aux mesures réellement observées.

[Deployments Kubernetes](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/) · [Services et EndpointSlices](https://kubernetes.io/docs/concepts/services-networking/service/)

## Architecture sous Kubernetes

```mermaid
flowchart LR
    L[Navigateur ou PowerShell sur le poste]
    L -->|port-forward 18081| GS
    L -->|port-forward 18090| NS
    L -->|port-forward 5173 si libre| FS
    subgraph K8S[Namespace msoa-labs sur un nœud Docker Desktop]
        FS[Service frontend] --> F[Frontend · 3 Pods]
        NS[Service NGINX] --> N[NGINX · 1 Pod]
        N -->|mode stable products| CS[Service Catalog ClusterIP]
        N -->|autres routes| GS[Service Gateway ClusterIP]
        N -.->|expérience figée, poids selon le Pod| C[Catalog · 3 Pods SQLite en lecture seule]
        GS --> G[Gateway · 3 Pods]
        G -->|REST| CS
        CS -->|EndpointSlices| C
        subgraph W[Écrivains SQLite · Services ClusterIP · 1 Pod chacun]
            AU[Auth]
            I[Inventory]
            O[Orders]
            P[Payments]
            S[Shipping]
        end
        G --> AU
        G --> I
        G --> O
        G --> P
        G --> S
        O -->|gRPC sur 50051| I
        O -->|prix REST| CS
        O -->|contrôle de suivi REST| S
        P -->|statut REST| O
        P --> R[RabbitMQ · 1 Pod]
        R --> S
        S -->|statut REST| O
        AU --> B[Kafka · 1 Pod]
        C -->|ProductViewed| B
        B --> A[Analytics · 3 Pods]
    end
    W --- VP[(5 PVC SQLite indépendants)]
    B --- VK[(PVC Kafka)]
    R --- VR[(PVC RabbitMQ)]
```

Les flèches statique et stable représentent deux configurations successives de NGINX. Le test local n'a mobilisé qu'un nœud. Les ressources Kubernetes et les preuves associées sont détaillées dans la [matrice](MATRICE_CONFORMITE.md#lab-7--questions-1-à-11) et la [checklist](CAPTURES.md#09).
