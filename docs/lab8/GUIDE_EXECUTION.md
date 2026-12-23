# Démonstration LAB 8 sous PowerShell 7

Depuis la racine de feature/lab8-cockroachdb, avec Node 22, Docker Desktop et kubectl sur le cluster local. Les deux stacks historiques peuvent rester actives. Toutes les commandes supposent un laboratoire local de confiance. Le mode insecure et root sans TLS sont inadaptés à la production.

## Démonstration rapide sur la machine préparée

```powershell
docker ps --filter name=cockroachdb
npm test
npm run test:lab8
kubectl -n orders-lab8 get pods
./scripts/demo-lab8.ps1
docker exec cockroachdb cockroach sql --insecure -d orders_db -e "SELECT id,total,status FROM orders; SELECT product_id,name,price,quantity FROM order_items"
```

Le script affiche la création et la lecture croisée sur les ports 18084 et 18085 puis entre les deux pods. Il ajoute deux commandes de test. Les tests conservent leurs lignes avec des identifiants aléatoires. Les stubs ont un stock fini, réinitialisé au redémarrage des instances de démonstration.

## Préparation si nécessaire

Pour le conteneur existant arrêté, utiliser uniquement `docker start cockroachdb`. Console locale http://localhost:8088. Pour une installation vierge uniquement, les commandes équivalentes sont les suivantes.

```powershell
docker pull cockroachdb/cockroach:v26.4.3
docker volume create cockroach_data
docker run -d --name cockroachdb -v cockroach_data:/cockroach/cockroach-data -p 127.0.0.1:26257:26257 -p 127.0.0.1:8088:8080 cockroachdb/cockroach:v26.4.3 start-single-node --insecure
docker exec cockroachdb cockroach sql --insecure -e "CREATE DATABASE orders_db"
Get-Content scripts/lab8.sql | docker exec -i cockroachdb cockroach sql --insecure -d orders_db
```

La migration initiale nécessite Python avec psycopg2 et la sauvegarde privée backups/orders_backup.db relative au dossier courant. Sur une **nouvelle destination vide uniquement**, exécuter `python scripts/migrate_sqlite_to_cockroach.py`. Ne pas relancer sur la base migrée. Le test de lecture suppose la sauvegarde du LAB.

Pour préparer les écritures de test, installer les dépendances par npm ci si elles sont absentes puis lancer les commandes suivantes.

```powershell
docker exec cockroachdb cockroach sql --insecure -e "CREATE DATABASE IF NOT EXISTS orders_lab8_test"
Get-Content scripts/lab8.sql | docker exec -i cockroachdb cockroach sql --insecure -d orders_lab8_test
docker build -t msoa-local/orders-service:lab8 .
```

## Serveur seul

Le fichier .env.example donne la configuration locale. Pour le LAB, DB_ENGINE=cockroachdb et DATABASE_URL=postgresql://root@127.0.0.1:26257/orders_db?sslmode=disable. Lancer npm start puis GET http://localhost:8084/health si le port est libre. Pour les anciens usages, DB_ENGINE=sqlite et DB_PATH=./data/orders.db. Sans DB_ENGINE le moteur par défaut est SQLite. Ne jamais publier .env.

## Compose isolé

Utiliser le fichier privé .env.validation existant. Sur une autre machine, le créer à partir de .env.compose.example et renseigner les variables obligatoires. L'override de démonstration requiert Compose avec prise en charge de !reset. La configuration normale utilise ORDERS_DATABASE_URL et les services réels. L'override remplace cette URL par la base de test et active les simulations.

```powershell
docker compose --env-file .env.validation -p orders-lab8 -f compose.yaml -f compose.dev.yaml -f compose.lab8.yaml config -q
docker compose --env-file .env.validation -p orders-lab8 -f compose.yaml -f compose.dev.yaml -f compose.lab8.yaml up -d --no-deps --scale orders-service=2 orders-service
docker compose --env-file .env.validation -p orders-lab8 -f compose.yaml -f compose.dev.yaml -f compose.lab8.yaml ps
```

## Kubernetes isolé

Vérifier le contexte Docker Desktop et la disponibilité de l'image locale sur le nœud. Le Service ExternalName suppose que host.docker.internal est résolu depuis les pods. Appliquer les ressources Orders seules, avec les variables de démonstration substituées avant l'envoi au cluster.

```powershell
kubectl config current-context
kubectl create namespace orders-lab8 --dry-run=client -o yaml | kubectl apply -f -
kubectl -n orders-lab8 apply -f k8s/orders-service/database.yaml -f k8s/orders-service/service.yaml
kubectl set env --local -f k8s/orders-service/deployment.yaml REGISTRY_ENABLED=false CATALOG_MODE=stub SHIPPING_MODE=stub INVENTORY_MODE=stub 'DATABASE_URL=postgresql://root@cockroachdb:26257/orders_lab8_test?sslmode=disable' -o yaml | kubectl -n orders-lab8 apply -f -
kubectl -n orders-lab8 rollout status deployment/orders-service --timeout=120s
./scripts/demo-lab8.ps1
```

## Persistance

Pendant une fenêtre sans autres clients actifs, relever les résultats des deux requêtes, lancer `docker restart -t 60 cockroachdb`, attendre la disponibilité SQL et répéter les lectures. Comparer les mêmes UUID avant et après. Le redémarrage interrompt brièvement le nœud unique.

```powershell
docker inspect cockroachdb --format '{{.State.StartedAt}} {{range .Mounts}}{{.Name}}{{end}}'
docker exec cockroachdb cockroach sql --insecure -d orders_db -e "SELECT id,total,status FROM orders; SELECT count(*) FROM order_items"
docker exec cockroachdb cockroach sql --insecure -d orders_lab8_test -e "SELECT id,total,status FROM orders WHERE status='PAID' ORDER BY created_at DESC LIMIT 2"
```
