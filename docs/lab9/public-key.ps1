param([ValidateSet('orders-lab9','orders-lab9-p2')][string]$Namespace)
$path = $env:ORDERS_PUBLIC_KEY_FILE ?? 'jwt-public.pem'
# Validate the entire input before copying a public key into Kubernetes.
$key = Get-Content -Raw -LiteralPath $path
if ($key -cnotmatch '\A-----BEGIN (RSA )?PUBLIC KEY-----[a-zA-Z0-9+/=\s]+-----END (RSA )?PUBLIC KEY-----\s*\z') {
    throw 'Expected one public PEM only'
}
node -e 'require("./src/jwtAuth").createJwtAuth({publicKey:require("fs").readFileSync(process.argv[1],"utf8")})' $path
kubectl -n $Namespace create configmap jwt-public-key "--from-file=jwt-public.pem=$path" --dry-run=client -o yaml | kubectl apply -f - | Out-Host
(Get-FileHash -LiteralPath $path).Hash
