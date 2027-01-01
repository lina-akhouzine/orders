param(
    [string]$CollectiveRoot = (Split-Path -Parent $PSScriptRoot),
    [string]$Context = 'docker-desktop',
    [string]$Namespace = 'msoa-labs',
    [int]$LocalPort = 18090,
    [ValidateRange(120, 10000)][int]$Requests = 120,
    [switch]$StableOnly,
    [string]$OutputDirectory = (Join-Path $PSScriptRoot '../docs/preuves-nginx')
)

$ErrorActionPreference = 'Stop'
$root = $CollectiveRoot
function Invoke-Kube {
    & kubectl --context $Context -n $Namespace @args
    if ($LASTEXITCODE -ne 0) { throw "kubectl a échoué ($LASTEXITCODE)" }
}
function Get-CatalogPods {
    $items = (Invoke-Kube get pods -l 'app.kubernetes.io/name=catalog-service' -o json | ConvertFrom-Json).items
    @($items | Where-Object {
        -not $_.metadata.deletionTimestamp -and $_.status.podIP -and
        ($_.status.conditions | Where-Object { $_.type -eq 'Ready' -and $_.status -eq 'True' })
    } | Sort-Object { $_.metadata.name })
}
function Set-NginxConfig($configPath) {
    Invoke-Kube create configmap nginx-catalog "--from-file=nginx.conf=$configPath" --dry-run=client -o yaml |
        kubectl --context $Context -n $Namespace apply -f -
    if ($LASTEXITCODE -ne 0) { throw 'Échec de la ConfigMap NGINX' }
    Invoke-Kube apply -f (Join-Path $root 'k8s/nginx/deployment.yaml') -f (Join-Path $root 'k8s/nginx/service.yaml')
    Invoke-Kube rollout restart deployment/nginx-catalog
    Invoke-Kube rollout status deployment/nginx-catalog --timeout=180s
    Invoke-Kube exec deployment/nginx-catalog '--' nginx -t
}
function Measure-Upstream($phase) {
    $tag = "lab-$phase-$([guid]::NewGuid().ToString('N'))"
    $forward = Start-Process -FilePath (Get-Command kubectl).Source -WindowStyle Hidden -PassThru -ArgumentList @(
        '--context', $Context, '-n', $Namespace, 'port-forward', 'service/nginx-catalog', "${LocalPort}:8080"
    )
    try {
        $ready = $false
        for ($attempt = 0; $attempt -lt 30 -and -not $ready; $attempt++) {
            if ($forward.HasExited) { throw 'Le port-forward NGINX a quitté' }
            try {
                Invoke-WebRequest "http://127.0.0.1:$LocalPort/nginx-health" -TimeoutSec 2 -UseBasicParsing | Out-Null
                $ready = $true
            } catch { Start-Sleep -Milliseconds 300 }
        }
        if (-not $ready) { throw 'NGINX ne répond pas via port-forward' }
        for ($number = 1; $number -le $Requests; $number++) {
            # Un statut d'erreur reste observable dans les logs, notamment après la panne.
            curl.exe -sS -o NUL --max-time 8 "http://127.0.0.1:$LocalPort/products?lab=$tag&n=$number"
            if ($LASTEXITCODE -ne 0) { Write-Warning "Erreur de transport à la requête $number" }
        }
        $lines = @(Invoke-Kube logs deployment/nginx-catalog | Select-String -SimpleMatch "lab=$tag" | ForEach-Object Line | Where-Object { $_ -match '^\d{3} ' })
        $lines | Set-Content (Join-Path $OutputDirectory "$phase.log")
        if ($lines.Count -ne $Requests) { throw "Journaux incomplets pour $phase : $($lines.Count)/$Requests" }
        $lines
    } finally {
        if (-not $forward.HasExited) { Stop-Process -Id $forward.Id }
    }
}

[void](New-Item -ItemType Directory -Path $OutputDirectory -Force)
if ($StableOnly) {
    Set-NginxConfig (Join-Path $root 'k8s/nginx/nginx.conf')
    $stable = @(Measure-Upstream 'service-stable')
    $stable | Group-Object { ($_ -split ' ')[0..1] -join ' ' } | Format-Table Count, Name
    if (@($stable | Where-Object { $_ -notlike '200 *' }).Count) { throw 'Le Service stable a retourné des erreurs' }
    return
}
$before = @(Get-CatalogPods)
if ($before.Count -ne 3) { throw "Trois Pods Catalog prêts sont nécessaires. Observé : $($before.Count)." }
Invoke-Kube get deployment catalog-service | Set-Content (Join-Path $OutputDirectory 'deployment-avant.txt')
Invoke-Kube get pods -l 'app.kubernetes.io/name=catalog-service' -o wide | Set-Content (Join-Path $OutputDirectory 'pods-avant.txt')
$weighted = for ($i = 0; $i -lt 3; $i++) {
    $ip = [Net.IPAddress]::Parse($before[$i].status.podIP)
    $address = if ($ip.AddressFamily -eq 'InterNetworkV6') { "[$ip]:8082" } else { "${ip}:8082" }
    [pscustomobject]@{ Pod = $before[$i].metadata.name; Address = $address; Weight = $i + 1 }
}
$servers = ($weighted | ForEach-Object { "        server $($_.Address) weight=$($_.Weight) max_fails=1 fail_timeout=5s;" }) -join "`n"
$experimentPath = Join-Path $OutputDirectory 'nginx.conf'
(Get-Content (Join-Path $root 'k8s/nginx/weighted.conf.template') -Raw).Replace('@@POD_SERVERS@@', $servers) |
    Set-Content -Encoding ascii $experimentPath
Set-NginxConfig $experimentPath

$first = @(Measure-Upstream 'avant-panne')
$table = foreach ($backend in $weighted) {
    $success = @($first | Where-Object { $_ -like "200 $($backend.Address) 200 *" }).Count
    $actual = [Math]::Round(100 * $success / $Requests, 2)
    $expected = [Math]::Round(100 * $backend.Weight / 6, 2)
    [pscustomobject]@{ Pod = $backend.Pod; Address = $backend.Address; Poids = $backend.Weight
        Requetes200 = $success; ObservePct = $actual; TheoriePct = $expected; EcartPoints = [Math]::Round($actual - $expected, 2) }
}
$table | Export-Csv (Join-Path $OutputDirectory 'repartition.csv')
$table | Format-Table
if (($table | Measure-Object Requetes200 -Sum).Sum -ne $Requests) { throw 'Des requêtes initiales ont échoué' }

$victim = $weighted[2].Pod
Invoke-Kube delete pod $victim --wait=true --timeout=120s
$after = @()
for ($attempt = 0; $attempt -lt 90; $attempt++) {
    $after = @(Get-CatalogPods)
    if ($after.Count -eq 3 -and $victim -notin $after.metadata.name) { break }
    Start-Sleep -Seconds 2
}
if ($after.Count -ne 3 -or $victim -in $after.metadata.name) { throw 'Le Deployment affiche moins de trois Pods prêts' }
Invoke-Kube get pods -l 'app.kubernetes.io/name=catalog-service' -o wide | Set-Content (Join-Path $OutputDirectory 'pods-apres.txt')
Invoke-Kube get deployment catalog-service | Set-Content (Join-Path $OutputDirectory 'deployment-apres.txt')
$stale = @(Measure-Upstream 'apres-panne')
$stale | Group-Object { ($_ -split ' ')[0..1] -join ' ' } | Format-Table Count, Name

Set-NginxConfig (Join-Path $root 'k8s/nginx/nginx.conf')
$stable = @(Measure-Upstream 'service-stable')
$stable | Group-Object { ($_ -split ' ')[0..1] -join ' ' } | Format-Table Count, Name
if (@($stable | Where-Object { $_ -notlike '200 *' }).Count) { throw 'Le Service stable a retourné des erreurs' }
