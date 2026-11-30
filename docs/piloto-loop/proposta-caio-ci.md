# Proposta de Extensão do CI: Dois Níveis (`verificacao-leve` vs. Completo na `main`), `oasdiff` e Job `web-e2e` Real (T15a + N1)

> **Status:** Proposta para revisão e aprovação de Caio Macedo (`@maiocacedo`) — **`PRECISA DO CAIO`**.
> **Escopo desta entrega:** documento de proposta, `.github/workflows/ci.yml` proposto completo e diff unificado aplicável; **nenhum arquivo em `.github/**`, `apps/api/**`, `packages/contrato/**` ou `apps/web/**` foi editado nesta proposta** e **nenhum PR foi aberto**.
> **Base técnica:** [`docs/plano-self-improving-loop.md`](../plano-self-improving-loop.md) (T15a), [`docs/piloto-loop/niveis-de-verificacao.md`](niveis-de-verificacao.md) (N1 — decisão de dois níveis: leve nas tarefas/branches, completo na `main`), [`docs/pesquisa/05-self-improving-loop-frontend.md`](../pesquisa/05-self-improving-loop-frontend.md) (§6.1, §6.3, §6.4 e §6.6), [`docs/piloto-loop/proposta-codeowners-rulesets.md`](proposta-codeowners-rulesets.md) (T06), [`docs/piloto-loop/alinhamento-prism-cookies.md`](alinhamento-prism-cookies.md) (T09b), [`scripts/front-loop/playwright-docker.sh`](../../scripts/front-loop/playwright-docker.sh) (T04), suíte a11y WCAG 2.2 AA (`apps/web/e2e/teclado-reflow.spec.ts`, T10) e *holdouts* (`apps/web/e2e/holdout/visual-design-system.spec.ts`, T12).

---

## 1. Diagnóstico do `.github/workflows/ci.yml` atual

### 1.1 Estado atual (91 linhas, 1 job único)

Hoje, `.github/workflows/ci.yml` executa apenas o job **`qualidade-e-contrato`** (`ubuntu-latest`, PostgreSQL 18 `postgres:18-alpine`, Node 24, `pnpm@10.19.0`), cobrindo:

1. `pnpm install --frozen-lockfile` e `pnpm audit --audit-level=high` (`RNF-SEG-23`);
2. `pnpm contrato:lint` (Redocly) + `pnpm contrato:gerar` + `git diff --exit-code packages/contrato/` (`RNF-COM-03`, `RNF-MAN-01`);
3. `pnpm lint` e `pnpm typecheck` no monorepo (`RNF-MAN-04`);
4. Inicialização de papéis PostgreSQL 18 (`01-papeis.sql`, `inspecao.sql`) e `pnpm --filter api --if-present db:migrate` (`D-70`, `RNF-MAN-06`);
5. `pnpm test` (Vitest no front + Jest no back), `pnpm --filter api test:rate-limit` e `pnpm --filter api --if-present test:e2e` contra PostgreSQL 18 real.

Esse job já é sólido e **permanece 100% preservado** nesta proposta.

### 1.2 Lacunas concretas que bloqueiam a Cadência 3 do loop

| # | Lacuna no `ci.yml` atual | Risco real para o monorepo (`apps/web` × `apps/api`) | Como esta proposta fecha a lacuna |
|---|---|---|---|
| **1** | **Sem checagem de *breaking changes* OpenAPI (`oasdiff`)** | Redocly valida sintaxe/estilo de `packages/contrato/openapi.yaml`, mas não impede remoção de campos/rotas ou mudança incompatível de tipo sem *major bump*, quebrando `apps/web` silenciosamente na `main`. | Novo job **`oasdiff`** usando `oasdiff/oasdiff-action/breaking@v0` contra a branch base, exigindo *major bump* em `info.version` para quebras e bloqueando `$ref` externos (anti-SSRF). |
| **2** | **Sem `pnpm --filter web build` nem `test:e2e` real** | Erros de build de produção do Next.js 16 (Server/Client boundary, `server-only`, env vars), regressões de a11y WCAG 2.2 AA (`T10`) e quebras de integração BFF → `apps/api` passam sem detecção no CI. | Novo job **`web-e2e`** em `ubuntu-latest` subindo PostgreSQL 18 + `apps/api` real + `pnpm --filter web build` + `pnpm --filter web test:e2e`. |
| **3** | **Sem execução nem proteção dos *holdouts* (`T12`)** | Sem restaurar `apps/web/e2e/holdout/` e `apps/web/e2e/__screenshots__/` da branch base antes de rodar `test:e2e:holdout`, um PR (ou agente) poderia enfraquecer oráculos ou trocar snapshots para forçar sinal verde. | Passo dedicado no job `web-e2e` restaura `apps/web/e2e/holdout/` e `apps/web/e2e/__screenshots__/` a partir de `origin/${github.base_ref}` em PRs antes de rodar `test:e2e:holdout`. |
| **4** | **Sem artefatos Playwright em falha** | Hoje `apps/web/playwright.config.ts` usa `reporter: [['list']]` (sem gerar `playwright-report/`). Em falha no CI, não há relatório HTML, *traces* (`retain-on-failure`), anexos `axe-incomplete-*.json` nem log da API para triagem. | Execução com `--reporter=list,html` (`PLAYWRIGHT_HTML_OPEN=never`), diretórios separados para `test:e2e` e `test:e2e:holdout` e `actions/upload-artifact@v4` em falha (`retention-days: 14`). |
| **5** | **Sem `permissions`, `concurrency` nem `timeout-minutes`** | Token padrão herda permissões amplas do repositório, múltiplos commits rápidos no mesmo PR empilham runners redundantes e um processo travado pode consumir até 6h de cota. | `permissions: contents: read` global, `concurrency` cancelando runs obsoletos fora da `main` (nunca na `main`) e `timeout-minutes` em cada job (`10`, `20`, `5`, `25`). |
| **6** | **Sem separação entre verificação leve (branches de tarefa) e completa (`main`)** | Rodar PostgreSQL 18 + `oasdiff` + Playwright E2E/holdouts em todo push intermediário pesa o feedback e consome minutos de CI desnecessariamente; por outro lado, não rodar nada em pushes de branch atrasa a detecção de erros simples de lint/tipo/unitários. | **Dois níveis no CI (N1):** `push` em branches fora da `main` executa apenas o job leve **`verificacao-leve`** (`pnpm lint`, `pnpm typecheck`, `pnpm test`); `pull_request` para `main` (e `push` na `main`) executa o conjunto completo (**`qualidade-e-contrato`** + **`oasdiff`** + **`web-e2e`**). |

### 1.3 Base já disponível no repositório reutilizada por esta proposta

- **T04 (Playwright portável):** `apps/web/playwright.config.ts` já removeu caminhos Windows, usa `trace: 'retain-on-failure'`, expõe projetos `mobile` (`375×812`) e `desktop` (`1280×800`) e `scripts/front-loop/playwright-docker.sh` suporta `PLAYWRIGHT_DOCKER_NETWORK=host`.
- **T06 (Governança):** [`proposta-codeowners-rulesets.md`](proposta-codeowners-rulesets.md) (§3.1) já alinhou exatamente os três nomes de *Required status checks* na `main`: `qualidade-e-contrato`, `oasdiff` e `web-e2e`.
- **T09a/T09b (Contrato e cookies `__Host-`):** [`alinhamento-prism-cookies.md`](alinhamento-prism-cookies.md) (§3.1 e §3.2) provou duas invariantes críticas já incorporadas no job `web-e2e`:
  1. `NODE_ENV=test` fica restrito **somente** ao processo da `apps/api` (nunca no nível do job), garantindo que o `next start` iniciado pelo Playwright rode com `NODE_ENV=production` e emita `__Host-acesso`, `__Host-renovacao` e `__Host-carrinho` com `Secure=true` (`TC-CON-05`).
  2. `APP_BASE_URL=http://127.0.0.1:3000` é idêntico na `apps/api`, no `apps/web` e em `PLAYWRIGHT_BASE_URL` (evitando perda de cookies `__Host-` em redirects entre `localhost` e `127.0.0.1`), enquanto `API_BASE_URL=http://127.0.0.1:3001/v1` fala direto com a API real (com `/v1`).
- **T10 (A11y, teclado e reflow):** `pnpm --filter web test:e2e` já executa `fumaca.spec.ts` e `teclado-reflow.spec.ts` (16 testes em 2 arquivos, `mobile` + `desktop`), anexando `axe-incomplete-*.json` via `testInfo.attach()`.
- **T12 (Holdouts):** `pnpm --filter web test:e2e` ignora `apps/web/e2e/holdout/**`, enquanto `pnpm --filter web run test:e2e:holdout` executa exclusivamente `holdout-mobile`, `holdout-tablet` e `holdout-desktop` (6 testes em `visual-design-system.spec.ts` com `updateSnapshots: 'none'`).

---

## 2. Justificativa detalhada de cada job proposto

### 2.1 Escopo global do workflow (`on`, `permissions` e `concurrency`)

- **Gatilhos em dois níveis (`on:`):**
  - `pull_request` com `branches: [main]` → dispara o **nível completo** (`qualidade-e-contrato` + `oasdiff` + `web-e2e`), mantendo exatamente os 3 *Required status checks* da `main` alinhados à T06.
  - `push` com `branches: ['**']` → se `github.ref == 'refs/heads/main'`, dispara o **nível completo**; em qualquer outra branch (`github.ref != 'refs/heads/main'`), dispara **somente** o nível leve (`verificacao-leve`).
- **`permissions: contents: read`:** princípio do menor privilégio. Nenhum job de validação do `ci.yml` escreve no repositório ou em PRs; o `oasdiff` gera anotações diretamente via *workflow commands* (`::error::`) sem precisar de `pull-requests: write`.
- **`concurrency` (`group: ci-${{ github.workflow }}-${{ github.event_name }}-${{ github.ref }}`, `cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}`):** em PRs e branches de tarefa iterativas, novos pushes cancelam runs obsoletos do mesmo evento/branch e poupam minutos de CI; na `main`, nunca cancela runs em andamento para preservar histórico completo de regressão.

### 2.2 Job `verificacao-leve` *(novo — nível leve em `push` para branches fora da `main`)*

- **Condição:** `if: github.event_name == 'push' && github.ref != 'refs/heads/main'`.
- **Função:** dar feedback rápido em branches de tarefa sem subir PostgreSQL 18, container Docker do `oasdiff`, `web build` nem Chromium/Playwright.
- **O que executa (`timeout-minutes: 10`):** `pnpm install --frozen-lockfile` (que já gera tipos de `@loja/contrato` via `postinstall`), `pnpm lint`, `pnpm typecheck` e `pnpm test` (testes unitários Vitest no front + Jest no back).
- **Não bloqueia `main`:** não entra como *Required status check* da `main`, pois em PRs para `main` o nível completo já cobre e supera esses checks.

### 2.3 Job `qualidade-e-contrato` *(existente — preservado, nível completo)*

- **Condição:** `if: github.event_name == 'pull_request' || github.ref == 'refs/heads/main'`.
- **O que muda:** apenas adição da guarda `if:` de nível completo e `timeout-minutes: 20` (além da herança de `permissions: contents: read`). Todos os 12 passos existentes (instalação congelada, auditoria `high+`, Redocly, `openapi-typescript` sem diff, lint, typecheck, PostgreSQL 18 + migrações, Vitest + Jest, `test:rate-limit` e `api test:e2e`) permanecem **inalterados**.
- **Motivo:** preservar integralmente a rede de segurança atual da `apps/api` e evitar qualquer risco de regressão nos checks já validados pelo Caio.

### 2.4 Job `oasdiff` *(novo — nível completo, proteção contratual OpenAPI 3.1 + anti-SSRF)*

- **Condição:** `if: github.event_name == 'pull_request' || github.ref == 'refs/heads/main'`.

- **Função:** detectar automaticamente *breaking changes* em `packages/contrato/openapi.yaml` comparando o PR contra `origin/${{ github.base_ref }}` (tipicamente `main`) e, em `push` para `main`, contra `github.event.before`.
- **Bloqueio duplo contra `$ref` externos (SSRF):**
  1. Verificação prévia com `grep -En` em `packages/contrato/openapi.yaml` falhando imediatamente se surgir qualquer `$ref` externo (`http://`, `https://`, `file:`, `../`, `./`) — hoje o contrato é 100% autocontido (0 ocorrências confirmadas).
  2. `allow-external-refs: false` explicitamente definido no passo `oasdiff/oasdiff-action/breaking@v0`, mantendo o padrão seguro contra SSRF e leitura arbitrária de arquivos no runner.
- **Regra de *major bump* em `info.version`:**
  - Extrai o número *major* de `info.version` na revisão base e no `HEAD` (atualmente `1.0.0` → major `1`).
  - Se `MAJOR_HEAD <= MAJOR_BASE` → passa `fail-on: ERR` ao `oasdiff`, **bloqueando** qualquer *breaking change* sem incremento de versão principal.
  - Se `MAJOR_HEAD > MAJOR_BASE` → passa `fail-on: WARN` e registra aviso explícito no `$GITHUB_STEP_SUMMARY` lembrando que a mudança ainda exige aprovação dupla de `@GUSTAVOHOOO` e `@maiocacedo` via `CODEOWNERS` (`ADR-0004`, `RNF-MAN-03`).
- **Por que extrair `.oasdiff-base-openapi.yaml` dentro do workspace:**
  - `oasdiff/oasdiff-action/breaking@v0` executa em **container Docker**, que monta `$GITHUB_WORKSPACE` (e não `/tmp` do host) e pode sofrer erro de `git safe.directory` com referências git diretas. Extrair o arquivo base para `.oasdiff-base-openapi.yaml` (e removê-lo em `if: always()`) evita ambos os problemas e funciona uniformemente em `pull_request` e `push`.
  - Todas as expressões `${{ github.* }}` são repassadas via `env:` (nunca interpoladas inline em `run:`), prevenindo *script injection*.

### 2.5 Job `web-e2e` *(novo — nível completo, integração real BFF + API + PostgreSQL 18 + holdouts)*

- **Condição:** `if: github.event_name == 'pull_request' || github.ref == 'refs/heads/main'`.

- **Função:** validar o build de produção real de `apps/web` conversando com `apps/api` compilada e conectada ao PostgreSQL 18 real (migrado e populado com `db:seed`), executando primeiro a suíte padrão/a11y (`T10`) e depois os *holdouts* imutáveis (`T12`).
- **Restauração de oráculos de `main` (anti-adulteração):**
  - Em `pull_request`, busca `origin/${{ github.base_ref }}` e, sempre que a branch base já contiver `apps/web/e2e/holdout/` e/ou `apps/web/e2e/__screenshots__/`, limpa a cópia local do PR e restaura exatamente a versão da branch base via `git checkout`.
  - Isso fecha a brecha de *reward hacking* / sabotagem de oráculos descrita na §2.2 e §6.6 da pesquisa: mesmo se um PR alterasse holdouts ou baselines, o CI testa contra a cópia imutável da `main`.
  - Guarda de bootstrap: se `origin/main` ainda não contiver `apps/web/e2e/holdout/` (caso exclusivo do PR inaugural que introduz a T12), o passo registra aviso no `$GITHUB_STEP_SUMMARY` em vez de abortar o próprio PR de implantação.
- **Cache e dependências do Playwright:**
  - `actions/cache@v4` guarda `~/.cache/ms-playwright` indexado por `runner.os` + `hashFiles('pnpm-lock.yaml')`.
  - `playwright install-deps chromium` roda sempre (bibliotecas de SO não ficam no cache de usuário), e `playwright install chromium` só roda em *cache miss* (com `PLAYWRIGHT_CACHE_HIT` via `env:`).
- **Banco real + compilação + subida controlada da API:**
  - Inicializa papéis `ecommerce_owner`/`ecommerce_app` (`D-70`), roda `pnpm --filter api db:migrate` e `pnpm --filter api db:seed` (idempotente, com credenciais efêmeras de teste para `SEED_ADMIN_*` e `STORAGE_DIR=/tmp/loja-ci-storage`).
  - Compila `pnpm --filter api build` e `pnpm --filter web build` com variáveis de ambiente de produção válidas (`API_BASE_URL=http://127.0.0.1:3001/v1`, `APP_BASE_URL=http://127.0.0.1:3000`, `SSE_MOCK_ENABLED="false"`).
  - Sobe `node dist/main.js` em background dentro de `apps/api` com `NODE_ENV=test` **isolado nesse passo**, salva o PID em `/tmp/api-ci.pid`, registra stdout/stderr em `/tmp/api-ci.log` e aguarda `GET http://127.0.0.1:3001/saude` retornar `200` (até 30 s, imprimindo `/tmp/api-ci.log` em falha).
- **Execução das suítes + artefatos em falha:**
  - `pnpm --filter web test:e2e -- --reporter=list,html` gera `apps/web/playwright-report/` e `apps/web/test-results/` (com *traces* `retain-on-failure` e anexos `axe-incomplete-*.json`).
  - `pnpm --filter web run test:e2e:holdout -- --reporter=list,html --output=test-results-holdout` usa `PLAYWRIGHT_HTML_OUTPUT_DIR=playwright-report-holdout` para não sobrescrever o relatório da suíte principal.
  - Em `if: always()`, encerra o processo Node da API (`/tmp/api-ci.pid`).
  - Em `if: ${{ !cancelled() && failure() }}`, sobe `apps/web/playwright-report/`, `apps/web/playwright-report-holdout/`, `apps/web/test-results/`, `apps/web/test-results-holdout/` e `/tmp/api-ci.log` via `actions/upload-artifact@v4` (`retention-days: 14`).

> **Nota opcional de *supply chain* (para decisão do Caio):** o YAML abaixo mantém tags major (`@v7`, `@v6`, `@v4`, `@v0`) no mesmo estilo do `ci.yml` atual para facilitar a leitura do diff. Se preferir endurecer contra mutação de tags de terceiros, podemos pinar `oasdiff/oasdiff-action/breaking`, `actions/cache` e `actions/upload-artifact` pelo commit SHA completo no momento de abrir o PR.

---

## 3. `.github/workflows/ci.yml` PROPOSTO completo

```yaml
name: CI

on:
  pull_request:
    branches: [main]
  push:
    branches: ['**']

permissions:
  contents: read

concurrency:
  group: ci-${{ github.workflow }}-${{ github.event_name }}-${{ github.ref }}
  cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}

jobs:
  verificacao-leve:
    if: github.event_name == 'push' && github.ref != 'refs/heads/main'
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v7

      - uses: pnpm/action-setup@v6
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: pnpm

      - name: Instalar dependências (lockfile congelado)
        run: pnpm install --frozen-lockfile

      - name: Lint e Typecheck
        run: |
          pnpm lint
          pnpm typecheck

      - name: Testes unitários (web + api)
        run: pnpm test

  qualidade-e-contrato:
    if: github.event_name == 'pull_request' || github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    timeout-minutes: 20
    services:
      postgres:
        image: postgres:18-alpine
        env:
          POSTGRES_USER: postgres
          POSTGRES_PASSWORD: postgres_super_ci
          POSTGRES_DB: ecommerce
          TZ: UTC
        ports:
          - 5432:5432
        options: >-
          --health-cmd="pg_isready -U postgres -d ecommerce"
          --health-interval=5s
          --health-timeout=3s
          --health-retries=10

    steps:
      - uses: actions/checkout@v7

      - uses: pnpm/action-setup@v6
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: pnpm

      # 1. Instalação estrita pelo lockfile e auditoria de segurança (RNF-SEG-23)
      - name: Instalar dependências (lockfile congelado)
        run: pnpm install --frozen-lockfile

      - name: Auditoria de vulnerabilidades (nível high+)
        run: pnpm audit --audit-level=high

      # 2. Validação OpenAPI 3.1 + verificação de tipos gerados sem diff (RNF-COM-03, RNF-MAN-01)
      - name: Validar contrato OpenAPI 3.1 com Redocly
        run: pnpm contrato:lint

      - name: Conferir tipos gerados de @loja/contrato sem divergência
        run: |
          pnpm contrato:gerar
          git diff --exit-code packages/contrato/

      # 3. Lint e checagem de tipos em todo o monorepo (RNF-MAN-04)
      - name: Lint e Typecheck
        run: |
          pnpm lint
          pnpm typecheck

      # 4. Inicializar papéis do PostgreSQL 18 e rodar migrações como ecommerce_owner (D-70, RNF-MAN-06)
      - name: Inicializar papéis PostgreSQL 18 e migrar esquema
        env:
          PGPASSWORD: postgres_super_ci
          DATABASE_URL_MIGRATIONS: postgresql://ecommerce_owner:ecommerce_owner_dev@localhost:5432/ecommerce
          DATABASE_URL_API: postgresql://ecommerce_app:ecommerce_app_dev@localhost:5432/ecommerce
        run: |
          psql -h localhost -U postgres -d ecommerce -f infra/postgres/init/01-papeis.sql
          psql -h localhost -U postgres -d ecommerce -f infra/postgres/inspecao.sql
          pnpm --filter api --if-present db:migrate

      # 5. Testes unitários (Vitest no front + Jest no back) e e2e da API contra PostgreSQL 18 real
      - name: Testes unitários (web + api)
        run: pnpm test

      - name: Testes HTTP do limite global da API
        run: pnpm --filter api test:rate-limit

      - name: Testes ponta a ponta da API (PostgreSQL real + validação de contrato)
        env:
          NODE_ENV: test
          AUTH_E2E_DATABASE: "1"
          DATABASE_URL_MIGRATIONS: postgresql://ecommerce_owner:ecommerce_owner_dev@localhost:5432/ecommerce
          DATABASE_URL_API: postgresql://ecommerce_app:ecommerce_app_dev@localhost:5432/ecommerce
          JWT_SECRET: ci_jwt_secret_apenas_para_testes_automatizados_0123456789abcdef
          WEBHOOK_HMAC_SECRET: ci_webhook_secret_apenas_para_testes_automatizados_abcdef0123
          BFF_PROXY_SHARED_SECRET: ci_bff_proxy_secret_apenas_para_testes_automatizados_fedcba98
          APP_BASE_URL: http://localhost:3000
          SMTP_HOST: localhost
          SMTP_PORT: "1025"
          SMTP_FROM: nao-responda@loja-eletronicos.local
          STORAGE_DIR: /tmp/loja-ci-storage
          VIACEP_BASE_URL: http://localhost:19999/ws
        run: pnpm --filter api --if-present test:e2e

  oasdiff:
    if: github.event_name == 'pull_request' || github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v7

      # Defesa em profundidade contra SSRF: bloqueia $ref externo mesmo antes do oasdiff
      - name: Bloquear $ref externos no contrato OpenAPI (anti-SSRF)
        run: |
          if grep -En '\$ref:[[:space:]]*["'\'']?(https?://|file:|\.\./|\./)' packages/contrato/openapi.yaml; then
            echo "::error file=packages/contrato/openapi.yaml::Referência \$ref externa não permitida no contrato OpenAPI (proteção anti-SSRF)."
            exit 1
          fi

      # Extrai a revisão base dentro do workspace (montado pela Docker action do oasdiff)
      # e compara o major de info.version para só permitir breaking changes com major bump.
      - name: Preparar revisão base do OpenAPI e verificar major bump
        id: base
        env:
          EVENT_NAME: ${{ github.event_name }}
          BASE_BRANCH: ${{ github.base_ref }}
          PUSH_BEFORE: ${{ github.event.before }}
        run: |
          set -euo pipefail
          SPEC_PATH="packages/contrato/openapi.yaml"
          BASE_FILE=".oasdiff-base-openapi.yaml"
          BASE_REF=""

          if [ "$EVENT_NAME" = "pull_request" ]; then
            TARGET_BRANCH="${BASE_BRANCH:-main}"
            git fetch --no-tags --depth=1 origin "$TARGET_BRANCH"
            BASE_REF="origin/$TARGET_BRANCH"
          elif [ "$EVENT_NAME" = "push" ] && [ -n "$PUSH_BEFORE" ] && [ "$PUSH_BEFORE" != "0000000000000000000000000000000000000000" ]; then
            if git fetch --no-tags --depth=1 origin "$PUSH_BEFORE" 2>/dev/null; then
              BASE_REF="$PUSH_BEFORE"
            fi
          fi

          if [ -z "$BASE_REF" ] || ! git cat-file -e "${BASE_REF}:${SPEC_PATH}" 2>/dev/null; then
            echo "executar=false" >> "$GITHUB_OUTPUT"
            echo "Sem revisão base de ${SPEC_PATH} para comparar; verificação oasdiff ignorada neste evento." >> "$GITHUB_STEP_SUMMARY"
            exit 0
          fi

          git show "${BASE_REF}:${SPEC_PATH}" > "$BASE_FILE"

          extrair_major() {
            awk '
              /^info:[[:space:]]*$/ { em_info = 1; next }
              em_info && /^[^[:space:]]/ { em_info = 0 }
              em_info && /^[[:space:]]+version:[[:space:]]*/ {
                sub(/^[[:space:]]+version:[[:space:]]*/, "")
                gsub(/["'\'']/, "")
                split($1, partes, ".")
                print partes[1]
                exit
              }
            ' "$1"
          }

          MAJOR_BASE="$(extrair_major "$BASE_FILE")"
          MAJOR_HEAD="$(extrair_major "$SPEC_PATH")"

          if ! [[ "$MAJOR_BASE" =~ ^[0-9]+$ ]] || ! [[ "$MAJOR_HEAD" =~ ^[0-9]+$ ]]; then
            echo "::error file=${SPEC_PATH}::Não foi possível ler o major numérico de info.version em ${SPEC_PATH} ou na revisão base."
            exit 1
          fi

          echo "executar=true" >> "$GITHUB_OUTPUT"
          if [ "$MAJOR_HEAD" -gt "$MAJOR_BASE" ]; then
            echo "fail_on=WARN" >> "$GITHUB_OUTPUT"
            {
              echo "### oasdiff — Major bump detectado (${MAJOR_BASE}.x -> ${MAJOR_HEAD}.x)"
              echo "Breaking changes serão reportados como aviso e exigem aprovação dupla de \`@GUSTAVOHOOO\` e \`@maiocacedo\` via \`CODEOWNERS\`."
            } >> "$GITHUB_STEP_SUMMARY"
          else
            echo "fail_on=ERR" >> "$GITHUB_OUTPUT"
          fi

      - name: Verificar breaking changes OpenAPI contra base (oasdiff)
        if: steps.base.outputs.executar == 'true'
        uses: oasdiff/oasdiff-action/breaking@v0
        with:
          base: .oasdiff-base-openapi.yaml
          revision: packages/contrato/openapi.yaml
          fail-on: ${{ steps.base.outputs.fail_on }}
          allow-external-refs: false

      - name: Limpar arquivo temporário do oasdiff
        if: always()
        run: rm -f .oasdiff-base-openapi.yaml

  web-e2e:
    if: github.event_name == 'pull_request' || github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    timeout-minutes: 25
    services:
      postgres:
        image: postgres:18-alpine
        env:
          POSTGRES_USER: postgres
          POSTGRES_PASSWORD: postgres_super_ci
          POSTGRES_DB: ecommerce
          TZ: UTC
        ports:
          - 5432:5432
        options: >-
          --health-cmd="pg_isready -U postgres -d ecommerce"
          --health-interval=5s
          --health-timeout=3s
          --health-retries=10

    steps:
      - uses: actions/checkout@v7

      # Restaura oráculos imutáveis (holdout + baselines visuais) a partir da branch base em PRs
      - name: Restaurar oráculos de holdout da branch base (anti-adulteração)
        if: github.event_name == 'pull_request'
        env:
          BASE_BRANCH: ${{ github.base_ref }}
        run: |
          set -euo pipefail
          TARGET_BRANCH="${BASE_BRANCH:-main}"
          git fetch --no-tags --depth=1 origin "$TARGET_BRANCH"

          if [ -n "$(git ls-tree -r --name-only "origin/${TARGET_BRANCH}" -- apps/web/e2e/holdout)" ]; then
            rm -rf apps/web/e2e/holdout
            git checkout "origin/${TARGET_BRANCH}" -- apps/web/e2e/holdout
            echo "Oráculos de apps/web/e2e/holdout/ restaurados de origin/${TARGET_BRANCH}."
          else
            echo "Aviso: origin/${TARGET_BRANCH} ainda não contém apps/web/e2e/holdout/ (PR inaugural de bootstrap)." >> "$GITHUB_STEP_SUMMARY"
          fi

          if [ -n "$(git ls-tree -r --name-only "origin/${TARGET_BRANCH}" -- apps/web/e2e/__screenshots__)" ]; then
            rm -rf apps/web/e2e/__screenshots__
            git checkout "origin/${TARGET_BRANCH}" -- apps/web/e2e/__screenshots__
            echo "Baselines visuais de apps/web/e2e/__screenshots__/ restaurados de origin/${TARGET_BRANCH}."
          fi

      - uses: pnpm/action-setup@v6
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: pnpm

      - name: Instalar dependências (lockfile congelado)
        run: pnpm install --frozen-lockfile

      - name: Cache de navegadores do Playwright
        id: playwright-cache
        uses: actions/cache@v4
        with:
          path: ~/.cache/ms-playwright
          key: playwright-${{ runner.os }}-${{ hashFiles('pnpm-lock.yaml') }}

      - name: Instalar Chromium e dependências de sistema do Playwright
        env:
          PLAYWRIGHT_CACHE_HIT: ${{ steps.playwright-cache.outputs.cache-hit }}
        run: |
          set -euo pipefail
          pnpm --filter web exec playwright install-deps chromium
          if [ "$PLAYWRIGHT_CACHE_HIT" != "true" ]; then
            pnpm --filter web exec playwright install chromium
          fi

      # Banco real PostgreSQL 18 + migrações + seed determinístico para fluxos web-e2e
      - name: Inicializar papéis PostgreSQL 18, migrar e popular seed
        env:
          PGPASSWORD: postgres_super_ci
          NODE_ENV: test
          DATABASE_URL_MIGRATIONS: postgresql://ecommerce_owner:ecommerce_owner_dev@localhost:5432/ecommerce
          DATABASE_URL_API: postgresql://ecommerce_app:ecommerce_app_dev@localhost:5432/ecommerce
          JWT_SECRET: ci_jwt_secret_apenas_para_testes_automatizados_0123456789abcdef
          WEBHOOK_HMAC_SECRET: ci_webhook_secret_apenas_para_testes_automatizados_abcdef0123
          BFF_PROXY_SHARED_SECRET: ci_bff_proxy_secret_apenas_para_testes_automatizados_fedcba98
          APP_BASE_URL: http://127.0.0.1:3000
          SMTP_HOST: localhost
          SMTP_PORT: "1025"
          SMTP_FROM: nao-responda@loja-eletronicos.local
          STORAGE_DIR: /tmp/loja-ci-storage
          VIACEP_BASE_URL: http://localhost:19999/ws
          SEED_ADMIN_EMAIL: admin.ci@loja-eletronicos.local
          SEED_ADMIN_TEMP_PASSWORD: AdminCiTempPass123!
        run: |
          set -euo pipefail
          mkdir -p /tmp/loja-ci-storage
          psql -h localhost -U postgres -d ecommerce -f infra/postgres/init/01-papeis.sql
          psql -h localhost -U postgres -d ecommerce -f infra/postgres/inspecao.sql
          pnpm --filter api db:migrate
          pnpm --filter api db:seed

      - name: Compilar apps/api e gerar build de produção de apps/web
        env:
          NODE_ENV: production
          API_BASE_URL: http://127.0.0.1:3001/v1
          APP_BASE_URL: http://127.0.0.1:3000
          COOKIE_SECRET: ci_cookie_secret_apenas_para_testes_automatizados_0123456789abcdef
          BFF_PROXY_SHARED_SECRET: ci_bff_proxy_secret_apenas_para_testes_automatizados_fedcba98
          SSE_MOCK_ENABLED: "false"
          NEXT_PUBLIC_APP_NAME: Loja de Eletrônicos
        run: |
          set -euo pipefail
          pnpm --filter api build
          pnpm --filter web build

      # Convenção T09b: NODE_ENV=test fica isolado apenas no processo da API;
      # APP_BASE_URL usa http://127.0.0.1:3000 idêntico ao Playwright para preservar cookies __Host-.
      - name: Subir apps/api real e aguardar /saude
        env:
          NODE_ENV: test
          PORT: "3001"
          DATABASE_URL_MIGRATIONS: postgresql://ecommerce_owner:ecommerce_owner_dev@localhost:5432/ecommerce
          DATABASE_URL_API: postgresql://ecommerce_app:ecommerce_app_dev@localhost:5432/ecommerce
          JWT_SECRET: ci_jwt_secret_apenas_para_testes_automatizados_0123456789abcdef
          WEBHOOK_HMAC_SECRET: ci_webhook_secret_apenas_para_testes_automatizados_abcdef0123
          BFF_PROXY_SHARED_SECRET: ci_bff_proxy_secret_apenas_para_testes_automatizados_fedcba98
          APP_BASE_URL: http://127.0.0.1:3000
          SMTP_HOST: localhost
          SMTP_PORT: "1025"
          SMTP_FROM: nao-responda@loja-eletronicos.local
          STORAGE_DIR: /tmp/loja-ci-storage
          VIACEP_BASE_URL: http://localhost:19999/ws
        run: |
          set -euo pipefail
          (cd apps/api && nohup node dist/main.js > /tmp/api-ci.log 2>&1 < /dev/null & echo $! > /tmp/api-ci.pid)
          for tentativa in $(seq 1 30); do
            if curl -fsS http://127.0.0.1:3001/saude >/dev/null; then
              echo "API pronta em http://127.0.0.1:3001/saude (tentativa ${tentativa})."
              exit 0
            fi
            sleep 1
          done
          echo "::error::API não respondeu em http://127.0.0.1:3001/saude após 30s."
          cat /tmp/api-ci.log || true
          exit 1

      # Playwright sobe next start com NODE_ENV=production (cookies __Host- com Secure=true, TC-CON-05)
      - name: Testes E2E de apps/web (fumaça, a11y WCAG 2.2 AA, teclado e reflow)
        env:
          PLAYWRIGHT_BASE_URL: http://127.0.0.1:3000
          PLAYWRIGHT_HTML_OPEN: never
          PLAYWRIGHT_HTML_OUTPUT_DIR: playwright-report
          API_BASE_URL: http://127.0.0.1:3001/v1
          APP_BASE_URL: http://127.0.0.1:3000
          COOKIE_SECRET: ci_cookie_secret_apenas_para_testes_automatizados_0123456789abcdef
          BFF_PROXY_SHARED_SECRET: ci_bff_proxy_secret_apenas_para_testes_automatizados_fedcba98
          NEXT_PUBLIC_APP_NAME: Loja de Eletrônicos
        run: pnpm --filter web test:e2e -- --reporter=list,html

      - name: Testes E2E holdout (oráculos imutáveis e regressão visual)
        env:
          PLAYWRIGHT_BASE_URL: http://127.0.0.1:3000
          PLAYWRIGHT_HTML_OPEN: never
          PLAYWRIGHT_HTML_OUTPUT_DIR: playwright-report-holdout
          API_BASE_URL: http://127.0.0.1:3001/v1
          APP_BASE_URL: http://127.0.0.1:3000
          COOKIE_SECRET: ci_cookie_secret_apenas_para_testes_automatizados_0123456789abcdef
          BFF_PROXY_SHARED_SECRET: ci_bff_proxy_secret_apenas_para_testes_automatizados_fedcba98
          NEXT_PUBLIC_APP_NAME: Loja de Eletrônicos
        run: pnpm --filter web run test:e2e:holdout -- --reporter=list,html --output=test-results-holdout

      - name: Encerrar apps/api
        if: always()
        run: |
          if [ -f /tmp/api-ci.pid ]; then
            kill "$(cat /tmp/api-ci.pid)" 2>/dev/null || true
          fi

      - name: Enviar artefatos de depuração do Playwright em falha
        if: ${{ !cancelled() && failure() }}
        uses: actions/upload-artifact@v4
        with:
          name: web-e2e-falha-${{ github.run_id }}-${{ github.run_attempt }}
          path: |
            apps/web/playwright-report/
            apps/web/playwright-report-holdout/
            apps/web/test-results/
            apps/web/test-results-holdout/
            /tmp/api-ci.log
          retention-days: 14
          if-no-files-found: warn
```

---

## 4. Diff unificado aplicável contra `.github/workflows/ci.yml` atual

O patch abaixo foi gerado diretamente contra `.github/workflows/ci.yml` atual e validado com `git apply --check --verbose` (exit code `0`):

```diff
diff --git a/.github/workflows/ci.yml b/.github/workflows/ci.yml
--- a/.github/workflows/ci.yml
+++ b/.github/workflows/ci.yml
@@ -2,12 +2,46 @@ name: CI
 
 on:
   pull_request:
-  push:
     branches: [main]
+  push:
+    branches: ['**']
+
+permissions:
+  contents: read
+
+concurrency:
+  group: ci-${{ github.workflow }}-${{ github.event_name }}-${{ github.ref }}
+  cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}
 
 jobs:
+  verificacao-leve:
+    if: github.event_name == 'push' && github.ref != 'refs/heads/main'
+    runs-on: ubuntu-latest
+    timeout-minutes: 10
+    steps:
+      - uses: actions/checkout@v7
+
+      - uses: pnpm/action-setup@v6
+      - uses: actions/setup-node@v7
+        with:
+          node-version: 24
+          cache: pnpm
+
+      - name: Instalar dependências (lockfile congelado)
+        run: pnpm install --frozen-lockfile
+
+      - name: Lint e Typecheck
+        run: |
+          pnpm lint
+          pnpm typecheck
+
+      - name: Testes unitários (web + api)
+        run: pnpm test
+
   qualidade-e-contrato:
+    if: github.event_name == 'pull_request' || github.ref == 'refs/heads/main'
     runs-on: ubuntu-latest
+    timeout-minutes: 20
     services:
       postgres:
         image: postgres:18-alpine
@@ -89,3 +123,286 @@ jobs:
           STORAGE_DIR: /tmp/loja-ci-storage
           VIACEP_BASE_URL: http://localhost:19999/ws
         run: pnpm --filter api --if-present test:e2e
+
+  oasdiff:
+    if: github.event_name == 'pull_request' || github.ref == 'refs/heads/main'
+    runs-on: ubuntu-latest
+    timeout-minutes: 5
+    steps:
+      - uses: actions/checkout@v7
+
+      # Defesa em profundidade contra SSRF: bloqueia $ref externo mesmo antes do oasdiff
+      - name: Bloquear $ref externos no contrato OpenAPI (anti-SSRF)
+        run: |
+          if grep -En '\$ref:[[:space:]]*["'\'']?(https?://|file:|\.\./|\./)' packages/contrato/openapi.yaml; then
+            echo "::error file=packages/contrato/openapi.yaml::Referência \$ref externa não permitida no contrato OpenAPI (proteção anti-SSRF)."
+            exit 1
+          fi
+
+      # Extrai a revisão base dentro do workspace (montado pela Docker action do oasdiff)
+      # e compara o major de info.version para só permitir breaking changes com major bump.
+      - name: Preparar revisão base do OpenAPI e verificar major bump
+        id: base
+        env:
+          EVENT_NAME: ${{ github.event_name }}
+          BASE_BRANCH: ${{ github.base_ref }}
+          PUSH_BEFORE: ${{ github.event.before }}
+        run: |
+          set -euo pipefail
+          SPEC_PATH="packages/contrato/openapi.yaml"
+          BASE_FILE=".oasdiff-base-openapi.yaml"
+          BASE_REF=""
+
+          if [ "$EVENT_NAME" = "pull_request" ]; then
+            TARGET_BRANCH="${BASE_BRANCH:-main}"
+            git fetch --no-tags --depth=1 origin "$TARGET_BRANCH"
+            BASE_REF="origin/$TARGET_BRANCH"
+          elif [ "$EVENT_NAME" = "push" ] && [ -n "$PUSH_BEFORE" ] && [ "$PUSH_BEFORE" != "0000000000000000000000000000000000000000" ]; then
+            if git fetch --no-tags --depth=1 origin "$PUSH_BEFORE" 2>/dev/null; then
+              BASE_REF="$PUSH_BEFORE"
+            fi
+          fi
+
+          if [ -z "$BASE_REF" ] || ! git cat-file -e "${BASE_REF}:${SPEC_PATH}" 2>/dev/null; then
+            echo "executar=false" >> "$GITHUB_OUTPUT"
+            echo "Sem revisão base de ${SPEC_PATH} para comparar; verificação oasdiff ignorada neste evento." >> "$GITHUB_STEP_SUMMARY"
+            exit 0
+          fi
+
+          git show "${BASE_REF}:${SPEC_PATH}" > "$BASE_FILE"
+
+          extrair_major() {
+            awk '
+              /^info:[[:space:]]*$/ { em_info = 1; next }
+              em_info && /^[^[:space:]]/ { em_info = 0 }
+              em_info && /^[[:space:]]+version:[[:space:]]*/ {
+                sub(/^[[:space:]]+version:[[:space:]]*/, "")
+                gsub(/["'\'']/, "")
+                split($1, partes, ".")
+                print partes[1]
+                exit
+              }
+            ' "$1"
+          }
+
+          MAJOR_BASE="$(extrair_major "$BASE_FILE")"
+          MAJOR_HEAD="$(extrair_major "$SPEC_PATH")"
+
+          if ! [[ "$MAJOR_BASE" =~ ^[0-9]+$ ]] || ! [[ "$MAJOR_HEAD" =~ ^[0-9]+$ ]]; then
+            echo "::error file=${SPEC_PATH}::Não foi possível ler o major numérico de info.version em ${SPEC_PATH} ou na revisão base."
+            exit 1
+          fi
+
+          echo "executar=true" >> "$GITHUB_OUTPUT"
+          if [ "$MAJOR_HEAD" -gt "$MAJOR_BASE" ]; then
+            echo "fail_on=WARN" >> "$GITHUB_OUTPUT"
+            {
+              echo "### oasdiff — Major bump detectado (${MAJOR_BASE}.x -> ${MAJOR_HEAD}.x)"
+              echo "Breaking changes serão reportados como aviso e exigem aprovação dupla de \`@GUSTAVOHOOO\` e \`@maiocacedo\` via \`CODEOWNERS\`."
+            } >> "$GITHUB_STEP_SUMMARY"
+          else
+            echo "fail_on=ERR" >> "$GITHUB_OUTPUT"
+          fi
+
+      - name: Verificar breaking changes OpenAPI contra base (oasdiff)
+        if: steps.base.outputs.executar == 'true'
+        uses: oasdiff/oasdiff-action/breaking@v0
+        with:
+          base: .oasdiff-base-openapi.yaml
+          revision: packages/contrato/openapi.yaml
+          fail-on: ${{ steps.base.outputs.fail_on }}
+          allow-external-refs: false
+
+      - name: Limpar arquivo temporário do oasdiff
+        if: always()
+        run: rm -f .oasdiff-base-openapi.yaml
+
+  web-e2e:
+    if: github.event_name == 'pull_request' || github.ref == 'refs/heads/main'
+    runs-on: ubuntu-latest
+    timeout-minutes: 25
+    services:
+      postgres:
+        image: postgres:18-alpine
+        env:
+          POSTGRES_USER: postgres
+          POSTGRES_PASSWORD: postgres_super_ci
+          POSTGRES_DB: ecommerce
+          TZ: UTC
+        ports:
+          - 5432:5432
+        options: >-
+          --health-cmd="pg_isready -U postgres -d ecommerce"
+          --health-interval=5s
+          --health-timeout=3s
+          --health-retries=10
+
+    steps:
+      - uses: actions/checkout@v7
+
+      # Restaura oráculos imutáveis (holdout + baselines visuais) a partir da branch base em PRs
+      - name: Restaurar oráculos de holdout da branch base (anti-adulteração)
+        if: github.event_name == 'pull_request'
+        env:
+          BASE_BRANCH: ${{ github.base_ref }}
+        run: |
+          set -euo pipefail
+          TARGET_BRANCH="${BASE_BRANCH:-main}"
+          git fetch --no-tags --depth=1 origin "$TARGET_BRANCH"
+
+          if [ -n "$(git ls-tree -r --name-only "origin/${TARGET_BRANCH}" -- apps/web/e2e/holdout)" ]; then
+            rm -rf apps/web/e2e/holdout
+            git checkout "origin/${TARGET_BRANCH}" -- apps/web/e2e/holdout
+            echo "Oráculos de apps/web/e2e/holdout/ restaurados de origin/${TARGET_BRANCH}."
+          else
+            echo "Aviso: origin/${TARGET_BRANCH} ainda não contém apps/web/e2e/holdout/ (PR inaugural de bootstrap)." >> "$GITHUB_STEP_SUMMARY"
+          fi
+
+          if [ -n "$(git ls-tree -r --name-only "origin/${TARGET_BRANCH}" -- apps/web/e2e/__screenshots__)" ]; then
+            rm -rf apps/web/e2e/__screenshots__
+            git checkout "origin/${TARGET_BRANCH}" -- apps/web/e2e/__screenshots__
+            echo "Baselines visuais de apps/web/e2e/__screenshots__/ restaurados de origin/${TARGET_BRANCH}."
+          fi
+
+      - uses: pnpm/action-setup@v6
+      - uses: actions/setup-node@v7
+        with:
+          node-version: 24
+          cache: pnpm
+
+      - name: Instalar dependências (lockfile congelado)
+        run: pnpm install --frozen-lockfile
+
+      - name: Cache de navegadores do Playwright
+        id: playwright-cache
+        uses: actions/cache@v4
+        with:
+          path: ~/.cache/ms-playwright
+          key: playwright-${{ runner.os }}-${{ hashFiles('pnpm-lock.yaml') }}
+
+      - name: Instalar Chromium e dependências de sistema do Playwright
+        env:
+          PLAYWRIGHT_CACHE_HIT: ${{ steps.playwright-cache.outputs.cache-hit }}
+        run: |
+          set -euo pipefail
+          pnpm --filter web exec playwright install-deps chromium
+          if [ "$PLAYWRIGHT_CACHE_HIT" != "true" ]; then
+            pnpm --filter web exec playwright install chromium
+          fi
+
+      # Banco real PostgreSQL 18 + migrações + seed determinístico para fluxos web-e2e
+      - name: Inicializar papéis PostgreSQL 18, migrar e popular seed
+        env:
+          PGPASSWORD: postgres_super_ci
+          NODE_ENV: test
+          DATABASE_URL_MIGRATIONS: postgresql://ecommerce_owner:ecommerce_owner_dev@localhost:5432/ecommerce
+          DATABASE_URL_API: postgresql://ecommerce_app:ecommerce_app_dev@localhost:5432/ecommerce
+          JWT_SECRET: ci_jwt_secret_apenas_para_testes_automatizados_0123456789abcdef
+          WEBHOOK_HMAC_SECRET: ci_webhook_secret_apenas_para_testes_automatizados_abcdef0123
+          BFF_PROXY_SHARED_SECRET: ci_bff_proxy_secret_apenas_para_testes_automatizados_fedcba98
+          APP_BASE_URL: http://127.0.0.1:3000
+          SMTP_HOST: localhost
+          SMTP_PORT: "1025"
+          SMTP_FROM: nao-responda@loja-eletronicos.local
+          STORAGE_DIR: /tmp/loja-ci-storage
+          VIACEP_BASE_URL: http://localhost:19999/ws
+          SEED_ADMIN_EMAIL: admin.ci@loja-eletronicos.local
+          SEED_ADMIN_TEMP_PASSWORD: AdminCiTempPass123!
+        run: |
+          set -euo pipefail
+          mkdir -p /tmp/loja-ci-storage
+          psql -h localhost -U postgres -d ecommerce -f infra/postgres/init/01-papeis.sql
+          psql -h localhost -U postgres -d ecommerce -f infra/postgres/inspecao.sql
+          pnpm --filter api db:migrate
+          pnpm --filter api db:seed
+
+      - name: Compilar apps/api e gerar build de produção de apps/web
+        env:
+          NODE_ENV: production
+          API_BASE_URL: http://127.0.0.1:3001/v1
+          APP_BASE_URL: http://127.0.0.1:3000
+          COOKIE_SECRET: ci_cookie_secret_apenas_para_testes_automatizados_0123456789abcdef
+          BFF_PROXY_SHARED_SECRET: ci_bff_proxy_secret_apenas_para_testes_automatizados_fedcba98
+          SSE_MOCK_ENABLED: "false"
+          NEXT_PUBLIC_APP_NAME: Loja de Eletrônicos
+        run: |
+          set -euo pipefail
+          pnpm --filter api build
+          pnpm --filter web build
+
+      # Convenção T09b: NODE_ENV=test fica isolado apenas no processo da API;
+      # APP_BASE_URL usa http://127.0.0.1:3000 idêntico ao Playwright para preservar cookies __Host-.
+      - name: Subir apps/api real e aguardar /saude
+        env:
+          NODE_ENV: test
+          PORT: "3001"
+          DATABASE_URL_MIGRATIONS: postgresql://ecommerce_owner:ecommerce_owner_dev@localhost:5432/ecommerce
+          DATABASE_URL_API: postgresql://ecommerce_app:ecommerce_app_dev@localhost:5432/ecommerce
+          JWT_SECRET: ci_jwt_secret_apenas_para_testes_automatizados_0123456789abcdef
+          WEBHOOK_HMAC_SECRET: ci_webhook_secret_apenas_para_testes_automatizados_abcdef0123
+          BFF_PROXY_SHARED_SECRET: ci_bff_proxy_secret_apenas_para_testes_automatizados_fedcba98
+          APP_BASE_URL: http://127.0.0.1:3000
+          SMTP_HOST: localhost
+          SMTP_PORT: "1025"
+          SMTP_FROM: nao-responda@loja-eletronicos.local
+          STORAGE_DIR: /tmp/loja-ci-storage
+          VIACEP_BASE_URL: http://localhost:19999/ws
+        run: |
+          set -euo pipefail
+          (cd apps/api && nohup node dist/main.js > /tmp/api-ci.log 2>&1 < /dev/null & echo $! > /tmp/api-ci.pid)
+          for tentativa in $(seq 1 30); do
+            if curl -fsS http://127.0.0.1:3001/saude >/dev/null; then
+              echo "API pronta em http://127.0.0.1:3001/saude (tentativa ${tentativa})."
+              exit 0
+            fi
+            sleep 1
+          done
+          echo "::error::API não respondeu em http://127.0.0.1:3001/saude após 30s."
+          cat /tmp/api-ci.log || true
+          exit 1
+
+      # Playwright sobe next start com NODE_ENV=production (cookies __Host- com Secure=true, TC-CON-05)
+      - name: Testes E2E de apps/web (fumaça, a11y WCAG 2.2 AA, teclado e reflow)
+        env:
+          PLAYWRIGHT_BASE_URL: http://127.0.0.1:3000
+          PLAYWRIGHT_HTML_OPEN: never
+          PLAYWRIGHT_HTML_OUTPUT_DIR: playwright-report
+          API_BASE_URL: http://127.0.0.1:3001/v1
+          APP_BASE_URL: http://127.0.0.1:3000
+          COOKIE_SECRET: ci_cookie_secret_apenas_para_testes_automatizados_0123456789abcdef
+          BFF_PROXY_SHARED_SECRET: ci_bff_proxy_secret_apenas_para_testes_automatizados_fedcba98
+          NEXT_PUBLIC_APP_NAME: Loja de Eletrônicos
+        run: pnpm --filter web test:e2e -- --reporter=list,html
+
+      - name: Testes E2E holdout (oráculos imutáveis e regressão visual)
+        env:
+          PLAYWRIGHT_BASE_URL: http://127.0.0.1:3000
+          PLAYWRIGHT_HTML_OPEN: never
+          PLAYWRIGHT_HTML_OUTPUT_DIR: playwright-report-holdout
+          API_BASE_URL: http://127.0.0.1:3001/v1
+          APP_BASE_URL: http://127.0.0.1:3000
+          COOKIE_SECRET: ci_cookie_secret_apenas_para_testes_automatizados_0123456789abcdef
+          BFF_PROXY_SHARED_SECRET: ci_bff_proxy_secret_apenas_para_testes_automatizados_fedcba98
+          NEXT_PUBLIC_APP_NAME: Loja de Eletrônicos
+        run: pnpm --filter web run test:e2e:holdout -- --reporter=list,html --output=test-results-holdout
+
+      - name: Encerrar apps/api
+        if: always()
+        run: |
+          if [ -f /tmp/api-ci.pid ]; then
+            kill "$(cat /tmp/api-ci.pid)" 2>/dev/null || true
+          fi
+
+      - name: Enviar artefatos de depuração do Playwright em falha
+        if: ${{ !cancelled() && failure() }}
+        uses: actions/upload-artifact@v4
+        with:
+          name: web-e2e-falha-${{ github.run_id }}-${{ github.run_attempt }}
+          path: |
+            apps/web/playwright-report/
+            apps/web/playwright-report-holdout/
+            apps/web/test-results/
+            apps/web/test-results-holdout/
+            /tmp/api-ci.log
+          retention-days: 14
+          if-no-files-found: warn
```

---

## 5. Custo estimado de tempo de CI e trade-offs

### 5.1 Estimativa por job em `ubuntu-latest` (GitHub-hosted, 2–4 vCPU)

| Job | Nível / Quando roda | Cache frio (1ª execução / troca de `pnpm-lock.yaml`) | Cache quente (execução típica) | Principais parcelas de tempo |
|---|---|---|---|---|
| `verificacao-leve` *(novo — N1)* | **Leve** (`push` em branches ≠ `main`) | ~1m45s – 2m30s | ~1m10s – 1m50s | `pnpm install` (~25–45s), `pnpm lint` + `pnpm typecheck` (~25–35s), `pnpm test` unitários (~20–30s). Sem Postgres, sem Docker `oasdiff`, sem build/Playwright. |
| `qualidade-e-contrato` *(já existente)* | **Completo** (`pull_request` → `main` ou `push` em `main`) | ~3m30s – 4m30s | ~2m15s – 3m15s | `pnpm install` (~25–45s), lint/typecheck (~30s), Vitest+Jest (~35s), `api test:e2e` + Postgres 18 (~45–75s) |
| `oasdiff` *(novo)* | **Completo** (`pull_request` → `main` ou `push` em `main`) | ~40s – 60s | ~30s – 45s | Pull da imagem Docker `oasdiff-action` (~20–30s), `git fetch`/`show` (~5s), diff de 8.7k linhas (~5–10s) |
| `web-e2e` *(novo)* | **Completo** (`pull_request` → `main` ou `push` em `main`) | ~5m00s – 6m30s | ~3m30s – 4m30s | `pnpm install` (~25–45s), `playwright install-deps` (~25–35s) + Chromium (~35–60s só em cache frio), Postgres + `db:migrate` + `db:seed` (~25s), `api build` + `web build` (~45–65s), `test:e2e` 16 testes (~35–50s), `test:e2e:holdout` 6 testes (~20–30s) |
| **Total — Push em branch de tarefa** | **Leve** (1 job) | **~1m45s – 2m30s** | **~1m10s – 1m50s** | Apenas `verificacao-leve` (~1,5 min faturado vs. ~7,5 min no completo — economia de ~80% em pushes intermediários). |
| **Total — PR / push para `main` (wall-clock)** | **Completo** (3 jobs em paralelo) | **~5m00s – 6m30s** | **~3m30s – 4m30s** | Os 3 jobs rodam em paralelo; o tempo percebido no PR é o maior job (`web-e2e`). |
| **Total — PR / push para `main` (faturado)** | **Completo** (soma dos 3 runners) | **~9m10s – 12m00s** | **~6m15s – 8m30s** | Soma dos 3 runners `ubuntu-latest` (multiplicador `1x` em Linux). |

### 5.2 Impacto na cota mensal do GitHub Actions

- **Repositório Público:** minutos ilimitados em runners Linux (`ubuntu-latest`) — impacto financeiro **$0**.
- **Repositório Privado — GitHub Free (2.000 min/mês):** ~7,5 min faturados/run em média ⇒ **~265 runs completos/mês** (~9 runs/dia útil), ainda reduzidos pelo `concurrency.cancel-in-progress: true` em PRs.
- **Repositório Privado — GitHub Pro (3.000 min/mês):** **~400 runs completos/mês**.

### 5.3 Dois trade-offs em aberto para decisão do Caio

1. **Execução paralela vs. `needs: [qualidade-e-contrato]` no `web-e2e`:**
   - **Proposto (paralelo, sem `needs`):** menor *lead time* de PR (~4 min wall-clock vs. ~7–8 min em série), alinhado ao eixo 1 de métricas do piloto (§6.7).
   - **Alternativa (1 linha: `needs: [qualidade-e-contrato]`):** se o repositório for Privado Free e quisermos economizar minutos quando lint/typecheck/unit falham, basta serializar `web-e2e` atrás de `qualidade-e-contrato`.
2. **Ambiente de renderização do `test:e2e:holdout` (visual):**
   - **Proposto (`ubuntu-latest` nativo — Ubuntu 24.04 Noble):** evita pull de ~2 GB da imagem Docker Playwright (~45–60 s extras em todo run) e já roda sobre Ubuntu 24.04 Noble com `maxDiffPixelRatio: 0.01` e `threshold: 0.2`.
   - **Alternativa (container canônico via T04):** caso surjam falsos positivos de fontes entre o host `ubuntu-latest` e os baselines gerados localmente em Docker Linux, trocar apenas o passo `test:e2e:holdout` por `PLAYWRIGHT_DOCKER_NETWORK=host pnpm --filter web run test:e2e:docker -- --project=holdout-mobile --project=holdout-tablet --project=holdout-desktop --reporter=list,html --output=test-results-holdout`.

---

## 6. Pré-requisitos de ativação e validação local executada

### 6.1 Pré-requisitos obrigatórios antes de ativar o PR da T15a na `main`

1. **Merge prévio de T04, T10 e T12 + baselines PNG Linux commitados:** na auditoria desta worktree, confirmamos que `apps/web/e2e/__screenshots__/` ainda não possui os 6 arquivos PNG de baseline (`design-system-claro.png` e `design-system-escuro.png` para `holdout-mobile`, `holdout-tablet` e `holdout-desktop`). Como `apps/web/playwright.config.ts` fixa `updateSnapshots: 'none'`, o passo `test:e2e:holdout` falhará até que os 6 baselines sejam gerados em Docker Linux (`pnpm --filter web run test:e2e:docker -- --project=holdout-mobile --project=holdout-tablet --project=holdout-desktop --update-snapshots`) e revisados/commitados antes (ou junto) do merge da T15a.
2. **Ordem de atualização do Branch Ruleset (T06 §3.1):** só marcar `oasdiff` e `web-e2e` como *Required status checks* na `main` **depois** que o PR da T15a for aprovado e integrado (para não travar merges intermediários).
3. **Destravamento da T15b:** após o merge desta T15a e da T06, fica destravada a proposta do workflow *two-job* `.github/workflows/web-agent-pr.yml` (`T15b`).

### 6.2 Validações locais executadas nesta entrega

- **Sintaxe YAML (parsers locais do repositório, sem instalação global):** validado o YAML completo extraído da Seção 3 com `js-yaml@4.3.2` (`DEFAULT_SCHEMA`) e `yaml@1.10.3` — **PASS** (`0` erros; jobs `verificacao-leve` [6 steps], `qualidade-e-contrato` [12 steps], `oasdiff` [5 steps], `web-e2e` [14 steps]).
- **Aplicabilidade do diff unificado:** validado o diff extraído da Seção 4 contra `.github/workflows/ci.yml` atual via `git apply --check --verbose` — **PASS** (exit code `0`).
- **Descoberta das suítes Playwright (com repasse de flags pelo `pnpm@10.19.0`):**
  - `pnpm --filter web test:e2e -- --list` — **PASS** (16 testes em `fumaca.spec.ts` e `teclado-reflow.spec.ts`, ignorando `holdout/`).
  - `pnpm --filter web run test:e2e:holdout -- --list` — **PASS** (6 testes em `holdout/visual-design-system.spec.ts`).
- **Varredura anti-SSRF no OpenAPI atual:** conferido `packages/contrato/openapi.yaml` — `0` referências `$ref` externas encontradas.

---

## 7. Mensagem curta pronta para mandar ao Caio

> Fala Caio! Tudo certo?
>
> Fechei a proposta da **T15a + N1** em `docs/piloto-loop/proposta-caio-ci.md` para estendermos o `.github/workflows/ci.yml` com dois níveis de verificação sem mexer em nada da tua rede atual (não editei `.github/workflows/ci.yml` nem abri PR ainda).
>
> **O que muda no CI (mantendo `qualidade-e-contrato` 100% intacto):**
> 1. **Nível leve em `push` de branches de tarefa — novo job `verificacao-leve` (~1m10–1m50s):** roda só `pnpm lint`, `pnpm typecheck` e `pnpm test` (unitários web + api), sem Postgres, `oasdiff` nem Playwright — dá feedback rápido sem pesar o trabalho diário.
> 2. **Nível completo em `pull_request` para `main` (e `push` na `main`) — 3 checks obrigatórios:**
>    - **`qualidade-e-contrato`** *(preservado)*: mesma rede atual da API + contrato + Postgres 18.
>    - **`oasdiff` (~30–45s):** compara `packages/contrato/openapi.yaml` contra `main` via `oasdiff/oasdiff-action/breaking@v0`, barra *breaking changes* sem *major bump* em `info.version` e bloqueia `$ref` externos (anti-SSRF).
>    - **`web-e2e` (~3m30–4m30s com cache):** sobe PostgreSQL 18 + `db:migrate` + `db:seed` + `apps/api` real (`NODE_ENV=test` isolado só na API, `APP_BASE_URL=http://127.0.0.1:3000` conforme T09b), gera `web build`, restaura os oráculos imutáveis (`apps/web/e2e/holdout/` e `__screenshots__/`) da `main` em PRs, roda `test:e2e` (a11y/teclado/reflow) + `test:e2e:holdout` e sobe `playwright-report/` + `/tmp/api-ci.log` como artefato se falhar.
> 3. **Higiene global:** `permissions: contents: read`, `concurrency` cancelando runs obsoletos fora da `main` (nunca na `main`) e `timeout-minutes` nos 4 jobs.
>
> **Custo estimado:** ~1m30s em pushes de branch (`verificacao-leve`); em PRs para `main`, ~3m30–4m30s de wall-clock (os 3 jobs rodam em paralelo) e ~6–8 min faturados/run em `ubuntu-latest` com cache quente (~265 runs completos/mês na cota Free privada, ou ilimitado se o repo for público).
>
> **Preciso só do teu ok em 3 pontos antes de abrir o PR dedicado:**
> 1. Topa essa divisão em dois níveis (`verificacao-leve` em push de outras branches; `qualidade-e-contrato`, `oasdiff` e `web-e2e` em PR/push para `main`) com o diff validado no doc?
> 2. Prefere `web-e2e` em **paralelo** (menor tempo de PR) ou com `needs: [qualidade-e-contrato]` (economiza minutos quando lint/unit falham)?
> 3. Quer manter tags `@v4`/`@v0` como no `ci.yml` atual ou prefere já pinar por commit SHA no PR?
>
> *(Obs.: antes do merge do PR da T15a, eu commito os 6 baselines PNG Linux de `/design-system` gerados em Docker para o `test:e2e:holdout` já nascer verde.)*

---

## 8. Próximos passos após aprovação do Caio

1. Receber o ok do Caio nos 3 pontos da Seção 7 (estrutura do diff, paralelo vs. `needs`, pinagem por SHA).
2. Garantir merge na `main` das dependências de front-end (`T04`, `T10`, `T12`) e commit dos 6 baselines PNG Linux em `apps/web/e2e/__screenshots__/`.
3. Abrir PR dedicado a partir de `main` aplicando o diff da Seção 4 em `.github/workflows/ci.yml` para revisão e aprovação de `@maiocacedo`, validando em execução real do GitHub Actions os 3 checks (`qualidade-e-contrato`, `oasdiff`, `web-e2e`) e o upload de `playwright-report/` em cenário de falha controlada.
4. Após merge, incluir `oasdiff` e `web-e2e` como *Required status checks* no Branch Ruleset da `main` (conforme `T06`) e prosseguir para a proposta da `T15b` (`.github/workflows/web-agent-pr.yml`).
