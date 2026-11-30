# Sandbox WSL2/Linux para Modo Autônomo (`apps/web`)

Este guia documenta a **Camada 3 (Sandbox OS-level em WSL2/Linux)** integrada à **Camada 2 (Permissões e Hooks *fail-closed*)** do *self-improving loop* do front-end (`docs/plano-self-improving-loop.md`, T01 e T02; base técnica em `docs/pesquisa/05-self-improving-loop-frontend.md` §6.6).

> **Regra de ouro:** Loops autônomos (`claude -p` ou `codex exec`) são **proibidos em Windows nativo**. No Windows, o sandbox OS-level (`bubblewrap`/`seccomp`) não existe e o agente rodaria comandos shell sem contenção de kernel. Todo loop autônomo deve rodar dentro de **Linux nativo ou WSL2** via [`scripts/front-loop/run-autonomous-wsl.sh`](../scripts/front-loop/run-autonomous-wsl.sh).

---

## 1. Arquitetura de perfis (interativo vs. autônomo)

| Perfil | Arquivo | Onde usar | Sandbox OS-level | Observação |
|---|---|---|---|---|
| **Interativo** | `.claude/settings.json` | Dev humano no Windows ou WSL2 | Desativado (não define `failIfUnavailable: true`) | Não trava sessões interativas em Windows nativo; mantém `permissions.deny` e `guard-flags.mjs`. |
| **Autônomo (loop)** | `.claude/settings.agente.json` | Somente Linux/WSL2 via `run-autonomous-wsl.sh` | **Obrigatório e *fail-closed*** (`bubblewrap` + `seccomp`) | Unifica as regras de T01 (hooks/escopo `apps/web/`) com o perfil de sandbox *admin-required* de T02. |

> **Nota sobre o nome do arquivo:** no planejamento inicial (`T02`) o arquivo foi referido como `.claude/settings.autonomous.json`, mas a `T01` padronizou o perfil autônomo do repositório em `.claude/settings.agente.json` (documentado em `.claude/hooks/README.md`). O sandbox foi integrado diretamente em `.claude/settings.agente.json` para manter uma única fonte de verdade.

### Superfícies cobertas em `.claude/settings.agente.json`

Como `bubblewrap` isola **apenas subprocessos shell** (ferramentas nativas `Read`/`Edit`/`Write`, hooks e MCP rodam fora dele), o perfil autônomo fecha as duas superfícies em conjunto:

1. **Sandbox OS-level (`sandbox.*`):**
   - `enabled: true`, `allowUnsandboxedCommands: false` e `failIfUnavailable: true`: ativa modo *admin-required* quando carregado via `--settings` (Claude Code v2.1.285+), impedindo fallback silencioso ou escape via `dangerouslyDisableSandbox`.
   - `enableWeakerNestedSandbox: false`: impede degradação do isolamento de namespaces.
   - `filesystem.denyRead`: bloqueia leitura por shell em credenciais do usuário (`~/.ssh`, `~/.aws`, `~/.gnupg`, `~/.config/gh`, `~/.docker`, `~/.kube`, `~/.netrc`, `~/.npmrc`, `~/.git-credentials`), arquivos `.env*` locais e binários Windows via interop (`/mnt/c/Windows/System32/WindowsPowerShell`, `/mnt/c/Program Files/PowerShell`, `/mnt/c/Windows/System32/cmd.exe`).
   - `filesystem.denyWrite`: impede escrita via shell fora de `apps/web/` (`./apps/api`, `./packages/contrato`, `./infra`, `./.github`, `./.claude`, `./.hyperresearch`, `./apps/web/e2e/holdout`, `./apps/web/e2e/__screenshots__`, `./docs`, `./scripts`, `./AGENTS.md`, `./CLAUDE.md`, `./pnpm-lock.yaml` e diretórios de sistema Windows em `/mnt/c/`).
   - `network.strictAllowlist: true` com `allowedDomains: []` e `allowLocalBinding: true`: bloqueia egresso externo de comandos shell, permitindo apenas *bind* local (`127.0.0.1`) para Next.js, Vitest e Prism.
2. **Permissões nativas + Hooks (`permissions.*`, `allowManagedPermissionRulesOnly`, `hooks.*`):**
   - `allowManagedPermissionRulesOnly: true` e `permissions.disableBypassPermissionsMode: "disable"` (nota: em nível de host Linux/WSL2, `allowManagedPermissionRulesOnly` tem efeito pleno quando espelhado em `/etc/claude-code/managed-settings.json`, caso o dev deseje impor política gerenciada do SO).
   - `permissions.blockWritesOutsideWorkingDirectories: true` + `permissions.deny` espelhando credenciais, áreas protegidas e invocação de `powershell.exe`/`pwsh.exe`/`cmd.exe`/`git push`/`git config`.
   - `PreToolUse` (`guard-frontend-scope.mjs`) e `ConfigChange` (`block-config-tampering.mjs`) em *exec form* com `onFailure: "block"`.
3. **Hardening aplicado pelo wrapper `run-autonomous-wsl.sh`:**
   - Recusa qualquer SO diferente de `Linux` (`uname -s`) e bloqueia WSL1 legado (`/proc/version`).
   - Remove entradas `/mnt/<drive>/...` do `PATH` e limpa `WSLENV` antes de resolver binários e lançar o agente, impedindo invocação acidental de `node.exe`, `claude.exe`, `powershell.exe` ou `cmd.exe` do Windows.
   - Valida a sintaxe JSON de `.claude/settings.json` e `.claude/settings.agente.json` + invariantes *fail-closed* + sintaxe dos hooks via `node` **antes** de chamar o agente (evita que `claude -p` ignore silenciosamente um JSON malformado).
   - Recusa explicitamente `--bare`, `--dangerously-skip-permissions`, `--allow-dangerously-skip-permissions`, `--dangerously-bypass-approvals-and-sandbox`, `--safe-mode`, `--no-sandbox` e `danger-full-access`.
   - Exporta `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1` (remove segredos/chaves de API do ambiente herdado por subprocessos) e `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP=4` (teto anti-loop infinito em hooks `Stop`).

---

## 2. Pré-requisitos (instalação manual pelo desenvolvedor)

> **Importante:** O script `scripts/front-loop/run-autonomous-wsl.sh` **nunca** executa `apt`, `wsl --install`, nem altera configurações do WSL/Docker do usuário. Ele apenas **detecta** o que está instalado e falha fechado com mensagem explícita se faltar algum item abaixo.

Instale manualmente no seu ambiente antes de rodar o loop autônomo:

1. **WSL2 com distribuição Linux completa (no Windows):**
   - Ter WSL2 habilitado e uma distro Linux de desenvolvimento instalada (ex.: Ubuntu 24.04 LTS).
   - *Atenção:* a distro interna `docker-desktop` do Docker Desktop **não** serve como shell de desenvolvimento.
   - Recomendado: clonar o repositório no filesystem Linux nativo da distro (ex.: `~/repos/Ecomerce-Trabalho`) em vez de trabalhar em `/mnt/c/...`, por desempenho de I/O, permissões POSIX e isolamento mais limpo no `bubblewrap`.
2. **Pacotes do sandbox Linux (dentro do WSL2/Linux):**
   ```bash
   sudo apt-get update && sudo apt-get install -y bubblewrap socat
   ```
   - Valide que *user namespaces* não privilegiados funcionam:
     ```bash
     bwrap --ro-bind / / true
     ```
   - *Nota Ubuntu 24.04:* se o AppArmor bloquear `bwrap` (`setting up uid map: Permission denied`), consulte a política do AppArmor da sua distro para habilitar o perfil do `bubblewrap` localmente.
3. **Runtime Node.js e pnpm nativos do Linux (dentro do WSL2):**
   - Node.js `22+` (binário Linux, não `node.exe` do Windows) e `pnpm@10.19.0` (`corepack enable`).
   - Dependências do workspace previamente instaladas (`pnpm install --frozen-lockfile`), já que o sandbox autônomo roda com `allowedDomains: []` (sem acesso à internet em comandos shell).
4. **CLI do agente instalado no Linux/WSL2:**
   - **Claude Code CLI** `>= 2.1.314` (para `--engine claude`, necessário para `onFailure: "block"`, `blockWritesOutsideWorkingDirectories` e modo *admin-required* via `--settings`).
   - **OpenAI Codex CLI** (para `--engine codex`, suportando `codex -a never exec --sandbox workspace-write`).
5. **Docker (opcional para Cadência 1; obrigatório para Cadência 2/3 com Playwright):**
   - Docker Desktop com integração WSL2 habilitada (ou Docker Engine em Linux) para executar o Playwright em container Linux fora do `bubblewrap`.
6. **Opcional (hardening extra do WSL2, sob critério do dev):**
   - Em `/etc/wsl.conf` da distro, `[interop] appendWindowsPath = false` evita que diretórios do Windows entrem no `PATH` do Linux. O wrapper já filtra `/mnt/<drive>/*` do `PATH` mesmo sem essa alteração.

---

## 3. Matriz de comandos (`claude -p` e `codex exec`)

### 3.1 Via wrapper oficial (`scripts/front-loop/run-autonomous-wsl.sh`)

| Objetivo | Comando | O que faz |
|---|---|---|
| Validar apenas JSONs e hooks (roda inclusive no Windows/Git Bash) | `bash scripts/front-loop/run-autonomous-wsl.sh --validate-settings` | Verifica JSON de `.claude/settings.json` e `.claude/settings.agente.json`, invariantes *fail-closed* e sintaxe dos hooks. |
| Checar prontidão do ambiente WSL2/Linux (Claude) | `bash scripts/front-loop/run-autonomous-wsl.sh --check --engine claude` | Verifica `uname -s == Linux`, WSL2, `node`, JSONs, `claude`, `bwrap`, `socat` e `bwrap --ro-bind / / true`. |
| Checar prontidão do ambiente WSL2/Linux (Codex) | `bash scripts/front-loop/run-autonomous-wsl.sh --check --engine codex` | Verifica `uname -s == Linux`, WSL2, `node`, JSONs e `codex`. |
| Simular execução sem chamar o agente (`dry-run`) | `bash scripts/front-loop/run-autonomous-wsl.sh --dry-run --engine claude --prompt "Corrigir teste em apps/web"` | Roda todas as verificações e imprime as variáveis de ambiente e o comando exato. |
| Rodar sessão autônoma com Claude Code | `bash scripts/front-loop/run-autonomous-wsl.sh --engine claude --worktree fe-m1 --max-budget-usd 3.00 --prompt-file /tmp/tarefa.txt` | Executa `claude -p` com `--settings .claude/settings.agente.json`, `dontAsk`, `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1` e `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP=4`. |
| Rodar sessão autônoma com Codex CLI | `bash scripts/front-loop/run-autonomous-wsl.sh --engine codex --worktree --prompt-file /tmp/tarefa.txt` | Executa `codex -a never exec --sandbox workspace-write --ephemeral --json --worktree`. |

### 3.2 Equivalência direta dos motores e flags

| Aspecto | Claude Code (`claude -p`) | OpenAI Codex (`codex exec`) |
|---|---|---|
| **Comando base (dentro do WSL2/Linux)** | `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1 CLAUDE_CODE_STOP_HOOK_BLOCK_CAP=4 claude -p "<prompt>" --settings .claude/settings.agente.json --permission-mode dontAsk --permission-prompts none --max-budget-usd 3.00` | `codex -a never exec --sandbox workspace-write --ephemeral --json "<prompt>"` |
| **Isolamento de branch/workspace** | `--worktree [nome]` (branch dedicada `claude/...`) | `--worktree` (branch dedicada `codex/...`) |
| **Saída estruturada** | `--output-format json` ou `--json-schema '<schema>'` | `--json` (JSONL) e `--output-schema <arquivo.json>` |
| **Retomar sessão** | `-r <session_id>` (quando sem `--no-session-persistence`) | `codex exec resume --last` (quando sem `--ephemeral`) |
| **Sandbox OS-level** | `bubblewrap` + `seccomp` (`allowUnsandboxedCommands: false`, `failIfUnavailable: true`) | Sandbox nativo do Codex (`--sandbox workspace-write`; no CI: `openai/codex-action@v1` com `safety-strategy: drop-sudo`) |
| **Flags estritamente proibidas** | `--bare`, `--dangerously-skip-permissions`, `--allow-dangerously-skip-permissions`, `--safe-mode` | `--dangerously-bypass-approvals-and-sandbox`, `--sandbox danger-full-access` |

> **Por que `--bare` é proibido:** no Claude Code, `--bare` pula hooks definidos em settings e plugins, desativando `guard-frontend-scope.mjs` e `block-config-tampering.mjs`. O wrapper bloqueia `--bare` tanto na entrada quanto na checagem final do comando.

---

## 4. Isolamento do Playwright fora do `bubblewrap`

O `bubblewrap` bloqueia a criação de *user namespaces* Linux aninhados dentro do sandbox. Como o Chromium usado pelo Playwright depende de *user namespaces* (ou SUID sandbox) para isolar seus processos de renderização, rodar Playwright **dentro** do `bubblewrap` falha ou pressiona o uso inseguro de `--no-sandbox` / `enableWeakerNestedSandbox: true`.

### Regra de separação por cadência

| Cadência | Onde executa | O que roda | Escrita em `apps/web/` |
|---|---|---|---|
| **Cadência 1 (loop rápido intra-tarefa)** | **Dentro** do sandbox WSL2 (`bubblewrap` / `workspace-write`) | `pnpm --filter web typecheck`, `eslint` incremental, `pnpm --filter web test` (Vitest/JSDOM) | Permitida somente em `apps/web/` (fora `holdout/` e `__screenshots__/`) |
| **Cadência 2 (validação BFF + E2E local)** | **Fora** do `bubblewrap`, em **container Docker Linux canônico** (`mcr.microsoft.com/playwright`, via script de T04 `scripts/front-loop/playwright-docker.sh` / `pnpm --filter web run test:e2e:docker`) | `next build` + `next start` + stub determinístico atrás de `prism proxy --errors` + Playwright (`mobile` e `desktop`, a11y, teclado, erros BFF) | Somente leitura do código; escrita restrita a artefatos de relatório/trace |
| **Cadência 3 (portão externo CI)** | Runner `ubuntu-latest` do GitHub Actions (T15a/T15b) | PostgreSQL 18 + `apps/api` real + restauração de `apps/web/e2e/holdout/` da `main` + `test:e2e` + `test:e2e:holdout` + `oasdiff` | Imutável (holdouts restaurados da `main`) |

### Por que nunca relaxar o sandbox para rodar o browser dentro dele

- **Não** ative `sandbox.enableWeakerNestedSandbox: true` no perfil `.claude/settings.agente.json`: essa opção remove parte do isolamento do `/proc` e foi pensada apenas para execução dentro de um container externo já rígido.
- **Não** adicione `--no-sandbox` ao Chromium dentro da mesma sessão autônoma que possui permissão de escrita no repositório.
- Mantenha a fronteira limpa: o agente edita código e roda a Cadência 1 dentro do `bubblewrap`; a verificação de browser (Cadência 2/3) ocorre em container Docker Linux isolado ou no CI, mantendo inclusive a consistência de renderização de fontes para regressão visual (T12).

---

## 5. Como validar localmente

### Em Windows (Git Bash) — sem WSL2 configurado

```bash
# 1. Validar sintaxe do wrapper
bash -n scripts/front-loop/run-autonomous-wsl.sh

# 2. Validar JSON de ambos os perfis e invariantes fail-closed
bash scripts/front-loop/run-autonomous-wsl.sh --validate-settings

# 3. Confirmar recusa fail-closed em Windows nativo (deve sair com codigo 1)
bash scripts/front-loop/run-autonomous-wsl.sh --check --engine claude

# 4. Confirmar bloqueio de flags proibidas (deve sair com codigo 1)
bash scripts/front-loop/run-autonomous-wsl.sh --dry-run --engine claude -- --bare
```

### Em Linux / WSL2 (com pré-requisitos instalados)

```bash
# 1. Validar ambiente completo + bubblewrap
bash scripts/front-loop/run-autonomous-wsl.sh --check --engine claude

# 2. Inspecionar linha de comando e variaveis exportadas sem chamar a API
bash scripts/front-loop/run-autonomous-wsl.sh --dry-run --engine claude --worktree teste-t02 --prompt "Verificar status"
bash scripts/front-loop/run-autonomous-wsl.sh --dry-run --engine codex --prompt "Verificar status"
```
