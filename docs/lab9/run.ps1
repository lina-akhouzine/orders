param([ValidateSet("normal","flash")]$Scenario="normal",
      [ValidateRange(1,3000)][int]$Rate=$(if ($Scenario -eq "flash") {540} else {60}),
      [string]$Run="$Scenario-$(Get-Date -Format yyyyMMddHHmmss)")
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
if ((kubectl config current-context) -ne 'docker-desktop' -or $Run -notmatch '^[a-z0-9-]+$') { throw 'Check context or run name' }
Set-Location (Join-Path $PSScriptRoot ../..)
$ns='orders-lab9'
$dir="docs/lab9/evidence/$Run"
if (Test-Path $dir) {throw 'Use a new Run name to retain the previous measurements'}
New-Item -ItemType Directory -Force $dir | Out-Null
kubectl top nodes > "$dir/before.txt"
kubectl -n $ns wait --for=condition=Ready pod/lab9-client --timeout=30s
kubectl -n $ns delete hpa orders-hpa --ignore-not-found
kubectl -n $ns scale deploy/orders-service --replicas=3
kubectl -n $ns rollout status deploy/orders-service --timeout=120s
kubectl -n $ns get deploy,pods -o wide >> "$dir/before.txt"
kubectl -n $ns top pods >> "$dir/before.txt"
$load=Start-Job -ArgumentList (Resolve-Path docs/lab9/load.cjs).Path,$Rate,(Resolve-Path $dir).Path -ScriptBlock {
  param($script,$r,$out)
  Get-Content -Raw $script | kubectl -n orders-lab9 exec -i lab9-client -- node - $r 140 > "$out/load.txt"
  if ($LASTEXITCODE) {throw 'Load failed'}
}
Start-Sleep 40
kubectl -n $ns top pods >> "$dir/before.txt"
kubectl -n $ns apply -f k8s/orders-service/hpa.yaml
$watch=foreach ($kind in 'pods','hpa') {
  Start-Job -ArgumentList $kind,(Resolve-Path $dir).Path -ScriptBlock {
    param($kind,$out)
    kubectl -n orders-lab9 get $kind -w --request-timeout=94s 2>$null | ForEach-Object { "$(Get-Date -Format o) $_".TrimEnd() } > "$out/$kind.txt"
  }
}
for ($i=0;$i -lt 9;$i++) {
  Start-Sleep 8
  Get-Date -Format o >> "$dir/samples.txt"
  (kubectl -n $ns get hpa orders-hpa -o jsonpath='{.status.currentMetrics[0].resource.current}') | Out-File -Append "$dir/samples.txt"
  kubectl -n $ns get hpa,deploy >> "$dir/samples.txt"
  kubectl -n $ns top pods >> "$dir/samples.txt"
}
kubectl -n $ns describe hpa orders-hpa > "$dir/describe.txt"
$load,$watch[0],$watch[1] | Receive-Job -Wait -AutoRemoveJob
kubectl -n $ns get events --sort-by=.metadata.creationTimestamp > "$dir/events.txt"
kubectl -n $ns get hpa,deploy,pods > "$dir/after.txt"
kubectl -n $ns top pods >> "$dir/after.txt"
Get-Content "$dir/hpa.txt","$dir/after.txt"
Get-Content "$dir/load.txt" -Tail 1
