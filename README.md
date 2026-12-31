# Orders Service — MSOA E-Commerce Microservices

**Réalisé par** Lina Akhouzine\
**Professeur** Zouheir BANOU\
**Formation** Master Big Data & Data Science\
**Module** Microservice-Oriented Architecture

Orders gère le cycle de vie d'une commande e-commerce. Le service calcule le montant à partir du catalogue, réserve le stock, enregistre la commande dans CockroachDB (SQLite pour les anciens usages) et suit les transitions de paiement et de livraison. Une annulation autorisée restitue les articles à Inventory. Ce dépôt réunit le code Orders, les contrats gRPC, les tests et les livrables des LAB 6 et 7, du problème 1 du LAB 8 et des problèmes 1, 2 et 3 du LAB 9. Les autres microservices sont déployés à partir des images de l'équipe.

## LAB 9 — Problème 3 · mTLS

Orders réserve le changement de statut public sur HTTP 8084 aux ADMIN. Sur HTTPS 8444, Payments peut déclarer PAID et Shipping peut déclarer SHIPPED ou DELIVERED. Les deux services peuvent lire une commande. Les JWT délégués restent contrôlés.

**Validation locale avec certificats temporaires** — 53 tests Node, 8 tests CockroachDB et 4 contrôles en environnement P3 réussis. Les trois scénarios TLS ont été exécutés sous Kubernetes. Le contrôle historique P1 de lecture avec Authentication attend un JWT renouvelé. La CA commune et les appels réels des collègues restent à valider.

[Architecture](docs/lab9/PROBLEM3_IMPLEMENTATION.md) · [Démonstration et limites](docs/lab9/PROBLEM3_VALIDATION.md) · [Preuves](docs/lab9/evidence/p3)

## LAB 9 — Problème 2 · JWT dans Orders

**Orders a accepté les JWT RS256 fournis par Authentication** en accès direct sous Kubernetes et Docker Compose. Les 52 tests de non-régression ont réussi. Les tests unitaires gardent leurs clés temporaires. Le contrôle d’isolation utilise une commande de l’ADMIN, faute de deuxième CUSTOMER. Le parcours frontend → Gateway → Orders avec une connexion réelle reste à valider. [Résultats avec les fichiers de l’équipe](docs/lab9/evidence/p2/authentication-20261230/direct.txt).

Seul `GET /health` reste public parmi les routes métier et de supervision. Les routes Orders vérifient les JWT RS256 dans le service. La démonstration requiert Docker Desktop, Metrics Server, les deux bases du LAB 8 et, à la racine, `jwt-public.pem` et `test-tokens.json` non versionnés. Demander des jetons frais à Authentication avant la séance. Le script vérifie leur validité avant le déploiement. Avec le fichier privé .env.validation, ajouter `--compose` pour tester aussi Compose. Sans les deux fichiers Authentication, utiliser `--local` pour une simulation avec clés temporaires.

```powershell
npm ci
npm test
npm run test:lab8
docker build -t msoa-local/orders-service:lab9-p3 .
node docs/lab9/verify-p2.cjs
```

[Configuration et règles](docs/lab9/PROBLEM2_IMPLEMENTATION.md) · [Résultats et limites](docs/lab9/PROBLEM2_VALIDATION.md) · [Preuves](docs/lab9/evidence/p2)

**Évolution P2 → P3** — la possibilité pour le propriétaire de déclarer PAID a été supprimée en P3. Les résultats P2 décrivent la version précédente. Orders ne consulte pas de liste de révocation. Un JWT révoqué côté Authentication peut rester accepté localement jusqu’à expiration, tolérance comprise. Les exemples historiques ci-dessous qui accèdent à une route protégée nécessitent désormais un JWT valide.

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

Les sections historiques ci-dessous décrivent les LAB 6 et 7 au commit bb13a92. Sur cette branche les manifests Orders utilisent le tag local lab9-p3, une clé publique RSA et une base réseau. Pour reproduire la démonstration, utiliser le guide LAB 8.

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
