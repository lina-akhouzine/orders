# LAB 9 · Problème 2 · Question 7 — Résultats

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
- **Q7 VALIDÉ en accès direct, PARTIEL à l'échelle de l'application.** Les fichiers jwt-public.pem et test-tokens.json de l'équipe sont absents. Les anciennes stacks utilisent JWT_SECRET côté Authentication et ne ciblent pas le déploiement P2. Il reste à répéter le parcours avec des JWT RS256 fournis par Authentication et le Gateway commun, puis à vérifier le transfert du Bearer depuis le frontend. Les dépendances simulées ne valident pas les flux réels de paiement et d'expédition.
- Les commandes et prérequis sont dans le [guide](PROBLEM2_IMPLEMENTATION.md).

## Captures pour la soutenance

1. Pods et Services dans orders-lab9-p2, image lab9 et montage de la clé publique sans afficher sa valeur.
2. Port-forward actif et GET /health public.
3. Réponses 401 sans jeton et avec jeton expiré, JSON et en-tête WWW-Authenticate.
4. Refus 403 pour un autre client et pour SHIPPED par un client.
5. Création 201 et lectures 200 par propriétaire et ADMIN, sans afficher les données client.
6. Totaux des trois suites, HPA et charge publique.
7. Après intégration collective, résultats équivalents du Gateway. Ne jamais capturer les jetons.
