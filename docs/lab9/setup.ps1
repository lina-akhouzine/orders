$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
Set-Location (Join-Path $PSScriptRoot ../..)
if ((kubectl config current-context) -ne 'docker-desktop') { throw 'Docker Desktop only' }
kubectl create namespace orders-lab9 --dry-run=client -o yaml | kubectl apply -f -
$keyHash = & "$PSScriptRoot/public-key.ps1" orders-lab9
kubectl -n orders-lab9 apply -f k8s/orders-service/database.yaml
kubectl create --dry-run=client -f k8s/orders-service/service.yaml -o json | node docs/lab9/public-only.cjs | kubectl -n orders-lab9 apply -f -
kubectl set env --local -f k8s/orders-service/deployment.yaml REGISTRY_ENABLED=false "JWT_KEY_VERSION=$keyHash" -o json | node docs/lab9/public-only.cjs | kubectl -n orders-lab9 apply -f -
kubectl -n orders-lab9 rollout status deploy/orders-service --timeout=150s
kubectl -n orders-lab9 apply -f k8s/orders-service/hpa.yaml
if (!(kubectl -n orders-lab9 get pod lab9-client --ignore-not-found -o name)) {
  kubectl -n orders-lab9 run lab9-client --image=msoa-local/orders-service:lab9-team --image-pull-policy=IfNotPresent --restart=Never --command -- node -e 'setTimeout(()=>{},3600000)'
}
kubectl -n orders-lab9 wait --for=condition=Ready pod/lab9-client --timeout=90s
