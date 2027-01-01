# LAB 9 · Problème 2 · Question 7 — Résultats

## Mise à jour du 1er janvier 2027

Les trois JWT valides signés par Authentication expirent le 2 janvier 2027 à 22 h 12 UTC. Deux CUSTOMER distincts ont permis de vérifier le refus de lecture et d’annulation croisée. Les 15 contrôles HTTP passent sous Kubernetes et les 15 mêmes sous Compose. ADMIN relit la commande migrée sur trois pods. Les quatre contrôles HPA passent. [Journal](evidence/team/jwt-hpa.txt). Gateway reste à tester.

[Commandes et état actuel](TEAM.md)

---

**Archive de la version initiale** — les règles et résultats suivants décrivent la version antérieure.

## Intégration des fichiers Authentication du 30 décembre 2026

**Q6 validée pour Orders. Q7 validée en accès direct pour les quatre scénarios, partielle pour le parcours collectif.** Le [contrôle préalable](evidence/p2/authentication-20261230/preflight.txt) à 23:07:28 UTC a accepté validCustomer et validAdmin. Leur expiration déclarée était le 30 décembre 2026 à 23:28:49 UTC. Les autres jetons ont été rejetés pour les motifs attendus. Ces JWT proviennent du jeu de test Authentication, sans connexion interactive au service.

Les [ConfigMaps et montages](evidence/p2/authentication-20261230/kubernetes.txt) ont été comparés à la copie du PEM original par SHA-256. Les trois pods P2 utilisent orders_lab8_test. Les écritures HTTP de démonstration y restent confinées. Le pod HPA dans orders-lab9 a relu la commande migrée dans orders_db. Les deux fichiers privés sont [ignorés par Git](evidence/p2/authentication-20261230/gitignore.txt) et [exclus du contexte Docker](evidence/p2/authentication-20261230/dockerignore.txt).

|Contrôle avec les fichiers fournis|Accès Kubernetes 8084|Compose 18094|
|---|---:|---:|
|Sans JWT, expiré, mauvaise signature, mauvaise audience|401 pour chacun|401 pour chacun|
|Création par CUSTOMER et par ADMIN|201 pour chacun|201 pour chacun|
|Lecture autorisée CUSTOMER et ADMIN, liste ADMIN|200|200|
|Lecture et annulation par CUSTOMER de la commande ADMIN|403|403|
|Filtre userId visant l’ADMIN avec JWT CUSTOMER|200, liste limitée au client|200, liste limitée au client|
|CUSTOMER demande SHIPPED|403|403|
|Propriétaire demande PAID puis ADMIN demande SHIPPED|200 puis 200|200 puis 200|

[Journal des deux exécutions](evidence/p2/authentication-20261230/direct.txt). Le script contrôle aussi le JSON et le défi Bearer des 401. Le fichier ne contient pas otherCustomer. Le test de propriété a utilisé deux sujets signés de rôles différents. Il reste à répéter le test avec deux vrais CUSTOMER distincts. Aucun jeton supplémentaire n’a été fabriqué au nom de l’équipe.

**Non-régression** — [40 tests Node](evidence/p2/authentication-20261230/unit.txt), [8 tests SQL](evidence/p2/authentication-20261230/sql.txt) et [4 contrôles du problème 1](evidence/p2/authentication-20261230/admin-alias.txt), soit 52 succès et zéro échec. Les 4 contrôles également présents dans direct.txt ne sont comptés qu’une fois. Le [contrôle de charge court](evidence/p2/authentication-20261230/load.txt) a obtenu 178 succès sur 178. Les simulations longues restent celles du problème 1.

**Limites** — La décision 9 permet au propriétaire de déclarer PAID sans preuve de paiement. Orders vérifie le JWT localement sans consulter les révocations. Une révocation côté Authentication seule peut donc laisser le jeton utilisable dans Orders jusqu’à expiration avec la tolérance de 30 secondes.

**À valider avec l’équipe** — L’[inventaire](evidence/p2/authentication-20261230/collective.txt) montre les anciennes images 1.0, JWT_SECRET côté Authentication et aucun montage de clé JWT sur les Gateway. Aucun déploiement Authentication ou Gateway commun n’apparaît dans le cluster. Il faut une instance Authentication configurée pour RS256 avec la clé correspondante, un Gateway vérifiant et transmettant le Bearer vers Orders de test, et le frontend connecté. Obtenir deux connexions CUSTOMER et une ADMIN, vérifier la propagation des droits et rejouer les quatre scénarios via le Gateway puis en direct sur les mêmes commandes. Ne pas envoyer les jetons aux anciennes stacks.

## Campagne initiale avec émetteur temporaire

Validation effectuée sur Docker Desktop le 30 décembre 2026 avec un émetteur RSA temporaire local. Aucun jeton de l'équipe n'a été utilisé. Le script [verify-p2.cjs](verify-p2.cjs) a joint directement Orders par port-forward sur 8084 et répété les scénarios dans un conteneur Compose isolé sur 18094.

## Résultats HTTP

|Scénario|Kubernetes direct|Compose|Constat|
|---|---|---|---|
|a. Sans JWT|401|401|Identité absente, JSON unauthorized et WWW-Authenticate Bearer|
|b. Expiré, mauvaise signature ou mauvaise audience|401|401|Les trois cas sont refusés avec le même en-tête|
|c. Autre client ou rôle insuffisant|403|403|JSON forbidden pour lecture et annulation par un tiers ainsi que SHIPPED par le propriétaire|
|d. Autorisé|200 ou 201|200 ou 201|Création 201, lecture propriétaire et ADMIN 200, liste ADMIN 200, PAID propriétaire puis SHIPPED ADMIN 200|

Le [journal HTTP](evidence/p2/direct.txt) est expurgé des corps métier. Le vérificateur contrôle le type JSON, le champ error et un message non vide pour les refus, ainsi que le défi Bearer sur chaque 401. L'accès direct sans Gateway est donc protégé par Orders. L'acceptation de PAID sans justificatif reste une faiblesse explicite de la décision 9.

## Non-régression

|Suite|Succès|Échecs|
|---|---:|---:|
|[npm test](evidence/p2/unit.txt), 19 historiques et 21 sécurité|40|0|
|[npm run test:lab8](evidence/p2/sql.txt), CockroachDB|8|0|
|[Contrôles du problème 1](evidence/p2/direct.txt)|4|0|
|Total automatisé|52|0|

Les contrôles HTTP supplémentaires ne sont pas ajoutés à ce total. Les tests couvrent notamment le refus de exp absent ou textuel, nbf futur, un algorithme différent de RS256, sub ou rôle invalides, et les tentatives de substitution de userId.

Les [ressources du cluster](evidence/p2/kubernetes.txt) montrent le montage en lecture seule, trois réplicas dans orders-lab9-p2 et les paramètres CPU et HPA conservés. Dans orders-lab9 les trois pods actifs au moment du test ont retrouvé la commande DELIVERED, montant 798 et deux articles. Le [générateur du problème 1](evidence/p2/load.txt) a obtenu 311 succès sur 311 GET /health sans JWT en huit secondes. Les deux contrôles de décisions de mise à l'échelle relisent les archives du problème 1. Ce contrôle court ne répète pas les deux simulations longues. Le pod de charge a été retiré après mesure.

## Périmètre et validations restantes

- **Q6 VALIDÉ pour Orders.** Vérification locale et contrôles d'accès déployés. Les clients REST et gRPC existants sont conservés. Le frontend et le Gateway des collègues n'ont pas été modifiés.
- **Q7 VALIDÉ en accès direct, PARTIEL à l'échelle de l'application.** Les fichiers de l’équipe étaient absents pendant cette première campagne. La validation directe avec ces fichiers figure en tête du document. Les anciennes stacks utilisent JWT_SECRET côté Authentication et ne ciblent pas le déploiement P2. Il reste à répéter le parcours avec des JWT RS256 fournis par Authentication et le Gateway commun, puis à vérifier le transfert du Bearer depuis le frontend. Les dépendances simulées ne valident pas les flux réels de paiement et d'expédition.
- Les commandes et prérequis sont dans le [guide](PROBLEM2_IMPLEMENTATION.md).

## Captures pour la soutenance

1. Pods et Services dans orders-lab9-p2, image lab9 et montage de la clé publique sans afficher sa valeur.
2. Port-forward actif et GET /health public.
3. Réponses 401 sans jeton et avec jeton expiré, JSON et en-tête WWW-Authenticate.
4. Refus 403 pour un autre client et pour SHIPPED par un client.
5. Création 201 et lectures 200 par propriétaire et ADMIN, sans afficher les données client.
6. Totaux des trois suites, HPA et charge publique.
7. Après intégration collective, résultats équivalents du Gateway. Ne jamais capturer les jetons.
