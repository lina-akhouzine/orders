# Résultats du 23 décembre 2026

|Exécution|Réussis|Échoués|Preuve|
|---|---:|---:|---|
|npm test, SQLite et gRPC|19|0|[TAP historique](preuves/historique.txt)|
|npm run test:lab8, CockroachDB|8|0|[TAP intégration](preuves/integration.txt)|
|Total automatisé|27|0|Aucun test ignoré|

## Couverture des vingt contrôles

|N°|Vérification|Observation|
|---|---|---|
|1–3|Connexion, commande et articles migrés|Deux pools ouverts, total 798, deux lignes conformes et séquence vérifiée|
|4–10|Création, total, identifiant, utilisateur, isolation, statut, transition interdite|2 × 10,25 = 20,50. Liste vide pour un autre utilisateur. Expédition prématurée refusée en 409|
|11–14|Annulation, restitution, répétition, pénurie|Stock simulé 20 → 18 → 20, une seule annulation, refus en 409|
|15–16|Atomicité et rollback|Quantité nulle sur la deuxième ligne, erreur 23514, aucun parent ni article résiduel, stock compensé|
|17–18|Concurrence et sérialisation|Un gagnant par course. Conflit SQL réel sur deux connexions, réussite au deuxième essai puis arrêt après cinq conflits dans le scénario d'épuisement|
|19|[Redémarrage](preuves/persistance.txt)|Volume conservé, commande migrée et deux commandes PAID inchangées|
|20|[Deux instances](preuves/instances.txt)|Création A, lecture B, paiement B et relecture A sur deux conteneurs puis deux pods distincts|

La perte de réponse est simulée après un vrai COMMIT. La commande existe et le stock reste réservé. Les essais de déploiement utilisent des doublures locales pour Catalog, Inventory et Shipping, registre désactivé. Le stock simulé est propre à chaque processus. La concurrence des annulations est vérifiée avec un stock commun dans les tests Node. Le [dry-run serveur](preuves/manifests.txt) utilise orders-lab8 pour les ressources à espace de noms car msoa-labs est absent. Seuls Orders et les deux Services nécessaires ont été déployés dans cet espace. Les démonstrations hors TAP ne sont pas comptées comme tests supplémentaires.
