# LAB 8 · Question 13 — Publication des modifications Orders

## Contrat proposé

Le broker historique expose users et catalog-events. Aucun message exploitable n’a été obtenu lors du sondage de leur format. Le topic orders-events et le schéma ci-dessous restent à valider avec l’équipe. La clé Kafka est orderId. Exemple issu de la [lecture du broker](preuves/kafka-q13.txt).

~~~json
{"eventId":"8802dc16-fee2-437b-9b34-3ded575a7bf0","eventType":"OrderCreated","schemaVersion":1,"orderId":"3f1c53f3-ab38-4e7a-bab1-677d09f9936f","version":1,"occurredAt":"2027-01-02T02:26:44.198Z","data":{"status":"PENDING_PAYMENT","total":12,"items":[{"productId":1,"quantity":1,"price":12}]}}
~~~

| Écriture SQL validée | Type |
|---|---|
| Création orders et order_items | OrderCreated |
| PAID | OrderPaid |
| SHIPPED | OrderShipped |
| DELIVERED | OrderDelivered |
| CANCELLED avec restitution confirmée | OrderCancelled |

Les routes JWT et mTLS partagent le repository. Les lectures, refus et rollbacks ne produisent rien. Les lignes sont incluses dans le cliché de commande. Aucune suppression physique métier. Aucun nom, adresse, JWT ni référence utilisateur. occurredAt indique l’instant de construction de l’événement en UTC, avant le commit.

## Flux et reprises

~~~mermaid
flowchart LR
  A[Écriture métier] --> T[Transaction CockroachDB]
  T --> D[(Commande et événement)]
  D --> H[held si annulation]
  H -->|restitution confirmée| R[ready]
  H -->|statut restauré| V[void]
  D -->|autres transitions| R
  R --> L[Bail SQL]
  L --> K[Envoi Kafka hors transaction]
  K -->|accusé| S[sent]
  K -->|échec| R
~~~

Appliquer scripts/lab8-outbox.sql à la base cible. Le repository ajoute l’événement dans la transaction métier, y compris en présence des callbacks Saga. Le prochain numéro est calculé par commande avec unicité SQL. Les retries 40001 restent locaux. La restauration après échec de restitution invalide l’annulation dans la même transaction. Avec Saga, RELEASED et la levée de retenue sont atomiques. Sans Saga, une panne après restitution avant confirmation SQL peut laisser un événement held. Rapprocher alors les effets Inventory avant de le débloquer. Aucune restitution aveugle.

Le worker réclame la première version disponible par commande par écriture conditionnelle avec bail de 60 secondes. Il attend la fin des versions antérieures held ou ready. Il envoie avec acks=-1 puis confirme uniquement avec son jeton de bail. En cas d’échec, la prochaine tentative est enregistrée avec délai exponentiel de 1 à 300 secondes. Une panne du worker rend la ligne récupérable après expiration du bail.

Livraison au moins une fois. Un accusé perdu ou un bail expiré peut produire un doublon tardif. Le futur consommateur devra dédupliquer eventId et appliquer uniquement une version supérieure à la dernière version de cette commande, atomiquement avec sa projection. Les versions void peuvent laisser des trous. Conserver un partitionnement stable. Le producteur ne garantit pas une livraison physique exactement une fois.

## Exploitation

- ORDERS_KAFKA_ENABLED=true active capture et worker sur CockroachDB. Désactivé par défaut.
- KAFKA_BROKERS contient les adresses séparées par des virgules, par exemple kafka:9092 sur le réseau de laboratoire.
- ORDERS_KAFKA_TOPIC vaut orders-events par défaut. ORDERS_SAGA_ENABLED reste indépendant et désactivé par défaut.
- Configurer uniformément tous les pods avant de reprendre les écritures. Aucun rattrapage automatique des périodes désactivées. Ne pas changer de topic avec des lignes en attente. Ne jamais connecter la base de tests au topic collectif.
- Le transport Kafka testé est celui du réseau Docker local. Valider les ACL, la sécurité du transport, le schéma, la rétention et le partitionnement avant activation collective. Prévoir supervision des lignes anciennes, purge des événements acquittés et reprise des commandes antérieures.

[Résultats](PROBLEM3_VALIDATION.md)
