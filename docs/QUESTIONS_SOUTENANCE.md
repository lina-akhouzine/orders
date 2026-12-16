# Questions probables de soutenance

## 1. Pourquoi Docker pour ce projet, alors qu'une VM peut aussi l'isoler ?

Une VM accompagne chaque instance d'un système invité. Elle facilite la compatibilité d'un environnement hétérogène, au prix du démarrage et des ressources de cet OS. Ici les composants tournent dans des processus Linux isolés et peuvent partager les couches d'images. L'équipe distribue la même image au poste d'un autre membre puis à Kubernetes. Sur Windows, Docker Desktop fournit l'environnement Linux sous-jacent. Cette justification repose sur l'architecture et sur les démarrages observés. Aucun benchmark comparatif VM/Docker n'a été exécuté.

## 2. Comment ton Dockerfile exploite-t-il le cache et préserve-t-il la compatibilité native ?

Orders copie les manifests npm avant le code, puis installe avec `npm ci --omit=dev`. Lorsque les manifests restent identiques, la modification du code ne force pas normalement l'installation à recommencer. L'étage de dépendances dispose de la chaîne de compilation nécessaire à SQLite; l'étage d'exécution utilise aussi Node 22 sur Debian Trixie et conserve le module natif compatible. Le frontend déplace uniquement le résultat statique Vite dans l'étage NGINX. Pour Catalog, Maven construit et teste le JAR avant de l'exécuter dans le JRE.

## 3. Quelle est la différence entre EXPOSE, ports et DNS Docker ?

EXPOSE décrit les ports de l'image. Compose publie explicitement ceux à joindre depuis l'hôte, 8080 pour le Gateway et 5173 pour le frontend. Sur le réseau Compose, chaque service joint ses voisins par leur nom, par exemple `inventory-service:50051` pour gRPC. Son propre loopback désigne son propre conteneur. Lors du lab, Windows ne pouvait pas ouvrir directement les ports internes 8081 à 8086. Le Gateway n'a donc pas besoin d'adresses IP statiques de conteneurs.

## 4. Comment ton collègue démarre-t-il le projet sans code source ?

Il prend `compose.yaml` et `.env.compose.example`, génère les secrets sur son poste, conserve les ports par défaut, lance `config --quiet`, `pull` puis `up -d --pull missing --wait`. Le Compose publié utilise uniquement des références d'images et des volumes nommés. Les 12 références de Compose et Kubernetes réunies ont répondu anonymement au niveau du manifeste. Cela prouve l'accès au registre, pas le téléchargement complet et la réussite du scénario sur son poste. Les neuf images applicatives annoncées en amd64 nécessitent un moteur compatible. [Audit du registre](REGISTRE.md)

## 5. Pourquoi le tag Orders s'appelle-t-il 1.0-labs67 et le dépôt s'écrit-il « orders-sevice » ?

`orders-sevice` est le nom historique du dépôt Docker Hub. L'image précédente atteignait l'expédition mais l'annulation retournait 502, car Orders ne transmettait pas le JWT attendu par Shipping. L'unique tag correctif autorisé a été construit, publié et récupéré, puis utilisé par Compose et par Kubernetes. La preuve fonctionnelle est la restauration du stock de la seconde commande après annulation, sur les deux plateformes.

## 6. Où vois-tu REST, gRPC et l'asynchrone dans un même parcours ?

Le client et les services métier passent par HTTP pour l'identité, la commande, le paiement et les statuts. Orders demande à Inventory de réserver puis, pour une commande annulée, de restituer le stock en gRPC. Payments déclenche la création d'expédition via RabbitMQ. Le script attend que l'expédition existe, puis exerce les transitions jusqu'à DELIVERED. Catalog publie aussi des événements de consultation reçus dans Analytics via Kafka. Les tests constatent des appels et des états réels. La présence de messages ne démontre pas une garantie de traitement exactement une fois.

## 7. Comment prouves-tu la persistance et que reste-t-il à prouver ?

Le script écrit un identifiant aléatoire dans une table de test SQLite, enregistre l'identifiant du conteneur, recrée exclusivement Orders, puis lit le même marqueur avec un identifiant de conteneur différent. Le volume est donc indépendant du cycle de vie de ce conteneur. Ce test ne prouve pas une restauration de sauvegarde, une reprise après perte du disque ni la persistance de tous les consommateurs Kafka et RabbitMQ dans le même scénario.

## 8. Quelle différence entre Deployment, ReplicaSet, Pod et Service ?

Le Deployment exprime une version et un nombre désiré de Pods à travers des ReplicaSets. Le ReplicaSet crée un remplaçant quand un Pod disparaît. Le Pod exécute le conteneur, et ses sondes participent à la détermination de sa readiness. Un Service ClusterIP sélectionne les endpoints prêts par label et présente un nom stable aux clients. L'expérience vérifie un remplacement de Pod, pas une survie à la panne du seul nœud Docker Desktop.

## 9. Pourquoi Catalog a trois réplicas et Orders un seul ?

Catalog lit le même instantané de référence issu de l'image en mode SQLite lecture seule. Orders modifie l'état des commandes et des lignes. Avec trois fichiers autonomes, Payments peut écrire ou chercher une commande sur un Pod qui ne la connaît pas. Avec un fichier partagé et WAL, la capacité d'écriture reste limitée à un écrivain à la fois, et le partage entre nœuds est inadéquat. Les cinq services écrivains restent à un replica, `Recreate` et PVC. C'est l'écart déclaré à la question 2c. [Analyse par service](PERSISTANCE_SQLITE.md)

## 10. Pourquoi ne pas monter simplement un volume RWX ou un StatefulSet ?

RWX rend un volume accessible en lecture-écriture à plusieurs nœuds selon son pilote. Il ne fournit pas la sémantique de verrouillage et de mémoire partagée nécessaire au WAL sur des hôtes différents. Un StatefulSet avec un PVC par Pod donne des identités et fichiers stables, sans synchroniser les données entre ces fichiers. L'option proposée pour trois écrivains actifs conserve une frontière de données par service et introduit un SGBD client-serveur par frontière, après validation de l'équipe. Les tests de concurrence, d'unicité et de reprise sont requis avant migration.

## 11. Pourquoi utiliser RWO avec un seul Pod si RWO ne garantit pas un seul écrivain ?

RWO limite le montage en écriture à un nœud. Dans ce lab, `replicas: 1` et `Recreate` évitent que la mise à jour normale démarre un nouveau Pod écrivain en parallèle de l'ancien. Un RWO ne remplace ni une stratégie de cohérence ni une garantie que le fichier survivra à la perte du nœud. Le PVC est un mécanisme de persistance local au dispositif testé.

## 12. Comment expliques-tu précisément 20/40/60 ?

Les trois IP étaient lues des Pods Ready. Les poids 1, 2 et 3 totalisent 6. Les parts théoriques sont donc 1/6, 2/6 et 3/6. Sur 120 accès identifiés, le journal a donné 20, 40 et 60 HTTP 200. Les parts arrondies sont 16,67 %, 33,33 % et 50 %. Les poids ont été choisis pour rendre l'expérience calculable; ils ne mesurent pas les performances relatives des cinq machines du sujet.

## 13. Que démontrent les six 504, puis les 120 succès ?

Après suppression du Pod à 10.244.0.14, Kubernetes a créé un nouveau Pod à 10.244.0.38 et est revenu à 3/3. NGINX conservait l'ancienne IP dans son upstream statique. Le second lot a donné 38 et 76 succès sur les survivants et six 504 vers l'ancienne IP. Le comportement dépend des timeouts, des contrôles passifs et de la cadence du test. En ciblant le Service Catalog, NGINX ne voit qu'un ClusterIP. Kubernetes actualise les EndpointSlices et dirige les connexions vers des endpoints prêts. Le troisième lot valide l'accessibilité retrouvée, pas une distribution pondérée ou égale par Pod. [Journaux](VALIDATION.md#mesures-nginx)

## 14. Pourquoi les premiers appels NGINX retournaient-ils HTTP 400 ?

Le Host dérivé du nom d'upstream `catalog_weighted` était refusé par Tomcat; ce nom contient un underscore. La configuration envoie un Host acceptable pour Catalog. Cette série de 120 erreurs est conservée séparément. Les 120 mesures pondérées discutées correspondent à la série réussie après correction.

## 15. Comment as-tu choisi requests et limits et que changent-elles sur les cinq serveurs ?

Les requests CPU/RAM servent au placement. Les limites CPU peuvent conduire à du throttling, tandis qu'une limite mémoire dépassée peut terminer le conteneur. Les valeurs du lab sont des estimations, différenciées pour JVM, Node, proxy et brokers. Sur B à E, répartir les Pods par domaine de panne et dimensionner avec CPU, mémoire, latence et taux d'erreur mesurés. Éviter de placer tous les réplicas ou toutes les données critiques sur le plus gros serveur E. A peut accueillir des composants légers si les mesures montrent une marge.

## 16. Rolling, Blue/Green ou Canary en cas de défaut de v2.0 ?

Rolling ajoute une petite capacité de surge et retire progressivement les anciens Pods. Un défaut non détecté par les sondes peut toucher un trafic croissant. Blue/Green conserve deux environnements et bascule le trafic d'un bloc; revenir à Blue est rapide si le schéma reste compatible. Canary démarre avec un petit groupe v2 et un routage explicite, par exemple 5 %, puis élargit si les seuils préétablis sont respectés. Il convient ici aux composants répliqués, avec de la réserve sur plusieurs machines. Pour un service SQLite à un Pod, le Canary en écriture suppose une décision de stockage. La v2.0 est hypothétique et aucun rollback applicatif n'a été testé.

## 17. Quels écarts annoncer avant la fin ?

La question 2c n'est pas remplie sur les cinq écrivains SQLite. Les parcours principaux et les API utilisées sont validés, mais pas chaque combinaison de route et de mode. Les valeurs de ressources sont des hypothèses de lab. Les manifestes du registre sont visibles; la recette sur le poste du collègue et les captures correspondantes restent à produire. Les preuves initiales NGINX établissent les résultats cités, et une reproduction doit déposer sa propre série pour permettre la comparaison.
