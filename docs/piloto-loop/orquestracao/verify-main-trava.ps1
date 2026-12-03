param([string]$Rotulo = 'vm', [string]$Worktree = 'C:/Users/Windows 11/orca/workspaces/Ecomerce-Trabalho/marco3', [string]$PastaLog = $env:TEMP)
# Roda o verify:main da worktree de integracao com a trava compartilhada de portas (3000/3100/4010/4011).
# Espera ate 60 min pela trava, libera sempre no fim e salva o log em <PastaLog>/<Rotulo>.log.
$trava = "C:/Users/Windows 11/Documents/Ecomerce-Trabalho/.git/verify-main.lock"
$log = Join-Path $PastaLog "$Rotulo.log"
$inicio = Get-Date
while ($true) {
  try { New-Item -ItemType File -Path $trava -Value "marco3 $(Get-Date -Format s)" -ErrorAction Stop | Out-Null; break }
  catch { if (((Get-Date) - $inicio).TotalMinutes -gt 60) { "TRAVA OCUPADA ha 60 min: $(Get-Content $trava)"; exit 2 }; Start-Sleep -Seconds 30 }
}
"trava pega apos $([int]((Get-Date) - $inicio).TotalSeconds)s; HEAD $(git -C $Worktree log --oneline -1)"
try {
  Set-Location $Worktree
  pnpm --filter web run verify:main *> $log
  $code = $LASTEXITCODE
} finally { Remove-Item $trava -ErrorAction SilentlyContinue }
"verify:main exit=$code em $([int]((Get-Date) - $inicio).TotalSeconds)s; log $log"
Get-Content $log -Tail 25
exit $code
