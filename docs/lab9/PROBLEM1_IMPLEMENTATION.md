# LAB 9 · Problème 1 · Question 2

## Déploiement

Le LAB 8 était déjà intégré à main au commit a22dc3d. Après le démarrage de Docker Desktop et du conteneur cockroachdb, les [8 tests SQL](evidence/baseline.txt) ont réussi. Le déploiement utilise l'image locale msoa-local/orders-service:lab8. Le code métier reste inchangé.

|Paramètre|Valeur appliquée|
|---|---|
|Cible|apps/v1 Deployment orders-service|
|HPA|autoscaling/v2 orders-hpa|
|Départ|3 pods|
|CPU demandé / limite par pod|200m / 400m|
|Métrique|Resource cpu, Utilization 70 %|
|Bornes|1 à 6|
|Stabilisation à la baisse|60 secondes, choix local pour observer les transitions pendant le TP|

Le [Deployment](../../k8s/orders-service/deployment.yaml) conserve ses probes et variables REST, gRPC et CockroachDB. Le [HPA](../../k8s/orders-service/hpa.yaml) est inclus dans la Kustomization de msoa-labs. Pour isoler les essais, setup.ps1 applique uniquement les deux Services et le Deployment dans orders-lab9. L'enregistrement au registre est désactivé uniquement dans cette copie. Aucun changement dans les stacks de l'équipe. Ne pas réappliquer le Deployment pendant une observation, car replicas réinitialiserait le compteur.

Après des échecs HTTP au retrait simultané de deux pods, un hook preStop maintient chaque serveur actif huit secondes avant SIGTERM pour laisser le routage se mettre à jour. Le client impose désormais trois secondes par requête, établissement de connexion compris. Le délai reste à adapter selon le cluster. Les traces normal, flash, flash540 et normal60 précèdent cet ajustement. Le nouvel essai drain70 utilise la configuration finale.

Le Service ExternalName cockroachdb résout host.docker.internal sur Docker Desktop. Les pods utilisent orders_db. Le [contrôle des trois pods](evidence/three.txt) relit la même commande via HTTP sur chacun. Les mises à jour conditionnelles dans CockroachDB protègent les transitions concurrentes. Orders ne démarre aucun consommateur Kafka ou RabbitMQ dans src. Les autres services et les brokers restent hors de cette expérience.

## Reproduction depuis la racine

PowerShell 7.3 ou supérieur, Node 22, contexte docker-desktop, image locale et base du LAB 8 démarrée. Vérifier que les commandes top retournent des nombres. Le Metrics Server déjà installé utilise une résolution de 15 s et --kubelet-insecure-tls. Cette exception désactive la vérification du certificat kubelet et doit rester limitée au laboratoire local. Aucun changement TLS n'a été effectué. Après le redémarrage, la découverte des métriques a été temporairement indisponible puis a récupéré.

```powershell
kubectl config current-context
kubectl get nodes
kubectl top nodes
kubectl top pods -A
kubectl get deployments -A
kubectl get hpa -A
./docs/lab9/setup.ps1
./docs/lab9/run.ps1 normal 90
./docs/lab9/run.ps1 normal 70
./docs/lab9/run.ps1 flash 400
node --test docs/lab9/check.test.cjs
```

Chaque exécution crée son propre dossier horodaté dans evidence. Le script retire uniquement le HPA d'essai précédent, initialise trois réplicas et attend leur disponibilité. Le client Node distinct envoie des GET /health via le Service ClusterIP avec de nouvelles connexions, 64 requêtes simultanées au maximum. Le débit indiqué est une consigne. Le débit effectif dépend de la machine. Après 40 secondes de chauffe, le script crée le HPA et recueille les observations. La charge s'arrête après 140 secondes et les connexions en cours se terminent. Le pod client inactif est prévu pour une séance d'une heure. Après la séance, retirer uniquement ce pod temporaire.

```powershell
kubectl -n orders-lab9 delete pod lab9-client --ignore-not-found
```

Pour suivre l'essai dans des terminaux séparés, arrêter les affichages continus avec Ctrl+C.

```powershell
kubectl -n orders-lab9 get hpa -w
kubectl -n orders-lab9 get pods -w
kubectl -n orders-lab9 top pods
kubectl -n orders-lab9 describe hpa orders-hpa
kubectl -n orders-lab9 get events --sort-by=.metadata.creationTimestamp
```
