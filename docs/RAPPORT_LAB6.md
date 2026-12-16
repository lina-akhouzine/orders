# LAB 6 · Containerization of Microservices

**Module** Microservice-oriented Architectures\
**Professeur** Zouheir BANOU\
**Formation** Master Big Data & Data Science

L'objectif est d'empaqueter la plateforme existante, de rejouer les tests de référence et de livrer un déploiement récupérable depuis Docker Hub. L'[état de référence](ETAT_EXISTANT.md) identifie le code, les archives et les images utilisés.

## 1. Une VM indépendante par service

Une VM embarque un système invité, son runtime et les dépendances du microservice. Une image de VM versionnée réduit les dérives entre serveurs et permet d'isoler OS et bibliothèques. L'équipe doit tout de même gérer les réseaux, le démarrage des dépendances, les mises à jour de sécurité, les sauvegardes et les configurations d'environnement.

## 2. Limites des VM

| Critère | VM | Conteneur Linux |
|---|---|---|
| CPU | Coût de l'hyperviseur et activité des OS invités | Processus de l'application avec quotas et noyau commun |
| RAM | Noyau, caches et services de fond par invité | Principalement runtime et processus métier |
| Stockage | Image disque par OS et application, éventuellement dédupliquée | Couches communes en lecture seule et couche d'écriture par conteneur |
| Démarrage | Amorçage de l'OS puis démarrage du service | Démarrage du processus, puis initialisation applicative |
| Isolation | Frontière hyperviseur, OS invités indépendants | Namespaces et cgroups, noyau partagé |
| Mise à l'échelle | Densité réduite, provisionnement et amorçage plus longs | Réplicas plus rapides à instancier, soumis à la capacité réelle de l'hôte |

Les coûts dépendent du système, du runtime, du stockage et des dépendances externes. Aucun benchmark VM/conteneur n'a été exécuté ici. Sur Windows, Docker Desktop exécute les conteneurs Linux dans son environnement virtualisé.

## 3. Choix Docker

Chaque service conserve son exécutable, sa base et ses contrats. Une image OCI versionnée rend le même paquet utilisable en Compose et Kubernetes. Un réseau interne et des volumes associés aux composants étendent ce déploiement reproductible aux échanges réseau et aux données. La disponibilité dépend toujours de la qualité des sondes et de la gestion des dépendances.

## 4. Runtime et instruction FROM

| Service | Runtime et dépendances | Bases et port |
|---|---|---|
| Auth | Node.js 22, Express, JWT, bcryptjs, better-sqlite3, KafkaJS | `FROM node:22-trixie-slim`, 8081 |
| Catalog | Java 17, Spring Boot 3.4.5, SQLite JDBC, Kafka | `FROM maven:3.9-eclipse-temurin-17 AS build`, puis `eclipse-temurin:17-jre`, 8082 |
| Inventory | Node.js 22, Express, better-sqlite3, grpc-js et proto-loader | `node:22-trixie-slim` sur les deux étapes, 8083 et 50051 |
| Orders | Node.js 22, Express, better-sqlite3, grpc-js et proto-loader | `node:22-trixie-slim` sur les deux étapes, 8084 |
| Payments | Java 17, Payara Micro, Jakarta EE, SQLite JDBC, RabbitMQ | `FROM \${PAYMENTS_UPSTREAM}`, artefact d'équipe `hassan514saissi/payments-service:1.0`, 8085 |
| Shipping | Node.js 22, Express, SQLite, JWT et RabbitMQ | `FROM \${SHIPPING_UPSTREAM}`, artefact d'équipe `mrmohamedassab/msoa-shipping-service:1.0`, 8086 |
| Gateway | Node.js 22, Express et http-proxy-middleware | `node:22-trixie-slim`, 8080 |
| Analytics | Java 17, Kafka clients et Jackson | Maven 3.9 et Temurin 17 JRE, aucun port exposé |
| Frontend | Node.js 22 pour Vite/React, NGINX au runtime | `node:22-trixie-slim` puis `nginx:1.28-alpine`, 80 |

Debian Trixie utilise glibc et répond à la contrainte ABI décrite dans H6. L'étape slim de production omet l'outillage natif. Le JRE suffit aux services Java. Payments et Shipping repartent de leurs images publiées pour conserver l'intégration RabbitMQ dont le code source complet ne figure pas dans `main`.

## 5. Fichiers applicatifs et contextes

Les contextes contiennent le code, les manifests et fichiers de verrouillage, le proto Inventory/Orders, et les SQL Catalog/Inventory. Les `.dockerignore` écartent dépendances installées localement, fichiers temporaires, journaux, `.env*`, caches et bases privées. Catalog conserve `src/test` pour Maven. `WORKDIR /app` stabilise les chemins de travail. Les images reprises conservent leur répertoire d'exécution d'origine. Les bases de test et de l'hôte ne sont pas copiées.

## 6. Installation et couches de cache

`COPY package.json package-lock.json ./` précède `RUN npm ci --omit=dev` dans les images Node serveur. Seule une modification de manifeste invalide normalement cette couche. Les changements de code invalident les instructions suivantes. Le frontend utilise `npm ci` avec les dépendances de développement puis `npm run build`. Maven récupère d'abord les dépendances à partir de `pom.xml`, puis compile et exécute les tests via `mvn -B package`. Il n'y a pas de lock npm pour Java. Les variantes d'Inventory et Auth récupérées n'embarquant pas leur lock, ceux-ci ont été générés à partir des manifests de leurs images.

## 7. Exécution

Le `CMD` Node lance directement son point d'entrée. Catalog amorce SQLite avant `java -jar`. Analytics lance sa classe Java avec les bibliothèques Maven. Payara et le bundle Shipping héritent du démarrage de leur image. Les services bindent les interfaces du conteneur. `EXPOSE` documente le port. `-p 127.0.0.1:18084:8084` rend Orders joignable via le port 18084 de l'hôte. Les hôtes dépendants et les secrets sont injectés au démarrage.

## 8. Optimisation

Les images Node à modules natifs utilisent `python3 make g++` dans l'étape des dépendances si aucune roue native compatible n'est disponible. L'étape d'exécution utilise le même système et la même version majeure de Node. Le module SQLite d'Orders a été chargé dans le conteneur avec un `SELECT 1`. Java retire Maven et les compilateurs de l'image finale. Le frontend copie uniquement `dist` dans NGINX. Le Gateway n'a aucun binaire natif à compiler. Les images héritées de Shipping et Payments n'ajoutent aucune couche de compilation.

## 9. Build et lancement indépendant

```powershell
docker build -t msoa-local/orders-service:1.0 .
docker run --rm -p 127.0.0.1:18084:8084 -e REGISTRY_ENABLED=false msoa-local/orders-service:1.0
Invoke-RestMethod http://127.0.0.1:18084/health
docker compose --env-file .env.labs-test -f compose.yaml -f compose.dev.yaml build orders-service
```

Chaque image a aussi été redémarrée seule dans le projet Compose local en utilisant les dépendances déjà disponibles (`up -d --no-deps --force-recreate --wait <service>`). Les neuf builds version `1.0` ont abouti dans l’environnement de validation historique. Cette publication livre uniquement le Dockerfile et les sources d’Orders, et utilise les références d’images d’équipe pour les autres services. Les 8 tests historiques d'Orders et les 11 tests gRPC récupérés passent. L'intégration avec Inventory et les autres services est tracée dans [Validation](VALIDATION.md).

## 10. Docker Hub et déploiement d'équipe

Namespaces vérifiés sur Docker Hub. Orders utilise `linnakh/orders-sevice:1.0-labs67`, dans le dépôt Docker Hub historique `orders-sevice`. Payments utilise `hassan514saissi/payments-service:1.0`. Auth, Catalog, Inventory, Shipping, Gateway, frontend et Analytics utilisent `mrmohamedassab`. `compose.yaml` ne déclare que des images. `compose.dev.yaml` permet de construire Orders localement.

La publication d'Orders utilise une référence distincte, conformément à l'autorisation. La variable `ORDERS_IMAGE` permet de sélectionner une image explicite. La séquence ci-dessous est la procédure historique de publication et de réception. Lors de l'audit, seuls des contrôles de lecture ont été exécutés.

```powershell
# Commandes de publication historiques : les deux étapes d’écriture sont commentées.
# docker login
$ImagePubliee = 'linnakh/orders-sevice:1.0-labs67'
# docker tag msoa-local/orders-service:1.0 $ImagePubliee
# docker push $ImagePubliee
# Chez le membre qui reçoit l'image
docker pull $ImagePubliee
docker compose --env-file .env.labs-test pull
docker compose --env-file .env.labs-test up -d --wait
```

Transmettre `compose.yaml` et l'exemple de configuration au membre de l'équipe. Les secrets sont générés chez le destinataire. Le tag autorisé `linnakh/orders-sevice:1.0-labs67` a été publié puis récupéré. Le tag historique `1.0` est conservé. Compose utilise le nouveau tag par défaut. Les manifestes des 12 images distinctes de Compose et Kubernetes répondent en lecture anonyme. Le lancement sur le poste du collègue reste à constater. [Audit Docker Hub](REGISTRE.md) · [Recette sans sources](GUIDE_EXECUTION.md#reproduction-par-un-autre-membre)

## 11. Réseau et publication des ports

Le réseau Compose résout chaque nom de service. `localhost` à l'intérieur d'un conteneur désigne ce conteneur. Orders vise `catalog-service:8082`, `inventory-service:50051` et `shipping-service:8086`. Le Gateway et l'interface web publient leurs ports sur le loopback uniquement. L'interface web nécessite un point d'entrée HTTP pour le navigateur. Les six services, Kafka et RabbitMQ utilisent le réseau interne. Le build du Gateway initialise les adresses DNS du déploiement et garde les API de découverte existantes.

## 12. Persistance

Un volume distinct par base SQLite conserve le fichier et les journaux auxiliaires. Kafka conserve ses partitions et offsets. RabbitMQ garde les files durables dans son volume. Catalog et Inventory initialisent une base vide avec leur SQL dans les images locales. Le script de test utilise une table dédiée et une valeur unique, avec recréation du seul conteneur Orders.

## 13. Validation et démarrage

```powershell
docker compose -p msoa-labs --env-file .env.labs-test config --quiet
docker compose -p msoa-labs --env-file .env.labs-test up -d --pull missing --wait
docker compose -p msoa-labs --env-file .env.labs-test ps
docker compose -p msoa-labs --env-file .env.labs-test logs --tail 30
docker volume ls --filter label=com.docker.compose.project=msoa-labs
pwsh -File scripts/Test-Parcours.ps1
pwsh -File scripts/Test-Persistance.ps1
```

Le premier démarrage a rencontré un `EACCES` sur le cookie RabbitMQ. Des droits explicites sur son répertoire et son cookie dans le seul volume du lab, un hostname stable et une sonde exécutée sous l'utilisateur RabbitMQ ont rétabli le broker. Le parcours sur les images publiées a atteint `SHIPPED`. L'annulation a révélé que l'ancienne image Orders ne propage pas l'en-tête Authorization vers Shipping. Le correctif le propage dans la consultation appelée par l'annulation. Avec le tag publié `1.0-labs67`, le test a livré une première commande à l'état `DELIVERED` et annulé une seconde commande, avec restitution de son unité de stock. Le parcours ne constitue pas un test exhaustif de chaque route et mode du contrat.

## Conclusion

Les images d'équipe démarrent ensemble et les builds locaux versionnés sont disponibles. L'image Orders corrigée est disponible depuis Docker Hub. Le scénario complet et la persistance ont été vérifiés dans le projet Compose de test. Les preuves et les limites de chaque essai figurent dans [Validation](VALIDATION.md).

[Ordre de démarrage Compose](https://docs.docker.com/compose/how-tos/startup-order) · [Options de docker compose up](https://docs.docker.com/reference/cli/docker/compose/up)

## Architecture sous Docker Compose

```mermaid
flowchart LR
    Host[Navigateur et PowerShell sur Windows]
    Host -->|5173 sur loopback| F
    Host -->|8080 sur loopback| G
    subgraph Bridge[Réseau bridge du projet Compose]
        F[Frontend NGINX]
        G[API Gateway]
        GR[Inscription Gateway] -->|registre HTTP| G
        G --> A[Auth]
        G --> C[Catalog]
        G --> I[Inventory]
        G --> O[Orders]
        G --> P[Payments]
        G --> S[Shipping]
        O -->|prix REST| C
        O -->|réserver ou libérer en gRPC| I
        O -->|contrôle de suivi REST| S
        P -->|statut REST| O
        P -->|création de livraison| R[RabbitMQ]
        R --> S
        S -->|statut REST| O
        A --> K[Kafka]
        C -->|ProductViewed| K
        K --> AN[Analytics]
    end
    A --- VA[(auth_data)]
    C --- VC[(catalog_data)]
    I --- VI[(inventory_data)]
    O --- VO[(orders_data)]
    P --- VP[(payments_data)]
    S --- VS[(shipping_data)]
    R --- VR[(rabbitmq_data)]
    K --- VK[(kafka_data)]
```

Le navigateur télécharge le frontend depuis 5173 et appelle le Gateway à 8080. Les requêtes frontend vers l'API partent du navigateur. Le registre stocke les destinations internes du Gateway et le composant d'inscription restaure les entrées manquantes. Les ports des services et des brokers ne sont pas publiés sur l'hôte. Les huit volumes ont été observés. Le marqueur de persistance a été vérifié sur Orders.

[Questions et sous-questions](MATRICE_CONFORMITE.md#lab-6--questions-1-à-13) · [Captures LAB 6](CAPTURES.md#02)
