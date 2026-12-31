$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
Set-Location (Join-Path $PSScriptRoot ../..)
if ((kubectl config current-context) -ne 'docker-desktop') { throw 'Docker Desktop only' }
$ns='orders-lab9-p2'
kubectl create namespace $ns --dry-run=client -o yaml | kubectl apply -f -
$keyHash = & "$PSScriptRoot/public-key.ps1" $ns
kubectl -n $ns apply -f k8s/orders-service/database.yaml
kubectl create --dry-run=client -f k8s/orders-service/service.yaml -o json | node docs/lab9/public-only.cjs | kubectl -n $ns apply -f -
$db='DATABASE_URL=postgresql://root@cockroachdb:26257/orders_lab8_test?sslmode=disable'
kubectl set env --local -f k8s/orders-service/deployment.yaml REGISTRY_ENABLED=false "JWT_KEY_VERSION=$keyHash" CATALOG_MODE=stub INVENTORY_MODE=stub SHIPPING_MODE=stub $db -o json | node docs/lab9/public-only.cjs | kubectl -n $ns apply -f -
kubectl -n $ns rollout status deploy/orders-service --timeout=150s
