# Orders Service — MSOA E-Commerce Microservices

**Réalisé par** Lina Akhouzine\
**Professeur** Zouheir BANOU\
**Formation** Master Big Data & Data Science\
**Module** Microservice-Oriented Architecture

Orders gère le cycle de vie d'une commande e-commerce. Le service calcule le montant à partir du catalogue, réserve le stock, enregistre la commande dans CockroachDB (SQLite pour les anciens usages) et suit les transitions de paiement et de livraison. Une annulation autorisée restitue les articles à Inventory. Ce dépôt réunit le code Orders, les contrats gRPC, les tests et les livrables des LAB 6 et 7, des travaux du LAB 8 et des problèmes 1, 2 et 3 du LAB 9. Les autres microservices sont déployés à partir des images de l'équipe.

## Livraison LAB 8 et LAB 9

[Image Docker Hub](https://hub.docker.com/r/linnakh/orders-sevice/tags?name=1.0-lab8-lab9) · [Rapport de validation](docs/lab8/FINAL_VALIDATION.md) · [Preuves Kafka](docs/lab8/preuves/kafka-q13.txt)

**125 contrôles réussis** le 2 janvier 2027 UTC. Les questions 11 et 14 restent ouvertes au niveau collectif. Saga et Kafka sont désactivés par défaut. Les exemples historiques plus bas et les manifestes de base conservent leurs versions antérieures.

| LAB | Fonctionnalités |
|---|---|
| 6 | Image Node.js, exécution Docker Compose et dépendances simulées pour les essais isolés |
| 7 | Deployment, Service ClusterIP et probes Kubernetes. L’équipe gère les autres microservices. |
| 8 | CockroachDB partagé, transactions SQL, orchestration de commande, compensation et publication Kafka par Outbox |
| 9 | HPA 1–6 pods, CPU cible 70 %, JWT RS256 et HTTPS mTLS |

~~~mermaid
flowchart LR
  G[Client ou Gateway] -->|HTTP 8084 JWT| O[Orders]
  P[Payments et Shipping] -->|HTTPS 8444 mTLS| O
  O -->|REST| C[Catalog et Shipping]
  O -->|gRPC| I[Inventory]
  O --> D[(CockroachDB commandes, Saga et Outbox)]
  D --> W[Worker Orders]
  W --> K[Kafka]
~~~

### Configuration de l’application

| Variables | Utilisation |
|---|---|
| PORT, HOST | 8084, 0.0.0.0 dans le conteneur |
| DB_ENGINE, DATABASE_URL | cockroachdb et URL de la base Orders. Compose prend ORDERS_DATABASE_URL en entrée. |
| JWT_PUBLIC_KEY_PATH, JWT_AUDIENCE | /etc/jwt/jwt-public.pem, orders-service. Compose monte ORDERS_PUBLIC_KEY_FILE. |
| JWT_MAX_LIFETIME_SECONDS | 3600 par défaut dans le code, 172800 (48 h) dans le laboratoire. Signature RS256, issuer auth-service, exp et rôle contrôlés. |
| MTLS_ENABLED, MTLS_PORT, MTLS_CERT_DIR | true, 8444, /etc/mtls dans Kubernetes. Monter tls.crt, tls.key et ca.crt en lecture seule. |
| CATALOG_MODE, INVENTORY_MODE, SHIPPING_MODE, REGISTRY_ENABLED | rest, grpc, rest et true en collectif. Pour les essais isolés, stub pour les trois clients et false pour le registre. |
| ORDERS_SAGA_ENABLED | true active la progression persistante. Désactivée par défaut. |
| ORDERS_KAFKA_ENABLED, KAFKA_BROKERS, ORDERS_KAFKA_TOPIC | true active capture et publication. Fournir les brokers séparés par des virgules et le topic, orders-events par défaut. |

Le propriétaire peut consulter et annuler selon les règles métier. Le PATCH public de statut est réservé à ADMIN. Sur le canal interne, Payments peut déclarer PAID et Shipping SHIPPED ou DELIVERED. Un JWT délégué impose aussi la vérification du propriétaire ou du rôle ADMIN. Les clés et jetons doivent rester hors Git et hors image.

### Préparer une base de laboratoire

Exemple PowerShell depuis la racine avec un conteneur CockroachDB local déjà actif. Utiliser le mode insecure uniquement sur le réseau de test isolé. Les scripts ajoutent les tables si elles manquent. Une base existante déjà migrée ne nécessite aucun nouvel import SQLite. Vérifier le schéma avant activation.

~~~powershell
docker pull linnakh/orders-sevice:1.0-lab8-lab9
docker exec cockroachdb cockroach sql --insecure -e "CREATE DATABASE IF NOT EXISTS orders_lab8_test"
foreach ($file in 'scripts/lab8.sql','scripts/lab8-saga.sql','scripts/lab8-outbox.sql') {
  Get-Content -Raw $file | docker exec -i cockroachdb cockroach sql --insecure -d orders_lab8_test
  if ($LASTEXITCODE) { throw "Migration interrompue pour $file" }
}
~~~

### Docker Compose

Placer la clé publique locale à la racine. L’overlay LAB 8 utilise orders_lab8_test et les stubs. Le mode HTTP seul est prévu pour ces essais.

~~~powershell
$env:ORDERS_IMAGE='linnakh/orders-sevice:1.0-lab8-lab9'
$env:ORDERS_PUBLIC_KEY_FILE='./jwt-public.pem'
docker compose -p orders-validation -f compose.yaml -f compose.lab8.yaml up -d orders-service
docker compose -p orders-validation -f compose.yaml -f compose.lab8.yaml port orders-service 8084
~~~

Pour activer les deux options dans un environnement dédié, ajouter ce fichier local compose.validation.yaml en dernier avec -f. Préparer un broker joignable depuis le conteneur et un topic isolé. Ne pas envoyer les données de test au topic collectif.

~~~yaml
services:
  orders-service:
    environment:
      ORDERS_SAGA_ENABLED: "true"
      ORDERS_KAFKA_ENABLED: "true"
      KAFKA_BROKERS: "${KAFKA_BROKERS:?broker requis}"
      ORDERS_KAFKA_TOPIC: "${ORDERS_KAFKA_TOPIC:?topic de test requis}"
~~~

### Kubernetes

Choisir un contexte accessible et un namespace dédié déjà provisionné avec le ConfigMap jwt-public-key et le Secret mtls-orders-service. Le Service cockroachdb doit résoudre le serveur de test. Adapter [database.yaml](k8s/orders-service/database.yaml) si host.docker.internal est indisponible. Prévoir Metrics Server. Les anciennes procédures de test de Docker Desktop dépendent de leur contexte local. Les commandes suivantes utilisent le contexte courant.

~~~powershell
kubectl config current-context
$ns='orders-validation'
kubectl -n $ns get configmap/jwt-public-key secret/mtls-orders-service -o name
kubectl -n $ns apply -f k8s/orders-service/database.yaml -f k8s/orders-service/service.yaml
kubectl set image --local -f k8s/orders-service/deployment.yaml orders-service=linnakh/orders-sevice:1.0-lab8-lab9 -o yaml |
  kubectl set env --local -f - REGISTRY_ENABLED=false CATALOG_MODE=stub INVENTORY_MODE=stub SHIPPING_MODE=stub 'DATABASE_URL=postgresql://root@cockroachdb:26257/orders_lab8_test?sslmode=disable' -o yaml |
  kubectl -n $ns apply -f -
kubectl -n $ns rollout status deployment/orders-service
kubectl -n $ns apply -f k8s/orders-service/hpa.yaml
kubectl -n $ns get pods,svc,hpa
~~~

Pour valider Saga et Kafka, réserver une base propre à la campagne et la préparer comme ci-dessus. Avant le premier déploiement, remplacer le nom de base et ajouter à la ligne kubectl set env, avant -o yaml, les arguments suivants en adaptant le broker et le topic, par exemple `ORDERS_SAGA_ENABLED=true ORDERS_KAFKA_ENABLED=true KAFKA_BROKERS=kafka:9092 ORDERS_KAFKA_TOPIC=orders-validation-unique`. Ne pas mélanger des pods de modes différents pendant les écritures.

### Reprise et cohérence

- **Saga** — fournir Idempotency-Key sur le POST et conserver la même clé pour le même propriétaire et panier lors des reprises. Une opération en cours ou un contenu différent donne 409. Sans clé, deux POST sont indépendants. Examiner order_sagas et les preuves Inventory avant intervention. Le module interne sagaWorker.recover accepte seulement RELEASE_PENDING. Pour RELEASE_UNKNOWN, confirmer la restitution auprès d’Inventory avant confirmRelease. Ne jamais répéter aveuglément un appel incertain. [Analyse](docs/lab8/PROBLEM2_ANALYSIS.md) · [Choix](docs/lab8/PROBLEM2_SAGA_CHOICE.md) · [Implémentation](docs/lab8/PROBLEM2_IMPLEMENTATION.md) · [Tests](docs/lab8/PROBLEM2_VALIDATION.md).
- **Outbox** — OrderCreated, OrderPaid, OrderShipped, OrderDelivered et OrderCancelled sont enregistrés dans la transaction SQL. Une annulation reste held jusqu’à confirmation de restitution ou devient void en cas de restauration. En cas de panne, rétablir le même broker et le même topic, vérifier les lignes ready et les tentatives. Le worker reprend après expiration du bail. Une ligne held demande un rapprochement. Livraison au moins une fois, clé orderId, déduplication par eventId et version croissante par commande. Aucun rattrapage automatique des périodes désactivées. [CQRS](docs/lab8/PROBLEM3_CQRS.md) · [Contrat](docs/lab8/PROBLEM3_KAFKA_IMPLEMENTATION.md) · [Tests](docs/lab8/PROBLEM3_VALIDATION.md).

### Résultats et limites

La [campagne finale](docs/lab8/FINAL_VALIDATION.md) comprend 57 tests Node, 8 CockroachDB, 14 Saga, 12 Outbox, 4 contrôles HPA et 15 requêtes HTTP dans chacun des deux environnements Compose et Kubernetes. Les neuf événements relus sur Kafka et les essais de reprise après remplacement de pods sont documentés séparément.

Q11 reste partielle. Les stubs ne prouvent pas la restitution distante unique, les refus ou abandons de paiement, les remboursements ni l’arrêt de Shipping. Confirmer la responsabilité RabbitMQ et tester le parcours Gateway avec les applications partenaires. Q14 attend la répartition du Read Model, du consommateur Analytics et de l’API agrégée. Valider avec le groupe le schéma Kafka, la sécurité du transport et la reprise historique.

## LAB 9 — Orders avec les identités de l’équipe

[Image publique Docker Hub](https://hub.docker.com/r/linnakh/orders-sevice/tags?name=1.0-lab9-p3) · [Démonstration PowerShell](docs/lab9/TEAM.md) · [Preuves](docs/lab9/evidence/team)

~~~powershell
docker pull linnakh/orders-sevice:1.0-lab9-p3
~~~

**P2 — JWT sur HTTP 8084.** Le laboratoire accepte désormais les JWT RS256 de 48 h. Les deux CUSTOMER signés par Authentication sont isolés. Seul ADMIN peut modifier le statut par l’API publique. Le propriétaire ne peut plus déclarer PAID. La révocation avant expiration reste à traiter. [Implémentation](docs/lab9/PROBLEM2_IMPLEMENTATION.md) · [Validation](docs/lab9/PROBLEM2_VALIDATION.md)

**P3 — HTTPS interne 8444.** Payments peut déclarer PAID, Shipping peut déclarer SHIPPED et DELIVERED. Le vrai serveur Orders a été testé sous Kubernetes avec curl, les certificats fournis et les JWT de l’équipe. Les appels des applications réelles et le parcours Gateway restent à exécuter. [Implémentation](docs/lab9/PROBLEM3_IMPLEMENTATION.md) · [Validation](docs/lab9/PROBLEM3_VALIDATION.md)

**Résultats du 1er janvier 2027 UTC** — 57 tests Node, 8 tests CockroachDB, 4 contrôles HPA historiques et 30 contrôles HTTP directs réussis. Les huit refus du scénario mTLS ont laissé la commande intacte.

Le dépôt déploie Orders uniquement. Le dépôt collectif fournit les autres services. Les anciennes procédures LAB 6 et 7 ci-dessous correspondent à la version historique 201ba76 et nécessitent les manifestes de cette époque.

## LAB 9 — Problème 1 · Adaptation à la charge

Le [HPA Kubernetes](k8s/orders-service/hpa.yaml) ajuste le nombre de pods Orders entre 1 et 6 avec une cible CPU de 70 %. Les essais démarrent avec trois pods et une demande de 200 mCPU par pod.

| Scénario | Premier relevé CPU moyen | Réplicas observés | Preuves |
|---|---:|---|---|
| Heures normales | 47 mCPU (23 %) | 3 → 1 | [Suivi du HPA](docs/lab9/evidence/drain70/hpa.txt) |
| Vente flash | 169 mCPU (84 %) | 3 → 4 → 6 | [Suivi du HPA](docs/lab9/evidence/flash540/hpa.txt) |

Le [guide de reproduction](docs/lab9/PROBLEM1_IMPLEMENTATION.md) détaille les prérequis et les commandes PowerShell. La [validation](docs/lab9/PROBLEM1_VALIDATION.md) présente les 31 tests réussis, les écarts observés et les erreurs de connexion rencontrées avant l’ajout du délai d’arrêt.

[Préparation](docs/lab9/setup.ps1) · [Simulations](docs/lab9/run.ps1) · [Générateur HTTP](docs/lab9/load.cjs) · [Tests](docs/lab9/check.test.cjs) · [Preuves expérimentales](docs/lab9/evidence)

## LAB 8 — Problème 1

Les instances Orders partagent CockroachDB. Suivre le [guide PowerShell](docs/lab8/GUIDE_EXECUTION.md) pour préparer orders_lab8_test et les déploiements isolés. Sur la machine préparée, lancer les commandes suivantes.

```powershell
npm test
npm run test:lab8
./scripts/demo-lab8.ps1
```

[Rapport](docs/lab8/RAPPORT_PROBLEME_1.md) · [Architecture](docs/lab8/ARCHITECTURE.md) · [Résultats](docs/lab8/RESULTATS_TESTS.md) · [Matrice](docs/lab8/MATRICE_VALIDATION.md)

Les sections historiques ci-dessous décrivent les LAB 6 et 7 au commit bb13a92. Sur cette branche les manifests Orders utilisent le tag Docker Hub 1.0-lab9-p3, une clé publique RSA et une base réseau. Pour reproduire la démonstration, utiliser le guide LAB 8.

## Architecture

```mermaid
flowchart LR
    Client[Navigateur ou client HTTP] --> Gateway[API Gateway]
    Client --> Frontend[Frontend]
    Gateway --> Auth[Auth]
    Gateway --> Catalog[Catalog]
    Gateway --> Inventory[Inventory]
    Gateway --> Orders[Orders Service]
    Gateway --> Payments[Payments]
    Gateway --> Shipping[Shipping]
    Orders -->|prix et produit en REST| Catalog
    Orders -->|réserve ou libère le stock en gRPC| Inventory
    Orders -->|contrôle du suivi en REST| Shipping
    Payments -->|statut PAID en REST| Orders
    Payments --> Rabbit[RabbitMQ]
    Rabbit --> Shipping
    Shipping -->|statut de livraison en REST| Orders
    Orders --- DB[(SQLite Orders)]
    Auth --> Kafka[Kafka]
    Catalog --> Kafka
    Kafka --> Analytics[Analytics]
```

```mermaid
flowchart LR
    Browser[Client] --> NGINX[NGINX]
    NGINX -->|mode final| Service[Service Catalog ClusterIP]
    Service --> A[Catalog Pod 1]
    Service --> B[Catalog Pod 2]
    Service --> C[Catalog Pod 3]
    NGINX -->|autres routes| Gateway[Service API Gateway]
    Gateway --> Orders[Orders Deployment · un écrivain]
    Orders --> PVC[(PVC SQLite)]
```

Orders utilise **Node.js 22**, Express, SQLite et `better-sqlite3`. Le contrat [Inventory](proto/inventory.proto) repose sur Protocol Buffers et `@grpc/grpc-js`. Les clients Catalogue et Shipping utilisent REST. Inventory peut aussi être interrogé en REST ou simulé avec les modes locaux. Le Gateway fournit le registre de services. Dans le parcours collectif, Kafka transporte les événements de consultation et RabbitMQ déclenche le traitement d'expédition après paiement.

## Fonctions et routes REST

| Méthode et route Orders | Fonction |
|---|---|
| `GET /health` | État du service |
| `GET /api/orders?userId=<id>` | Commandes de l'utilisateur |
| `GET /api/orders/:id` | Détail d'une commande |
| `POST /api/orders` | Validation du panier, calcul des prix, réservation et création |
| `PATCH /api/orders/:id/status` | Transition métier, notamment vers `PAID`, `SHIPPED` ou `DELIVERED` |
| `POST /api/orders/:id/cancel` | Annulation si l'état le permet et restitution du stock |

La création réserve les quantités avant la persistance. L'annulation transmet à Shipping l'en-tête Authorization reçu du client pour contrôler l'expédition et refuser l'annulation d'une commande déjà expédiée. Les détails du client gRPC et de la progression antérieure figurent dans le [README historique du LAB 4 et du début du LAB 6](https://github.com/lina-akhouzine/orders/blob/30d752b03247fd66f87429ac02af4b88a0952fe5/README.md).

## Lancer Orders et exécuter les tests

Prérequis · Node.js 22 et npm. Les commandes sont données pour PowerShell.

```powershell
npm ci
npm test
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm start
```

Dans un autre terminal, exécuter `Invoke-RestMethod http://localhost:8084/health`. L'exemple d'environnement démarre avec des dépendances simulées et une base `data/orders.db` locale. Le [guide](docs/GUIDE_EXECUTION.md) présente les parcours avec les autres services.

## Docker et Docker Compose · LAB 6

```powershell
docker build -t msoa-local/orders-service:1.0 .
docker run --rm -p 127.0.0.1:18084:8084 -e REGISTRY_ENABLED=false msoa-local/orders-service:1.0
```

Dans un autre terminal, vérifier `Invoke-RestMethod http://127.0.0.1:18084/health`. Pour lancer la plateforme complète, créer une configuration locale à partir de [.env.compose.example](.env.compose.example), en suivant le [guide d'exécution](docs/GUIDE_EXECUTION.md). Le Compose publié utilise `linnakh/orders-sevice:1.0-labs67` pour Orders et les images d'équipe pour les autres services. [compose.dev.yaml](compose.dev.yaml) permet de reconstruire Orders seul.

```powershell
docker compose -p msoa-labs --env-file .env.labs-test config --quiet
docker compose -p msoa-labs --env-file .env.labs-test up -d --pull missing --wait
pwsh -File scripts/Test-Parcours.ps1
pwsh -File scripts/Test-Persistance.ps1
```

Sur la pile complète, le frontend est sur [localhost:5173](http://localhost:5173/) et le Gateway sur [localhost:8080](http://localhost:8080/health).

## Kubernetes et NGINX · LAB 7

```powershell
kubectl --context docker-desktop get nodes
pwsh -File scripts/Deploy-Kubernetes.ps1
kubectl --context docker-desktop -n msoa-labs get deployments,pods,services,pvc
kubectl --context docker-desktop -n msoa-labs port-forward svc/api-gateway 18081:8080
```

Dans un second terminal, lancer `pwsh -File scripts/Test-Parcours.ps1 -BaseUrl http://127.0.0.1:18081`. Les [manifests](k8s/kustomization.yaml) définissent les Deployments, Services internes, sondes et PVC. L'[expérience NGINX](docs/DEMONSTRATION.md) compare un upstream pondéré avec des IP de Pods à un proxy utilisant le Service Catalog. Elle supprime un Pod de test et conserve le nouveau lot dans un dossier distinct.

## Résultats observés

| Contrôle | Résultat |
|---|---|
| Tests automatisés | Orders **19/19**. Catalog **7/7** et Shipping **3/3** vérifiés lors de l'intégration d'équipe |
| Parcours Compose et Kubernetes | Livraison jusqu'à `DELIVERED`, puis annulation d'une seconde commande avec restitution de son stock |
| Persistance | Le marqueur SQLite reste présent après recréation du conteneur Orders |
| NGINX pondéré | **20, 40 et 60** réponses HTTP 200 sur 120, avec les poids 1, 2 et 3 |
| Panne et reprise | Catalog revient à 3/3. L'ancienne IP provoque **6 HTTP 504** dans le lot statique. Le Service stable donne **120 HTTP 200** |
| Audit académique | **57 validées, 5 partielles et 1 bloquée** sur 63 |

Le passage à trois réplicas reste bloqué pour les cinq écrivains SQLite. Ils utilisent un seul Pod et leur propre PVC. La recette sur le poste du collègue reste à constater. Le rapport analyse la transition vers 2.0 comme un scénario de conception. [Détail des résultats et preuves](docs/VALIDATION.md)

## Dossier de soutenance

- [État de départ](docs/ETAT_EXISTANT.md) et [architecture](docs/ARCHITECTURE.md)
- [Rapport LAB 6 — Docker et Compose](docs/RAPPORT_LAB6.md) et [rapport LAB 7 — Kubernetes et NGINX](docs/RAPPORT_LAB7.md)
- [Matrice de conformité](docs/MATRICE_CONFORMITE.md), [analyse SQLite](docs/PERSISTANCE_SQLITE.md) et [audit du registre](docs/REGISTRE.md)
- [Guide d'exécution et recette sans sources](docs/GUIDE_EXECUTION.md), [démonstration](docs/DEMONSTRATION.md), [captures](docs/CAPTURES.md) et [questions de soutenance](docs/QUESTIONS_SOUTENANCE.md)
