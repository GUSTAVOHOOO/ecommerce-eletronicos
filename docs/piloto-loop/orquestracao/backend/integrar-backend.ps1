param(
  [Parameter(Mandatory = $true)][string]$Nome,
  [Parameter(Mandatory = $true)][string]$Dispatch,
  [Parameter(Mandatory = $true)][string]$Commit
)
# Integra uma tarefa concluida: confere a worktree, faz cherry-pick na branch atual,
# libera o worker e remove a worktree + branch. Acha a worktree pelo nome (sem caminho fixo).
$ErrorActionPreference = 'Continue'
$porcelana = git worktree list --porcelain
$wt = $null; $branch = $null; $atual = $null
foreach ($l in $porcelana) {
  if ($l -like 'worktree *') { $atual = $l.Substring(9) }
  elseif ($l -like 'branch *' -and $atual -and ((Split-Path $atual -Leaf) -eq $Nome)) {
    $wt = $atual; $branch = $l.Substring(7) -replace '^refs/heads/', ''
  }
}
if (-not $wt) { Write-Output "[$Nome] worktree nao encontrada em 'git worktree list'"; exit 1 }
$sujo = git -C $wt status --porcelain --untracked-files=no
if ($sujo) { Write-Output "[$Nome] worktree com alteracoes nao commitadas, abortando:`n$sujo"; exit 1 }
Write-Output "[$Nome] $wt ($branch)"
git show --stat --format="%h %s" $Commit | Select-Object -Last 8
git cherry-pick $Commit
if ($LASTEXITCODE -ne 0) { Write-Output "[$Nome] CONFLITO no cherry-pick; resolva, 'git cherry-pick --continue' e rode de novo so a limpeza. Worktree mantida."; exit 1 }
git log --oneline -1
$rel = orca orchestration worker-release --dispatch $Dispatch --json 2>&1 | Out-String
$rm = orca worktree rm --worktree "path:$wt" --delete-branch --json 2>&1 | Out-String
if ($branch -and (git branch --list $branch)) { git branch -D $branch | Out-Null }
Write-Output ("[$Nome] release ok={0} | worktree removida={1} | branch ainda existe={2}" -f ($rel -match '"ok":\s*true'), ($rm -match '"removed":\s*true'), [bool]($branch -and (git branch --list $branch)))
