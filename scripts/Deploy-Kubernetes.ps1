# Orders only. The team provisions the namespace, public key and Secret.
param([string]$Context = 'docker-desktop', [switch]$Apply)
$ErrorActionPreference = 'Stop'
$dir = Join-Path $PSScriptRoot '../k8s'
function Invoke-OrdersKube {
    & kubectl --context $Context @args
    if ($LASTEXITCODE) { throw 'Orders deployment check failed' }
}
Invoke-OrdersKube -n msoa-labs get configmap/jwt-public-key secret/mtls-orders-service -o name
Invoke-OrdersKube apply --dry-run=server -k $dir
if ($Apply) {
    Invoke-OrdersKube apply -k $dir
    Invoke-OrdersKube -n msoa-labs rollout status deployment/orders-service --timeout=180s
}
