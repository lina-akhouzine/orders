param([string]$Project = 'msoa-labs', [string]$EnvFile = '.env.labs-test', [switch]$LocalImages, [string]$ComposeRoot = '.')
$ErrorActionPreference = 'Stop'
$compose = @('compose','-p',$Project,'--env-file',$EnvFile,'-f',(Join-Path $ComposeRoot 'compose.yaml'))
if ($LocalImages) { $compose += @('-f',(Join-Path $ComposeRoot 'compose.dev.yaml')) }
function Invoke-Compose {
    & docker @compose @args
    if ($LASTEXITCODE -ne 0) { throw "docker compose a échoué ($LASTEXITCODE)" }
}
$marker = [guid]::NewGuid().ToString()
$insert = 'const db = require("better-sqlite3")(process.env.DB_PATH); db.exec("CREATE TABLE IF NOT EXISTS lab_persistence_test (id TEXT PRIMARY KEY)"); db.prepare("INSERT INTO lab_persistence_test VALUES (?)").run(process.argv[2]);'
$read = 'const db = require("better-sqlite3")(process.env.DB_PATH); if (!db.prepare("SELECT id FROM lab_persistence_test WHERE id = ?").get(process.argv[2])) process.exit(1); console.log("Marqueur retrouvé :", process.argv[2]);'
$before = Invoke-Compose ps -q orders-service
$insert | docker @compose exec -T orders-service node - $marker
if ($LASTEXITCODE -ne 0) { throw 'Insertion du marqueur échouée' }
Invoke-Compose up -d --no-deps --force-recreate --wait orders-service
$after = Invoke-Compose ps -q orders-service
if ($before -eq $after) { throw 'Le conteneur conserve le même identifiant' }
$read | docker @compose exec -T orders-service node - $marker
if ($LASTEXITCODE -ne 0) { throw 'Marqueur absent après recréation' }
Write-Output "Avant : $before"
Write-Output "Après : $after"
