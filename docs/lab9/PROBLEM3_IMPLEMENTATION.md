# LAB 9 · Q9 — Deux interfaces pour Orders

## Mise à jour du 1er janvier 2027

Le mode --team utilise les certificats reçus et le JWT public de l’équipe dans orders-lab9-p3. Le script vérifie les paires de clés et certificats et crée seulement les cinq Secrets utiles. Le mode sans option garde les certificats temporaires pour les tests autonomes. Le déploiement collectif utilise linnakh/orders-sevice:1.0-lab9-p3. Les clients réels restent à connecter.

[Commandes et état actuel](TEAM.md)

---

**Archive de la version initiale** — les règles et résultats suivants décrivent la version antérieure.

Le processus Node exécute deux applications Express indépendantes. Elles partagent le même service métier, le dépôt CockroachDB et la validation JWT. Les règles de transition et les écritures conditionnelles restent dans orderService.

| Canal | Identité et droits |
|---|---|
| HTTP 8084, PATCH /api/orders/:id/status | JWT ADMIN requis. CUSTOMER reçoit 403, même propriétaire et même pour PAID. Les règles de création, lecture et annulation restent distinctes. |
| HTTPS 8444, GET /internal/orders/:id | Certificat Payments ou Shipping |
| HTTPS 8444, PATCH /internal/orders/:id/status | payments-service peut déclarer PAID. shipping-service peut déclarer SHIPPED ou DELIVERED. |

Dans P2, un propriétaire pouvait déclarer PAID. Les preuves P2 restent historiques. Le script de vérification actuel attend 403 puis 200 pour ADMIN. La limite sur la révocation subsiste, car Orders valide les JWT localement sans consulter de liste de révocation.

Le serveur exige TLS 1.2 au minimum et un certificat client approuvé. Une Map associe le CN du pair vérifié aux statuts autorisés. Aucun en-tête ne peut donner une identité de service. Une identité inconnue de la Map reçoit 403. En présence d’Authorization, le même contrôle RS256 que sur 8084 impose signature, expiration, issuer auth-service et audience orders-service. Seuls le propriétaire ou un ADMIN peuvent alors accéder à la commande, sans élargir les droits du service. Une transition métier impossible donne 409.

## Déploiement

Le Deployment active MTLS_ENABLED=true, MTLS_PORT=8444 et MTLS_CERT_DIR=/etc/mtls. Le Secret mtls-orders-service fournit tls.key, tls.crt et ca.crt en lecture seule (0440, fsGroup 1000, utilisateur node). Le Service ClusterIP conserve 8084 et ajoute 8444. Aucun port hôte pour 8444. Les pods du cluster peuvent joindre ce port, le serveur contrôle leur certificat. Les probes restent sur HTTP. CPU 200m/400m, HPA 1–6 à 70 %, stabilisation 60 s et preStop 8 s sont conservés.

Le démarrage vérifie les dates, la CA, la signature directe, la correspondance clé/certificat, le CN et le SAN orders-service, RSA ≥ 2048 et les usages serveur et client. Une erreur empêche l’ouverture des ports. Les erreurs TLS sont journalisées par code. SIGINT et SIGTERM ferment les deux listeners avant la base. Hors Kubernetes, mTLS est désactivé par défaut et seul HTTP démarre. Les scripts P1/P2 filtrent le manifeste avec public-only.cjs pour conserver leurs déploiements HTTP sans distribuer les Secrets P3.

## Identités

[Le générateur de test](../../test/mtlsCerts.js) crée en mémoire une CA temporaire nommée msoa-team-ca et une autre nommée rogue-ca. Le nom commun ne prouve pas que la CA est celle du groupe. RSA 2048, SHA-256, validité 365 jours, SAN DNS identique au CN, clientAuth et serverAuth pour les feuilles. node-forge 1.7.0 est réservé aux tests. La version 1.3.1 du support est concernée par [un avis de sécurité](https://github.com/digitalbazaar/forge/security/advisories/GHSA-q5xr-2c22-5qfr).

Pour le collectif, générer et garder la clé Orders localement, transmettre seulement la CSR, obtenir le certificat signé orders-service et ca.crt puis confirmer l’empreinte par un canal indépendant. Provisionner le Secret hors Git et redémarrer les pods après rotation. Payments et Shipping gardent leurs propres clés et présentent leurs certificats respectifs. Ne demander aucune clé privée de CA. La clé JWT d’Authentication reste distincte. Les appels sortants vers Inventory et Catalog restent hors périmètre.

[Validation et démonstration](PROBLEM3_VALIDATION.md)
