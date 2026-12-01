param(
  [Parameter(Mandatory = $true)][string]$Caminho,
  [switch]$SemE2E
)
# Verificacao completa do back-end numa worktree (nivel "antes de integrar" do README).
# Usa o PostgreSQL local compartilhado, por isso roda com trava: uma worktree por vez.
$ErrorActionPreference = 'Continue'
$raiz = (git rev-parse --show-toplevel).Trim()
$comum = (git rev-parse --git-common-dir).Trim()
if (-not [System.IO.Path]::IsPathRooted($comum)) { $comum = Join-Path $raiz $comum }
$trava = Join-Path $comum 'verify-api.lock'
try {
  New-Item -ItemType File -Path $trava -Value "$Caminho $(Get-Date -Format s)" -ErrorAction Stop | Out-Null
} catch {
  Write-Output "Trava ocupada: $(Get-Content $trava -Raw). Espere terminar (ou confira se esta velha, > 30 min)."
  exit 3
}
$log = Join-Path $env:TEMP ("verify-api-{0}-{1}.log" -f (Split-Path $Caminho -Leaf), (Get-Date -Format 'HHmmss'))
$pnpm = @('-y', 'pnpm@10.19.0')
$resultado = [ordered]@{}
try {
  # Migracoes e e2e usam as URLs do banco do .env da worktree principal (sem copiar o .env).
  # Sem isso, o e2e cairia nas senhas padrao de apps/api/test/setup-e2e-env.ts.
  foreach ($var in 'DATABASE_URL_MIGRATIONS', 'DATABASE_URL_API') {
    if (-not [Environment]::GetEnvironmentVariable($var)) {
      $linha = Select-String -Path (Join-Path $raiz 'apps/api/.env') -Pattern "^$var=" -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($linha) { [Environment]::SetEnvironmentVariable($var, ($linha.Line -split '=', 2)[1].Trim().Trim('"')) }
    }
  }
  # Os e2e com banco ficam desligados (describe.skip) sem esta variavel.
  $env:AUTH_E2E_DATABASE = '1'
  Push-Location $Caminho
  if (-not (Test-Path 'node_modules')) { npx @pnpm install --frozen-lockfile *>> $log }
  $passos = @('lint', 'typecheck', 'test', 'build')
  # test:e2e inclui a suite de contrato sob prism proxy --errors (test/contrato-prism.e2e-spec.ts).
  if (-not $SemE2E) { $passos += @('test:rate-limit', 'migration:run', 'test:e2e') }
  foreach ($p in $passos) {
    "===== $p =====" | Out-File -Append $log -Encoding utf8
    npx @pnpm --filter api run $p *>> $log
    $resultado[$p] = if ($LASTEXITCODE -eq 0) { 'ok' } else { "FALHOU ($LASTEXITCODE)" }
    if ($LASTEXITCODE -ne 0 -and $p -eq 'migration:run') { break }
  }
} finally {
  Pop-Location
  Remove-Item $trava -ErrorAction SilentlyContinue
}
$resultado.GetEnumerator() | ForEach-Object { Write-Output ("{0,-14} {1}" -f $_.Key, $_.Value) }
Select-String -Path $log -Pattern '^(Tests|Test Suites):' | Select-Object -Last 4 | ForEach-Object { $_.Line }
Write-Output "log: $log"
if ($resultado.Values -match 'FALHOU') { exit 1 }
