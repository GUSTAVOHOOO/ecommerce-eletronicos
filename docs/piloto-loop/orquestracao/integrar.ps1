param([string]$Nome, [string]$Dispatch, [string]$Commit)
# Integra uma tarefa concluida: confere commit, cherry-pick na branch atual, libera o worker e remove a worktree + branch.
$ErrorActionPreference = 'Continue'
$wt = (Join-Path $env:USERPROFILE "orca/workspaces/Ecomerce-Trabalho/$Nome")
$sujo = git -C $wt status --porcelain --untracked-files=no
if ($sujo) { Write-Output "[$Nome] worktree com alteracoes nao commitadas, abortando:`n$sujo"; exit 1 }
Write-Output "[$Nome] commit:"; git show --stat --format="%h %s" $Commit | Select-Object -Last 6
git cherry-pick $Commit
if ($LASTEXITCODE -ne 0) { Write-Output "[$Nome] CONFLITO no cherry-pick; worktree mantida"; exit 1 }
git log --oneline -1
$rel = orca orchestration worker-release --dispatch $Dispatch --json 2>&1 | Out-String
$rm  = orca worktree rm --worktree "path:$wt" --delete-branch --json 2>&1 | Out-String
$br = "GUSTAVOHOOO/$Nome"
if (git branch --list $br) { git branch -D $br | Out-Null }
Write-Output ("[$Nome] release ok={0} | worktree removida={1} | branch existe={2}" -f ($rel -match '"ok":\s*true'), ($rm -match '"removed":\s*true'), [bool](git branch --list $br))

