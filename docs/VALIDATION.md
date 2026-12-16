# Validation des LAB 6 et 7

Essais réalisés le 16 décembre 2026 sous Windows avec Docker Desktop 4.103.0, Docker Engine 29.10.2, Compose 5.8.1 et Kubernetes v1.36.1. Les deux projets Compose et le namespace Kubernetes utilisent leurs propres données de test.

| Exigence | Statut | Résultat ou commande |
|---|---|---|
| Audit, sources, versions et diagramme historique | Validé | `git status`, `git log`, trois PDF, dépôt d'équipe `5d5cb81`, [inventaire](ETAT_EXISTANT.md) |
| Rapports historiques LAB 1 et LAB 3 | Bloqué | Rapports initiaux et énoncé LAB 3 non retrouvés. Le contrat TP3 et le code d'équipe sont disponibles |
| Tests de référence | Validé | Orders local 8/8; Shipping équipe 3/3. Orders `main` équipe 0/8, l'export `createShippingClient` attendu par ses tests est absent de cette variante |
| Tests Orders et Catalog après récupération | Validé | `npm test` 19/19, dont 11 gRPC; Catalog Maven 7/7 avec la base amorcée depuis le SQL |
| Dockerfiles et images `1.0` | Validé | Neuf builds réussis. Shipping et Payments héritent des images de l'équipe pour garder RabbitMQ |
| Lancement Docker hors Compose | Validé | Orders lancé seul, `/health` et lecture des commandes avec les dépendances en mode stub |
| Démarrage individuel des neuf images | Validé | Chaque service a été recréé séparément dans la pile locale via `up --no-deps --force-recreate --wait`, avec ses dépendances déjà disponibles |
| Publication et pull du correctif | Validé | `linnakh/orders-sevice:1.0-labs67` seul a été publié puis récupéré. Digest OCI `sha256:d57030dac522dcd8b3352ff165d5fac35aae3cea9bf3fed4df875d14f6e692a6` |
| Déploiement Compose à partir du registre | Validé | `config --quiet`, `up -d --wait`, `ps`, `logs`, `docker volume ls` |
| Visibilité des références Docker Hub | Validé | 12/12 manifestes HTTP 200 avec lecture anonyme. La recette secondaire reste distincte du contrôle de registre. [Digests et plateformes](REGISTRE.md) |
| Déploiement sur le poste d'un second membre | Non testé | Pull Orders vérifié sur la machine du lab et Compose accepté depuis un dossier sans sources. Exécuter le pull et le parcours sur le second poste. [Recette](GUIDE_EXECUTION.md#reproduction-par-un-autre-membre) |
| Réseau interne et ports | Validé | TCP rejeté depuis Windows sur 8081–8086. Gateway 8080 et frontend 5173 publiés sur loopback |
| Registre et réinscription | Validé | Six entrées après `docker compose restart api-gateway`, puis `GET /products` HTTP 200 |
| Persistance après recréation | Validé | Marqueur SQLite retrouvé après changement d'identifiant du conteneur Orders. Huit volumes Compose |
| Parcours avec l'ancienne image Orders `1.0` | Échec | Le parcours atteint `SHIPPED`. L'annulation retourne 502, faute de transmission du JWT vers Shipping |
| Parcours sur les images du registre avec Orders `1.0-labs67` | Validé | Auth/JWT, achat et réservation, paiement, expédition asynchrone, retour `SHIPPED` et `DELIVERED`, annulation, restauration du stock |
| Parcours sur les images reconstruites | Validé | Même parcours réussi, Gateway sur 18080. Frontend 15173 et son proxy `/gateway/health` HTTP 200 |
| REST, gRPC, RabbitMQ et Kafka | Validé | HTTP via Gateway, stock gRPC, expédition issue de RabbitMQ, `ProductViewed` observé dans Analytics |
| Déploiement et objets Kubernetes | Validé | `kubectl cluster-info`, `get nodes`, `apply --dry-run=server -k k8s`, `apply -k k8s`, PVC `Bound` |
| Réplicas prévus par les manifests | Validé | Catalog, Gateway, frontend et Analytics 3/3. Auth, Inventory, Orders, Payments, Shipping et les brokers 1/1 |
| Trois Pods pour chaque base SQLite mutable | Bloqué | Il faut valider une évolution de la persistance avant de répliquer les écritures |
| Parcours via le Gateway Kubernetes | Validé | Port-forward sur 18081 et scénario réussi jusqu'à la livraison et l'annulation avec le même tag Orders publié |
| NGINX pondéré sur trois vrais Pods | Validé | `nginx -t` puis 120 HTTP 200, répartis 20/40/60 |
| Suppression, retour à trois Pods, retest statique | Validé | Un Pod supprimé puis remplacé à une nouvelle IP. L'ancienne IP produit 6 HTTP 504 sur 120 |
| NGINX via DNS du Service Catalog | Validé | 120 HTTP 200 sur 120 après la panne. Les routes Gateway de santé, Inventory et Orders répondent aussi HTTP 200 via NGINX |
| Rapports, guides, diagrammes et liste des captures | Validé | [LAB 6](RAPPORT_LAB6.md) · [LAB 7](RAPPORT_LAB7.md) · [Guide](GUIDE_EXECUTION.md) |
| Déploiement et rollback d'une version 2.0 | Non testé | Aucune version 2.0 fonctionnelle trouvée. Analyse et diagramme fournis |

## Audit académique du 16 décembre 2026

La [matrice](MATRICE_CONFORMITE.md) contient 29 entrées pour le LAB 6 et 34 pour le LAB 7. Bilan au niveau des questions et sous-questions **57 validées, 5 partielles et 1 bloquée**. Une réponse théorique est évaluée comme telle. Aucune simulation v2.0 ne remplace une preuve de fonctionnement.

| Contrôle de l'audit | Observation |
|---|---|
| Configuration Compose en place | 12 conteneurs en cours, HTTP 200 pour le frontend, le Gateway, le registre, Catalog et la consultation Inventory |
| Même Compose dans un dossier sans sources | `config --quiet` réussit avec uniquement le Compose et les fichiers d'environnement. 12 services, 11 images distinctes, aucun build ou bind local résolu |
| Déploiement Kubernetes | 12 Deployments actifs dont NGINX. Quatre à 3/3, huit à 1/1, sept PVC Bound. Le dry run serveur réussit. La comparaison de `spec` pour Payments n'a révélé aucune différence entre la ressource active et la projection |
| Traçabilité du registre | 12/12 manifestes publics, le même tag Orders `1.0-labs67` sur Compose et Kubernetes, y compris l'initContainer |
| Traces NGINX originales | Quatre fichiers recomptés, y compris le diagnostic initial HTTP 400. Chacun comporte exactement 120 lignes d'accès et 120 indices de requête uniques. Les 6 erreurs 504 appartiennent au lot statique après la panne |
| EndpointSlices Catalog | Le Service stable expose les IP .11, .12, .38. Le log NGINX du lot stable ne montre que le ClusterIP |
| Réplicas des écrivains | Q2c bloquée tant que la stratégie multi-Pod n'est pas validée. [Justification et alternatives](PERSISTANCE_SQLITE.md) |
| Preuves à compléter | Pull et recette sur le poste du collègue, captures réelles et, si demandé, couverture complète des routes et mesure des ressources en charge |

Les commandes de cette phase ont consulté les déploiements, le registre et les preuves existantes. Les seules requêtes applicatives exécutées pour l'audit sont des lectures HTTP. La suppression du Pod, l'annulation et la recréation du conteneur font partie des expériences précédentes et du plan de démonstration.

## Mesures NGINX

| Pod initial | Adresse | Poids | HTTP 200 | Observé | Théorique | Écart |
|---|---|---:|---:|---:|---:|---:|
| `catalog-service-6f94955d9b-5pwpj` | `10.244.0.11:8082` | 1 | 20 | 16,67 % | 16,67 % | 0 point |
| `catalog-service-6f94955d9b-8nkmm` | `10.244.0.12:8082` | 2 | 40 | 33,33 % | 33,33 % | 0 point |
| `catalog-service-6f94955d9b-j4qbd` | `10.244.0.14:8082` | 3 | 60 | 50,00 % | 50,00 % | 0 point |

Après suppression, `catalog-service-6f94955d9b-s6kbk` (`10.244.0.38`) a remplacé `catalog-service-6f94955d9b-j4qbd` (`10.244.0.14`). Le Deployment est revenu à 3/3. Avec les IP statiques, les survivants ont répondu 38 et 76 fois avec HTTP 200. L'ancienne IP a produit les six HTTP 504. En mode robuste, les 120 requêtes ont reçu HTTP 200 via le ClusterIP `10.96.133.10:8082`. Le journal de ce mode indique le ClusterIP et ne permet pas de compter par Pod. Pour le rendu public, les quatre lots sont des copies filtrées des lignes d’accès. Chaque lot conserve les 120 indices, statuts et adresses upstream. Les identifiants de lot et diagnostics bruts sont écartés.

[Configuration pondérée](preuves-nginx/nginx.conf) · [Répartition CSV](preuves-nginx/repartition.csv) · [Pods avant](preuves-nginx/pods-avant.txt) · [Pods après](preuves-nginx/pods-apres.txt) · [Lot initial](preuves-nginx/avant-panne.txt) · [Lot statique après panne](preuves-nginx/apres-panne.txt) · [Lot DNS](preuves-nginx/service-stable.txt)

## Correctifs et limites

- Catalog a besoin de son jeu SQLite de référence pour Maven. La base de test est reconstruite depuis les scripts SQL existants. Les scripts shell sont conservés en LF.
- RabbitMQ a rencontré un problème de droits sur son cookie. Les droits du cookie et du répertoire sont préparés avant lancement. Avec Kafka mononœud, le contrôle KRaft utilise loopback pour éviter que l'accessibilité du service dépende de sa propre readiness.
- Inventory a besoin d'un amorçage sur PVC vide. L'initContainer conserve la table lorsqu'elle existe déjà. Orders conserve le même PVC et transmet le JWT dans la consultation Shipping de l'annulation. Les délais en lab sont configurables.
- Le premier essai NGINX a produit 120 HTTP 400. Le Host par défaut dérivé du nom `catalog_weighted` était rejeté par Tomcat. Le proxy fixe maintenant le Host à `catalog-service:8082`. Les résultats filtrent les lignes d'accès dans les logs, car une erreur NGINX peut aussi contenir le même URI.

## Livrables et suite

- Racine · Dockerfile Orders, contextes Docker, Compose, fichiers d'environnement d'exemple et versionnement des fins de ligne. Code Orders, clients HTTP/gRPC, proto et tests historiques.
- Les autres composants sont référencés par leurs images publiées dans Compose et Kubernetes. `compose.dev.yaml` ne construit qu’Orders. Les neuf builds historiques ont été réalisés dans l’environnement collectif.
- `k8s/` · Deployments, Services, PVC, bootstrap Gateway et fichiers NGINX.
- `scripts/` · déploiement, test du parcours, persistance et expérience NGINX.
- `docs/` · audit, contrat existant, rapports, diagrammes, procédure et preuves.

Pour la remise, prendre les captures listées dans le guide. Pour documenter un déploiement sur un second poste, exécuter la recette avec un membre de l'équipe. La réplication des services SQLite écrivains reste une décision d'architecture.
