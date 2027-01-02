# LAB 8 · Question 12 — CQRS et tableau de bord

## 12.a — Pourquoi éviter les lectures interbases ?

Orders possède ses tables de commandes. Un tableau de bord qui joint directement ces tables aux bases Payments et Shipping dépend de leurs schémas, de leurs droits et de leur disponibilité simultanée. Une migration interne peut casser le rapport. Des lectures prises à des instants différents peuvent compter une commande annulée comme encaissée. Les agrégations lourdes concurrencent les écritures métier et exposent inutilement les coordonnées de livraison.

## 12.b — Séparer commandes et consultations

Chaque service valide ses décisions dans sa propre base. Orders enregistre un événement dans la même transaction que la modification métier. Un worker le publie après validation. Une projection collective pourra maintenir une vue adaptée aux lectures. Le tableau de bord acceptera un retard mesurable et devra afficher sa fraîcheur. La décision d’expédier ou de rembourser doit toujours consulter la source métier compétente.

~~~mermaid
flowchart LR
  A[API publique JWT] --> O[Orders]
  B[Payments et Shipping mTLS] --> O
  O --> D[(CockroachDB commandes et Outbox)]
  D --> W[Worker Orders]
  W --> K[Kafka]
  P[Autres producteurs] -.-> K
  K -.-> R[Projection collective proposée]
  R -.-> T[Dashboard proposé]
~~~

Les pointillés désignent le périmètre collectif. Aucune projection ni API de dashboard n’est implémentée ici.

## 12.c — Informations utiles et source de référence

| Source | Indicateurs proposés |
|---|---|
| Orders | Nombre de commandes par statut et période, panier moyen, volumes par produit, taux d’annulation |
| Payments | Montants capturés et remboursés, revenu net, taux de refus |
| Shipping | Délais entre prise en charge, départ et livraison |
| Inventory | Disponibilité et ruptures |
| Catalog | Libellés, catégories et consultations |
| Authentication | Inscriptions et activité agrégée |

Compter une commande une seule fois dans la distribution courante, selon sa dernière version. Les montants Orders représentent la valeur commandée. Le revenu net relève de Payments. Définir avec l’équipe devise, fuseau, période, dénominateur du taux d’annulation et stratégie de reprise de l’historique. Les événements ne contiennent ni identité client ni adresse.

[Question 13](PROBLEM3_KAFKA_IMPLEMENTATION.md)
