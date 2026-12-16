# Contrôle du registre et des références déployées

**Vérification du 16 décembre 2026, vers 23:21 UTC.** La liste vient de `docker compose --env-file .env.labs-test config --images` et des images de conteneurs et d'initContainers des manifests. Elle a été comparée aux Deployments actifs. Compose référence 11 images distinctes pour 12 services. Le cluster utilise les mêmes références applicatives et ajoute NGINX.

L'API Docker Hub a répondu **HTTP 200 pour les 12 manifestes**, via un jeton de lecture obtenu anonymement, sans compte Docker Hub ni identifiant d'équipe. Le digest est celui du manifeste ou de l'index retourné par le registre, pas un ID d'image locale. Ce contrôle valide l'accès de lecture au registre et la résolution du tag. Il ne simule pas le débit, les quotas, le téléchargement de toutes les couches ou le démarrage sur un second ordinateur.

| Référence exacte | C Compose / K Kubernetes | Linux annoncé | HTTP | Digest SHA-256 |
|---|---|---|---:|---|
| `apache/kafka:3.9.0` | C + K | amd64, arm64 | 200 | `fbc7d7c428e3755cf36518d4976596002477e4c052d1f80b5b9eafd06d0fff2f` |
| `hassan514saissi/payments-service:1.0` | C + K | amd64 | 200 | `41da20db552e2c85e5bf3e0ed8255e3634cf4033e7bd50f646b8adf670cf3e35` |
| `linnakh/orders-sevice:1.0-labs67` | C + K, initContainer compris | amd64 | 200 | `d57030dac522dcd8b3352ff165d5fac35aae3cea9bf3fed4df875d14f6e692a6` |
| `mrmohamedassab/msoa-analytics:1.0` | C + K | amd64 | 200 | `20664a72d2e0d6176bbdc977997e25376e7c2d27905303064e31e13dd7eb6142` |
| `mrmohamedassab/msoa-api-gateway:1.0` | C + K et inscription Compose | amd64 | 200 | `23949fb88eec75add8d9e37ef2d82ea76c2d23d096589e1be2113f2d7ba3b29b` |
| `mrmohamedassab/msoa-auth-service:1.0` | C + K | amd64 | 200 | `c74a88ec96a2bbea1cd953005f7a3f5fdd03d6b9b1231839a90265f0bc20043f` |
| `mrmohamedassab/msoa-catalog-service:1.0` | C + K | amd64 | 200 | `7867bd1329210476235ce8ad681eb5d58399d860915323e5ff9bbb109d231da2` |
| `mrmohamedassab/msoa-frontend:1.0` | C + K | amd64 | 200 | `f8cceddf77d456f182096c532310b3a5dd8fcfac4bddd2aacfb01b07feb25110` |
| `mrmohamedassab/msoa-inventory-service:1.0` | C + K, initContainer compris | amd64 | 200 | `14009b6194f1079b5e0ea0cb83dc8d0b45089eb06b1ec676b9825ce2186b613c` |
| `mrmohamedassab/msoa-shipping-service:1.0` | C + K | amd64 | 200 | `80bea22d49604cdb77c93dc5bdbba185f94d711c88ac1ae042cf3a1ef48589f1` |
| `nginx:1.28-alpine` | K, expérience NGINX | amd64, arm64 et autres | 200 | `a8b39bd9cf0f83869a2162827a0caf6137ddf759d50a171451b335cecc87d236` |
| `rabbitmq:3-management` | C + K | amd64, arm64 et autres | 200 | `e582c0bc7766f3342496d8485efb5a1df782b5ce3886ad017e2eaae442311f69` |

Les neuf images applicatives annoncent `linux/amd64`. Un poste ARM doit disposer du support d'émulation x86-64 pour tenter d'exécuter ces tags, ou utiliser un moteur Docker Linux amd64 accessible. Le démarrage ARM sous émulation n'a pas été vérifié. Les tags sont mutables, en particulier `rabbitmq:3-management`; comparer les digests lors du prochain devoir si une reproduction bit à bit est exigée.

Le tag Orders autorisé reste `linnakh/orders-sevice:1.0-labs67` dans Compose et dans le Deployment Kubernetes, y compris son initContainer. L'ancien tag `1.0` a aussi été contrôlé précédemment. Son digest reste `sha256:adaccd734138b8df76278962b7a5a8677229ed72ecda4832f457706973915686`. Aucun nouveau tag n'a été publié pour cet audit.

## Vérification et recette sur un deuxième poste

```powershell
docker compose --env-file .env.labs-test config --images
docker buildx imagetools inspect linnakh/orders-sevice:1.0-labs67
docker compose -p msoa-collegue --env-file .env.labs-test pull
```

La [procédure sans sources](GUIDE_EXECUTION.md#reproduction-par-un-autre-membre) détaille le dossier minimal, la génération locale des secrets et les contrôles HTTP après démarrage. Pendant l'audit, le Compose a passé `config --quiet` dans un dossier séparé ne contenant que `compose.yaml`, `.env.compose.example` et un fichier d'environnement généré. Aucune directive `build` ou montage bind n'était résolue. La capture du pull et le lancement sur le poste du collègue restent à réaliser.
