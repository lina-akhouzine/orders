param([string]$BaseUrl = 'http://127.0.0.1:8080', [switch]$SkipCancellation, [switch]$CancellationOnly)
$ErrorActionPreference = 'Stop'
function Api([string]$Method, [string]$Path, $Body, [string]$Bearer) {
    $request = @{Method=$Method; Uri="$BaseUrl$Path"; TimeoutSec=35; SkipHttpErrorCheck=$true}
    if ($null -ne $Body) {
        $request.ContentType = 'application/json'
        $request.Body = ConvertTo-Json -InputObject $Body -Depth 7 -Compress
    }
    if ($Bearer) { $request.Headers = @{Authorization="Bearer $Bearer"} }
    $response = Invoke-WebRequest @request
    if ($response.StatusCode -notin 200, 201, 204) {
        throw "$Method $Path : HTTP $($response.StatusCode) $($response.Content)"
    }
    if ($response.Content) { $response.Content | ConvertFrom-Json }
}
function Check($condition, [string]$step) {
    if (-not $condition) { throw "Échec : $step" }
    Write-Output "OK $step"
}
$registry = Api GET '/registry/services'
$catalog = @(Api GET '/products')
Check ($registry.'orders-service' -and $registry.'inventory-service' -and $catalog.Count -gt 0) 'registre et catalogue'
$product = $catalog[0]
$stockPath = "/api/inventory/$($product.id)"
$initial = (Api GET $stockPath).stock
Check ($initial -ge 2) 'stock initial via le Gateway'
$id = [guid]::NewGuid().ToString('N')
$email = "lab-$id@example.test"
$password = "Lab-$([guid]::NewGuid().ToString('N'))"
$null = Api POST '/api/auth/register' @{name='Validation LAB';email=$email;password=$password}
$login = Api POST '/api/auth/login' @{email=$email;password=$password}
$me = Api GET '/api/auth/me' $null $login.token
Check ($login.token -and $login.user.id -and ($me.email -eq $email -or $me.user.email -eq $email)) 'inscription, connexion et identité JWT'
$body = @{userId=$login.user.id;customer=@{name='Validation LAB';address='1 rue du Test';city='Casablanca'};items=@(@{productId=$product.id;quantity=1})}
$order = Api POST '/api/orders' $body $login.token
Check ($order.status -eq 'PENDING_PAYMENT' -and [decimal]$order.total -eq [decimal]$product.price) 'création et total calculé par Orders'
Check ((Api GET $stockPath).stock -eq ($initial - 1)) 'réservation du stock dans Inventory'
$orderPath = "/api/orders/$($order.id)"
if ($CancellationOnly) {
    $cancelled = Api POST "$orderPath/cancel" @{} $login.token
    Check ($cancelled.status -eq 'CANCELLED' -and (Api GET $stockPath).stock -eq $initial) 'annulation seule et libération du stock'
    return
}
$payment = Api POST '/api/payments' @{orderId=$order.id;method='CARD'} $login.token
Check ($payment.status -eq 'SUCCESS' -and (Api GET $orderPath $null $login.token).status -eq 'PAID') 'paiement et statut PAID'
$shipment = $null
$headers = @{Authorization="Bearer $($login.token)"}
for ($attempt=0; $attempt -lt 25 -and -not $shipment; $attempt++) {
    $response = Invoke-WebRequest "$BaseUrl/api/shipments/order/$($order.id)" -Headers $headers -TimeoutSec 8 -SkipHttpErrorCheck
    if ($response.StatusCode -eq 200) { $shipment = $response.Content | ConvertFrom-Json }
    elseif ($response.StatusCode -ne 404) { throw "Attente Shipping : HTTP $($response.StatusCode)" }
    if (-not $shipment) { Start-Sleep -Seconds 1 }
}
Check ($shipment.status -eq 'PREPARING') 'expédition asynchrone observable'
$null = Api PATCH "/api/shipments/$($shipment.id)/status" @{status='SHIPPED'} $login.token
Check ((Api GET $orderPath $null $login.token).status -eq 'SHIPPED') 'expédition synchronisée vers Orders'
Check ((Api GET "/api/payments/order/$($order.id)" $null $login.token).status -eq 'SUCCESS') 'lecture du paiement par commande'
$orders = @(Api GET "/api/orders?userId=$($login.user.id)" $null $login.token)
Check ($order.id -in $orders.id) 'liste des commandes de ce compte'
$shipments = @(Api GET '/api/shipments' $null $login.token)
Check ($shipment.id -in $shipments.id) 'liste des expéditions de ce compte'
$null = Api PATCH "/api/shipments/$($shipment.id)/status" @{status='IN_TRANSIT'} $login.token
$null = Api PATCH "/api/shipments/$($shipment.id)/status" @{status='DELIVERED'} $login.token
Check ((Api GET $orderPath $null $login.token).status -eq 'DELIVERED') 'livraison synchronisée vers Orders'
if (-not $SkipCancellation) {
    $second = Api POST '/api/orders' $body $login.token
    $cancelled = Api POST "/api/orders/$($second.id)/cancel" @{} $login.token
    Check ($cancelled.status -eq 'CANCELLED' -and (Api GET $stockPath).stock -eq ($initial - 1)) 'annulation et libération du stock'
}
Write-Output "Commande de test $($order.id), référence $id"
