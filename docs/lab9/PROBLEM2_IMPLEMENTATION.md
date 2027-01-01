# LAB 9 · Problème 2 · Question 6 — Orders

## Mise à jour du 1er janvier 2027

JWT_MAX_LIFETIME_SECONDS vaut 3600 par défaut. Dans Compose et Kubernetes, la valeur 172800 autorise 48 h. Avec iat, exp − iat ne peut dépasser cette limite. Sans iat, la borne porte sur le temps restant, avec une tolérance de 30 s. Les paramètres invalides ou supérieurs à 172800 empêchent le démarrage. La vérification RS256 et les contrôles des claims restent actifs. Depuis P3, seul ADMIN peut demander PAID sur le port public.

[Commandes et état actuel](TEAM.md)

---

**Archive de la version initiale** — les règles et résultats suivants décrivent la version antérieure.

## Mise en œuvre

[Le middleware](../../src/jwtAuth.js) charge la clé publique RSA (au moins 2048 bits) au démarrage. La clé privée de l'équipe reste chez Authentication. Une clé absente ou invalide empêche le démarrage. Le service valide chaque requête sans appel à Authentication. Le middleware est monté avant le décodage JSON des routes Orders. Les prérequêtes CORS restent gérées par Express et ne renvoient aucune donnée métier.

La vérification fixe RS256, iss=auth-service et une audience égale à orders-service ou une liste qui la contient. La [bibliothèque jsonwebtoken](https://github.com/auth0/node-jsonwebtoken/blob/master/README.md#jwtverifytoken-secretorpublickey-options-callback) vérifie signature, expiration et nbf éventuel avec 30 secondes de tolérance. Le code exige en plus un exp numérique fini, un sub texte non vide sans espaces périphériques, et le rôle CUSTOMER ou ADMIN. Avec iat, la durée maximale est une heure. Le contrat ne rend pas iat obligatoire. Sans lui, Orders peut seulement borner le temps restant à une heure plus la tolérance.

|Route|Contrôle dans [app.js](../../src/app.js)|
|---|---|
|GET /health|Public, y compris pour les probes et le générateur du problème 1|
|GET /api/orders|Le client obtient uniquement ses commandes. ADMIN peut choisir userId, sinon son propre sub est utilisé|
|GET /api/orders/:id|Propriétaire ou ADMIN|
|POST /api/orders|Tout utilisateur authentifié. Le sub remplace systématiquement le userId du corps|
|PATCH /api/orders/:id/status|ADMIN dans les limites métier. Le propriétaire peut uniquement demander PAID|
|POST /api/orders/:id/cancel|Propriétaire ou ADMIN avant tout appel à Shipping et toute restitution de stock|

**Vulnérabilité acceptée pour le laboratoire, décision 9.** Un propriétaire peut appeler Orders directement et déclarer PAID sans payer. Le JWT authentifie le client et ne prouve aucun règlement. En production une confirmation fiable du service de paiement est indispensable. Aucune modification des autres services ou du protocole de transport dans ce problème.

## Configuration

- En local, définir JWT_PUBLIC_KEY_PATH=./jwt-public.pem et JWT_AUDIENCE=orders-service. Les fichiers .env, PEM et test-tokens.json restent hors Git et hors contexte Docker. Les clés privées et jetons ne doivent jamais être copiés dans l'image.
- Compose sélectionne msoa-local/orders-service:lab9 et monte ORDERS_PUBLIC_KEY_FILE en lecture seule. Le fichier par défaut est ./jwt-public.pem. Le fichier privé .env.validation du LAB 8 est utilisé pour l'essai Compose. Le projet orders-p2 lance seulement Orders, sans dépendances, sur 127.0.0.1:18094 puis arrête son conteneur temporaire.
- Kubernetes monte le ConfigMap jwt-public-key sous /etc/jwt. [public-key.ps1](public-key.ps1) contrôle le PEM avant publication dans le namespace. L'empreinte dans le Deployment déclenche le renouvellement des pods lors d'un changement de clé. Dans un déploiement commun, créer ce ConfigMap dans le namespace cible et relancer les pods après rotation.
- [setup-p2.ps1](setup-p2.ps1) déploie trois pods dans orders-lab9-p2 avec des doublures Catalog, Inventory et Shipping, le registre désactivé et orders_lab8_test pour les écritures. [setup.ps1](setup.ps1) actualise orders-lab9, conserve orders_db pour la lecture de contrôle et maintient le HPA. Les deux scripts sont limités au contexte docker-desktop.
- Les tokens sont lus par le vérificateur local, jamais montés dans le service. Le contrôle ADMIN du problème 1 utilise stdin pour transmettre le jeton au processus de test dans le pod. Les preuves ne contiennent ni JWT ni clé.

## Démonstration reproductible

Depuis la racine, avec PowerShell 7.3+, Node 22, Docker Desktop, kubectl et les deux bases CockroachDB du LAB 8 disponibles. Vérifier que le port 8084 est libre. Le script redéploie les deux environnements de laboratoire avec la clé choisie. Ne pas exécuter pendant une mesure HPA.

```powershell
kubectl config current-context
kubectl top nodes
npm ci
npm test
npm run test:lab8
docker build -t msoa-local/orders-service:lab9 .
node docs/lab9/verify-p2.cjs --local --compose
kubectl -n orders-lab9-p2 get deploy,pods,svc
kubectl -n orders-lab9 get hpa
Get-Content -Raw docs/lab9/load.cjs | kubectl -n orders-lab9 exec -i lab9-client -- node - 40 8
```

Sans .env.validation, omettre --compose. Le mode --local conserve la clé privée et les JWT en mémoire et retire le PEM public temporaire après exécution. Les ConfigMaps conservent la partie publique. Relancer le script pour une nouvelle session. Les commandes créées dans la base de test restent disponibles. Le client de charge du problème 1 peut être retiré après la séance avec `kubectl -n orders-lab9 delete pod lab9-client --ignore-not-found`.

Avec les fichiers jwt-public.pem et test-tokens.json reçus d'Authentication à la racine, utiliser `node docs/lab9/verify-p2.cjs` sans --local. Le JSON doit contenir validCustomer et validAdmin (anciens noms customer et admin également acceptés), expired, badSignature et wrongAudience. Le jeton otherCustomer est facultatif. En son absence, le script crée une commande avec le JWT ADMIN dans la base de test puis vérifie que le CUSTOMER ne peut pas y accéder. Pour tester deux clients, fournir otherCustomer avec un sub distinct. Copier public-jwt.pem à la racine sous le nom jwt-public.pem sans changer son contenu. Renouveler les jetons valides avant leur expiration. Pour les quatre tests du problème 1 seuls, utiliser ensuite `node --test docs/lab9/check.test.cjs`.

Le script ouvre puis ferme le port-forward. Pour une présentation manuelle avec les fichiers de l'équipe, lancer séparément :

```powershell
./docs/lab9/setup-p2.ps1
kubectl port-forward -n orders-lab9-p2 svc/orders-service 8084:8084
```

Dans un second terminal, ne jamais afficher les en-têtes de requête ni les valeurs des jetons.

```powershell
$t = Get-Content -Raw ./test-tokens.json | ConvertFrom-Json
$t = @{customer=($t.validCustomer ?? $t.customer); expired=$t.expired; otherCustomer=$t.otherCustomer}
$url = 'http://127.0.0.1:8084/api/orders'
$headers = @{Authorization="Bearer $($t.customer)"}
$data = '{"customer":{"name":"Test","address":"Test","city":"Test"},"items":[{"productId":2,"quantity":1}]}'
$order = Invoke-RestMethod $url -Method Post -Headers $headers -ContentType application/json -Body $data
$other = $t.otherCustomer
if (!$other) { Write-Warning "Deuxième CUSTOMER absent. Utiliser verify-p2.cjs pour le scénario de remplacement." }
$cases = @($null,$t.expired)
if ($other) { $cases += $other }
$cases += $t.customer
foreach ($token in $cases) {
  $h = @{}
  if ($token) { $h.Authorization = "Bearer $token" }
  $r = Invoke-WebRequest "$url/$($order.id)" -Headers $h -SkipHttpErrorCheck
  $r.StatusCode
  if ($r.StatusCode -ge 400) { $r.Content; $r.Headers['WWW-Authenticate'] }
}
```

Pour la validation collective, refaire ces quatre lectures via la route commune du Gateway sur la même commande de test une fois le routage, l'émission RS256 et le transfert du Bearer confirmés. Ne pas envoyer les jetons de l'équipe aux anciennes stacks.
