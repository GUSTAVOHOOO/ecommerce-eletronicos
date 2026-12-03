param([switch]$SoPreparar, [switch]$Docker)
# Teste de carga do M4 (D-69): Postgres proprio no container loja-carga-pg (porta 5433), seed de 10.000 Produtos,
# API local apontada para ele e k6 (use -Docker para o grafana/k6). Nenhum segredo e impresso: o segredo do BFF
# vem de apps/api/.env e a senha dos Clientes de carga e aleatoria, guardada so no TEMP.
$ErrorActionPreference = 'Continue'
$raiz = (git rev-parse --show-toplevel).Trim()
# Arquivos de trabalho fora do repositorio (imagens do seed e a senha dos Clientes de carga).
$scratch = Join-Path $env:TEMP 'loja-carga'
New-Item -ItemType Directory -Force $scratch | Out-Null
$log = Join-Path $env:TEMP ("carga-{0}.log" -f (Get-Date -Format 'HHmmss'))
function Ler-Env([string]$nome) {
  $linha = Select-String -Path (Join-Path $raiz 'apps/api/.env') -Pattern "^$nome=" | Select-Object -First 1
  if (-not $linha) { throw "$nome ausente no .env" }
  ($linha.Line -split '=', 2)[1].Trim().Trim('"')
}
# Banco de carga: Postgres 18 proprio num container (porta 5433), iniciado pelo infra/postgres/init,
# separado do Postgres nativo dos e2e. Os papeis usam as senhas de desenvolvimento do 01-papeis.sql.
$container = 'loja-carga-pg'
if (-not (docker ps -q --filter "name=^$container$")) {
  if (docker ps -aq --filter "name=^$container$") { docker start $container | Out-Null }
  else {
    $bytes = New-Object byte[] 18; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $env:POSTGRES_PASSWORD = [Convert]::ToBase64String($bytes) -replace '[+/=]', 'x'
    docker run -d --name $container -p 5433:5432 -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD `
      -e POSTGRES_DB=ecommerce -e TZ=UTC -e PGTZ=UTC `
      -v "$raiz/infra/postgres/init:/docker-entrypoint-initdb.d:ro" postgres:18-alpine | Out-Null
    Remove-Item Env:POSTGRES_PASSWORD
  }
  foreach ($i in 1..60) {
    docker exec $container pg_isready -U ecommerce_app -d ecommerce *> $null
    if ($LASTEXITCODE -eq 0) { break }; Start-Sleep -Seconds 2
  }
  Start-Sleep -Seconds 3   # o init roda com o servidor temporario; espera o definitivo
}
$env:DATABASE_URL_MIGRATIONS = 'postgres://ecommerce_owner:ecommerce_owner_dev@localhost:5433/ecommerce'
$env:DATABASE_URL_API = 'postgres://ecommerce_app:ecommerce_app_dev@localhost:5433/ecommerce'
$env:BFF_PROXY_SHARED_SECRET = Ler-Env 'BFF_PROXY_SHARED_SECRET'
$env:STORAGE_DIR = Join-Path $scratch 'carga-storage'
New-Item -ItemType Directory -Force $env:STORAGE_DIR | Out-Null
$arquivoSenha = Join-Path $scratch 'carga-senha.txt'   # fica so no TEMP, para repetir o k6
if (-not (Test-Path $arquivoSenha)) {
  $bytes = New-Object byte[] 24; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  'Cg1!' + ([Convert]::ToBase64String($bytes) -replace '[+/=]', 'x') | Set-Content -NoNewline -Encoding ascii $arquivoSenha
}
$env:CARGA_CLIENTE_SENHA = (Get-Content -Raw $arquivoSenha).Trim()
$pnpm = @('-y', 'pnpm@10.19.0')
Set-Location $raiz
function Passo([string]$nome, [scriptblock]$bloco) {
  "===== $nome =====" | Out-File -Append $log -Encoding utf8
  & $bloco *>> $log
  if ($LASTEXITCODE -ne 0) { Write-Output "$nome FALHOU (log: $log)"; exit 1 }
  Write-Output "$nome ok"
}
Passo 'db:migrate' { npx @pnpm --filter api db:migrate }
Passo 'db:seed' { npx @pnpm --filter api db:seed }
Passo 'db:seed:carga' { npx @pnpm --filter api db:seed:carga -- --seed=20261127 --quantidade=10000 }
Passo 'build' { npx @pnpm --filter api build }
if ($SoPreparar) { Write-Output "log: $log"; exit 0 }

$api = Start-Process node -ArgumentList 'dist/main.js' -WorkingDirectory (Join-Path $raiz 'apps/api') -PassThru -WindowStyle Hidden `
  -RedirectStandardOutput (Join-Path $env:TEMP 'carga-api.out.log') -RedirectStandardError (Join-Path $env:TEMP 'carga-api.err.log')
try {
  $pronta = $false
  foreach ($i in 1..60) {
    try { if ((Invoke-WebRequest -UseBasicParsing http://localhost:3001/saude -TimeoutSec 2).StatusCode -eq 200) { $pronta = $true; break } } catch {}
    Start-Sleep -Seconds 2
  }
  if (-not $pronta) { Write-Output 'API nao subiu (veja carga-api.err.log no TEMP)'; exit 1 }
  $saida = Join-Path $env:TEMP ("k6-{0}.txt" -f (Get-Date -Format 'HHmmss'))
  if ($Docker) {
    $env:BASE_URL = 'http://host.docker.internal:3001'
    docker run --rm -v "$raiz/tests/carga:/carga" -e BASE_URL -e BFF_PROXY_SHARED_SECRET -e CARGA_CLIENTE_SENHA grafana/k6 run /carga/catalogo-e-pedidos.js *> $saida
  } else {
    $env:BASE_URL = 'http://localhost:3001'
    k6 run (Join-Path $raiz 'tests/carga/catalogo-e-pedidos.js') *> $saida
  }
  $codigo = $LASTEXITCODE
  Get-Content $saida | Select-Object -Last 45
  Write-Output "k6 saiu com $codigo; saida completa: $saida"
} finally {
  Stop-Process -Id $api.Id -Force -ErrorAction SilentlyContinue
}
