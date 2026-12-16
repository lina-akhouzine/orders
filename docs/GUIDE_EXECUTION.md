# Guide d'exécution · Windows, PowerShell et Docker Desktop

Exécuter les commandes depuis la racine du dépôt. Les scripts utilisent PowerShell 7 et Docker Desktop en mode conteneurs Linux.

## LAB 6 · Contrôle initial et déploiement

```powershell
docker version
docker compose version
node --version
npm test
```

Créer un fichier de test local si celui-ci est absent. Les valeurs générées restent sur la machine et ne sont pas affichées.

```powershell
if (-not (Test-Path .env.labs-test)) {
    @(
        "LAB_JWT_SECRET=$([Guid]::NewGuid().ToString('N'))$([Guid]::NewGuid().ToString('N'))"
        'LAB_RABBITMQ_USER=msoa'
        "LAB_RABBITMQ_PASSWORD=$([Guid]::NewGuid().ToString('N'))"
    ) | Set-Content -Encoding ascii .env.labs-test
}
docker compose -p msoa-labs --env-file .env.labs-test config --quiet
docker compose -p msoa-labs --env-file .env.labs-test up -d --pull missing --wait
docker compose -p msoa-labs --env-file .env.labs-test ps
Invoke-RestMethod http://localhost:8080/health
Invoke-RestMethod http://localhost:8080/registry/services
Invoke-RestMethod http://localhost:8080/products
```

Le frontend publié est sur `http://localhost:5173` et appelle le Gateway publié en `http://localhost:8080`. Le conteneur `gateway-registration` complète les entrées manquantes du registre après redémarrage du Gateway. Le fichier `.env.compose.example` donne les autres variables disponibles. Garder le même secret JWT pour Auth et Shipping et le même accès AMQP pour RabbitMQ, Payments et Shipping.

## Construire et tester les images du dépôt

Dans ce dépôt, la surcharge de développement construit uniquement Orders. Les autres services utilisent les images d’équipe. Le projet de test local possède ses propres volumes. Le frontend publié attend le Gateway à 8080 et une origine à 5173. Utiliser les ports standards sur un poste libre pour le frontend ou les ports alternatifs ci-dessous pour tester directement les API en parallèle de la pile publiée.

```powershell
$env:GATEWAY_PORT = '18080'
$env:FRONTEND_PORT = '15173'
$env:FRONTEND_ORIGIN = 'http://localhost:15173'
docker compose -p msoa-labs-local --env-file .env.labs-test -f compose.yaml -f compose.dev.yaml build orders-service
docker compose -p msoa-labs-local --env-file .env.labs-test -f compose.yaml -f compose.dev.yaml up -d --no-build --wait
pwsh -File scripts/Test-Parcours.ps1 -BaseUrl http://127.0.0.1:18080
pwsh -File scripts/Test-Persistance.ps1 -Project msoa-labs-local -LocalImages
```

Le parcours crée un utilisateur et des commandes de test, fait un paiement simulé, attend l'expédition RabbitMQ, puis teste l'annulation et la libération de stock. Lancer ce script exclusivement sur les jeux de test. Le tag Orders corrigé `1.0-labs67` est le défaut. Pour reproduire le comportement de l'image historique `1.0`, le script accepte `-SkipCancellation`. Le test de persistance crée une table dédiée et force la recréation d'Orders. Les fichiers d'environnement sont ignorés par Git.

### Reprise des données locales

Les volumes de validation démarrent sur des données dédiées. Pour reprendre `data/orders.db` dans un volume d'exploitation, créer un instantané cohérent via la fonction backup SQLite avant le transfert. Lorsque WAL est actif, transférer un instantané produit par la sauvegarde SQLite. Préparer un volume neuf pour l'import, vérifier le schéma et les comptes d'enregistrements de la sauvegarde, démarrer le service sur ce volume et conserver la sauvegarde d'origine. Ne pas écraser un volume existant. Les tests de persistance de ce lab concernent le maintien d'un volume lors d'une recréation, pas une migration du contenu privé.

Pour arrêter les conteneurs en conservant les volumes, utiliser `docker compose ... stop` ou `down` sans `-v`.

### Reproduction par un autre membre

Fournir uniquement `compose.yaml` et `.env.compose.example` dans un dossier dédié, par exemple `C:\Labs\msoa-reception`. Le collègue utilise Docker Desktop en conteneurs Linux et PowerShell 7. Les neuf images applicatives sont annoncées en `linux/amd64`; vérifier l'architecture du moteur avant le pull. Garder 8080 et 5173 disponibles, car le frontend publié appelle le Gateway à 8080. [Références et plateforme](REGISTRE.md)

```powershell
Set-Location C:\Labs\msoa-reception
docker version --format '{{.Server.Os}}/{{.Server.Arch}}'
if (-not (Test-Path .env.labs-test)) {
    $jwt = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
    $amqp = [guid]::NewGuid().ToString('N')
    Get-Content .env.compose.example |
        ForEach-Object {
            $_ -replace '^LAB_JWT_SECRET=.*$', "LAB_JWT_SECRET=$jwt" -replace '^LAB_RABBITMQ_PASSWORD=.*$', "LAB_RABBITMQ_PASSWORD=$amqp"
        } |
        Set-Content -Encoding ascii .env.labs-test
}
docker compose -p msoa-collegue --env-file .env.labs-test config --quiet
docker compose -p msoa-collegue --env-file .env.labs-test pull
docker compose -p msoa-collegue --env-file .env.labs-test up -d --pull missing --wait
docker compose -p msoa-collegue --env-file .env.labs-test ps
Invoke-RestMethod 'http://localhost:8080/health'
Invoke-RestMethod 'http://localhost:8080/registry/services'
Invoke-RestMethod 'http://localhost:8080/products'
(Invoke-WebRequest 'http://localhost:5173/').StatusCode
```

Attendre 12 services et les six entrées applicatives du registre, puis ouvrir [le frontend](http://localhost:5173/) et créer une commande de test de bout en bout. Le téléchargement ne nécessite aucun droit de publication. Les manifestes répondaient anonymement lors de l'audit. Si le moteur reçoit un refus ou atteint le quota du registre, utiliser les propres identifiants du collègue via `docker login` puis relancer `pull`. Garder les secrets locaux. Pour l'arrêt, utiliser `docker compose -p msoa-collegue --env-file .env.labs-test stop`.

La configuration a été validée depuis un dossier isolé contenant seulement le Compose et deux fichiers d'environnement, dont le fichier généré. Le collègue doit encore capturer son propre résultat. [Capture 15](CAPTURES.md#15)

## LAB 7 · Kubernetes

```powershell
kubectl config get-contexts
kubectl --context docker-desktop cluster-info
kubectl --context docker-desktop get nodes
pwsh -File scripts/Deploy-Kubernetes.ps1
kubectl --context docker-desktop -n msoa-labs get deployment,pods,service,pvc
kubectl --context docker-desktop -n msoa-labs get pods -o wide
kubectl --context docker-desktop -n msoa-labs get events --sort-by=.lastTimestamp
```

Si le contexte manque, ouvrir Docker Desktop, activer Kubernetes dans les réglages, attendre `Ready` et vérifier le contexte avec les deux premières commandes. Le script prend `-Context` pour un autre cluster local déjà configuré. Il prépare le namespace, le Secret et les ressources via Kustomize. Les images Kubernetes par défaut sont celles du registre, aux mêmes références que Compose, notamment `linnakh/orders-sevice:1.0-labs67`. Le contexte testé est Docker Desktop Kind, avec un nœud et la classe de stockage `standard`.

Dans deux terminaux ouverts simultanément, exécuter ces commandes pour utiliser le frontend publié. Les ports 8080 et 5173 doivent être libres. Pour laisser Compose actif sur ces ports, utiliser la recette API sur 18081 du paragraphe suivant.

```powershell
kubectl --context docker-desktop -n msoa-labs port-forward service/api-gateway 8080:8080
kubectl --context docker-desktop -n msoa-labs port-forward service/frontend 5173:80
```

Pour valider les API seules en parallèle de Compose, utiliser `18081:8080` et `pwsh -File scripts/Test-Parcours.ps1 -BaseUrl http://127.0.0.1:18081`. Catalog, Orders et Inventory peuvent également être exposés par port-forward temporaire, par exemple `service/catalog-service 18082:8082`.

### NGINX et tolérance aux pannes

```powershell
$preuve = 'docs/preuves-soutenance-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
pwsh -File scripts/Test-Nginx.ps1 -Context docker-desktop -Namespace msoa-labs -Requests 120 -OutputDirectory $preuve
```

Le script conserve les preuves avant et après, génère les vraies adresses Pod, envoie les lots HTTP et supprime un seul Pod Catalog du namespace du lab. Les nouveaux fichiers vont dans le dossier `$preuve`. Garder `docs/preuves-nginx` pour le lot d'origine. Le service finit avec la configuration DNS stable. En mode manuel, appliquer `k8s/nginx/` avec `kubectl --context docker-desktop -n msoa-labs apply -f k8s/nginx` pour utiliser directement cette configuration.

## Captures d'écran pour le compte rendu

| Étape | Capture attendue |
|---|---|
| Audit | Historique des dépôts, tableau des bases et diagramme historique, `npm test` initial |
| LAB 6 · Docker | Versions Docker/Compose, build tagué 1.0, `docker image ls`, lancement Orders seul et réponse `/health` |
| LAB 6 · registre | Tags déjà accessibles ou, après autorisation, sortie du push et pull depuis une seconde machine |
| LAB 6 · Compose | `config --quiet`, `ps`, logs sélectionnés, registre avec six entrées, Catalogue via Gateway |
| LAB 6 · persistance | Volumes, identifiants distincts du conteneur et marqueur retourné après recréation |
| LAB 6 · communications | Tests gRPC, parcours métier, événement Kafka Analytics et trace Shipping |
| LAB 7 · cluster | `cluster-info`, nœud Ready, Deployments et Services, PVC Bound et Pods avec IP |
| LAB 7 · validation | Port-forward et HTTP 200, Pods Catalog 3/3, ressources et probes |
| LAB 7 · NGINX | Upstream avec IP réelles, logs de lot et tableau des poids théoriques/observés |
| LAB 7 · panne | Anciens et nouveaux Pods, retour à 3/3, regroupement des statuts avant/après puis Service DNS stable |
| LAB 7 · version suivante | Tableau des stratégies et diagramme canary |

Capturer uniquement des sorties dépourvues de mots de passe, tokens et contenus de Secrets. Utiliser `compose config --quiet` pour la validation plutôt que la configuration résolue.

## Rendu académique

[Matrice des exigences](MATRICE_CONFORMITE.md) · [Démonstration chronométrée](DEMONSTRATION.md) · [Checklist numérotée des captures](CAPTURES.md) · [Questions de soutenance](QUESTIONS_SOUTENANCE.md)
