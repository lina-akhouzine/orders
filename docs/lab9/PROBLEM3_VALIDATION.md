# LAB 9 · Q10 — Validation locale sous Kubernetes

## Mise à jour du 1er janvier 2027

Le scénario --team a réussi avec les certificats de Mohamed. Payments reçoit 200. Sans certificat, curl 56 signale certificate required. Avec le faux Payments, curl 56 signale une connexion réinitialisée. Aucun HTTP dans les deux cas. Catalog et les transitions interdites reçoivent 403. Les huit refus préservent PENDING_PAYMENT. Le parcours PAID → SHIPPED → DELIVERED passe, suivi de quatre contrôles en mode P3. [Journal](evidence/team/mtls.txt). Les clients sont simulés par curl.

[Commandes et état actuel](TEAM.md)

---

**Archive de la version initiale** — les règles et résultats suivants décrivent la version antérieure.

Le 31 décembre 2026 UTC, Docker Desktop a exécuté trois pods Orders et un client curl dans orders-lab9-p3. Ce namespace séparé préserve P1 et P2. Seuls les certificats et JWT temporaires du test sont utilisés. Les clients sortants sont simulés. La base orders_lab8_test contient la commande créée par HTTP 201. Aucun changement sur la commande migrée dans orders_db.

| Scénario | Résultat observé | Interprétation |
|---|---|---|
| Payments approuvé | GET et PATCH PAID 200, curl 0 | Certificat et droits acceptés |
| Sans certificat | 000, curl 56, TLS alert certificate required | Orders journalise ERR_SSL_PEER_DID_NOT_RETURN_A_CERTIFICATE |
| Faux Payments signé par rogue-ca | 000, curl 56, SSL_ERROR_SYSCALL | Connexion coupée, ECONNRESET côté serveur. Cette erreur générique seule ne désigne pas la CA. |
| Catalog signé par la CA de test | 403, curl 0 | TLS réussi, CN interdit |
| Shipping demande PAID ou Payments demande SHIPPED | 403 | Droits du service insuffisants |
| Propriétaire public demande PAID | 403 | Exception P2 fermée |
| Payments avec mauvaise signature JWT puis autre CUSTOMER simulé | 401 puis 403 | Contrôles JWT et propriété |

000 indique l’absence de réponse HTTP. Le client rogue utilise la même CA de confiance pour vérifier Orders que le client valide. Seule son identité cliente provient de rogue-ca. Après chacun des huit refus, Shipping a relu une commande identique à la lecture initiale, en PENDING_PAYMENT. Les mises à jour autorisées ont ensuite produit PAID → SHIPPED → DELIVERED, avec relecture après chaque écriture.

## Preuves et décompte

- [Node](evidence/p3/node.txt) — 53/53 dont 40 précédents adaptés et 13 nouveaux. Sont également couverts le DNS incorrect, le trafic en clair, les certificats invalides, les JWT délégués et les conflits de transition.
- [CockroachDB](evidence/p3/cockroach.txt) — 8/8.
- [Kubernetes, curl, logs, HPA et nettoyage](evidence/p3/kubernetes.txt) — 4/4 contrôles en mode P3. HPA observé à 7 % sur 70 %, trois pods lisant DELIVERED 8499 1, deux contrôles des archives de charge P1. Pas de nouvelle simulation de charge.
- Total P3 de 65/65. Les scénarios curl ne sont pas ajoutés au total. [Relance séparée P1](evidence/p3/hpa-original.txt) — 3/4. Le contrôle de la commande migrée renvoie HTTP 401 avec le JWT ADMIN expiré le 30 décembre à 23 h 28 UTC. Le mode P3 lit une autre commande avec une identité de test. Il ne remplace pas cette vérification historique.

## Démonstration PowerShell

Depuis la racine, avec Node 22, Docker Desktop, contexte docker-desktop, Metrics Server, conteneur cockroachdb actif et bases du LAB 8 initialisées, sans autre suite utilisant la base de test en parallèle.

~~~powershell
kubectl config current-context
docker ps --filter name=cockroachdb
npm ci
npm test
npm run test:lab8
docker build -t msoa-local/orders-service:lab9-p3 .
docker pull curlimages/curl:8.11.1
node docs/lab9/verify-p3.cjs
kubectl -n orders-lab9-p3 get all,secret
~~~

Le script refuse un namespace déjà occupé, crée des Secrets temporaires via stdin, exécute curl depuis le pod avec --cacert et nettoie les objets portant l’identifiant unique de cette exécution. Le namespace vide est conservé. Chaque démonstration ajoute une commande de test. Refaire le build après toute modification de source.

Captures conseillées pour la soutenance — les trois pods Ready et les ports du Service, les trois lignes curl obligatoires et les erreurs serveur, les refus 401/403 et les relectures, la succession des trois statuts, les quatre contrôles HPA et le nettoyage. Ne pas afficher les Secrets ou les jetons.

## Contrôles collectifs restants

Demander à Authentication un test-tokens.json renouvelé avec validCustomer, validAdmin, otherCustomer distinct et les cas négatifs, ainsi que la clé publique si elle a changé. Relancer node docs/lab9/verify-p2.cjs avec ces fichiers pour vérifier le 403 entre deux vrais clients et la lecture P1. Le fichier actuel ne contient pas otherCustomer. Le parcours via Gateway reste à faire. Obtenir la [chaîne de confiance commune](PROBLEM3_IMPLEMENTATION.md), puis rejouer les appels avec les vrais services Payments et Shipping. Aucune validation collective mTLS n’est revendiquée.
