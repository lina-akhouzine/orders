# LAB 8 · Problème 1 — Orders

Lina Akhouzine · Master Big Data & Data Science · Pr Zouheir BANOU

Deux instances qui écrivent chacune dans leur fichier SQLite peuvent afficher des statuts différents pour la même commande. Le LAB 8 donne aux instances Orders une source SQL commune. Le périmètre suit les huit questions du sujet, pages 1 et 2.

## 1. Stratégie de réplication

Je choisis un leader unique **par plage de clés**. Les modifications d'une même plage passent par un ordre commun. Une architecture multi-leader devrait arbitrer deux décisions incompatibles comme expédier et annuler. Une approche sans leader exigerait des mécanismes supplémentaires pour garantir les transitions conditionnelles. CockroachDB répartit les leaders Raft entre les plages et utilise le consensus pour chaque groupe. Une transaction SQL peut couvrir plusieurs plages. [Architecture de réplication](https://www.cockroachlabs.com/docs/stable/architecture/replication-layer).

## 2. Synchronisme

Pour une écriture critique je privilégie une confirmation synchrone par une majorité. Avec trois réplicas votants, deux doivent accepter une modification. Le troisième peut rattraper son retard. Le réseau ajoute de la latence et la perte de majorité bloque les écritures. Une réplication purement asynchrone réduirait le délai de confirmation mais pourrait perdre un paiement déjà annoncé lors d'une bascule.

## 3. Garanties de cohérence

**a. Forte.** La commande et tous ses articles doivent apparaître ensemble. Une modification de statut doit vérifier le statut courant dans la même écriture. Une seule annulation doit ouvrir droit à restitution. Les lectures immédiatement après paiement doivent refléter la validation.

**b. Éventuelle.** Un tableau de bord des ventes ou une projection statistique peut tolérer un délai. L'API actuelle lit les tables transactionnelles. Aucune projection différée n'est introduite.

## 4. CAP

Lors d'une partition, priorité à la cohérence (orientation CP). Si une majorité a déjà enregistré SHIPPED, une minorité isolée ne doit pas accepter CANCELLED sur une ancienne valeur PAID. Sinon Inventory pourrait remettre en vente un article déjà expédié. Le côté privé de quorum doit attendre ou échouer. Le contrôle conditionnel SQL protège aussi les requêtes concurrentes en fonctionnement normal.

## 5. Choix et limites

Comparaison selon les configurations types du sujet.

|Solution|Atout pour Orders|Compromis|
|---|---|---|
|PostgreSQL|SQL, jointures et transactions ACID, administration simple sur un serveur|Réplication configurable autour d'un primaire, partitionnement distribué à organiser|
|MongoDB|Une commande et ses lignes tiennent dans un document|Remodelage des données et contrôle des références, garanties selon configuration|
|Cassandra|Écritures distribuées et disponibilité avec cohérence ajustable|Dénormalisation et gestion plus complexe des invariants entre lignes|
|CockroachDB|SQL, clés étrangères, transactions ACID distribuées et partitionnement natif|Coût du consensus, ressources, reprises de transactions et différences avec PostgreSQL|

Je retiens CockroachDB pour conserver le modèle relationnel et distribuer les données si le service grandit. Le pilote pg est utilisable. Les identifiants séquentiels des articles simplifient la migration mais peuvent concentrer les écritures. Le laboratoire mono-nœud ne mesure ni tolérance aux pannes ni réplication effective.

## 6. Conteneur et volume

L'image déjà installée cockroachdb/cockroach:v26.4.3 utilise cockroach_data monté sur /cockroach/cockroach-data. Le [guide](GUIDE_EXECUTION.md) donne les commandes de création. Les [relevés avant et après redémarrage](preuves/persistance.txt) montrent deux heures de démarrage distinctes et trois commandes inchangées. Le volume est indépendant du conteneur. La recréation n'a pas été effectuée.

## 7. Migration

Le [script](../../scripts/migrate_sqlite_to_cockroach.py) ouvre la sauvegarde en lecture seule, contrôle les références et refuse une destination peuplée. Il transfère les parents puis les lignes avec leurs identifiants, ajuste la séquence selon le maximum et le compteur SQLite, compare les lignes puis valide la transaction. La migration existante a été contrôlée sans réinsertion. [Comparaison](preuves/comparaison.txt) intégrale de 1 commande et 2 articles. Wireless Mouse 199 + Mechanical Keyboard 599 = 798, statut DELIVERED. La séquence appelée à 2 avec incrément 1 produira 3, au-delà du maximum 2.

## 8. Adaptation et conclusion

Le serveur sélectionne le moteur et vérifie la connexion et les tables avant écoute. Les routes attendent le service asynchrone. Le repository exécute les requêtes paramétrées sur une connexion par transaction, restitue les nombres JSON et applique les transitions par comparaison du statut attendu. Les appels réseau restent hors des reprises SQL. Voir [architecture](ARCHITECTURE.md) et [résultats](RESULTATS_TESTS.md).

Les 27 tests passent. Une commande créée par A est visible depuis B et le statut modifié par B est visible depuis A, sous Compose et Kubernetes. Le partage de la base résout la divergence entre instances dans le périmètre du problème 1.
