# Proposta de CI: Workflow *Two-Job* Seguro para PRs de Agente (T15b)

> **Status:** Proposta para revisão e aprovação de Caio Macedo (`@maiocacedo`) — **`PRECISA DO CAIO`**.
> **Escopo desta entrega:**
> - **Implementado e testado:** [`scripts/front-loop/validar-patch-front.mjs`](../../scripts/front-loop/validar-patch-front.mjs) e sua suíte [`scripts/front-loop/validar-patch-front.test.mjs`](../../scripts/front-loop/validar-patch-front.test.mjs).
> - **Proposta documentada:** YAML completo de `.github/workflows/web-agent-pr.yml` na Seção 3 abaixo; **nenhum arquivo em `.github/**`, `apps/api/**`, `packages/contrato/**` ou `apps/web/**` foi criado ou editado** e **nenhum PR foi aberto**.
> **Base técnica:** [`docs/plano-self-improving-loop.md`](../plano-self-improving-loop.md) (T15b), [`docs/pesquisa/05-self-improving-loop-frontend.md`](../pesquisa/05-self-improving-loop-frontend.md) (§6.6 Camada 4), [`docs/piloto-loop/proposta-codeowners-rulesets.md`](proposta-codeowners-rulesets.md) (T06) e [`docs/piloto-loop/proposta-caio-ci.md`](proposta-caio-ci.md) (T15a).

---

## 1. Justificativa: por que a arquitetura *two-job* (Camada 4)

### 1.1 O problema do workflow *single-job* com agente

Executar um agente de código no GitHub Actions dentro do mesmo job que detém `contents: write` e `pull-requests: write` concentra três riscos na mesma superfície de execução:

1. **Escape de escopo remoto:** se um erro de modelo ou *prompt injection* editar arquivos em `apps/api/`, `packages/contrato/`, `.github/`, `pnpm-lock.yaml` ou `apps/web/e2e/holdout/`, um job único com permissão de escrita consegue fazer `git push` diretamente dessa alteração para o repositório.
2. **Exfiltração de credenciais ou adulteração de ambiente:** qualquer chave exposta em `env:` no mesmo processo em que o agente executa comandos shell pode ser lida por subprocessos (`env`, `printenv`, `node`).
3. **Ausência de *Push Rulesets* no plano pessoal:** conforme levantado na T06 ([`proposta-codeowners-rulesets.md`](proposta-codeowners-rulesets.md) §4.2 e §5), o recurso *Push Rulesets (`Restrict file paths`)* do GitHub exige plano pago **Team/Enterprise** em organização. Em repositório de conta pessoal (`GUSTAVOHOOO/ecommerce-eletronicos`), a contenção remota de caminhos precisa ser garantida pela **Camada 4** antes de qualquer `git push`.

### 1.2 Separação estrita de privilégios entre Job 1 e Job 2

O workflow proposto divide a automação em dois jobs isolados em runners `ubuntu-latest` independentes, sob `permissions: {}` no nível global:

| Controle de segurança | Job 1 — `generate_fix` (geração do patch) | Job 2 — `open_pr` (validação + abertura de PR) |
|---|---|---|
| **Permissões `GITHUB_TOKEN`** | `contents: read` exclusivamente (`persist-credentials: false` no checkout) | `contents: write` + `pull-requests: write` (escopo mínimo para push em branch prefixada + Draft PR) |
| **Segredos em `env:`** | **Nenhum** (zero `GH_TOKEN`, zero credenciais de banco/deploy, zero `OPENAI_API_KEY`/`ANTHROPIC_API_KEY` em `env:`) | **Zero segredos de LLM** em todo o job (nem em `env:`, nem em `with:`); apenas `GH_TOKEN: ${{ github.token }}` efêmero no passo de criação do PR |
| **Credencial de inferência** | Passada **somente** via input `with.openai-api-key` da `openai/codex-action@v1` (proxy interno isolado, nunca exposta ao ambiente do agente) | **Totalmente ausente** |
| **Contenção de execução** | `safety-strategy: drop-sudo`, `sandbox: workspace-write`, `allow-users: GUSTAVOHOOO,maiocacedo` + gate explícito de `github.actor` | Runner limpo com checkout do `base_sha` confiável (não herda filesystem nem hooks git do Job 1) |
| **Validação de fronteira** | Pré-validação *fail-fast* após restaurar `validar-patch-front.mjs` de `HEAD` com `git -c core.hooksPath=/dev/null` | **Validação autoritativa** a partir do código limpo da branch base + checagem de integridade SHA-256 + `--check-apply` + `--max-loc` |
| **Saída produzida** | Artefato efêmero `agent.patch` (`retention-days: 1`) + `patch_sha256` | Branch prefixada (`codex/*` ou `claude/*`, nunca `main`) + **Draft PR** para revisão humana (sem auto-merge) |

> **Nota sobre uso de segredo no Job 1:** o Job 1 **não** recebe nenhum segredo de escrita GitHub, nenhum segredo de infraestrutura/banco e **nenhuma variável secreta em `env:`**. A única referência a `secrets.OPENAI_API_KEY` ocorre no input `with.openai-api-key` da `openai/codex-action@v1`, que encaminha as chamadas por proxy local antes de derrubar privilégios (`drop-sudo`) — seguindo exatamente a orientação da Seção `6.6` da pesquisa (*"sem `OPENAI_API_KEY` no job"*). Se você e Gustavo preferirem **não cadastrar `OPENAI_API_KEY` no repositório durante o piloto**, o mesmo validador `scripts/front-loop/validar-patch-front.mjs` já funciona localmente no fluxo WSL2 (`run-autonomous-wsl.sh`) e podemos manter este workflow desativado ou restrito a testes manuais até decidirmos habilitar o motor remoto.

### 1.3 Mitigações adicionais contra vetores conhecidos de CI

- **Anti-*script injection*:** nenhum valor de `inputs.*` ou `github.*` é interpolado diretamente dentro de blocos `run:`; todos entram via `env:` e o prompt é gravado em `/tmp/agent-prompt.txt` com `printf '%s'`.
- **Anti-tampering de hooks git e do validador:** no Job 1, os comandos pós-agente usam `git -c core.hooksPath=/dev/null` (evitando execução de eventual hook plantado em `.git/hooks/`), restauram `scripts/front-loop/validar-patch-front.mjs` a partir de `HEAD` antes da pré-checagem e, principalmente, **o Job 2 revalida o patch em runner limpo** com o validador vindo do `base_sha` original.
- **Captura total de arquivos novos (incluindo fora de `apps/web/`):** no Job 1, `git add -N -- .` registra *intent-to-add* em todo arquivo não rastreado antes de gerar `agent.patch` (`git diff --binary --full-index HEAD`). Se o agente tentar criar um arquivo novo em `apps/api/` ou `.github/`, ele aparece no patch e é bloqueado imediatamente por `validar-patch-front.mjs`.
- **Integridade do artefato entre jobs:** o Job 1 calcula o `sha256sum` de `agent.patch` e o exporta como `outputs.patch_sha256`; o Job 2 baixa o artefato fora da árvore git (`/tmp/agent-patch`) e aborta se o hash divergir.
- **Proteção contra disparo automático sem leitura humana:** o PR é aberto como **Draft** usando o `GITHUB_TOKEN` padrão (sem PAT extra). Como o GitHub Actions não dispara `pull_request` automaticamente para eventos gerados por `GITHUB_TOKEN`, nenhum PR de agente aciona cascades ou auto-merge sozinho — o humano revisa o Draft PR e o marca como *Ready for review* (ou sincroniza) para disparar o `ci.yml` completo (`qualidade-e-contrato`, `oasdiff`, `web-e2e`).

---

## 2. Validador implementado: `scripts/front-loop/validar-patch-front.mjs`

O script [`scripts/front-loop/validar-patch-front.mjs`](../../scripts/front-loop/validar-patch-front.mjs) já está implementado sem dependências externas (apenas Node built-ins + `git`) e coberto por [`scripts/front-loop/validar-patch-front.test.mjs`](../../scripts/front-loop/validar-patch-front.test.mjs).

### 2.1 Contrato de CLI e códigos de saída

```bash
node scripts/front-loop/validar-patch-front.mjs <caminho-patch.diff | -> [--check-apply] [--max-loc <n>] [--json]
```

- **Exit `0` (aceito):** patch válido, não vazio, sem modos proibidos, com **todos** os arquivos alterados (incluindo origem e destino de *renames*/*copies*) estritamente dentro das pastas permitidas de `apps/web/`.
- **Exit `2` (recusado — *fail-closed*):** qualquer violação de escopo, modo proibido, arquivo inexistente, patch vazio/malformado, conflito em `--check-apply`, estouro de `--max-loc`, argumento inválido ou erro interno.

> **Alinhamento de código de saída (desvio explícito do texto inicial do plano):** o resumo inicial da T15b em `docs/plano-self-improving-loop.md` citava exit `1` para casos inválidos; a especificação executável desta tarefa padronizou **`exit 2` para recusa** (mesma convenção *fail-closed* de `.claude/hooks/guard-frontend-scope.mjs` e `scripts/front-loop/cadencia1-check.mjs`), mantendo qualquer exit não-zero bloqueante no shell e no GitHub Actions.

### 2.2 Política de caminhos (allowlist estrita + recusas categorizadas)

- **Pastas permitidas (allowlist exata sob `apps/web/`, conforme `STACK-01`):**
  - `apps/web/app/`
  - `apps/web/components/`
  - `apps/web/lib/`
  - `apps/web/__tests__/`
  - `apps/web/e2e/` *(exceto `holdout/` e `__screenshots__/`)*
  - `apps/web/public/`
- **Recusas explícitas com código e mensagem diagnóstica clara:**
  - `HOLDOUT_PROIBIDO`: qualquer segmento `holdout` (case-insensitive), ex.: `apps/web/e2e/holdout/a.spec.ts`.
  - `SCREENSHOTS_PROIBIDO`: qualquer segmento `__screenshots__` (case-insensitive), ex.: `apps/web/e2e/__screenshots__/a.png`.
  - `BACKEND_PROIBIDO`: `apps/api/**`.
  - `CONTRATO_PROIBIDO`: `packages/contrato/**` e `docs/contrato/**`.
  - `GITHUB_PROIBIDO`: `.github/**`.
  - `INFRA_PROIBIDA`: `infra/**`, `docker-compose*`, `Dockerfile*`.
  - `LOCKFILE_PROIBIDO` / `MANIFESTO_DEPENDENCIAS_PROIBIDO`: `pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `bun.lock*`, `pnpm-workspace.yaml`, `package.json`, `apps/web/package.json`.
  - `CONFIG_AGENTE_PROIBIDA`: `.claude/**`, `.codex/**`, `.agents/**`, `.gemini/**`, `.cursor/**`, `.hyperresearch/**`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.mcp.json` (em qualquer nível).
  - `CONFIG_FRONT_PROIBIDA`: `apps/web/eslint.config.*`, `apps/web/playwright.config.*`, `apps/web/next.config.*`, `apps/web/tsconfig*.json`, `apps/web/vitest.config.*`, `apps/web/vitest.setup.*`, `apps/web/lighthouserc.*`, `apps/web/stryker.config.*`, `apps/web/components.json`.
  - `STACK01_SRC_PROIBIDO`: `apps/web/src/**`.
  - `ARQUIVO_ENV_PROIBIDO`: qualquer `.env` ou `.env.*`.
  - `SYMLINK_PROIBIDO` / `SUBMODULO_PROIBIDO`: modos `120000` (symlink) e `160000` (gitlink/submódulo).
  - `TRAVESSIA_CAMINHO` / `BARRA_INVERTIDA` / `CAMINHO_ABSOLUTO`: segmentos `..` ou `.`, `\`, `/...` ou `C:/...`.
  - `FORA_ESCOPO_FRONT`: qualquer outro caminho fora da allowlist (ex.: `scripts/**`, `docs/**`, arquivos soltos na raiz ou em `apps/web/`).

### 2.3 Achado de segurança fechado durante os testes (`git apply --numstat` em *renames*)

Durante os testes negativos, verificou-se empiricamente que **`git apply --numstat -z` emite apenas o caminho de destino em um *rename*** (ao contrário de `git diff --numstat -z`), omitindo `rename from`. Um patch malicioso renomeando `apps/web/e2e/holdout/visual-design-system.spec.ts` → `apps/web/e2e/movido.spec.ts` (ou `apps/api/src/main.ts` → `apps/web/app/roubado.ts`) passaria despercebido se validássemos apenas `--numstat`.

Para fechar essa brecha, `validar-patch-front.mjs` combina **três camadas de inspeção**:
1. `git apply --numstat -z` (parser oficial do git para estatísticas de LOC e caminhos finais);
2. `git apply --summary` (detecção oficial de criação/alteração de symlinks `120000` e submódulos `160000`);
3. Auditoria estruturada de cabeçalhos de diff (rastreando contagem de linhas de cada hunk `@@` para ler apenas cabeçalhos reais `rename from/to`, `copy from/to`, `---`, `+++` e modos `120xxx`/`160xxx` sem falsos positivos no corpo do diff).

---

## 3. `.github/workflows/web-agent-pr.yml` PROPOSTO completo

> **Atenção:** este arquivo **não foi criado** em `.github/workflows/`. Após aprovação do Caio, será entregue em PR dedicado para revisão de `@maiocacedo`.

```yaml
name: Web Agent PR (Two-Job)

on:
  workflow_dispatch:
    inputs:
      branch_prefix:
        description: Prefixo da branch do agente (codex ou claude)
        required: true
        type: choice
        default: codex
        options:
          - codex
          - claude
      task_id:
        description: Identificador da micro-tarefa (ex. MT-05)
        required: true
        type: string
      branch_slug:
        description: Slug curto da branch (letras minusculas, numeros e hifen)
        required: true
        type: string
      commit_type:
        description: Tipo Conventional Commits para o commit do front-end
        required: true
        type: choice
        default: feat
        options:
          - feat
          - fix
          - refactor
          - test
          - chore
      prompt:
        description: Instrucao objetiva da micro-tarefa (restrita a apps/web/)
        required: true
        type: string
      base_branch:
        description: Branch base para gerar o patch e abrir o PR
        required: false
        type: string
        default: main
      max_loc:
        description: Teto maximo de linhas alteradas (adicoes + remocoes) aceitas no patch
        required: false
        type: string
        default: "250"

# Principio do menor privilegio: nenhuma permissao herdada no nivel do workflow.
permissions: {}

concurrency:
  group: web-agent-pr-${{ inputs.task_id || github.run_id }}
  cancel-in-progress: false

jobs:
  # Job 1: somente leitura no repositorio, zero segredos em env:, drop-sudo e allow-users.
  # Produz apenas o artefato agent.patch + checksum SHA-256.
  generate_fix:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    permissions:
      contents: read
    outputs:
      patch_sha256: ${{ steps.export_patch.outputs.patch_sha256 }}
      base_sha: ${{ steps.base_ref.outputs.base_sha }}
      branch_name: ${{ steps.guard_inputs.outputs.branch_name }}
      base_branch: ${{ steps.guard_inputs.outputs.base_branch }}
      task_id: ${{ steps.guard_inputs.outputs.task_id }}
      commit_type: ${{ steps.guard_inputs.outputs.commit_type }}
      max_loc: ${{ steps.guard_inputs.outputs.max_loc }}

    steps:
      - name: Validar mantenedor autorizado e sanitizar parametros de entrada
        id: guard_inputs
        env:
          ACTOR: ${{ github.actor }}
          RAW_PREFIX: ${{ inputs.branch_prefix }}
          RAW_TASK_ID: ${{ inputs.task_id }}
          RAW_SLUG: ${{ inputs.branch_slug }}
          RAW_COMMIT_TYPE: ${{ inputs.commit_type }}
          RAW_BASE_BRANCH: ${{ inputs.base_branch }}
          RAW_MAX_LOC: ${{ inputs.max_loc }}
          RUN_ID: ${{ github.run_id }}
        run: |
          set -euo pipefail

          case "$ACTOR" in
            GUSTAVOHOOO|maiocacedo) ;;
            *)
              echo "::error::Usuario '${ACTOR}' nao autorizado a acionar o workflow de agente do front-end."
              exit 1
              ;;
          esac

          case "$RAW_PREFIX" in
            codex|claude) ;;
            *)
              echo "::error::Prefixo de branch invalido: '${RAW_PREFIX}' (permitido: codex ou claude)."
              exit 1
              ;;
          esac

          case "$RAW_COMMIT_TYPE" in
            feat|fix|refactor|test|chore) ;;
            *)
              echo "::error::Tipo de commit invalido: '${RAW_COMMIT_TYPE}'."
              exit 1
              ;;
          esac

          if ! [[ "$RAW_TASK_ID" =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$ ]]; then
            echo "::error::task_id invalido: '${RAW_TASK_ID}' (use apenas letras, numeros, ponto, hifen ou sublinhado)."
            exit 1
          fi

          if ! [[ "$RAW_SLUG" =~ ^[a-z0-9][a-z0-9-]{1,40}$ ]]; then
            echo "::error::branch_slug invalido: '${RAW_SLUG}' (use apenas [a-z0-9-], 2 a 41 caracteres)."
            exit 1
          fi

          BASE_BRANCH="${RAW_BASE_BRANCH:-main}"
          if ! [[ "$BASE_BRANCH" =~ ^[A-Za-z0-9._/-]{1,80}$ ]] || [[ "$BASE_BRANCH" == *".."* ]]; then
            echo "::error::base_branch invalida: '${BASE_BRANCH}'."
            exit 1
          fi

          MAX_LOC="${RAW_MAX_LOC:-250}"
          if ! [[ "$MAX_LOC" =~ ^[1-9][0-9]{0,3}$ ]] || [ "$MAX_LOC" -gt 500 ]; then
            echo "::error::max_loc invalido: '${MAX_LOC}' (esperado inteiro entre 1 e 500)."
            exit 1
          fi

          BRANCH_NAME="${RAW_PREFIX}/${RAW_SLUG}-${RUN_ID}"

          {
            echo "branch_name=${BRANCH_NAME}"
            echo "base_branch=${BASE_BRANCH}"
            echo "task_id=${RAW_TASK_ID}"
            echo "commit_type=${RAW_COMMIT_TYPE}"
            echo "max_loc=${MAX_LOC}"
          } >> "$GITHUB_OUTPUT"

      # persist-credentials: false impede que o token de leitura fique salvo em .git/config
      - name: Checkout somente leitura da branch base
        uses: actions/checkout@v7
        with:
          ref: ${{ steps.guard_inputs.outputs.base_branch }}
          persist-credentials: false

      - name: Registrar commit base imutavel
        id: base_ref
        run: |
          set -euo pipefail
          echo "base_sha=$(git rev-parse HEAD)" >> "$GITHUB_OUTPUT"

      - uses: pnpm/action-setup@v6
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: pnpm

      - name: Instalar dependencias do workspace (lockfile congelado)
        run: pnpm install --frozen-lockfile

      - name: Preparar prompt sanitizado em arquivo (escopo estrito apps/web/)
        env:
          TASK_ID: ${{ steps.guard_inputs.outputs.task_id }}
          MAX_LOC: ${{ steps.guard_inputs.outputs.max_loc }}
          USER_PROMPT: ${{ inputs.prompt }}
        run: |
          set -euo pipefail
          {
            printf 'Contexto operacional obrigatorio (Camada 4 — apps/web):\n'
            printf -- '- Micro-tarefa: %s\n' "$TASK_ID"
            printf -- '- Edite SOMENTE arquivos dentro das pastas permitidas de apps/web/: app/, components/, lib/, __tests__/, e2e/ (exceto holdout/ e __screenshots__/) e public/.\n'
            printf -- '- NUNCA toque apps/api/, packages/contrato/, docs/contrato/, infra/, .github/, pnpm-lock.yaml, package.json, configs de agente (.claude/, AGENTS.md, CLAUDE.md) ou configs de guardrail (eslint/playwright/next/tsconfig).\n'
            printf -- '- Nao crie apps/web/src/ (STACK-01) nem flags experimental.* (DEC-10).\n'
            printf -- '- Mantenha o diff total em ate %s linhas alteradas.\n' "$MAX_LOC"
            printf -- '- Antes de concluir, rode verificacoes locais rapidas (pnpm --filter web typecheck, lint e test).\n\n'
            printf 'Instrucao da tarefa:\n%s\n' "$USER_PROMPT"
          } > /tmp/agent-prompt.txt

      # Unico ponto com credencial de inferencia: passada exclusivamente via input `with:`
      # (nunca em `env:`), com proxy interno isolado, drop-sudo e allow-users restrito.
      - name: Executar agente em sandbox (Codex Action com drop-sudo)
        uses: openai/codex-action@v1
        with:
          openai-api-key: ${{ secrets.OPENAI_API_KEY }}
          sandbox: workspace-write
          safety-strategy: drop-sudo
          allow-users: GUSTAVOHOOO,maiocacedo
          prompt-file: /tmp/agent-prompt.txt

      # Captura todas as alteracoes (inclusive arquivos novos fora de apps/web/),
      # restaura o validador de HEAD sem rodar hooks git e executa pre-validacao fail-fast.
      - name: Exportar agent.patch e executar pre-validacao fail-fast
        id: export_patch
        env:
          MAX_LOC: ${{ steps.guard_inputs.outputs.max_loc }}
        run: |
          set -euo pipefail
          git -c core.hooksPath=/dev/null add -N -- .
          git -c core.hooksPath=/dev/null diff --binary --full-index HEAD > /tmp/agent.patch

          if [ ! -s /tmp/agent.patch ]; then
            echo "::error::Agente nao produziu alteracoes; nenhum patch gerado."
            exit 2
          fi

          # Restaura o script confiavel a partir de HEAD caso o workspace tenha sido alterado
          git -c core.hooksPath=/dev/null checkout HEAD -- scripts/front-loop/validar-patch-front.mjs
          node scripts/front-loop/validar-patch-front.mjs /tmp/agent.patch --max-loc "$MAX_LOC"

          PATCH_SHA256="$(sha256sum /tmp/agent.patch | awk '{print $1}')"
          echo "patch_sha256=${PATCH_SHA256}" >> "$GITHUB_OUTPUT"

      - name: Enviar artefato efemero agent.patch para o Job 2
        uses: actions/upload-artifact@v4
        with:
          name: agent-patch-${{ github.run_id }}
          path: /tmp/agent.patch
          retention-days: 1
          if-no-files-found: error

  # Job 2: runner limpo, ZERO segredos de LLM (nem OPENAI_API_KEY nem ANTHROPIC_API_KEY).
  # Revalida o patch de forma autoritativa usando o script da branch base antes de aplicar e abrir Draft PR.
  open_pr:
    needs: [generate_fix]
    runs-on: ubuntu-latest
    timeout-minutes: 10
    permissions:
      contents: write
      pull-requests: write

    steps:
      - name: Checkout limpo do commit base confiavel
        uses: actions/checkout@v7
        with:
          ref: ${{ needs.generate_fix.outputs.base_sha }}
          fetch-depth: 1

      - uses: actions/setup-node@v7
        with:
          node-version: 24

      - name: Baixar artefato agent.patch fora da arvore git
        uses: actions/download-artifact@v4
        with:
          name: agent-patch-${{ github.run_id }}
          path: /tmp/agent-patch

      - name: Verificar integridade SHA-256 do patch
        env:
          EXPECTED_SHA: ${{ needs.generate_fix.outputs.patch_sha256 }}
        run: |
          set -euo pipefail
          ACTUAL_SHA="$(sha256sum /tmp/agent-patch/agent.patch | awk '{print $1}')"
          if [ -z "$EXPECTED_SHA" ] || [ "$ACTUAL_SHA" != "$EXPECTED_SHA" ]; then
            echo "::error::Divergencia de integridade SHA-256 em agent.patch (esperado=${EXPECTED_SHA}, obtido=${ACTUAL_SHA})."
            exit 2
          fi
          echo "Integridade SHA-256 confirmada: ${ACTUAL_SHA}"

      # Validacao autoritativa usando scripts/front-loop/validar-patch-front.mjs do commit base limpo.
      # Exit 0 = aceito; Exit 2 = recusado (aborta antes de qualquer escrita git ou abertura de PR).
      - name: Validar fronteira do patch de forma autoritativa (Camada 4)
        env:
          MAX_LOC: ${{ needs.generate_fix.outputs.max_loc }}
        run: |
          set -euo pipefail
          node scripts/front-loop/validar-patch-front.mjs /tmp/agent-patch/agent.patch --check-apply --max-loc "$MAX_LOC"

      - name: Aplicar patch validado, criar branch prefixada e enviar para origin
        env:
          BRANCH_NAME: ${{ needs.generate_fix.outputs.branch_name }}
          TASK_ID: ${{ needs.generate_fix.outputs.task_id }}
          COMMIT_TYPE: ${{ needs.generate_fix.outputs.commit_type }}
        run: |
          set -euo pipefail

          if [ "$BRANCH_NAME" = "main" ] || ! [[ "$BRANCH_NAME" =~ ^(codex|claude)/[a-z0-9][a-z0-9._-]{1,64}$ ]]; then
            echo "::error::Nome de branch recusado pela politica de prefixo: '${BRANCH_NAME}'."
            exit 2
          fi

          git checkout -b "$BRANCH_NAME"
          git apply --index /tmp/agent-patch/agent.patch

          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git commit -m "${COMMIT_TYPE}(web): aplicar patch validado (${TASK_ID})"
          git push origin "HEAD:refs/heads/${BRANCH_NAME}"

      - name: Abrir Draft PR para revisao humana (sem auto-merge)
        env:
          GH_TOKEN: ${{ github.token }}
          BRANCH_NAME: ${{ needs.generate_fix.outputs.branch_name }}
          BASE_BRANCH: ${{ needs.generate_fix.outputs.base_branch }}
          TASK_ID: ${{ needs.generate_fix.outputs.task_id }}
          COMMIT_TYPE: ${{ needs.generate_fix.outputs.commit_type }}
          PATCH_SHA256: ${{ needs.generate_fix.outputs.patch_sha256 }}
          RUN_URL: ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}
        run: |
          set -euo pipefail
          BODY="$(cat <<EOF
          ## Resumo
          PR aberto em modo **Draft** pelo workflow *two-job* \`web-agent-pr.yml\` (Camada 4) para a micro-tarefa \`${TASK_ID}\`.

          ## Evidencias de contencao (Camada 4)
          - Job 1 (\`generate_fix\`): \`contents: read\`, \`safety-strategy: drop-sudo\`, \`allow-users\` restrito aos mantenedores.
          - Job 2 (\`open_pr\`): runner limpo sem segredos de LLM; integridade \`SHA-256\` confirmada (\`${PATCH_SHA256}\`).
          - Validacao autoritativa \`scripts/front-loop/validar-patch-front.mjs --check-apply\`: **ACEITO (exit 0)** — mudancas restritas as pastas permitidas de \`apps/web/\`.
          - Execucao origem: ${RUN_URL}

          ## Proximo passo obrigatorio (revisao humana)
          1. Revisar o diff (confirmando ausencia de regressao e aderencia a \`STACK-01..06\` / \`DEC-10\`).
          2. Marcar como **Ready for review** (ou enviar commit de ajuste) para acionar o \`ci.yml\` completo (\`qualidade-e-contrato\`, \`oasdiff\`, \`web-e2e\`).
          3. Aprovar conforme \`CODEOWNERS\` particionado (T06) — **auto-merge desabilitado**.
          EOF
          )"

          gh pr create \
            --draft \
            --base "$BASE_BRANCH" \
            --head "$BRANCH_NAME" \
            --title "${COMMIT_TYPE}(web): ${TASK_ID} (patch validado de agente)" \
            --body "$BODY" \
            --reviewer GUSTAVOHOOO
```

---

## 4. Integração com T06 e T15a e trade-offs para decisão do Caio

### 4.1 Como a pilha completa fecha em conjunto

1. **T06 (`CODEOWNERS` particionado + Branch Ruleset `main`):** garante que PRs abertos por `github-actions[bot]` em `/apps/web/` exijam aprovação explícita de `@GUSTAVOHOOO` e que nenhum toque acidental em `/apps/api/` possa ser aprovado sem `@maiocacedo`.
2. **T15a (`ci.yml` com `qualidade-e-contrato`, `oasdiff` e `web-e2e`):** roda sobre o PR assim que o humano o tira de *Draft* / sincroniza, validando PostgreSQL 18 + API real + build de produção + a11y WCAG 2.2 AA + *holdouts* restaurados de `main` + `oasdiff`.
3. **T15b (`web-agent-pr.yml` + `validar-patch-front.mjs`):** garante remotamente que nenhum patch de agente saia das pastas permitidas de `apps/web/` antes mesmo de existir uma branch ou PR no repositório — suprindo a ausência de *Push Rulesets* em conta pessoal Free/Pro.

### 4.2 Três pontos abertos para decisão do Caio antes do PR

1. **Pinagem por SHA de commit vs. tags major (`@v7`, `@v6`, `@v4`, `@v1`):** o YAML acima mantém tags major no mesmo estilo de `.github/workflows/ci.yml` e da T15a para clareza do diff. Especialmente em `openai/codex-action@v1` (ação de terceiro que recebe `openai-api-key`), podemos pinar pelo **SHA completo de 40 caracteres** no momento de abrir o PR.
2. **Cadastro de `OPENAI_API_KEY` no GitHub Actions:** este workflow só precisa de `secrets.OPENAI_API_KEY` quando acionado manualmente via `workflow_dispatch`. Se preferirmos começar o piloto rodando agentes **somente localmente em WSL2** (`scripts/front-loop/run-autonomous-wsl.sh` + `node scripts/front-loop/validar-patch-front.mjs`), podemos aprovar o script agora e ativar o `.github/workflows/web-agent-pr.yml` apenas na fase em que decidirmos usar execuções remotas no Actions.
3. **Teto padrão de `max_loc: "250"` (teto rígido de entrada em `500`):** alinhado à regra `≤ 200–250 LOC/PR` do piloto (`docs/piloto-loop/baseline-marco1.md` §2). Podemos reduzir o teto máximo aceito no input de `500` para `250` se você preferir trava absoluta mesmo sob override manual.

---

## 5. Validações locais executadas nesta entrega

1. **Suíte positiva e negativa do validador (`scripts/front-loop/validar-patch-front.test.mjs`):**
   - Comando: `node --test scripts/front-loop/validar-patch-front.test.mjs`
   - Resultado: **PASS — 42/42 testes passando (`0` falhas)**, cobrindo:
     - **Positivos (`exit 0`):** edição em `apps/web/app/page.tsx`, múltiplas pastas permitidas (`app/`, `components/`, `lib/`, `__tests__/`, `e2e/`, `public/`), rename dentro das pastas permitidas, leitura via `stdin` (`-`) e `--check-apply` sobre arquivo real do repositório.
     - **Negativos (`exit 2`):** `apps/api/x.ts`, `apps/api/src/main.ts`, `packages/contrato/openapi.yaml`, `docs/contrato/erros.md`, `apps/web/e2e/holdout/a.spec.ts` (e case-insensitive `Holdout/`), `apps/web/e2e/__screenshots__/a.png`, `.github/workflows/ci.yml`, `.github/CODEOWNERS`, `pnpm-lock.yaml`, `package-lock.json`, `package.json`, `apps/web/package.json`, `.claude/settings.json`, `.claude/hooks/guard-frontend-scope.mjs`, `.codex/config.toml`, `AGENTS.md`, `apps/web/AGENTS.md`, `apps/web/app/CLAUDE.md`, `infra/postgres/init/01-papeis.sql`, `apps/web/eslint.config.mjs`, `apps/web/playwright.config.ts`, `apps/web/next.config.ts`, `apps/web/src/app/page.tsx`, `apps/web/.env.local`, `apps/web/app/.env`, `scripts/front-loop/validar-patch-front.mjs`, patch misto (válido + proibido), *renames* tentando tirar arquivo de `holdout/` ou `apps/api/`, symlinks (`120000`), submódulos (`160000`), travessia `../`, barra invertida `\`, caminho absoluto, patch vazio/malformado/ausente, conflito em `--check-apply` e estouro de `--max-loc`.
2. **Validação sintática e estrutural do YAML da Seção 3 (parsers já presentes em `node_modules/.pnpm`, sem instalar pacotes):**
   - Validado com **`js-yaml@4.3.2`** (`DEFAULT_SCHEMA`) e **`yaml@1.10.3`** — **PASS (`0` erros)**, confirmando programaticamente:
     - `permissions` global vazio (`{}`);
     - `jobs.generate_fix.permissions` estritamente `{ contents: 'read' }`, sem segredos em `env:`, com `safety-strategy: drop-sudo` e `allow-users: GUSTAVOHOOO,maiocacedo`;
     - `jobs.open_pr` com `needs: ['generate_fix']`, `permissions: { contents: 'write', 'pull-requests': 'write' }`, **zero ocorrências** de `OPENAI_API_KEY` ou `ANTHROPIC_API_KEY`, verificação `SHA-256` e chamada autoritativa a `node scripts/front-loop/validar-patch-front.mjs`.

---

## 6. Mensagem curta pronta para mandar ao Caio

> Fala Caio! Tudo certo?
>
> Fechei a proposta da **T15b** em `docs/piloto-loop/proposta-caio-web-agent-pr.md` para o workflow *two-job* de PRs de agente no front (`apps/web`) — não criei nada em `.github/` nem abri PR ainda.
>
> **O que já ficou pronto e testado no repo:**
> - Implementei `scripts/front-loop/validar-patch-front.mjs` (com 42 testes positivos e negativos rodando em Node): inspeciona o patch via `git apply --numstat` + `--summary` + cabeçalhos de diff (fechando inclusive o contorno de *rename* saindo de `apps/api/` ou `holdout/`), aceita **somente** as pastas permitidas de `apps/web/` (`app/`, `components/`, `lib/`, `__tests__/`, `e2e/` sem `holdout/`/`__screenshots__/`, `public/`) e recusa com **exit 2** qualquer toque em `apps/api/`, `packages/contrato/`, `.github/`, lockfile/manifestos, configs de agente, guardrails do front, `.env*`, symlinks ou submódulos.
>
> **Como funciona o `.github/workflows/web-agent-pr.yml` proposto:**
> 1. **Job 1 (`generate_fix`):** `permissions: contents: read`, `persist-credentials: false`, zero segredos em `env:`, gate de mantenedor (`GUSTAVOHOOO`/`maiocacedo`) + `openai/codex-action@v1` com `safety-strategy: drop-sudo` e `allow-users`. Só produz e faz upload de um artefato `agent.patch` (+ hash SHA-256).
> 2. **Job 2 (`open_pr`):** runner limpo **sem nenhuma chave de LLM** (`OPENAI_API_KEY`/`ANTHROPIC_API_KEY` ausentes), valida o SHA-256, revalida o patch com `validar-patch-front.mjs --check-apply` vindo do commit base limpo, aplica em branch prefixada (`codex/*` ou `claude/*`, nunca `main`) e abre **Draft PR** sem auto-merge.
>
> **Preciso só do teu ok em 3 pontos antes de abrir o PR dedicado:**
> 1. Topa essa arquitetura *two-job* como Camada 4 remota (substituindo *Push Rulesets* no nosso plano pessoal)?
> 2. Quer que eu já pine `openai/codex-action` (e `actions/*`) por commit SHA no PR?
> 3. Prefere já habilitar o workflow no Actions (com `OPENAI_API_KEY`) ou manter o validador ativo localmente primeiro e só subir o `.yml` depois de fecharmos a T06 + T15a?

---

## 7. Próximos passos após aprovação do Caio

1. Receber o ok do Caio nos 3 pontos da Seção 6 (arquitetura *two-job*, pinagem por SHA e momento de ativação do secret `OPENAI_API_KEY`).
2. Concluir o merge prévio da T06 (`.github/CODEOWNERS` particionado + Branch Ruleset `main`) e da T15a (`.github/workflows/ci.yml` com `oasdiff` e `web-e2e`).
3. Abrir PR dedicado a partir de `main` adicionando `.github/workflows/web-agent-pr.yml` para revisão e aprovação explícita de `@maiocacedo`.
4. Executar um teste manual (`workflow_dispatch`) com tarefa trivial em `apps/web/` confirmando a abertura em modo **Draft**, a recusa de patch fora de escopo (exit `2`) e o acionamento posterior do `ci.yml` completo.
