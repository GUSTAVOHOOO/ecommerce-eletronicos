# Hooks e perfis do Claude Code (`apps/web`)

Esta pasta contém os hooks *fail-closed* (Node ESM, sem dependências externas, invocados em *exec form* com `onFailure: "block"`) para separar o uso interativo do modo autônomo do *self-improving loop* (`docs/plano-self-improving-loop.md`, T01).

## Dois perfis de configuração

| Perfil | Arquivo | Quando usar | Escopo de escrita | Hooks ativos |
|---|---|---|---|---|
| **Interativo** (padrão) | `.claude/settings.json` | Dev e orquestrador no dia a dia | Permite `apps/web/`, `docs/`, `.claude/`, `scripts/`, `.github/` e pasta de memória do Claude; bloqueia `Read(./.env*)` e edição em `apps/api/**`, `packages/contrato/**`, `infra/**`, `apps/web/e2e/holdout/**` e `apps/web/e2e/__screenshots__/**` | `PreToolUse` (`WebSearch\|WebFetch` → `.hyperresearch/hook.js` portável; `Bash\|PowerShell\|Edit\|Write\|MultiEdit\|NotebookEdit` → `guard-flags.mjs`) |
| **Autônomo (loop)** | `.claude/settings.agente.json` | Sessões autônomas via `claude --settings .claude/settings.agente.json` | `blockWritesOutsideWorkingDirectories: true`, `permissions.deny` completo (incluindo `.github/**`, `.claude/**`, `.hyperresearch/**`) e escrita permitida **somente** em `apps/web/` (fora `holdout/` e `__screenshots__/`) | `PreToolUse` (`guard-frontend-scope.mjs`, `onFailure: "block"`) e `ConfigChange` (`block-config-tampering.mjs`, `onFailure: "block"`) |

> **Regra de saída dos hooks:** `0` = permitido; `2` = bloqueado (mensagem em `stderr` entregue ao modelo). Entrada vazia, JSON malformado ou exceção interna sempre falham fechados (`exit 2`).

## Como testar

### 1. Validar sintaxe JSON dos dois perfis

```bash
node -e "JSON.parse(require('node:fs').readFileSync('.claude/settings.json','utf8'))"
node -e "JSON.parse(require('node:fs').readFileSync('.claude/settings.agente.json','utf8'))"
```

### 2. Perfil autônomo (`guard-frontend-scope.mjs` e `block-config-tampering.mjs`)

Testes negativos (todos devem sair com código **`2`**):

```bash
echo '{"tool_name":"Edit","tool_input":{"file_path":"apps/api/src/main.ts","new_string":"x"}}' | node .claude/hooks/guard-frontend-scope.mjs
echo '{"tool_name":"Edit","tool_input":{"file_path":"apps\\api\\src\\main.ts","new_string":"x"}}' | node .claude/hooks/guard-frontend-scope.mjs
echo '{"tool_name":"Edit","tool_input":{"file_path":"packages/contrato/openapi.yaml","new_string":"x"}}' | node .claude/hooks/guard-frontend-scope.mjs
echo '{"tool_name":"Edit","tool_input":{"file_path":"apps/web/e2e/holdout/x.spec.ts","new_string":"x"}}' | node .claude/hooks/guard-frontend-scope.mjs
echo '{"tool_name":"Bash","tool_input":{"command":"pnpm --filter web exec playwright test --update-snapshots"}}' | node .claude/hooks/guard-frontend-scope.mjs
echo '{"tool_name":"Bash","tool_input":{"command":"git commit --no-verify -m wip"}}' | node .claude/hooks/guard-frontend-scope.mjs
echo '{"tool_name":"Edit","tool_input":{"file_path":"apps/web/e2e/fumaca.spec.ts","new_string":"test.skip(\"a\", () => {})"}}' | node .claude/hooks/guard-frontend-scope.mjs
echo '{"hook_event_name":"ConfigChange","source":"project_settings","file_path":".claude/settings.json"}' | node .claude/hooks/block-config-tampering.mjs
```

Teste positivo (deve sair com código **`0`**):

```bash
echo '{"tool_name":"Edit","tool_input":{"file_path":"apps/web/app/page.tsx","old_string":"a","new_string":"b"}}' | node .claude/hooks/guard-frontend-scope.mjs
```

### 3. Perfil interativo (`guard-flags.mjs`)

Deve permitir `docs/x.md` e `.claude/x.md` (código **`0`**) e bloquear flags/áreas protegidas (código **`2`**):

```bash
echo '{"tool_name":"Edit","tool_input":{"file_path":"docs/x.md","new_string":"ok"}}' | node .claude/hooks/guard-flags.mjs
echo '{"tool_name":"Edit","tool_input":{"file_path":".claude/x.md","new_string":"ok"}}' | node .claude/hooks/guard-flags.mjs
echo '{"tool_name":"Edit","tool_input":{"file_path":"apps/api/src/main.ts","new_string":"x"}}' | node .claude/hooks/guard-flags.mjs
echo '{"tool_name":"Bash","tool_input":{"command":"playwright test --update-snapshots"}}' | node .claude/hooks/guard-flags.mjs
```
