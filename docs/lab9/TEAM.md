# LAB 9 · Validation d’Orders avec les identités de l’équipe

## Image et intégration

[Docker Hub](https://hub.docker.com/r/linnakh/orders-sevice/tags?name=1.0-lab9-p3) · Plateforme Docker Desktop Linux. L’orthographe orders-sevice reprend le dépôt existant.

~~~powershell
docker pull linnakh/orders-sevice:1.0-lab9-p3
~~~

Digest Docker Hub `sha256:876339c45417a862ad1129529ab5aeee78a9b325d1ea3b65759af06fa5728dfc`.

Le manifeste fourni par Mohamed et celui du dépôt concordent sur 8084, 8444, les probes, le montage en lecture seule et les ressources. La version fusionnée précise l’image et JWT_MAX_LIFETIME_SECONDS=172800. Départ à trois replicas, CPU 200m/400m, preStop 8 s, HPA 1–6 à 70 %, stabilisation à la baisse 60 s. Le Service est ClusterIP.

Le dépôt collectif doit fournir les autres applications, les dépendances réseau, jwt-public-key (jwt-public.pem) et mtls-orders-service (tls.crt, tls.key, ca.crt). Le Service ExternalName cockroachdb utilise host.docker.internal pour Docker Desktop. Vérifier cette adresse dans le cluster cible. Le script Deploy-Kubernetes.ps1 vérifie les prérequis et simule le déploiement par défaut. L’application nécessite -Apply et la coordination avec Mohamed.

## Fichiers privés

Les deux archives sont extraites séparément sous mtls/certs/team/orders et mtls/certs/team/certs, accès Windows réservé au propriétaire. La première fournit jwt-public.pem, test-tokens.json, ca.crt et les paires .crt/.key Orders, Payments, Catalog et rogue-payments-service. La seconde fournit Shipping. Les deux CA concordent. Les trois copies de la clé publique JWT sont identiques. La paire Orders de Mohamed est distincte de la clé de la CSR locale. Les clés partagées sont réservées au laboratoire. Le script integrate-orders-mtls.cjs reste destiné à une signature de la CSR locale, avec empreinte confirmée indépendamment.

Le script create-secrets.ps1 reçu cible msoa-labs et un sous-dossier certs. Il crée ou actualise par apply les Secrets mtls-{auth,catalog,inventory,orders,payments,shipping}-service et mtls-rogue, sans suppression explicite. Il n’a pas été exécuté. verify-p3.cjs utilise les mêmes noms en excluant Auth et Inventory, crée uniquement dans orders-lab9-p3 vide et nettoie par étiquette unique. Le client rogue vérifie Orders avec la bonne CA. Les clés et jetons ne sont pas enregistrés dans les preuves.

## Reproduction depuis la racine

Prérequis Windows, PowerShell 7, Node 22, Docker Desktop et Kubernetes, Metrics Server, CockroachDB et bases du LAB 8. Renouveler les trois JWT valides après le 2 janvier 2027 à 22 h 12 UTC. Conserver les cas négatifs et deux CUSTOMER distincts. Le script verify-p2 actualise les environnements individuels P2 et P1. Les écritures HTTP utilisent orders_lab8_test.

~~~powershell
npm ci
npm test
npm run test:lab8
docker tag linnakh/orders-sevice:1.0-lab9-p3 msoa-local/orders-service:lab9-team
$env:ORDERS_TOKEN_FILE='mtls/certs/team/orders/test-tokens.json'
$env:ORDERS_PUBLIC_KEY_FILE='./mtls/certs/team/orders/jwt-public.pem'
$env:ORDERS_DATABASE_URL='postgresql://root@host.docker.internal:26257/orders_lab8_test?sslmode=disable'
node docs/lab9/verify-p2.cjs --compose
node docs/lab9/verify-p3.cjs --team
kubectl -n orders-lab9-p3 get all,secret
~~~

## Résultats du 1er janvier 2027 UTC

[57 tests Node](evidence/team/node.txt) et [8 contrôles CockroachDB](evidence/team/cockroach.txt) passent. Les [4 contrôles P1 et 30 requêtes P2](evidence/team/jwt-hpa.txt) passent. P1 vérifie le HPA actif, la lecture de la commande migrée et les deux archives de charge. Les deux modes P2 contrôlent chacun 15 réponses, dont les refus entre clients. Les [preuves P3](evidence/team/mtls.txt) couvrent les huit refus avec relecture, les mises à jour autorisées et les quatre contrôles HPA adaptés, exclus du total de 69 pour éviter les doublons.

Le client curl porte les certificats de l’équipe. Les anciennes applications locales Payments et Shipping ciblent HTTP 8084 sans montage mTLS. Leur migration vers https://orders-service:8444/internal/orders/{id}/status et le parcours Authentication → Gateway → Orders restent à tester dans l’environnement collectif. Aucune application de collègue n’a été modifiée.

## Périmètre

Le dépôt individuel conserve le namespace, la kustomization, Orders, le HPA, le lien CockroachDB, le PVC historique inactif et le pod de test. Compose ne lance que le service Orders. Les 31 fichiers collectifs retirés de k8s concernent analytics-consumer, api-gateway, auth-service, catalog-service, frontend, inventory-service, kafka, nginx, payments-service, rabbitmq et shipping-service. Aucun manifeste Registry distinct. Les anciennes preuves sont conservées. Pour les anciens scripts utiliser -CollectiveRoot ou -ComposeRoot avec les fichiers historiques correspondants.
