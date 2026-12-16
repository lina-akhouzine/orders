# Checklist des captures · à réaliser

Prendre des captures du terminal ou du rendu réel après exécution. Utiliser l'emplacement relatif `docs/captures/` pour les fichiers PNG et les légendes de cette page pour les insérer dans les rapports. Aucune image n'est préremplie. Les relevés TXT filtrés de `docs/preuves-nginx` conservent les résultats de l’expérience d’origine. Ne pas inclure de tokens, Secrets, fichiers .env ou configuration Compose résolue.

## 01
**Contexte et état avant Docker — `docs/captures/01-etat-existant.png`**\
Commande `git log -8 --oneline; Get-Content docs/ETAT_EXISTANT.md`.\
Afficher la chronologie, le lien vers le contrat d'équipe et, dans le rendu Markdown, le diagramme historique.\
Emplacement · état existant, sections chronologie et architecture logique.

## 02
**Moteur et outils Docker — `docs/captures/02-versions-docker.png`**\
Commande `docker version; docker compose version`.\
Afficher le client, le serveur Linux et la version Compose.\
Emplacement · rapport LAB 6, Q3.

## 03
**Dockerfile, images et tests Orders — `docs/captures/03-images-build.png`**\
Commandes `Get-Content Dockerfile; docker image ls msoa-local/*; npm test`.\
Afficher les étages, les tags 1.0 et le total de tests. Si le professeur veut la sortie de build, dérouler `docker compose --env-file .env.labs-test -f compose.yaml -f compose.dev.yaml build` pour reconstruire Orders avant la soutenance.\
Emplacement · rapport LAB 6, Q4–9a.

## 04
**Orders autonome — `docs/captures/04-orders-autonome.png`**\
Terminal 1 `docker run --rm -p 127.0.0.1:18084:8084 -e REGISTRY_ENABLED=false msoa-local/orders-service:1.0`.\
Terminal 2 `Invoke-WebRequest http://127.0.0.1:18084/health | Select-Object StatusCode`.\
Afficher le port et HTTP 200. Ctrl+C dans le terminal 1 après la preuve.\
Emplacement · rapport LAB 6, Q9b–9c.

## 05
**Compose, réseau et registre — `docs/captures/05-compose-registre.png`**\
Commandes `docker compose -p msoa-labs --env-file .env.labs-test config --quiet; docker compose -p msoa-labs --env-file .env.labs-test ps; Invoke-RestMethod http://127.0.0.1:8080/registry/services`.\
Afficher les 12 services, les ports 8080/5173 et les six entrées applicatives du registre.\
Emplacement · rapport LAB 6, Q10b, Q11 et Q13.

## 06
**Parcours métier sur Compose — `docs/captures/06-parcours-compose.png`**\
Commande `pwsh -File scripts/Test-Parcours.ps1 -BaseUrl http://127.0.0.1:8080`.\
Afficher les lignes OK, en particulier livraison et annulation avec restauration du stock.\
Emplacement · rapport LAB 6, Q9c et Q13c.

## 07
**Persistance — `docs/captures/07-persistance-orders.png`**\
Commandes `docker volume ls --filter label=com.docker.compose.project=msoa-labs; pwsh -File scripts/Test-Persistance.ps1 -Project msoa-labs`.\
Afficher huit volumes, un marqueur retrouvé et les deux IDs distincts d'Orders.\
Emplacement · rapport LAB 6, Q12.

## 08
**Références d'images vérifiées — `docs/captures/08-registre-tags.png`**\
Commandes `docker compose --env-file .env.labs-test config --images; docker buildx imagetools inspect linnakh/orders-sevice:1.0-labs67`.\
Afficher les références et le digest du tag Orders autorisé.\
Emplacement · rapport LAB 6, Q10a et rapport LAB 7, Q2e.

## 09
**Cluster et ressources — `docs/captures/09-cluster-ressources.png`**\
Commandes `kubectl --context docker-desktop get nodes; kubectl --context docker-desktop -n msoa-labs get deploy,svc,pvc`.\
Afficher le nœud Ready, les Deployments disponibles, les Services ClusterIP et les PVC Bound.\
Emplacement · rapport LAB 7, Q1 à Q4.

## 10
**Réplicas, ressources et sondes — `docs/captures/10-replicas-et-probes.png`**\
Commandes `kubectl --context docker-desktop -n msoa-labs get deploy,pods -o wide; kubectl --context docker-desktop -n msoa-labs describe deploy catalog-service`.\
Afficher les 3/3 visés selon le type de service, les 1/1 SQLite et le bloc des requests/limits et des sondes Catalog.\
Emplacement · rapport LAB 7, Q2c–2g et Q4c.

## 11
**Port-forward et HTTP Kubernetes — `docs/captures/11-port-forward.png`**\
Terminal 1 `kubectl --context docker-desktop -n msoa-labs port-forward svc/api-gateway 18081:8080`.\
Terminal 2 `Invoke-WebRequest http://127.0.0.1:18081/products | Select-Object StatusCode`.\
Afficher le tunnel et HTTP 200. Pour une capture du parcours complet, exécuter `pwsh -File scripts/Test-Parcours.ps1 -BaseUrl http://127.0.0.1:18081` sur les données de test.\
Emplacement · rapport LAB 7, Q4d.

## 12
**Pondération NGINX avant panne — `docs/captures/12-nginx-poids.png`**\
Commandes `Get-Content docs/preuves-nginx/nginx.conf; Import-Csv docs/preuves-nginx/repartition.csv | Format-Table`.\
Afficher les véritables IP, poids 1/2/3 et 20/40/60 réponses HTTP 200 de l'expérience initiale. Indiquer « archives » si l'écran montre ces fichiers historiques.\
Emplacement · rapport LAB 7, Q5 et Q6.

## 13
**Panne, remplacement et 504 — `docs/captures/13-nginx-panne.png`**\
En sortie du script de démonstration, montrer la ligne `pod ... deleted`. Pour exploiter le lot initial archivé, utiliser ces commandes exactes.

```powershell
Get-Content docs/preuves-nginx/pods-avant.txt,docs/preuves-nginx/pods-apres.txt
kubectl --context docker-desktop -n msoa-labs get endpointslice -l kubernetes.io/service-name=catalog-service -o wide
Get-Content docs/preuves-nginx/apres-panne.txt |
    Where-Object { $_ -match '^\d{3} ' } |
    Group-Object { ($_ -split ' ')[0..1] -join ' ' } |
    Format-Table Count,Name
```

Afficher l'ancienne IP .14, la nouvelle .38 et les six 504 historiques. Si le cluster a été réinitialisé, annoter que les EndpointSlices live appartiennent au cluster courant.\
Emplacement · rapport LAB 7, Q7a–7e.

## 14
**Service DNS stable — `docs/captures/14-nginx-stable.png`**\
Commandes `kubectl --context docker-desktop -n msoa-labs get svc catalog-service; Get-Content k8s/nginx/nginx.conf; (Get-Content docs/preuves-nginx/service-stable.txt | Where-Object { $_ -match '^200 ' }).Count`.\
Afficher le ClusterIP Catalog, son nom DNS dans `proxy_pass` et 120 HTTP 200 du lot enregistré.\
Emplacement · rapport LAB 7, Q7e.

## 15
**Récupération chez le collègue — `docs/captures/15-pull-collegue.png`**\
Sur son poste, commandes `docker compose -p msoa-collegue --env-file .env.labs-test pull; docker compose -p msoa-collegue --env-file .env.labs-test ps`, après avoir suivi [la recette](GUIDE_EXECUTION.md#reproduction-par-un-autre-membre).\
Afficher le pull et les conteneurs de son projet, puis HTTP 200 sur le Gateway si disponible. Capture encore en attente, sur son ordinateur.\
Emplacement · rapport LAB 6, Q10a et Q13c.

## 16
**Stratégies de version et transition — `docs/captures/16-transition-canary.png`**\
Commande `Get-Content docs/RAPPORT_LAB7.md | Select-String '^## (8|9|10|11)\.'`, puis ouvrir [la question 11](RAPPORT_LAB7.md#11-choix-et-transition) dans un rendu Markdown avec Mermaid.\
Afficher le choix Canary et le diagramme théorique 1.0/2.0. Toute capture doit être étiquetée « conception ».\
Emplacement · rapport LAB 7, Q8–11.
