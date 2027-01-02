# Question 11 — Validation individuelle du 2 janvier 2027 UTC

Base de référence 3832f25. Fonctionnalité désactivée par défaut. La validation porte sur les composants Orders, avec une vraie base CockroachDB et des partenaires simulés.

| Commande ou contrôle | Résultat |
|---|---|
| npm test | 57 réussites, dont JWT et mTLS locaux |
| npm run test:lab8 | 8 réussites, dont lecture de la commande migrée |
| node --test scripts/saga.test.cjs | 14 réussites après correction du suivi de l’UUID initial dans le test de rejeu |
| node --test --test-name-pattern='drain70\|flash540' docs/lab9/check.test.cjs | 2 archives de charge validées |
| HPA actif et lecture par tous les pods | 2 bloqués, non comptés comme réussis |

81 réussites, aucun échec sur les contrôles exécutables. Docker Desktop fonctionne, contexte docker-desktop, cluster kind à un nœud en démarrage, waiting for node to be ready. La sonde kubectl get --raw=/readyz renvoie EOF. Aucun reset. Rejouer avec un ADMIN valide via ORDERS_TOKEN_FILE et node --test docs/lab9/check.test.cjs quand le cluster répond. Les deux archives sont incluses dans cette commande. Les anciennes vérifications HTTP collectives ne sont pas rejouées.

## Scénarios Saga

1. Création nominale et progression atomique.
2. Refus de stock sans restitution.
3. Erreur SQL injectée après insertion, rollback réel et compensation.
4. Perte de réponse de restitution sans rejeu.
5. Reprise après non-envoi certain simulé.
6. Nouveau coordinateur avec le même stockage, sans redémarrage physique du pod.
7. Même clé et contenu différent.
8. Réservation incertaine et blocage de la répétition.
9. Deux workers en concurrence pour une restitution.
10. Deux coordinateurs concurrents, une réservation.
11. Annulation et seconde demande.
12. Réapplication de la migration avec une commande existante.
13. Perte simulée de l’accusé SQL après succès.
14. Confirmation externe simulée sans seconde restitution.

Les tests utilisent orders_lab8_test, des clients Catalog, Inventory et Shipping simulés et des instances logiques dans un processus. Aucune preuve de concurrence entre pods réels. La migration additive a également été appliquée sur orders_db. Après contrôle, une commande de total 798, deux lignes et zéro Saga dans cette base. Aucun transfert SQLite.

Compose et Kustomize ont été rendus sans déploiement. Les ports 8084 et 8444, la valeur 172800 et le HPA 1–6 à 70 % restent configurés. La validation de bout en bout exige les accords décrits dans [l’implémentation](PROBLEM2_IMPLEMENTATION.md), une reprise après arrêt réel et des tests avec les applications partenaires.
