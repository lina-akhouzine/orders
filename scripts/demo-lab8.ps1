$ErrorActionPreference = 'Stop'
function Invoke-OrdersDemo {
    # The current Compose image requires a signed customer identity.
    $fixtures = Get-Content -Raw (Join-Path $PSScriptRoot ../test-tokens.json) | ConvertFrom-Json
    $jwt = if ($fixtures.validCustomer) { $fixtures.validCustomer } else { $fixtures.customer }
    if (!$jwt) { throw 'Missing customer token' }
    $headers = @{Authorization = "Bearer $jwt"}
    $body = @{
        userId = "lab8-$([guid]::NewGuid())"
        customer = @{ name = 'Test'; address = 'Test'; city = 'Test' }
        items = @(@{ productId = 2; quantity = 1 })
    } | ConvertTo-Json -Depth 4
    $a = 'http://127.0.0.1:18084/api/orders'
    $b = 'http://127.0.0.1:18085/api/orders'
    $json = 'application/json'
    $created = Invoke-RestMethod -Headers $headers $a -Method Post -ContentType $json -Body $body
    $id = $created.id
    $read = Invoke-RestMethod -Headers $headers "$b/$id"
    if (!$id -or $read.id -ne $id -or $read.status -ne 'PENDING_PAYMENT' -or $read.total -ne 4299) { throw 'GET B' }
    "POST A $a -> $id | GET B $b -> $($read.id) $($read.status) $($read.total)"
    $admin = if ($fixtures.validAdmin) { $fixtures.validAdmin } else { $fixtures.admin }
    if (!$admin) { throw 'ADMIN required' }
    $paid = Invoke-RestMethod -Headers @{Authorization="Bearer $admin"} "$b/$id/status" -Method Patch -ContentType $json -Body '{"status":"PAID"}'
    $read = Invoke-RestMethod -Headers $headers "$a/$id"
    if ($paid.status -ne 'PAID' -or $read.status -ne 'PAID') { throw 'PATCH B' }
    "PATCH B -> $($paid.status) | GET A -> $($read.id) $($read.status)"
}
Invoke-OrdersDemo
$pods = (kubectl -n orders-lab8 get pods -l app.kubernetes.io/name=orders-service -o json | ConvertFrom-Json).items
if ($pods.Count -ne 2) { throw 'Expected two pods' }
$js = @"
(async () => {
  const a = "http://127.0.0.1:8084/api/orders";
  const b = "http://" + process.argv[2] + ":8084/api/orders";
  const send = async (url, method, body) => {
    const r = await fetch(url, {method, headers: {"Content-Type":"application/json"}, body:JSON.stringify(body)});
    if (!r.ok) throw Error(String(r.status));
    return r.json();
  };
  const {id} = await send(a, "POST", {userId:crypto.randomUUID(),customer:{name:"Test",address:"Test",city:"Test"},items:[{productId:2,quantity:1}]});
  const read = await send(b+"/"+id);
  if (read.id !== id || read.status !== "PENDING_PAYMENT") throw Error("GET B");
  console.log("POST A", id, "GET B", read.id, read.status);
  await send(b+"/"+id+"/status", "PATCH", {status:"PAID"});
  const check = await send(a+"/"+id);
  if (check.status !== "PAID") throw Error("GET A");
  console.log("PATCH B PAID | GET A", check.id, check.status);
})();
"@
"Pods A $($pods[0].metadata.name) B $($pods[1].metadata.name)"
$js | kubectl -n orders-lab8 exec -i $pods[0].metadata.name -- node - $pods[1].status.podIP
if ($LASTEXITCODE) { throw 'Kubernetes demo failed' }
