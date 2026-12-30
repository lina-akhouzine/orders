# LAB 9 · Problème 1 · Question 3

Mesures du 30 décembre 2026 sur le nœud Docker Desktop. Les références sont celles fournies pour la comparaison. Les deux colonnes expérimentales prennent le premier relevé CPU exploitable du HPA avec trois réplicas. Les chiffres après redistribution figurent séparément.

|Indicateur|Heures normales|Vente flash|
|---|---:|---:|
|Débit demandé (GET/s)|70|540|
|CPU de référence par pod|40m|180m|
|CPU observé par pod|47m|169m|
|Utilisation de référence|20 %|90 %|
|Utilisation HPA observée|23 %|84 %|
|Réplicas au départ|3|3|
|Réplicas attendus|1|4|
|Réplicas observés sous charge|3 → 1|3 → 4 → 6|
|Réponses réussies en 140 s|9 386|64 983|

## Lecture des résultats

- **Régime normal.** Le HPA relève successivement 47, 44, 38, 35 et 33m avant la réduction à un pod vers 75 secondes. La stabilisation à la baisse est visible dans intermediate.txt. Les 9 386 requêtes ont réussi. Voir [mesures](evidence/drain70/samples.txt), [suivi](evidence/drain70/hpa.txt) et [événements du contrôleur](evidence/drain70/describe.txt).
- **Vente flash.** Le premier ajustement atteint quatre pods à 169m et 84 % après environ 15 secondes de HPA. Le trafic continue. À quatre pods, le contrôleur relève encore 178m, 183m puis 177m. Il demande six pods vers 60 secondes. À 90 secondes, le taux est redescendu à 68 %. Quatre est donc une étape et six le maximum observé. Voir [décision initiale](evidence/flash540/intermediate.txt), [suivi](evidence/flash540/hpa.txt), [deux décisions](evidence/flash540/describe.txt) et [six pods prêts](evidence/flash540/after.txt).
- **Essais de réglage conservés.** À [90 GET/s](evidence/normal/hpa.txt), les premières mesures ont oscillé entre 18 et 36 %. Le HPA a retenu deux pods pendant la fenêtre observée, avec 12 004 succès. À [400 GET/s](evidence/flash/hpa.txt), le taux a varié de 62 à 76 % et les trois pods sont restés en place, avec 53 772 succès. La cadence effective, la répartition des connexions et le partage du CPU avec les autres conteneurs varient. Une consigne HTTP ne garantit pas une consommation CPU constante.
- Les mesures top et HPA ne sont pas synchrones. Chaque ligne de samples peut reprendre le dernier point du contrôleur. Le zéro initial avec métrique inconnue dans hpa.txt correspond au statut non renseigné du nouveau contrôleur. Le Deployment est alors prêt à 3/3. Les événements du namespace couvrent plusieurs essais. Utiliser describe.txt et les horodatages propres à chaque exécution pour attribuer les décisions.
- Le répertoire de chaque essai contient les relevés avant et après, les deux suivis continus, les échantillons CPU, les événements et le bilan HTTP. Le générateur n'est pas inclus dans le sélecteur du Deployment. Des probes de démarrage ont rencontré des refus transitoires avant écoute. Les pods concernés sont ensuite devenus prêts. Les contrôles de disponibilité portent sur GET /health et des lectures ponctuelles de commande, sans simulation d'achat ni de flux broker.

## Disponibilité et vérification finale

Un [essai antérieur à 60 GET/s](evidence/normal60/load.txt) a atteint un pod mais 36 des 8 023 requêtes ont échoué au moment du retrait. Des connexions restaient en attente. Le [nouvel essai](evidence/drain70/load.txt) après ajout de preStop et du délai client a terminé sans erreur. Le débit différent limite la comparaison causale. La [vente flash](evidence/flash540/load.txt) a également terminé sans erreur avant cette modification, qui concerne la terminaison des pods. Les contrôles à [trois](evidence/three.txt), [quatre](evidence/four.txt) et [six](evidence/six.txt) pods montrent que chacun lit la commande migrée. Les contrôles SQL [avant](evidence/before.txt) et [après](evidence/after.txt) concordent sur l'identifiant, le montant, le statut et les deux lignes.

Résultat final de 31 tests réussis et aucun échec. Exécuter npm test pour les [19 historiques](evidence/historical.txt), npm run test:lab8 pour les [8 intégrations](evidence/integration.txt), puis node --test docs/lab9/check.test.cjs pour les [4 tests LAB 9](evidence/lab9.txt). Ces derniers vérifient le HPA et les pods en direct, puis les décisions et les réponses HTTP archivées de drain70 et flash540. Les tests d'écriture utilisent orders_lab8_test. Les simulations restent en lecture seule.

**Q2 VALIDÉ** — manifests appliqués, deux charges reproduites. **Q3 VALIDÉ** — décisions du contrôleur, disponibilité et écarts documentés. Le client temporaire a été retiré, le HPA reste actif.

## Captures à prendre

1. Contexte docker-desktop, nœud Ready, API métriques disponible et résultats top.
2. Deployment à 3/3 et ressources CPU, puis HPA avec cible et bornes.
3. Sous charge normale, top pods et get hpa -w avant et après réduction.
4. Pendant la vente flash, suivi des pods prêts et taux CPU à trois puis quatre pods.
5. describe hpa orders-hpa avec SuccessfulRescale avant de réinitialiser chaque essai.
6. Dernières lignes des load.txt, lecture CockroachDB et totaux de tests.

Les commandes de reproduction sont dans le [guide de mise en œuvre](PROBLEM1_IMPLEMENTATION.md).
