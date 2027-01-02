# Questions 12 et 13 — Validation du 2 janvier 2027 UTC

Migration additive appliquée dans orders_db et orders_lab8_test. Après contrôle, orders_db contient toujours une commande de total 798 et deux articles, zéro événement historique. Aucun transfert SQLite. Les tests écrivent dans orders_lab8_test.

| Suite | Résultat |
|---|---|
| npm test | 57/57 |
| npm run test:lab8 | 8/8 |
| node --test scripts/saga.test.cjs | 14/14 |
| Archives HPA drain70 et flash540 | 2/2 |
| node --test scripts/outbox.test.cjs | 12/12 |
| verify-p2.cjs --compose-only avec JWT Authentication | 15/15 |
| HPA et lecture sur pods actifs | 2 bloqués |
| HTTP Kubernetes | 15 bloqués |

Total 108 réussites, 17 contrôles bloqués. Kubernetes Docker Desktop reste en démarrage et /readyz renvoie EOF. Aucun reset. Les six messages ci-dessous sont comptés séparément.

## Kafka réel

Broker msoa-labs-kafka-1, réseau msoa-labs_default. [Messages lus et clés](preuves/kafka-q13.txt) du topic orders-events-lab8-de085383-8c31-41e4-a8f2-ac5895ca6c02. Offsets 0–3 pour création, paiement, expédition et livraison. Offsets 4–5 pour création puis annulation. Six UUID distincts. Worker appelé explicitement par commande avec KafkaJS et Saga active. Catalog, Inventory et Shipping sont simulés. Les autres applications n’ont pas participé.

~~~powershell
docker build -t msoa-local/orders-service:lab8-outbox .
Get-Content -Raw scripts/outbox-real.cjs | docker run --rm -i --network msoa-labs_default msoa-local/orders-service:lab8-outbox node -
# Remplacer TOPIC_TEST par le nom unique affiché par le script
docker exec msoa-labs-kafka-1 /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic TOPIC_TEST --from-beginning --max-messages 6 --timeout-ms 10000 --property print.key=true --property print.offset=true
~~~

## Portée des tests automatisés

Les tests Outbox emploient CockroachDB réel. Les deux modes Saga couvrent le cycle complet, la retenue d’annulation et l’échec de restitution. Les autres essais couvrent rollback après insertion, envoi simulé en échec après commit puis nouveau worker et identifiant stable, concurrence, bail expiré, réapplication SQL et requêtes JWT/mTLS locales avec certificats temporaires. Les refus ne créent aucun événement. Le test de panne injecte une erreur de transport sans arrêter le broker partagé. Les workers concurrents sont des instances logiques dans un processus. Le redémarrage physique de pods et la boucle de publication en déploiement collectif restent à vérifier.

Pour les contrôles HTTP, utiliser les variables privées ORDERS_PUBLIC_KEY_FILE et ORDERS_TOKEN_FILE de [la démonstration LAB 9](../lab9/TEAM.md), ORDERS_IMAGE=msoa-local/orders-service:lab8-outbox et la base orders_lab8_test. Exécuter node docs/lab9/verify-p2.cjs --compose-only. Ces 15 contrôles vérifient le mode par défaut. La question 11 reste partielle et la question 14 hors périmètre.
