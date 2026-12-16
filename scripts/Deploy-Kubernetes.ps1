param([string]$Context = 'docker-desktop', [string]$EnvFile = '.env.labs-test')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$config = @{}
Get-Content -LiteralPath $EnvFile | ForEach-Object {
    if ($_ -match '^([A-Z0-9_]+)=(.*)$') { $config[$matches[1]] = $matches[2] }
}
if (-not $config.LAB_JWT_SECRET -or $config.LAB_RABBITMQ_PASSWORD -notmatch '^[A-Za-z0-9]+$') {
    throw "Renseigner LAB_JWT_SECRET et LAB_RABBITMQ_PASSWORD dans $EnvFile"
}
if ($config.LAB_RABBITMQ_USER -and $config.LAB_RABBITMQ_USER -ne 'msoa') {
    throw "Les manifests utilisent le compte msoa. Aligner les deux noms avant application."
}
kubectl --context $Context get nodes
if ($LASTEXITCODE) { throw "Contexte indisponible : $Context" }
kubectl --context $Context apply -f (Join-Path $root 'k8s/namespace.yaml')
if ($LASTEXITCODE) { throw 'Impossible de créer le namespace' }
function ConvertTo-SecretValue([string]$Value) {
    [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Value))
}
$secret = @{
    apiVersion = 'v1'
    kind = 'Secret'
    metadata = @{ name = 'msoa-runtime'; namespace = 'msoa-labs' }
    data = @{
        jwt = ConvertTo-SecretValue $config.LAB_JWT_SECRET
        'rabbitmq-password' = ConvertTo-SecretValue $config.LAB_RABBITMQ_PASSWORD
        'rabbitmq-url' = ConvertTo-SecretValue "amqp://msoa:$($config.LAB_RABBITMQ_PASSWORD)@rabbitmq:5672"
    }
}
# Le Secret passe par stdin, sans valeur dans les arguments du processus.
$secret | ConvertTo-Json -Depth 5 -Compress | kubectl --context $Context apply --server-side -f -
if ($LASTEXITCODE) { throw 'Impossible de configurer le Secret' }
kubectl --context $Context apply --dry-run=server -k (Join-Path $root 'k8s')
if ($LASTEXITCODE) { throw 'Manifest invalide' }
kubectl --context $Context apply -k (Join-Path $root 'k8s')
if ($LASTEXITCODE) { throw 'Échec du déploiement' }
kubectl --context $Context -n msoa-labs get deployments,services,pvc
