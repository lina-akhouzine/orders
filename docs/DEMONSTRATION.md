# Démonstration devant le professeur · 13 minutes

Cette recette vise les instances de lab et leurs volumes de test. Préparer les images, Docker Desktop et le cluster avant la soutenance. Les commandes se lancent depuis la racine du dépôt dans PowerShell 7. Les observations historiques restent sous `docs/preuves-nginx/`. Le nouveau lot utilise un dossier horodaté distinct.

## Préparation hors chronomètre

```powershell
docker version
kubectl --context docker-desktop cluster-info
docker compose -p msoa-labs --env-file .env.labs-test config --quiet
docker compose -p msoa-labs --env-file .env.labs-test ps
kubectl --context docker-desktop -n msoa-labs get deploy,pods,pvc
$catalog = @(Invoke-RestMethod 'http://127.0.0.1:8080/products')
$firstProduct = $catalog[0].id
$stock = Invoke-RestMethod "http://127.0.0.1:8080/api/inventory/$firstProduct"
$stock | Select-Object productId,stock
```

Avoir trois Pods Catalog prêts et au moins deux unités du premier produit sur la pile de démonstration. Le parcours crée une commande livrée et une commande annulée. Au total il consomme une unité du stock de test. Pour rejouer un catalogue neuf si le stock de test est épuisé, préparer un projet Compose isolé avec un nouveau nom, un port Gateway libre et ses propres volumes, puis adapter `-BaseUrl`. Garder les volumes actuels. Le frontend publié étant configuré pour le Gateway à 8080, utiliser directement les URL API pour ce projet alternatif. Préparer à l'avance le dossier historique et l'onglet [rapport LAB 7](RAPPORT_LAB7.md). Vérifier que 18081 et 18090 sont libres.

## 00:00–02:00 · Architecture et état

Ouvrir [le diagramme historique](ETAT_EXISTANT.md#architecture-logique-retrouvée), [le diagramme Compose](RAPPORT_LAB6.md#architecture-sous-docker-compose) et [le diagramme Kubernetes](RAPPORT_LAB7.md#architecture-sous-kubernetes). Présenter les six services, la séparation des bases et la coopération REST, gRPC, RabbitMQ et Kafka.

```powershell
docker compose -p msoa-labs --env-file .env.labs-test ps
Invoke-RestMethod 'http://127.0.0.1:8080/registry/services'
```

Ouvrir [Frontend](http://localhost:5173/), [Gateway](http://localhost:8080/health) et [Catalogue JSON](http://localhost:8080/products). Montrer la publication sur loopback et les six entrées applicatives au registre.

## 02:00–05:00 · Commande, paiement, livraison et annulation

```powershell
pwsh -File scripts/Test-Parcours.ps1 -BaseUrl http://127.0.0.1:8080
docker compose -p msoa-labs --env-file .env.labs-test logs --no-color --tail 30 analytics-consumer |
    Select-String 'ProductViewed'
```

Attendre les lignes de réussite concernant le JWT, le prix, le décrément de stock, `PAID`, la réception asynchrone du shipment, `SHIPPED`, `DELIVERED` et la restitution du stock de la seconde commande. Si le journal Analytics récent ne contient aucun événement, demander un produit au travers du Gateway et contrôler à nouveau.

```powershell
$firstProduct = (Invoke-RestMethod 'http://127.0.0.1:8080/products')[0].id
Invoke-RestMethod "http://127.0.0.1:8080/products/$firstProduct"
docker compose -p msoa-labs --env-file .env.labs-test logs --no-color --tail 30 analytics-consumer |
    Select-String 'ProductViewed'
```

## 05:00–07:00 · Persistance Orders

```powershell
docker volume ls --filter label=com.docker.compose.project=msoa-labs
pwsh -File scripts/Test-Persistance.ps1 -Project msoa-labs -EnvFile .env.labs-test
```

Le script insère un marqueur unique dans la table de test, recrée seulement Orders et relit le marqueur. Montrer « Marqueur retrouvé » et deux identifiants de conteneurs distincts. Ce test démontre la survie des données à la recréation du conteneur avec le même volume.

## 07:00–08:30 · Kubernetes

```powershell
kubectl --context docker-desktop -n msoa-labs get deploy
kubectl --context docker-desktop -n msoa-labs get pvc
kubectl --context docker-desktop -n msoa-labs get pods -l app.kubernetes.io/name=catalog-service -o wide
```

Dans un autre terminal, ouvrir le tunnel du Gateway, puis afficher [sa santé](http://127.0.0.1:18081/health) ou [le catalogue](http://127.0.0.1:18081/products). Fermer le tunnel par Ctrl+C quand le contrôle est fini.

```powershell
kubectl --context docker-desktop -n msoa-labs port-forward svc/api-gateway 18081:8080
```

Présenter la limite académique. Catalog, Gateway, frontend et Analytics ont trois Pods prêts. Chaque service SQLite écrivain garde un Pod et un PVC. Le même script de commande a été exécuté avec succès via ce tunnel lors du lab. [Justification SQLite](PERSISTANCE_SQLITE.md)

## 08:30–13:00 · NGINX pondéré, panne et retour au DNS

Lancer la séquence ci-dessous une seule fois. Elle génère la configuration depuis les IP réellement prêtes, envoie 120 requêtes pondérées, supprime exactement un Pod Catalog, attend le retour à trois endpoints prêts, rejoue 120 requêtes sur la configuration figée et bascule enfin sur le Service stable pour un troisième lot.

```powershell
$preuve = 'docs/preuves-soutenance-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
pwsh -File scripts/Test-Nginx.ps1 -Context docker-desktop -Namespace msoa-labs -Requests 120 -OutputDirectory $preuve
Import-Csv (Join-Path $preuve 'repartition.csv') | Format-Table
Get-Content (Join-Path $preuve 'pods-avant.txt'),(Join-Path $preuve 'pods-apres.txt')
```

**Référence enregistrée le 16 décembre.** Avant panne, 20/40/60 HTTP 200 aux IP .11/.12/.14. Après suppression, le Pod à .14 a été remplacé par un nouveau Pod à .38. La configuration statique a obtenu 38/76 HTTP 200 sur les survivants et six 504 avec l'ancienne IP. En mode Service DNS, 120 HTTP 200 via le ClusterIP. Les IP, le nombre de 504 et le temps de reprise du nouveau lot peuvent varier. Le Cloud Provider ou le ClusterIP n'ont pas vocation à conserver les poids par Pod. [Preuves d'origine](VALIDATION.md#mesures-nginx)

Pour afficher le résultat stable dans le navigateur, ouvrir le tunnel après la fin du script, qui ferme ses tunnels internes. Ouvrir [Catalogue via NGINX](http://127.0.0.1:18090/products) et [Santé NGINX](http://127.0.0.1:18090/nginx-health).

```powershell
kubectl --context docker-desktop -n msoa-labs port-forward svc/nginx-catalog 18090:8080
```

Si l'image ou Java met du temps à démarrer, montrer les fichiers historiques ci-dessous pendant l'attente. Présenter ces résultats comme la mesure archivée. La fenêtre de 13 minutes suppose que les images sont en cache et les composants prêts avant le lancement.

```powershell
Import-Csv docs/preuves-nginx/repartition.csv | Format-Table
Get-Content docs/preuves-nginx/pods-avant.txt,docs/preuves-nginx/pods-apres.txt
foreach ($lot in 'avant-panne','apres-panne','service-stable') {
    $lot
    Get-Content "docs/preuves-nginx/$lot.txt" |
        Where-Object { $_ -match '^\d{3} ' } |
        Group-Object { ($_ -split ' ')[0..1] -join ' ' } |
        Format-Table Count,Name
}
```

## Reprise pendant la démonstration

| Symptôme | Diagnostic et reprise |
|---|---|
| Connexion Docker ou kube impossible | Vérifier `docker version`, `kubectl config get-contexts` et `kubectl --context docker-desktop get nodes`. Attendre Ready avant de relancer la commande. |
| Le Gateway répond 503 au démarrage | Vérifier `docker compose -p msoa-labs --env-file .env.labs-test ps` et `Invoke-RestMethod http://127.0.0.1:8080/registry/services`. Attendre l'inscription et les sondes avant de déclencher une nouvelle commande. |
| Le port 18081/18090 est utilisé | Fermer son propre port-forward ou choisir 18091, par exemple `-LocalPort 18091` pour le script NGINX; adapter l'URL. |
| Sauts de lot, HTTP 400, page par défaut | Vérifier l'upstream réel et le Host et exécuter `kubectl --context docker-desktop -n msoa-labs exec deploy/nginx-catalog -- nginx -t`. Le Host Catalog est `catalog-service:8082`. |
| 504 après suppression du Pod | Vérifier les EndpointSlices et lire le lot statique. Les 504 sur une IP obsolète sont le défaut recherché. Les enregistrer avant de basculer en DNS stable. |
| Le script s'arrête avant le retour au DNS | Exécuter `pwsh -File scripts/Test-Nginx.ps1 -Context docker-desktop -Namespace msoa-labs -StableOnly -OutputDirectory $preuve`. Ce mode remet le proxy stable et ne supprime aucun Pod. |
| Le Pod de remplacement tarde | Exécuter `kubectl --context docker-desktop -n msoa-labs rollout status deploy/catalog-service --timeout=180s` et `kubectl --context docker-desktop -n msoa-labs get events --sort-by=.lastTimestamp`. Montrer les preuves archivées si nécessaire pendant l'attente. |

## Conclusion orale

Rappeler la différence entre une distribution pondérée mesurée et la reprise d'un service. Pour la v2.0, ouvrir le [diagramme de transition](RAPPORT_LAB7.md#11-choix-et-transition) et présenter l'analyse comparative sans démonstration fictive de déploiement ou de rollback.
