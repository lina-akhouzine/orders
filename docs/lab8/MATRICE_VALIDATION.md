# Matrice de validation du problème 1

|Question|Exigence|Implémentation ou décision|Preuve|Résultat|Statut|
|---|---|---|---|---|---|
|1|Stratégie|Leader par plage Raft|[Rapport §1](RAPPORT_PROBLEME_1.md)|Ordre commun justifié|VALIDÉ|
|2|Synchronisme|Majorité synchrone|[Rapport §2](RAPPORT_PROBLEME_1.md)|Coût et disponibilité analysés|VALIDÉ|
|3|Cohérence|Forte pour le cycle de vie, éventuelle admissible en analyse|[Rapport §3](RAPPORT_PROBLEME_1.md)|Usages différenciés|VALIDÉ|
|4|CAP|Cohérence en partition|[Rapport §4](RAPPORT_PROBLEME_1.md)|Exemple expédition et annulation|VALIDÉ|
|5|Choix et limites|Comparaison des quatre SGBD|[Rapport §5](RAPPORT_PROBLEME_1.md)|CockroachDB retenu|VALIDÉ|
|6|Image et volume|v26.4.3, cockroach_data|[Montage](preuves/sql.txt), [redémarrage](preuves/persistance.txt)|Données conservées|VALIDÉ|
|7|Migration|Contrôle SQLite et SQL|[Comparaison](preuves/comparaison.txt)|1 commande et 2 lignes identiques|VALIDÉ|
|8|API et accès SQL|pg, transactions, statuts conditionnels|[Tests](RESULTATS_TESTS.md), [instances](preuves/instances.txt)|27 succès et partage démontré|VALIDÉ|
