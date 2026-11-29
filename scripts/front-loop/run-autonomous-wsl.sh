#!/usr/bin/env bash
# Wrapper fail-closed para executar loops autonomos de front-end (apps/web)
# exclusivamente em Linux/WSL2 com sandbox OS-level (Claude Code ou Codex CLI).
#
# Regras deste script:
# - NUNCA instala pacotes no sistema (apt, bubblewrap, socat, wsl --install) nem
#   altera configuracoes globais do usuario ou do WSL/Docker.
# - Apenas DETECTA o ambiente e falha fechado (exit != 0) com instrucao clara
#   se faltar qualquer pre-requisito.
# - Recusa rodar loops autonomos em Windows nativo ou sistemas nao-Linux.
# - Valida .claude/settings.json e .claude/settings.agente.json antes de invocar
#   o agente (evita descarte silencioso de JSON malformado em `claude -p`).
# - Nunca passa `--bare` nem flags de bypass de permissoes/sandbox.
# - Exporta CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1 e CLAUDE_CODE_STOP_HOOK_BLOCK_CAP=4.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

ENGINE="claude"
SETTINGS_REL=".claude/settings.agente.json"
INTERACTIVE_SETTINGS_REL=".claude/settings.json"
MAX_BUDGET_USD="3.00"
MODEL=""
WORKTREE_ENABLED="false"
WORKTREE_NAME=""
PROMPT=""
PROMPT_FILE=""
MODE="run" # run | check | dry-run | validate-settings
EXTRA_ARGS=()

log_info() {
  printf '[front-loop-sandbox] %s\n' "$*"
}

log_warn() {
  printf '[front-loop-sandbox] AVISO: %s\n' "$*" >&2
}

fail() {
  printf '[front-loop-sandbox] BLOQUEADO: %s\n' "$*" >&2
  exit 1
}

usage() {
  cat <<'EOF'
Uso:
  scripts/front-loop/run-autonomous-wsl.sh [opcoes] [-- <args extras>]

Modos:
  --check                     Valida SO (Linux/WSL2), dependencias do sandbox e JSONs; nao executa o agente.
  --dry-run                   Valida tudo (SO, sandbox, JSONs) e exibe o comando exato sem executar o agente.
  --validate-settings         Valida apenas os arquivos JSON e hooks do repositorio (portavel para CI/Windows).
  -h, --help                  Exibe esta ajuda.

Opcoes principais:
  --engine <claude|codex>     Motor autonomo (padrao: claude).
  --prompt <texto>            Prompt inicial da tarefa (obrigatorio no modo run).
  --prompt-file <caminho>     Le o prompt inicial de um arquivo de texto.
  --settings <caminho>        Perfil autonomo relativo ao repo (padrao: .claude/settings.agente.json).
  --max-budget-usd <valor>    Teto de gasto por sessao do Claude (padrao: 3.00).
  --model <modelo>            Modelo opcional a repassar ao CLI.
  --worktree [nome]           Ativa isolamento em git worktree (--worktree).

Exemplos:
  scripts/front-loop/run-autonomous-wsl.sh --check --engine claude
  scripts/front-loop/run-autonomous-wsl.sh --dry-run --engine claude --prompt "Corrigir teste em apps/web"
  scripts/front-loop/run-autonomous-wsl.sh --engine claude --worktree fe-m1 --prompt-file /tmp/tarefa.txt
  scripts/front-loop/run-autonomous-wsl.sh --engine codex --prompt "Implementar sub-tarefa em apps/web"

Documentacao completa: docs/frontend-loop-sandbox.md
EOF
}

reject_forbidden_args() {
  local arg
  for arg in "$@"; do
    case "$arg" in
      --bare|--bare=*)
        fail "Flag '--bare' proibida: desativa hooks e configuracoes de seguranca no modo autonomo."
        ;;
      --dangerously-skip-permissions|--allow-dangerously-skip-permissions|--dangerously-bypass-approvals-and-sandbox|--safe-mode|--no-sandbox)
        fail "Flag '${arg}' proibida no modo autonomo (enfraquece ou desativa o sandbox/permissoes)."
        ;;
      danger-full-access)
        fail "Modo 'danger-full-access' proibido no modo autonomo. Use 'workspace-write'."
        ;;
    esac
  done
}

parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --engine)
        [[ $# -ge 2 ]] || fail "Opcao --engine exige um valor (claude ou codex)."
        ENGINE="$2"
        shift 2
        ;;
      --prompt)
        [[ $# -ge 2 ]] || fail "Opcao --prompt exige texto."
        PROMPT="$2"
        shift 2
        ;;
      --prompt-file)
        [[ $# -ge 2 ]] || fail "Opcao --prompt-file exige um caminho de arquivo."
        PROMPT_FILE="$2"
        shift 2
        ;;
      --settings)
        [[ $# -ge 2 ]] || fail "Opcao --settings exige um caminho de arquivo."
        SETTINGS_REL="$2"
        shift 2
        ;;
      --max-budget-usd)
        [[ $# -ge 2 ]] || fail "Opcao --max-budget-usd exige um valor numerico (ex.: 3.00)."
        MAX_BUDGET_USD="$2"
        shift 2
        ;;
      --model)
        [[ $# -ge 2 ]] || fail "Opcao --model exige um valor."
        MODEL="$2"
        shift 2
        ;;
      --worktree)
        WORKTREE_ENABLED="true"
        if [[ $# -ge 2 && "$2" != -* && "$2" != "--" ]]; then
          WORKTREE_NAME="$2"
          shift 2
        else
          shift 1
        fi
        ;;
      --check)
        MODE="check"
        shift 1
        ;;
      --dry-run)
        MODE="dry-run"
        shift 1
        ;;
      --validate-settings)
        MODE="validate-settings"
        shift 1
        ;;
      -h|--help)
        usage
        exit 0
        ;;
      --)
        shift 1
        EXTRA_ARGS=("$@")
        break
        ;;
      *)
        reject_forbidden_args "$1"
        fail "Argumento desconhecido: '$1'. Use --help para ver as opcoes validas."
        ;;
    esac
  done

  if [[ "$ENGINE" != "claude" && "$ENGINE" != "codex" ]]; then
    fail "Motor invalido '--engine ${ENGINE}'. Valores aceitos: claude, codex."
  fi

  if [[ ${#EXTRA_ARGS[@]} -gt 0 ]]; then
    reject_forbidden_args "${EXTRA_ARGS[@]}"
  fi

  if [[ -n "$PROMPT_FILE" ]]; then
    [[ -f "$PROMPT_FILE" ]] || fail "Arquivo de prompt nao encontrado: ${PROMPT_FILE}"
    PROMPT="$(cat "$PROMPT_FILE")"
  fi

  if [[ "$ENGINE" == "claude" && ! "$MAX_BUDGET_USD" =~ ^[0-9]+(\.[0-9]+)?$ ]]; then
    fail "Valor invalido para --max-budget-usd: '${MAX_BUDGET_USD}'."
  fi
}

require_node() {
  if ! command -v node >/dev/null 2>&1; then
    fail "Node.js nao encontrado no PATH. Instale Node.js 22+ dentro do ambiente Linux/WSL2 antes de rodar o loop."
  fi
}

check_linux_wsl2() {
  local os_name
  os_name="$(uname -s 2>/dev/null || printf 'unknown')"

  if [[ "$os_name" != "Linux" ]]; then
    fail "Sistema operacional '${os_name}' nao suportado para loops autonomos. Modo autonomo em Windows nativo (ou macOS sem Linux/WSL2) e PROIBIDO porque o sandbox OS-level (bubblewrap/seccomp) nao esta disponivel. Execute a partir de uma distribuicao Linux no WSL2. Consulte docs/frontend-loop-sandbox.md."
  fi

  # Detecta WSL1 legado (sem kernel Linux completo / sem suporte confiavel a user namespaces)
  if [[ -r /proc/version ]]; then
    local proc_ver
    proc_ver="$(cat /proc/version)"
    if [[ "$proc_ver" == *Microsoft* && "$proc_ver" != *WSL2* && "$proc_ver" != *microsoft-standard* ]]; then
      fail "WSL1 detectado (/proc/version: '${proc_ver}'). O sandbox exige WSL2 (kernel Linux completo com user namespaces/seccomp). Converta a distro para WSL2 conforme docs/frontend-loop-sandbox.md."
    fi
    if [[ "$proc_ver" == *WSL2* || "$proc_ver" == *microsoft-standard* ]]; then
      log_info "Ambiente detectado: Linux em WSL2."
    else
      log_info "Ambiente detectado: Linux nativo."
    fi
  fi

  # Alerta se o repositorio estiver montado via 9p em /mnt/<drive>
  if [[ "$REPO_ROOT" == /mnt/[a-zA-Z]/* ]]; then
    log_warn "Repositorio montado em '${REPO_ROOT}' (/mnt/<drive>). Para melhor desempenho de I/O, permissoes POSIX e isolamento no WSL2, prefira clonar o repo no filesystem Linux nativo (ex.: ~/repos/Ecomerce-Trabalho)."
  fi
}

validate_settings_and_hooks() {
  require_node

  local interactive_abs="${REPO_ROOT}/${INTERACTIVE_SETTINGS_REL}"
  local autonomous_abs="${REPO_ROOT}/${SETTINGS_REL}"
  local guard_hook="${REPO_ROOT}/.claude/hooks/guard-frontend-scope.mjs"
  local config_hook="${REPO_ROOT}/.claude/hooks/block-config-tampering.mjs"

  [[ -f "$interactive_abs" ]] || fail "Arquivo obrigatorio nao encontrado: ${INTERACTIVE_SETTINGS_REL}"
  [[ -f "$autonomous_abs" ]] || fail "Perfil autonomo nao encontrado: ${SETTINGS_REL}"
  [[ -f "$guard_hook" ]] || fail "Hook PreToolUse nao encontrado: .claude/hooks/guard-frontend-scope.mjs"
  [[ -f "$config_hook" ]] || fail "Hook ConfigChange nao encontrado: .claude/hooks/block-config-tampering.mjs"

  # Valida sintaxe ESM dos hooks fail-closed
  node --check "$guard_hook" || fail "Erro de sintaxe em .claude/hooks/guard-frontend-scope.mjs"
  node --check "$config_hook" || fail "Erro de sintaxe em .claude/hooks/block-config-tampering.mjs"

  # Valida JSON de .claude/settings.json e invariantes fail-closed do perfil autonomo
  node - "$interactive_abs" "$autonomous_abs" <<'NODE_EOF'
const fs = require('node:fs');

const [interactivePath, autonomousPath] = process.argv.slice(2);

function readJson(filePath, label) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    console.error(`[front-loop-sandbox] BLOQUEADO: Nao foi possivel ler ${label}: ${err.message}`);
    process.exit(1);
  }
  try {
    return { raw, data: JSON.parse(raw) };
  } catch (err) {
    console.error(`[front-loop-sandbox] BLOQUEADO: JSON invalido em ${label}: ${err.message}`);
    process.exit(1);
  }
}

const interactive = readJson(interactivePath, '.claude/settings.json');
const autonomous = readJson(autonomousPath, 'perfil autonomo');
const errors = [];

const hardcodedUserRe = /(?:[A-Za-z]:[/\\]Users[/\\]|\/home\/[a-zA-Z0-9._-]+\/|\/Users\/[a-zA-Z0-9._-]+\/)/;
if (hardcodedUserRe.test(interactive.raw)) {
  errors.push('.claude/settings.json contem caminho absoluto de usuario hardcoded.');
}
if (hardcodedUserRe.test(autonomous.raw)) {
  errors.push('Perfil autonomo contem caminho absoluto de usuario hardcoded.');
}

const cfg = autonomous.data;
if (!cfg || typeof cfg !== 'object') {
  errors.push('Perfil autonomo deve ser um objeto JSON.');
} else {
  if (cfg.allowManagedPermissionRulesOnly !== true) {
    errors.push('allowManagedPermissionRulesOnly deve ser true no perfil autonomo.');
  }
  if (cfg.permissions?.blockWritesOutsideWorkingDirectories !== true) {
    errors.push('permissions.blockWritesOutsideWorkingDirectories deve ser true.');
  }
  if (cfg.sandbox?.enabled !== true) {
    errors.push('sandbox.enabled deve ser true.');
  }
  if (cfg.sandbox?.allowUnsandboxedCommands !== false) {
    errors.push('sandbox.allowUnsandboxedCommands deve ser false (modo admin-required).');
  }
  if (cfg.sandbox?.failIfUnavailable !== true) {
    errors.push('sandbox.failIfUnavailable deve ser true (fail-closed).');
  }
  if (cfg.sandbox?.enableWeakerNestedSandbox === true) {
    errors.push('sandbox.enableWeakerNestedSandbox nao pode ser true fora de container isolado.');
  }
  if (cfg.sandbox?.network?.strictAllowlist !== true) {
    errors.push('sandbox.network.strictAllowlist deve ser true.');
  }

  const denyRead = Array.isArray(cfg.sandbox?.filesystem?.denyRead)
    ? cfg.sandbox.filesystem.denyRead
    : [];
  for (const requiredDeny of ['~/.ssh', '~/.aws', '/mnt/c/Windows/System32/WindowsPowerShell']) {
    if (!denyRead.includes(requiredDeny)) {
      errors.push(`sandbox.filesystem.denyRead deve conter "${requiredDeny}".`);
    }
  }

  const preHooks = (cfg.hooks?.PreToolUse || []).flatMap((g) => g.hooks || []);
  const hasGuard = preHooks.some(
    (h) =>
      h.onFailure === 'block' &&
      Array.isArray(h.args) &&
      h.args.some((a) => String(a).includes('guard-frontend-scope.mjs')),
  );
  if (!hasGuard) {
    errors.push('hooks.PreToolUse deve invocar guard-frontend-scope.mjs com onFailure: "block".');
  }

  const cfgHooks = (cfg.hooks?.ConfigChange || []).flatMap((g) => g.hooks || []);
  const hasTamperGuard = cfgHooks.some(
    (h) =>
      h.onFailure === 'block' &&
      Array.isArray(h.args) &&
      h.args.some((a) => String(a).includes('block-config-tampering.mjs')),
  );
  if (!hasTamperGuard) {
    errors.push('hooks.ConfigChange deve invocar block-config-tampering.mjs com onFailure: "block".');
  }
}

if (errors.length > 0) {
  for (const e of errors) {
    console.error(`[front-loop-sandbox] BLOQUEADO: ${e}`);
  }
  process.exit(1);
}
NODE_EOF

  log_info "Validacao de JSON (.claude/settings.json + ${SETTINGS_REL}) e hooks concluida com sucesso."
}

check_sandbox_prerequisites() {
  if [[ "$ENGINE" == "claude" ]]; then
    local missing=()
    command -v claude >/dev/null 2>&1 || missing+=("claude (Claude Code CLI >= 2.1.314)")
    command -v bwrap >/dev/null 2>&1 || missing+=("bwrap (pacote bubblewrap)")
    command -v socat >/dev/null 2>&1 || missing+=("socat (pacote socat)")

    if [[ ${#missing[@]} -gt 0 ]]; then
      printf '[front-loop-sandbox] BLOQUEADO: Pre-requisitos ausentes para sandbox Linux/WSL2 do Claude Code:\n' >&2
      local item
      for item in "${missing[@]}"; do
        printf '  - %s\n' "$item" >&2
      done
      printf 'Este script nao instala pacotes automaticamente. Instale manualmente conforme docs/frontend-loop-sandbox.md (ex.: sudo apt-get install bubblewrap socat).\n' >&2
      exit 1
    fi

    # Sonda nao-destrutiva de user namespaces do bubblewrap
    if ! bwrap --ro-bind / / true >/dev/null 2>&1; then
      fail "Teste de sanidade 'bwrap --ro-bind / / true' falhou. Verifique suporte a unprivileged user namespaces / perfil AppArmor do bubblewrap no WSL2/Linux (consulte docs/frontend-loop-sandbox.md)."
    fi

    log_info "Pre-requisitos do sandbox Claude Code verificados (claude, bwrap, socat + user namespaces OK)."
  else
    if ! command -v codex >/dev/null 2>&1; then
      fail "Codex CLI ('codex') nao encontrado no PATH dentro do WSL2/Linux. Instale manualmente conforme docs/frontend-loop-sandbox.md."
    fi
    log_info "Pre-requisitos do Codex CLI verificados (codex encontrado; executara com --sandbox workspace-write)."
  fi
}

scrub_windows_interop_from_path() {
  # Remove entradas /mnt/<letra>/... do PATH no WSL2 para evitar resolucao
  # acidental de powershell.exe, cmd.exe ou node.exe do host Windows.
  local cleaned=""
  local part
  local IFS=":"
  for part in $PATH; do
    if [[ "$part" == /mnt/[a-zA-Z]/* || "$part" == /mnt/[a-zA-Z] ]]; then
      continue
    fi
    if [[ -z "$cleaned" ]]; then
      cleaned="$part"
    else
      cleaned="${cleaned}:${part}"
    fi
  done
  if [[ -n "$cleaned" ]]; then
    export PATH="$cleaned"
  fi
  unset WSLENV || true
}

export_autonomous_env() {
  export CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1
  export CLAUDE_CODE_STOP_HOOK_BLOCK_CAP=4
  export CLAUDE_PROJECT_DIR="$REPO_ROOT"
}

build_command() {
  CMD=()
  if [[ "$ENGINE" == "claude" ]]; then
    CMD=(
      claude
      -p "$PROMPT"
      --settings "$SETTINGS_REL"
      --permission-mode dontAsk
      --permission-prompts none
      --max-budget-usd "$MAX_BUDGET_USD"
    )
    if [[ "$WORKTREE_ENABLED" == "true" ]]; then
      if [[ -n "$WORKTREE_NAME" ]]; then
        CMD+=(--worktree "$WORKTREE_NAME")
      else
        CMD+=(--worktree)
      fi
    fi
    if [[ -n "$MODEL" ]]; then
      CMD+=(--model "$MODEL")
    fi
    if [[ ${#EXTRA_ARGS[@]} -gt 0 ]]; then
      CMD+=("${EXTRA_ARGS[@]}")
    fi
  else
    CMD=(
      codex
      -a never
      exec
      --sandbox workspace-write
      --ephemeral
      --json
    )
    if [[ "$WORKTREE_ENABLED" == "true" ]]; then
      CMD+=(--worktree)
    fi
    if [[ -n "$MODEL" ]]; then
      CMD+=(--model "$MODEL")
    fi
    if [[ ${#EXTRA_ARGS[@]} -gt 0 ]]; then
      CMD+=("${EXTRA_ARGS[@]}")
    fi
    CMD+=("$PROMPT")
  fi

  # Defesa em profundidade: garante que --bare nunca entre no comando final
  local token
  for token in "${CMD[@]}"; do
    if [[ "$token" == "--bare" || "$token" == --bare=* ]]; then
      fail "Erro interno de seguranca: flag '--bare' detectada na linha de comando final."
    fi
  done
}

main() {
  parse_args "$@"

  if [[ "$MODE" == "validate-settings" ]]; then
    validate_settings_and_hooks
    exit 0
  fi

  check_linux_wsl2
  scrub_windows_interop_from_path
  validate_settings_and_hooks
  check_sandbox_prerequisites
  export_autonomous_env

  if [[ "$MODE" == "check" ]]; then
    log_info "Ambiente pronto para modo autonomo (engine=${ENGINE}, CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=${CLAUDE_CODE_SUBPROCESS_ENV_SCRUB}, CLAUDE_CODE_STOP_HOOK_BLOCK_CAP=${CLAUDE_CODE_STOP_HOOK_BLOCK_CAP})."
    exit 0
  fi

  if [[ -z "$PROMPT" ]]; then
    if [[ "$MODE" == "dry-run" ]]; then
      PROMPT="<PROMPT_DA_TAREFA>"
    else
      fail "Informe --prompt \"...\" ou --prompt-file <arquivo> para executar o loop autonomo."
    fi
  fi

  build_command

  if [[ "$MODE" == "dry-run" ]]; then
    log_info "DRY-RUN (nenhum agente foi executado):"
    printf '  CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=%s\n' "$CLAUDE_CODE_SUBPROCESS_ENV_SCRUB"
    printf '  CLAUDE_CODE_STOP_HOOK_BLOCK_CAP=%s\n' "$CLAUDE_CODE_STOP_HOOK_BLOCK_CAP"
    printf '  CLAUDE_PROJECT_DIR=%s\n' "$CLAUDE_PROJECT_DIR"
    printf '  CMD:'
    printf ' %q' "${CMD[@]}"
    printf '\n'
    exit 0
  fi

  cd "$REPO_ROOT"
  exec "${CMD[@]}"
}

main "$@"
