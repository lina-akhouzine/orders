# Orders · Validation technique LAB 8 et LAB 9

2 janvier 2027 UTC · feature/lab8-saga-cqrs · base 3832f2519ed99c25c2ec8a11c3a784b841753000 et 25 fichiers de travail.

**Résultat local** — 125 contrôles rejoués avec succès. Les essais de reprise et de concurrence ci-dessous sont séparés de ce décompte. Q11 reste partielle. Q14 reste en attente de répartition.

## Environnement

Image locale msoa-local/orders-service:lab8-lab9-validation, digest de construction sha256:11fc7a5efd4c70311479179248a98b3e44f4856708869877a97d6f0ee03b8cda. Chargement vérifié des modules SQL, Saga, worker, Outbox, KafkaJS, JWT et serveur interne. CockroachDB reste externe. Les trois scripts scripts/lab8.sql, scripts/lab8-saga.sql et scripts/lab8-outbox.sql ont été appliqués dans cet ordre à la nouvelle base orders_final_0251. Les suites classiques utilisent orders_lab8_test. Avant et après, orders_db contient une commande de total 798 avec deux articles.

Contexte orders-kind-relay, namespace orders-lab8-final-validation. Adaptation temporaire de verify-p3.cjs, sans changement des déploiements historiques. Reprendre le Service ClusterIP, le lien CockroachDB, les sondes et le HPA de k8s/orders-service. Créer jwt-public-key et les Secrets mtls-orders-service, mtls-payments-service, mtls-shipping-service, mtls-catalog-service et mtls-rogue depuis les fichiers privés validés par team-fixtures.cjs. Configurer uniquement dans le déploiement de test :

~~~text
DB_ENGINE=cockroachdb
DATABASE_URL=postgresql://root@cockroachdb:26257/orders_final_0251?sslmode=disable
REGISTRY_ENABLED=false
CATALOG_MODE=stub
INVENTORY_MODE=stub
SHIPPING_MODE=stub
ORDERS_SAGA_ENABLED=true
ORDERS_KAFKA_ENABLED=true
KAFKA_BROKERS=kafka:9092
ORDERS_KAFKA_TOPIC=orders-final-0251
JWT_MAX_LIFETIME_SECONDS=172800
MTLS_ENABLED=true
MTLS_PORT=8444
PORT=8084
~~~

Le broker apache/kafka:3.9.0 est mono-nœud KRaft, stockage éphémère dans le pod kafka. Le topic et la base sont réservés à cette campagne. Utiliser des noms neufs pour reproduire la panne initiale. Les deux indicateurs applicatifs restent éteints par défaut hors validation.

## Suites réexécutées

| Suite | Réussites |
|---|---:|
| npm test, dont JWT et mTLS avec clés temporaires | 57/57 |
| node --test scripts/lab8.test.cjs | 8/8 |
| node --test scripts/saga.test.cjs | 14/14 |
| node --test scripts/outbox.test.cjs | 12/12 |
| node --test docs/lab9/check.test.cjs, deux contrôles P1 actifs et deux archives | 4/4 |
| verify-p2.cjs --compose-only avec la nouvelle image, options par défaut | 15/15 |
| Fonction check du même script, port-forward 18097 vers 8084 du nouveau Service | 15/15 |

Les JWT Authentication CUSTOMER, otherCustomer et ADMIN ont été vérifiés avant usage, expiration le 2 janvier à 22 h 12 UTC. Chaque série HTTP a vérifié santé 200, quatre refus 401, création 201, quatre refus 403 (lecture et annulation croisées, SHIPPED et PAID par CUSTOMER), trois lectures 200 et deux transitions ADMIN 200.

## Essais supplémentaires

- Trois pods orders-service-5b556786fc-g6v7c, -lst2q et -tx6d5. Trois POST simultanés adressés aux IP .15, .13 et .14 avec la même clé race0251. Deux 409 et un 201. Les trois rejeux ont renvoyé la même commande dba37b46-905e-4e5f-9d59-1bff7ce90bae. Annulation 200. Les stubs Inventory de chaque processus ont leur propre mémoire, sans preuve de stock partagé.
- Commande 8e3f7171-f0fd-4148-9752-dd6e65091fb8, total 8499. Client curl avec certificats de l’équipe. Sans certificat et avec faux Payments, aucune réponse HTTP, curl 56. Catalog, Shipping vers PAID, Payments vers SHIPPED, propriétaire vers PAID et autre CUSTOMER délégué ont reçu 403. Signature déléguée invalide 401. Les huit relectures confirment un état inchangé. Payments PAID puis Shipping SHIPPED et DELIVERED ont été persistés et relus.
- Dans g6v7c, processus de test utilisant les modules de l’image. Erreur SQL par division par zéro après insertion. Opération ff4b503a-d0e2-4588-9043-16cea80371bd, zéro commande et zéro événement. Réservation simulée 12 → 11 puis non-envoi simulé de restitution. RELEASE_PENDING persiste. Après rollout restart du seul déploiement de validation, reprise supervisée dans orders-service-7cbf9484c7-dlkhf. Stock simulé réinitialisé explicitement à 11, reprise true puis false, solde 12 puis 12. État RELEASED, compteur 3. Le journal SQL a réellement traversé le redémarrage.
- HPA 1 à 6, CPU cible 70 %. Trois pods à 12 %, SuccessfulRescale vers un pod. Alertes de métriques transitoires pendant le remplacement, puis mesure 38 % sur un pod. Pas de nouvelle montée en charge forcée.
- Six lignes ready avant démarrage du broker. Après redémarrage des workers et démarrage du broker, neuf lignes sent en incluant le parcours HTTP supplémentaire. Les deux premières créations en attente ont nécessité sept et huit tentatives. Neuf UUID concordants, clé égale à orderId pour chaque message. Aucun doublon observé. Livraison au moins une fois.

## Lecture Kafka de la partition 0

~~~text
Offset:0 8e3f7171-f0fd-4148-9752-dd6e65091fb8 OrderCreated v1 b0d6f206-782a-46ed-9b86-e6f68e44deba
Offset:1 8e3f7171-f0fd-4148-9752-dd6e65091fb8 OrderPaid v2 50576bec-c889-452d-9333-6e76636e41dc
Offset:2 8e3f7171-f0fd-4148-9752-dd6e65091fb8 OrderShipped v3 242d64fc-9fdb-45dc-a0d5-7fa17bab6383
Offset:3 8e3f7171-f0fd-4148-9752-dd6e65091fb8 OrderDelivered v4 d9509262-af50-41f7-9dff-2109a5944f64
Offset:4 c1496b4f-a9ef-4a82-92ef-4875e0752d73 OrderCreated v1 19af8f0d-abf4-4365-9dd8-20e3e5f1c02b
Offset:5 c1496b4f-a9ef-4a82-92ef-4875e0752d73 OrderPaid v2 46d24827-3fbd-4694-9381-9152164d6400
Offset:6 c1496b4f-a9ef-4a82-92ef-4875e0752d73 OrderShipped v3 f29a2f6e-8bf8-4901-87ab-8150c1627f6a
Offset:7 dba37b46-905e-4e5f-9d59-1bff7ce90bae OrderCreated v1 0b6c3931-7687-4b0c-8ea9-a1f2435b6692
Offset:8 dba37b46-905e-4e5f-9d59-1bff7ce90bae OrderCancelled v2 7136d89c-78f6-4024-a372-470db97bc59c
~~~

## Contrôles sans écriture

~~~powershell
kubectl --context orders-kind-relay -n orders-lab8-final-validation get pods,svc,hpa
kubectl --context orders-kind-relay -n orders-lab8-final-validation exec kafka -- /opt/kafka/bin/kafka-get-offsets.sh --bootstrap-server localhost:9092 --topic orders-final-0251
docker exec cockroachdb cockroach sql --insecure -d orders_final_0251 -e 'SELECT event_id,state,attempts FROM outbox_events'
~~~

## Audit et limites

Inspection du diff et des fichiers suivis et non ignorés. Aucun JWT complet ni clé privée détecté dans le projet ou les 11 couches. Les motifs URL remontent dans les exemples de dépendances et un binaire système. git diff --check sans erreur, avertissements de conversion CRLF. La recherche par motifs ne garantit pas une absence absolue de secrets.

Le README décrit encore la version publiée du LAB 9. Avant publication, y ajouter les options, migrations, consignes de reprise, dépendance au relais et procédure de validation reproductible. Les scripts historiques qui exigent docker-desktop ne ciblent pas directement le relais. Les adaptations de campagne étaient temporaires. Aucun déploiement historique remplacé.

Aucun parcours collectif complet avec Gateway, Inventory, Payments et Shipping. Confirmer idempotence distante, refus et abandon de paiement, remboursement, arrêt de préparation, déclenchement RabbitMQ unique, schéma Kafka, sécurité et déduplication. Le laboratoire laisse tourner les ressources isolées et conserve les Secrets de test. Planifier leur retrait avec autorisation. Aucune publication.
