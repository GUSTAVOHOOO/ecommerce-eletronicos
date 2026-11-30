# Plano de Implementação — Self-Improving Loop do Front-End (`apps/web`)

> **Escopo:** somente planejamento de implantação do *self-improving loop* para o front-end Next.js BFF (`apps/web`) no monorepo da Loja de Eletrônicos, preservando estritamente a fronteira de propriedade de `apps/api` (mantido por Caio / `@maiocacedo`).
> **Base técnica:** Seção 6 (`6.1` a `6.7`) do relatório de pesquisa [`docs/pesquisa/05-self-improving-loop-frontend.md`](pesquisa/05-self-improving-loop-frontend.md), cruzada com auditoria direta do estado real do repositório em `29/11/2026`.

---

## 1. Resumo do objetivo e do estado atual do repositório

### 1.1 Objetivo

Implantar um *self-improving loop* disciplinado para agentes de código (Claude Code e OpenAI Codex) atuando em `apps/web`, estruturado em **três cadências** (loop rápido intra-tarefa, verificação local sobre build de produção + fronteira BFF e portão externo no CI com *holdouts*), **memória curada em quatro camadas** (com quarentena na ingestão) e **guardrails *fail-closed* em cinco camadas**, validado por um **piloto de 4 semanas** com métricas em tensão e protocolo de rollback.

O momento é especialmente oportuno: `apps/api` já entregou as 23 operações HTTP do Marco 1 (`docs/plano-de-implementacao.md` §6.1), enquanto `apps/web` ainda está no Marco 0 (apenas `/` e `/design-system`). Implantar o loop antes de executar as seis fatias do Marco 1 (`M1-FE-01` a `M1-FE-06`: Auth BFF, Conta/Endereços, Catálogo, PDP e Comparador) permite medir o ganho líquido sem contaminar o código de produção.

### 1.2 O que já existe e não precisa ser refeito

A inspeção direta do repositório confirmou ativos já prontos que o plano reaproveita:

- **Stack e TypeScript estrito (`apps/web/package.json`, `apps/web/tsconfig.json`):** Next.js `16.4.6` (App Router), React `19.3.0`, Tailwind CSS `4.3.3`, `@base-ui/react`, `shadcn`, `zod` `4.6.7`, `server-only`, `vitest` `5.1.2`, `@testing-library/react` `16.3.3`, `@playwright/test` `1.65.1` e `@axe-core/playwright` `4.14.1`. O `tsconfig.json` já ativa `strict: true`, `noUncheckedIndexedAccess: true`, `isolatedModules: true`, `incremental: true` e `noEmit: true`.
- **Contrato OpenAPI 3.1 (`packages/contrato/package.json`):** `@loja/contrato` já possui `@redocly/cli` `2.84.0`, `openapi-typescript` `7.13.0`, `@stoplight/prism-cli` `5.16.0` e scripts `contrato:lint`, `contrato:gerar`, `contrato:mock`, `contrato:proxy` (`prism proxy openapi.yaml http://localhost:3001/v1 -p 4010 --errors`) e `contrato:verificar`.
- **Cliente BFF tipado (`apps/web/lib/api.ts`, `apps/web/lib/env.ts`):** `lib/api.ts` já importa `server-only`, tipa operações diretamente de `@loja/contrato` e obriga política explícita de cache (`PoliticaCacheFetch`).
- **CI base funcional (`.github/workflows/ci.yml`):** já valida `pnpm install --frozen-lockfile`, `pnpm audit --audit-level=high`, `pnpm contrato:lint`, `git diff --exit-code packages/contrato/`, `pnpm lint`, `pnpm typecheck`, `pnpm test` e E2E da API contra PostgreSQL 18 real.

### 1.3 Lacunas reais confirmadas no repositório

Além dos pontos levantados na Seção `6.1` do relatório, a auditoria direta do repositório confirmou sete lacunas concretas (incluindo divergências entre o relatório e a estrutura real do repo):

1. **Zero guardrails locais em `.claude/settings.json` e ausência de instruções do monorepo em `AGENTS.md`/`CLAUDE.md`:**
   - `.claude/settings.json` (15 linhas) possui apenas um hook `PreToolUse` do `hyperresearch` (`WebSearch|WebFetch`) com caminho absoluto hardcoded de Windows (`C:/Users/Windows 11/Documents/Ecomerce-Trabalho/.hyperresearch/hook.js`). Não há `permissions.deny`, `blockWritesOutsideWorkingDirectories`, bloqueio a `apps/api/**`, `packages/contrato/**`, `infra/**`, `.github/**` ou `ConfigChange`.
   - `AGENTS.md` (55 linhas) e `CLAUDE.md` (180 linhas) na raiz contêm **exclusivamente** instruções do `hyperresearch` — nenhuma linha descreve comandos `pnpm --filter web`, fronteiras do monorepo ou regras de revisão. Não existem `apps/web/AGENTS.md` nem `.claude/rules/`.
2. **CI cego para build/E2E do front-end e para *breaking changes* OpenAPI (`oasdiff`), somado a `CODEOWNERS` sem particionamento:**
   - `.github/workflows/ci.yml` possui um único job (`qualidade-e-contrato`) que **não roda** `pnpm --filter web build`, **não roda** `pnpm --filter web test:e2e`, **não roda** `oasdiff` contra `main` e não tem isolamento *two-job* para PRs de agentes.
   - `.github/CODEOWNERS` lista `@GUSTAVOHOOO @maiocacedo` em todas as pastas (`/apps/web/`, `/apps/api/`, `/packages/contrato/`, `/infra/`, `/.github/`), deixando em aberto a brecha de aprovação única quando um bot abre PR tocando `apps/api/` (Seção `6.1` e `6.6`).
3. **Oráculos front-end rasos, acoplados ao Windows e sem cobertura de BFF/arquitetura:**
   - `apps/web/playwright.config.ts` tem caminho hardcoded para `chrome.exe` no Windows (`C:\Users\Windows 11\AppData\Local\ms-playwright\...`), apenas um projeto (`Desktop Chrome`), `retries: 0` local combinado com `trace: 'on-first-retry'` (logo **nunca captura trace localmente**) e nenhum stub *stateful* atrás do `prism proxy`.
   - `apps/web/e2e/fumaca.spec.ts` testa apenas `/` e `/design-system` verificando somente `violations` do `axe` — ignora `incomplete`, `testInfo.attach()`, teclado/foco (`2.4.11`), reflow (`1.4.10`), tamanho de alvo (`2.5.8`), `role="alert"` (`4.1.3`) e fluxos com erro HTTP.
   - `apps/web/__tests__/` contém apenas dois arquivos (`componentes.test.tsx` e `env.test.ts`): **zero testes unitários** para `lib/api.ts` e `lib/api-error.ts`.
   - `apps/web/eslint.config.mjs` estende apenas `nextVitals` e `nextTs`, sem regras arquiteturais bloqueando imports de `apps/api/**`, `fetch()` fora de `lib/api.ts` ou supressões `@ts-ignore`/`eslint-disable`.
4. **Divergências na skill existente `.claude/skills/frontend-web/`:**
   - `references/testes/e2e-playwright.md` (linha 5) ainda instrui subir a API com *"SQLite de teste"*, contradizendo o PostgreSQL 18 real do repositório e do CI.
   - `SKILL.md` (linha 84) cita `npm run test:run`, mas o projeto usa `pnpm@10.19.0` e `apps/web/package.json` expõe apenas `test` (`vitest run`) e `test:e2e` (sem `test:run`).
5. **Ajustes obrigatórios de aderência à arquitetura real de `apps/web` (`docs/frontend.md`):**
   - **`STACK-01` (sem pasta `src/`):** ao contrário dos exemplos genéricos da Seção `6.4`/`6.5` (`apps/web/src/**`), o projeto coloca `app/`, `components/`, `lib/`, `__tests__/` e `e2e/` diretamente sob `apps/web/`. Todos os globs, regras ESLint, `.claude/rules/` e StrykerJS devem usar esses caminhos reais.
   - **`DEC-10` (proibição de `experimental.*`):** `docs/frontend.md` §1.3 proíbe flags `experimental.*` em `next.config.ts`. Portanto, a espinha dorsal de testes BFF deve ser o stub determinístico *stateful* atrás de `prism proxy --errors`, mantendo `experimental.testProxy` adiado (ou condicionado a aprovação explícita de exceção na `DEC-10`).
   - **`STACK-06` (pacotes novos) e `pnpm-lock.yaml` compartilhado:** instalar `devDependencies` novas em `apps/web` (`@lhci/cli`, `@stryker-mutator/*`) altera o `pnpm-lock.yaml` na raiz e exige registro formal de decisão + alinhamento com Caio.

---

## 2. Visão geral das tarefas e fases

O plano segue o piloto de 4 semanas da Seção `6.7` alinhado às três cadências da Seção `6.2`, totalizando **22 tarefas** (**13 Neon**, **9 Hydrogen**, **8 marcadas `PRECISA DO CAIO`**), todas com estimativa **≤ 40 minutos** de trabalho de agente.

> **Regra de propriedade (`PRECISA DO CAIO`):** qualquer tarefa marcada com `PRECISA DO CAIO` toca recurso compartilhado com o back-end (`.github/workflows/*`, `.github/CODEOWNERS`, Rulesets remotos, `AGENTS.md`/`CLAUDE.md` na raiz, `pnpm-lock.yaml` compartilhado, convenção `/v1` do Prism ou revisão conjunta). Essas tarefas **nunca** são aplicadas direto na `main` nem editam `apps/api/`; geram **proposta documentada e/ou PR dedicado para revisão e aprovação de `@maiocacedo`**.

| ID | Fase | Título | Dificuldade | Estimativa | Dependências | Caio? |
|---|---|---|---|---|---|---|
| T01 | Fase 0 (Sem. 0) | Permissões `deny` e hooks *fail-closed* do Claude Code | Neon | 35 min | Nenhuma | Não |
| T02 | Fase 0 (Sem. 0) | Perfil e script de sandbox WSL2/Linux para modo autônomo | Neon | 35 min | T01 | Não |
| T03 | Fase 0 (Sem. 0) | Regras arquiteturais e anti-supressão no ESLint de `apps/web` | Hydrogen | 30 min | Nenhuma | Não |
| T04 | Fase 0 (Sem. 0) | Portabilidade do Playwright (WSL2/Docker Linux) e traces locais | Hydrogen | 30 min | Nenhuma | Não |
| T05 | Fase 0 (Sem. 0) | Conjunto de referência do Marco 1 e planilha de baseline | Hydrogen | 35 min | Nenhuma | Não |
| T06 | Fase 0 (Sem. 0) | Proposta de particionamento de `CODEOWNERS` e Rulesets na `main` | Neon | 30 min | Nenhuma | **PRECISA DO CAIO** |
| T07 | Fase 1 (Sem. 1) | Testes unitários do cliente BFF (`lib/api.ts` e `lib/api-error.ts`) | Hydrogen | 35 min | Nenhuma | Não |
| T08 | Fase 1 (Sem. 1) | Harness da Cadência 1 (`feature_list.json` e script de volta rápida) | Neon | 40 min | T01, T03, T07 | Não |
| T09a | Fase 1 (Sem. 1) | Stub determinístico *stateful* do Marco 1 + `prism proxy --errors` | Neon | 40 min | T04 | Não |
| T09b | Fase 1 (Sem. 1) | Alinhamento `/v1` no Prism e cookies `__Host-` em teste local | Hydrogen | 25 min | T09a | **PRECISA DO CAIO** |
| T10 | Fase 1 (Sem. 1) | Suíte E2E de a11y WCAG 2.2 AA (`incomplete`), teclado, foco e reflow | Neon | 35 min | T04 | Não |
| T11 | Fase 1 (Sem. 1) | Injeção determinística de falhas HTTP no BFF (stub vs. `DEC-10`) | Hydrogen | 30 min | T09a | Não |
| T12 | Fase 2 (Sem. 2) | Estrutura de *holdouts* e regressão visual em Docker Linux | Neon | 35 min | T01, T04 | Não |
| T13 | Fase 2 (Sem. 2) | Configuração do Lighthouse CI (LHCI) calibrado para `apps/web` | Neon | 35 min | T04 | **PRECISA DO CAIO** |
| T14 | Fase 2 (Sem. 2) | Teste de mutação incremental com StrykerJS em `apps/web/lib/` | Neon | 35 min | T07 | **PRECISA DO CAIO** |
| T15a | Fase 2 (Sem. 2) | Proposta de CI: `oasdiff` contra `main` e job `web-e2e` real | Neon | 40 min | T04, T06, T10, T12 | **PRECISA DO CAIO** |
| T15b | Fase 2 (Sem. 2) | Proposta de CI: workflow *two-job* seguro para PRs de agente | Neon | 35 min | T06, T15a | **PRECISA DO CAIO** |
| T16 | Fase 3 (Sem. 3) | Memória Camada 1: `apps/web/AGENTS.md` e atualização da raiz | Hydrogen | 35 min | T08, T10 | **PRECISA DO CAIO** |
| T17 | Fase 3 (Sem. 3) | Memória Camada 2: regras escopadas em `.claude/rules/*.md` | Hydrogen | 25 min | T16 | Não |
| T18 | Fase 3 (Sem. 3) | Memória Camada 3: saneamento de `frontend-web` e 2 skills do loop | Neon | 40 min | T08, T10, T17 | Não |
| T19 | Fase 3 (Sem. 3) | Protocolo de funil quinzenal, quarentena e A/B do índice de docs | Hydrogen | 30 min | T16, T17, T18 | Não |
| T20 | Fase 4 (Sem. 4) | Benchmark `pass^3`, consolidação dos 4 eixos e decisão Go/No-Go | Neon | 40 min | T05, T15a, T18, T19 | **PRECISA DO CAIO** |

---

## 3. Detalhamento das fases e tarefas

### Fase 0 — Blindagem e Baseline (Semana 0)

> **Meta da fase (Seção 6.6 e 6.7):** selar a fronteira `apps/web` vs. `apps/api` com controles *fail-closed* antes de rodar qualquer loop autônomo e medir o baseline real em 5–8 tarefas do Marco 1 sem loop. **Gatilho de parada:** qualquer escape de escrita fora de `apps/web/` congela a automação.

#### T01 — Permissões `deny` e hooks *fail-closed* do Claude Code
- **Objetivo:** Substituir a configuração rasa de `.claude/settings.json` (preservando o hook do `hyperresearch` sem caminho hardcoded de usuário) por `blockWritesOutsideWorkingDirectories: true`, lista `permissions.deny` completa e hooks `PreToolUse` e `ConfigChange` em Node (*exec form*, `onFailure: "block"`). Bloquear escrita fora de `apps/web/`, edição de holdouts/screenshots e flags proibidas (`--update-snapshots`, `--no-verify`, `test.skip`).
- **Pode editar:** `.claude/settings.json`, `.claude/hooks/guard-frontend-scope.mjs`, `.claude/hooks/block-config-tampering.mjs`.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, `infra/**`, `.github/**`, `.hyperresearch/**`, `apps/web/**`.
- **Dificuldade:** `Neon`
- **Estimativa:** 35 min
- **Dependências:** Nenhuma
- **Critério de pronto verificável:**
  1. `node -e "JSON.parse(require('node:fs').readFileSync('.claude/settings.json','utf8'))"` sai com código `0`.
  2. `.claude/settings.json` contém `blockWritesOutsideWorkingDirectories: true`, `permissions.deny` cobrindo `Read(./.env*)`, `Edit(/apps/api/**)`, `Edit(/packages/contrato/**)`, `Edit(/infra/**)`, `Edit(/.github/**)`, `Edit(/apps/web/e2e/holdout/**)`, `Edit(/apps/web/e2e/__screenshots__/**)`, além de `onFailure: "block"` em `PreToolUse` e `ConfigChange`.
  3. Testes negativos via CLI retornam exit code `2` ao enviar payloads simulados para `node .claude/hooks/guard-frontend-scope.mjs` tentando: (a) editar `apps/api/src/main.ts` (incluindo caminho com `\` do Windows normalizado para `/`), (b) editar `packages/contrato/openapi.yaml`, (c) editar `apps/web/e2e/holdout/x.spec.ts`, (d) executar `playwright test --update-snapshots`, `git commit --no-verify` ou inserir `test.skip`.
  4. Payload simulado editando `apps/web/app/page.tsx` retorna exit code `0`.

#### T02 — Perfil e script de sandbox WSL2/Linux para modo autônomo
- **Objetivo:** Criar o perfil `--settings` *admin-required* (`allowUnsandboxedCommands: false`, `failIfUnavailable: true`, `allowManagedPermissionRulesOnly`, `denyRead` em credenciais, bloqueio de `/mnt/c/.../powershell.exe`) e o wrapper `run-autonomous-wsl.sh` que recusa rodar loops autônomos em Windows nativo e valida o JSON antes de invocar `claude -p` ou `codex exec`.
- **Pode editar:** `.claude/settings.autonomous.json`, `scripts/front-loop/run-autonomous-wsl.sh`, `docs/frontend-loop-sandbox.md`.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, `.github/**`, `scripts/aguardar-banco.mjs`, `scripts/preparar-ambiente.mjs`.
- **Dificuldade:** `Neon`
- **Estimativa:** 35 min
- **Dependências:** T01
- **Critério de pronto verificável:**
  1. `node -e "JSON.parse(require('node:fs').readFileSync('.claude/settings.autonomous.json','utf8'))"` sai com código `0`.
  2. `scripts/front-loop/run-autonomous-wsl.sh` verifica `uname -s` (aborta com mensagem explícita fora de Linux/WSL2), valida JSON de `.claude/settings.json` antes de chamar `claude -p`, nunca passa `--bare` e exporta `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1` e `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP=4`.
  3. `docs/frontend-loop-sandbox.md` documenta a matriz de comandos para `claude -p` e `codex exec --sandbox workspace-write`, além do isolamento do Playwright fora do `bubblewrap`.

#### T03 — Regras arquiteturais e anti-supressão no ESLint de `apps/web`
- **Objetivo:** Fortalecer `apps/web/eslint.config.mjs` como Camada 0 executável, bloqueando imports vindos de `apps/api/**` ou caminhos relativos que escapem de `apps/web/`, restringindo `fetch()` global fora de `lib/api.ts` (`API-17`) e proibindo `@ts-ignore` e supressões `eslint-disable` sem justificativa.
- **Pode editar:** `apps/web/eslint.config.mjs`.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, `apps/web/app/**`, `apps/web/lib/**`, `.github/**`.
- **Dificuldade:** `Hydrogen`
- **Estimativa:** 30 min
- **Dependências:** Nenhuma
- **Critério de pronto verificável:**
  1. `pnpm --filter web lint` passa com `0` erros no código atual de `apps/web`.
  2. `echo "import x from '../../api/src/main';" | pnpm --filter web exec eslint --stdin --stdin-filename app/teste-lint.ts` retorna exit code diferente de `0`.
  3. `echo "// @ts-ignore\nexport const a = 1;" | pnpm --filter web exec eslint --stdin --stdin-filename app/teste-lint.ts` retorna exit code diferente de `0`.

#### T04 — Portabilidade do Playwright (WSL2/Docker Linux) e traces locais
- **Objetivo:** Remover o caminho hardcoded de Windows (`CHROMIUM_LOCAL_FALLBACK`) de `apps/web/playwright.config.ts`, configurar `trace: 'retain-on-failure'` (garantindo artefatos de depuração mesmo com `retries: 0` local), adicionar projetos de viewport mobile (`375×812`) e desktop (`1280×800`) e criar script para rodar o Playwright em container Docker Linux canônico (desacoplado do `bubblewrap`).
- **Pode editar:** `apps/web/playwright.config.ts`, `apps/web/package.json` (script `test:e2e:docker`), `scripts/front-loop/playwright-docker.sh`.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, `docker-compose.yml`, `.github/**`.
- **Dificuldade:** `Hydrogen`
- **Estimativa:** 30 min
- **Dependências:** Nenhuma
- **Critério de pronto verificável:**
  1. `apps/web/playwright.config.ts` não contém `C:\\Users` (verificável por `git grep "C:\\\\Users" apps/web/` retornando vazio) e define `trace: 'retain-on-failure'` + projetos mobile (`375×812`) e desktop (`1280×800`).
  2. `pnpm --filter web typecheck` sai com código `0`.
  3. `pnpm --filter web build && pnpm --filter web test:e2e` executa ambos os projetos (`mobile` e `desktop`) e passa em `/` e `/design-system`.

#### T05 — Conjunto de referência do Marco 1 e planilha de baseline
- **Objetivo:** Congelar um lote fixo de 15–20 micro-tarefas derivadas das entregas `M1-FE-01` a `M1-FE-06` (`docs/plano-de-implementacao.md` §6.2) com critérios objetivos de aceite, e estruturar a planilha de baseline para cronometrar 5–8 tarefas sem loop nos quatro eixos em tensão da Seção `6.7`.
- **Pode editar:** `docs/piloto-loop/baseline-marco1.md`, `docs/piloto-loop/metricas-piloto.csv`.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, `apps/web/**`, `.github/**`.
- **Dificuldade:** `Hydrogen`
- **Estimativa:** 35 min
- **Dependências:** Nenhuma
- **Critério de pronto verificável:**
  1. `docs/piloto-loop/baseline-marco1.md` existe, lista ≥ 15 micro-tarefas numeradas vinculadas a `M1-FE-01..06`, identifica explicitamente as 5–8 tarefas separadas para o benchmark fixo `pass^3` e exige lotes ≤ 200–250 LOC por PR.
  2. `docs/piloto-loop/metricas-piloto.csv` existe e tem cabeçalho com todas as colunas dos 4 eixos: `semana,tarefa_id,modo,branch_prefixo,lead_time_min,aprovado_primeira,retrabalho_30d,pass_3,loc_pr,custo_usd,minutos_revisao,flake_pct`.

#### T06 — Proposta de particionamento de `CODEOWNERS` e Rulesets na `main` — `PRECISA DO CAIO`
- **Objetivo:** Elaborar proposta formal e PR dedicado para aprovação do Caio particionando `.github/CODEOWNERS` (`/apps/web/` → `@GUSTAVOHOOO`, `/apps/api/` → `@maiocacedo`, mantendo ambos em `/packages/contrato/`, `/docs/contrato/`, `/infra/` e `/.github/` conforme `ADR-0004` e `RNF-MAN-03`) e definindo o checklist de verificação do plano GitHub para ativação de Ruleset *strict* na `main`.
- **Pode editar:** `docs/piloto-loop/proposta-caio-governanca.md`, `.github/CODEOWNERS` *(somente em PR para aprovação do Caio)*, `docs/guia-desenvolvimento.md` *(seção 6.3, no mesmo PR)*.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, `apps/web/**`.
- **Dificuldade:** `Neon`
- **Estimativa:** 30 min
- **Dependências:** Nenhuma
- **Critério de pronto verificável:**
  1. `docs/piloto-loop/proposta-caio-governanca.md` documenta a brecha de aprovação única por PR de bot no `CODEOWNERS` atual, o diff exato proposto, a checagem do plano GitHub (Free/Pro vs. Team/Enterprise para *Push Rulesets*) e o fallback na Camada 4 caso o repositório seja Free/Pro privado.
  2. Na branch de PR para o Caio, `.github/CODEOWNERS` atribui `/apps/web/` exclusivamente a `@GUSTAVOHOOO`, `/apps/api/` exclusivamente a `@maiocacedo` e preserva `@GUSTAVOHOOO @maiocacedo` em `/packages/contrato/`, `/docs/contrato/`, `/infra/` e `/.github/`.

---

### Fase 1 — Cadências 1 e 2: Loop Interno, Fronteira BFF e Sinais Front-End (Semana 1)

> **Meta da fase (Seções 6.2, 6.3, 6.4 e 6.7):** colocar de pé a Cadência 1 (10–40 s/volta, 3–5 voltas) e a Cadência 2 (build de produção + contrato BFF + a11y/teclado/erros). **Critério proposto:** ≥ 80% dos PRs verdes na 1ª tentativa, zero erro de contrato e tempo de revisão ≤ baseline. **Rollback:** se mediana > 300 LOC/PR ou tempo de revisão subir > +25%, fatiar imediatamente as tarefas.

#### T07 — Testes unitários do cliente BFF (`lib/api.ts` e `lib/api-error.ts`)
- **Objetivo:** Fechar o vácuo atual em `apps/web/__tests__/` cobrindo o cliente HTTP único (`lib/api.ts`) e o tratamento de `Problem Details` RFC 9457 (`lib/api-error.ts`), verificando propagação de `Authorization`, `X-Correlation-Id`, `Idempotency-Key`, validação de resposta e tratamento explícito dos status `401`, `403`, `404`, `409`, `422`, `429` e `5xx`.
- **Pode editar:** `apps/web/__tests__/api.test.ts`, `apps/web/__tests__/api-error.test.ts`.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, `apps/web/lib/api.ts` *(se encontrar bug real, abrir tarefa/PR separado)*, `.github/**`.
- **Dificuldade:** `Hydrogen`
- **Estimativa:** 35 min
- **Dependências:** Nenhuma
- **Critério de pronto verificável:**
  1. `pnpm --filter web test` executa e passa incluindo `api.test.ts` e `api-error.test.ts`.
  2. Os testes cobrem no mínimo: sucesso `200`/`201`/`204`, erro RFC 9457 com `erros[]` por campo (`422`/`409`), `401`, `403`, `404`, `429` (com `Retry-After`), `500`/erro de rede e ausência de vazamento de token em mensagens de erro.

#### T08 — Harness da Cadência 1 (`feature_list.json` e script de volta rápida)
- **Objetivo:** Implementar o formato JSON `feature_list.json` (desacoplando *Initializer* de *Coding Agent* para impedir declaração prematura de vitória) e o orquestrador `cadencia1-check.mjs` que executa `tsc --noEmit` incremental, `eslint` apenas nos arquivos alterados em `apps/web/`, `vitest run` e sondas `*.agent.spec.ts`, registrando `remaining_delta` e impondo parada por teto de voltas (3–5), orçamento (`--max-budget-usd 3.00`, `--max-turns 15`) ou estagnação.
- **Pode editar:** `scripts/front-loop/cadencia1-check.mjs`, `scripts/front-loop/feature_list.schema.json`, `scripts/front-loop/feature_list.exemplo.json`, `apps/web/package.json` (scripts `test:run`, `loop:c1`).
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, `.github/**`, `apps/web/app/**`.
- **Dificuldade:** `Neon`
- **Estimativa:** 40 min
- **Dependências:** T01, T03, T07
- **Critério de pronto verificável:**
  1. `pnpm --filter web run loop:c1` executa `typecheck` + `eslint` incremental + `vitest run` com exit code `0` e imprime resumo JSON contendo `status`, `duration_ms` e `remaining_delta`.
  2. `scripts/front-loop/cadencia1-check.mjs` valida `feature_list.exemplo.json` contra `feature_list.schema.json` e retorna erro se mais de 1 item estiver marcado `in_progress` simultaneamente.
  3. `pnpm --filter web run test:run` funciona como alias de `vitest run` (alinhando `apps/web/package.json` à `STACK-01`).

#### T09a — Stub determinístico *stateful* do Marco 1 + `prism proxy --errors` (Cadência 2)
- **Objetivo:** Construir servidor stub HTTP *stateful* em Node puro (`apps/web/e2e/mocks/stub-api.mjs`) com estado em memória e endpoint `POST /__reset` (chamado em `test.beforeEach`), cobrindo as rotas de Marco 1 (auth, conta, categorias, produtos, frete), e conectá-lo atrás de `prism proxy packages/contrato/openapi.yaml http://127.0.0.1:4011 -p 4010 --errors` para validar 100% do contrato OpenAPI 3.1 sem subir nem tocar `apps/api`.
- **Pode editar:** `apps/web/e2e/mocks/stub-api.mjs`, `apps/web/e2e/mocks/fixtures-marco1.mjs`, `apps/web/package.json` (script `e2e:stub`).
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/openapi.yaml`, `.github/**`.
- **Dificuldade:** `Neon`
- **Estimativa:** 40 min
- **Dependências:** T04
- **Critério de pronto verificável:**
  1. Subindo o stub na porta `4011` e o Prism proxy (`--errors`) na porta `4010`, uma requisição a `GET http://127.0.0.1:4010/...` (conforme `openapi.yaml`) retorna `200` com payload compatível e zero violações de contrato no Prism.
  2. `POST http://127.0.0.1:4011/__reset` restaura o estado inicial determinístico.
  3. Um teste de sanidade confirma que uma resposta fora do schema OpenAPI é rejeitada pelo Prism devido à flag `--errors`.

#### T09b — Alinhamento `/v1` no Prism e cookies `__Host-` em teste local — `PRECISA DO CAIO`
- **Objetivo:** Validar em conjunto com o Caio o comportamento conhecido do Prism `v5.16.0` ao ignorar o `basePath` (`/v1` em `servers[0].url` de `packages/contrato/openapi.yaml`) e confirmar a estratégia de cookies `__Host-` em `http://127.0.0.1` no Playwright/CI, evitando desvios entre o stub local e `apps/api`.
- **Pode editar:** `docs/piloto-loop/alinhamento-prism-cookies.md` *(e, apenas se aprovado pelo Caio em PR separado, `packages/contrato/package.json`)*.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/openapi.yaml` *(salvo PR conjunto explícito)*.
- **Dificuldade:** `Hydrogen`
- **Estimativa:** 25 min
- **Dependências:** T09a
- **Critério de pronto verificável:**
  1. `docs/piloto-loop/alinhamento-prism-cookies.md` registra o comando exato validado de `prism proxy` para rotas `/v1/*`, evidência de execução sem falso negativo de caminho e a convenção fechada para cookies `__Host-` em ambiente `NODE_ENV=test` / `localhost` HTTP.

#### T10 — Suíte E2E de a11y WCAG 2.2 AA (`incomplete`), teclado, foco e reflow (Cadência 2)
- **Objetivo:** Criar helper compartilhado de acessibilidade que avalia os quatro estados da API do `axe-core` (`violations` bloqueante + `incomplete` serializado via `testInfo.attach()`), e expandir `apps/web/e2e/` com testes determinísticos de navegação só por teclado (`Tab`, foco visível `2.4.11`), ausência de overflow horizontal (`1.4.10 Reflow` em `375×812`), alvos clicáveis ≥ `24×24 px` (`2.5.8`) e regiões de alerta (`role="alert"`, `4.1.3`).
- **Pode editar:** `apps/web/e2e/helpers/a11y.ts`, `apps/web/e2e/fumaca.spec.ts`, `apps/web/e2e/teclado-reflow.spec.ts`.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, `.github/**`.
- **Dificuldade:** `Neon`
- **Estimativa:** 35 min
- **Dependências:** T04
- **Critério de pronto verificável:**
  1. `pnpm --filter web build && pnpm --filter web test:e2e` passa integralmente nos viewports desktop (`1280×800`) e mobile (`375×812`) nos temas Claro e Escuro.
  2. `apps/web/e2e/helpers/a11y.ts` anexa explicitamente `axe-incomplete-<nome>.json` via `testInfo.attach()`.
  3. `teclado-reflow.spec.ts` falha se `document.documentElement.scrollWidth > window.innerWidth` em `375 px` ou se algum controle interativo visível tiver caixa `< 24×24 px`.

#### T11 — Injeção determinística de falhas HTTP no BFF (stub vs. `DEC-10`)
- **Objetivo:** Adicionar controle de injeção de cenários de erro HTTP (`POST /__cenario` no stub por trás do `prism proxy`, cobrindo `401`, `403`, `404`, `429`, `500` e indisponibilidade) com reset obrigatório em `test.beforeEach`, criando `erros-bff.spec.ts` para provar renderização de `error.tsx` (com botão "Tentar de novo") e `not-found.tsx`, respeitando `DEC-10` sem ativar `experimental.testProxy` em `next.config.ts`.
- **Pode editar:** `apps/web/e2e/mocks/stub-api.mjs`, `apps/web/e2e/erros-bff.spec.ts`, `docs/frontend.md` *(nota curta na seção 1.3/testes justificando a manutenção da `DEC-10` e a espinha dorsal via stub+Prism)*.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, `apps/web/next.config.ts`, `.github/**`.
- **Dificuldade:** `Hydrogen`
- **Estimativa:** 30 min
- **Dependências:** T09a
- **Critério de pronto verificável:**
  1. `pnpm --filter web test:e2e -- erros-bff.spec.ts` executa e passa verificando isolamento entre testes via `POST /__reset` no `beforeEach` e renderização correta de fallback de erro e `404`.
  2. `git diff apps/web/next.config.ts` é vazio (nenhuma flag `experimental.*` introduzida).

---

### Fase 2 — Cadência 3: Portão Externo CI, Holdouts, Desempenho e Mutação (Semana 2)

> **Meta da fase (Seções 6.3, 6.4, 6.6 e 6.7):** fechar o portão externo imutável contra sabotagem de oráculos e sobreajuste (holdouts, visual em Docker Linux, LHCI calibrado, StrykerJS em `lib/`, `oasdiff`, `web-e2e` real e workflow *two-job*). **Critério proposto:** *flake* < 2% e StrykerJS pegando asserções fracas. **Rollback:** se *flake* > 5%, manter timings em `warn` preservando bytes/CLS/a11y como `error`.

#### T12 — Estrutura de *holdouts* e regressão visual em Docker Linux
- **Objetivo:** Criar `apps/web/e2e/holdout/` (já protegida contra edição de agentes pela T01) com suíte visual canônica rodando em Docker Linux (`375×812`, `768×1024`, `1280×800`, `animations: 'disabled'`, `page.mouse.move(-1, -1)`, `threshold: 0.2`, `maxDiffPixelRatio: 0.01`, temas claro e escuro) e separar `testIgnore` no projeto padrão do Playwright para que holdouts só rodem na Cadência 3.
- **Pode editar:** `apps/web/e2e/holdout/visual-design-system.spec.ts`, `apps/web/playwright.config.ts`, `apps/web/package.json` (script `test:e2e:holdout`).
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, `.github/**`.
- **Dificuldade:** `Neon`
- **Estimativa:** 35 min
- **Dependências:** T01, T04
- **Critério de pronto verificável:**
  1. `pnpm --filter web test:e2e` normal não executa arquivos de `apps/web/e2e/holdout/**`.
  2. `pnpm --filter web run test:e2e:holdout` executa exclusivamente `apps/web/e2e/holdout/**` com `animations: 'disabled'` e limiares configurados.
  3. Teste negativo de T01 confirma que `.claude/hooks/guard-frontend-scope.mjs` bloqueia (exit `2`) edição em `apps/web/e2e/holdout/**` e `apps/web/e2e/__screenshots__/**`.

#### T13 — Configuração do Lighthouse CI (LHCI) calibrado para `apps/web` — `PRECISA DO CAIO`
- **Objetivo:** Formalizar decisão `STACK-06` com Caio para instalar `@lhci/cli` como `devDependency` (atualizando `pnpm-lock.yaml`) e criar `apps/web/lighthouserc.cjs` rodando sobre `next start` com `numberOfRuns: 5`, agregação `median`, `assertMatrix` por rota (`/`, `/design-system`, prontas para receber PLP/PDP/checkout), `error` em `resource-summary:script:size` (em **bytes**, `pessimistic`) e `CLS <= 0.1`, e `warn` em `LCP <= 2500 ms` e `TBT <= 200 ms` (sem `budgetsFile`, `optimistic` ou `median-run`).
- **Pode editar:** `apps/web/lighthouserc.cjs`, `apps/web/package.json`, `pnpm-lock.yaml` *(via PR aprovado pelo Caio)*, `docs/frontend.md` *(registro `STACK-06`)*.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, `.github/**`.
- **Dificuldade:** `Neon`
- **Estimativa:** 35 min
- **Dependências:** T04
- **Critério de pronto verificável:**
  1. `apps/web/lighthouserc.cjs` define `numberOfRuns: 5`, `aggregationMethod: 'median'`, `assertMatrix` usando `resource-summary:script:size` em bytes e `CLS <= 0.1` como `error`, e `LCP`/`TBT` como `warn`.
  2. `pnpm --filter web build && pnpm --filter web run lhci:autorun` executa 5 corridas sequenciais sobre `next start` e passa nas asserções `error`.

#### T14 — Teste de mutação incremental com StrykerJS em `apps/web/lib/` — `PRECISA DO CAIO`
- **Objetivo:** Formalizar decisão `STACK-06` com Caio para instalar `@stryker-mutator/core` e `@stryker-mutator/vitest-runner` (atualizando `pnpm-lock.yaml`) e configurar `apps/web/stryker.config.mjs` em modo `--incremental` focado apenas em lógica pura (`lib/**/*.ts`, futuros schemas Zod e cálculos de cupom/carrinho — ignorando `.snap` e componentes JSX) com limiar `break: 75`.
- **Pode editar:** `apps/web/stryker.config.mjs`, `apps/web/package.json` (script `test:mutation`), `pnpm-lock.yaml` *(via PR aprovado pelo Caio)*, `.gitignore` *(ignorar `.stryker-tmp/` e `apps/web/reports/mutation/`)*.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, `.github/**`.
- **Dificuldade:** `Neon`
- **Estimativa:** 35 min
- **Dependências:** T07
- **Critério de pronto verificável:**
  1. `pnpm --filter web run test:mutation` executa StrykerJS sobre `apps/web/lib/**/*.ts` sem erro de configuração e respeita o limiar `break: 75` (ou registra justificativa se o baseline atual de `lib/env.ts`/`lib/utils.ts` exigir 1–2 testes adicionais em PR de teste).
  2. `.gitignore` impede commit acidental de `reports/mutation/` e `.stryker-tmp/`.

#### T15a — Proposta de CI: `oasdiff` contra `main` e job `web-e2e` real — `PRECISA DO CAIO`
- **Objetivo:** Preparar PR para o Caio estendendo `.github/workflows/ci.yml` com: (a) passo `oasdiff/oasdiff-action` comparando `packages/contrato/openapi.yaml` contra `main` (barrando *breaking changes* sem *major bump* e bloqueando `$ref` externos contra SSRF) e (b) job `web-e2e` em `ubuntu-latest` subindo PostgreSQL 18 + `apps/api` real + `pnpm --filter web build` + restauração dos oráculos de `main` (`apps/web/e2e/holdout/`) antes de rodar `pnpm --filter web test:e2e` e `test:e2e:holdout`.
- **Pode editar:** `.github/workflows/ci.yml` *(em PR destinado ao Caio)*, `docs/piloto-loop/proposta-caio-ci.md`.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/openapi.yaml`, `apps/web/app/**`.
- **Dificuldade:** `Neon`
- **Estimativa:** 40 min
- **Dependências:** T04, T06, T10, T12
- **Critério de pronto verificável:**
  1. Sintaxe YAML de `.github/workflows/ci.yml` validada sem erros (`pnpm dlx js-yaml` ou `actionlint` / parser Node).
  2. Em PR de teste no GitHub Actions, o job existente `qualidade-e-contrato` permanece verde e os novos checks `oasdiff` e `web-e2e` executam e passam com artefatos `playwright-report/` enviados em falha.

#### T15b — Proposta de CI: workflow *two-job* seguro para PRs de agente — `PRECISA DO CAIO`
- **Objetivo:** Preparar PR para o Caio adicionando `.github/workflows/web-agent-pr.yml` na arquitetura *two-job* (Seção `6.6` Camada 4): Job 1 (`generate_fix`, `contents: read`, `safety-strategy: drop-sudo`, `allow-users` restrito aos mantenedores) gera `agent.patch` e valida via `scripts/front-loop/validar-patch-front.mjs` (`git apply --numstat` abortando se qualquer arquivo sair de `apps/web/` ou tocar `e2e/holdout/` / `__screenshots__/`); Job 2 (`open_pr`, `contents: write`, sem nenhuma chave de LLM no ambiente) abre PR prefixado `claude/` ou `codex/`.
- **Pode editar:** `.github/workflows/web-agent-pr.yml` *(em PR destinado ao Caio)*, `scripts/front-loop/validar-patch-front.mjs`.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, `.github/workflows/ci.yml`.
- **Dificuldade:** `Neon`
- **Estimativa:** 35 min
- **Dependências:** T06, T15a
- **Critério de pronto verificável:**
  1. `node scripts/front-loop/validar-patch-front.mjs <patch-valido.diff>` (tocando só `apps/web/app/page.tsx`) retorna exit `0`.
  2. `node scripts/front-loop/validar-patch-front.mjs <patch-invalido.diff>` retorna exit `1` para cada caso negativo: toque em `apps/api/x.ts`, `packages/contrato/openapi.yaml`, `apps/web/e2e/holdout/a.spec.ts`, `apps/web/e2e/__screenshots__/a.png` ou `.github/workflows/ci.yml`.
  3. `.github/workflows/web-agent-pr.yml` garante `permissions: contents: read` no Job 1 e ausência total de segredos de LLM (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`) no Job 2.

---

### Fase 3 — Memória em 4 Camadas, Skills e Funil Quinzenal (Semana 3)

> **Meta da fase (Seção 6.5 e 6.7):** organizar memória enxuta, escopada e auditável sem inflar contexto (evitando overhead > 15% e envenenamento persistente). **Rollback:** `git revert` imediato na 1ª regressão ou se overhead de tokens/tempo exceder 15%.

#### T16 — Memória Camada 1: `apps/web/AGENTS.md` e atualização controlada da raiz — `PRECISA DO CAIO`
- **Objetivo:** Criar `apps/web/AGENTS.md` (≤ 150 linhas e ≤ 12 KB, sem árvores de pastas deriváveis, listando comandos `pnpm --filter web ...`, invariantes BFF/`STACK-01..03, 05..06`/`DEC-10`, escopo restrito a `apps/web/` e seção `## Code Review Rules` para o Codex) e propor ao Caio uma seção curta do monorepo no `AGENTS.md` raiz (preservando o bloco `hyperresearch` sem poluir `apps/api`) mais importação `@AGENTS.md` em `CLAUDE.md` (< 200 linhas, sem *symlink* no Windows).
- **Pode editar:** `apps/web/AGENTS.md`, `AGENTS.md` *(via PR com Caio)*, `CLAUDE.md` *(via PR com Caio)*.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, blocos internos do `hyperresearch` sem confirmação.
- **Dificuldade:** `Hydrogen`
- **Estimativa:** 35 min
- **Dependências:** T08, T10
- **Critério de pronto verificável:**
  1. `apps/web/AGENTS.md` tem ≤ 150 linhas e ≤ 12.288 bytes, contém `## Code Review Rules`, usa apenas `pnpm --filter web ...` e não cita `apps/web/src/`.
  2. `CLAUDE.md` usa `@AGENTS.md` (não é symlink) e tem < 200 linhas totais.
  3. Revisão do Caio confirma que o bloco do monorepo no `AGENTS.md` raiz não impõe regras de front-end ao `apps/api`.

#### T17 — Memória Camada 2: regras escopadas em `.claude/rules/*.md`
- **Objetivo:** Criar até 3 arquivos curtos (≤ 100 linhas cada) em `.claude/rules/` ativados exclusivamente por frontmatter `paths:` sobre os caminhos reais de `apps/web` (`apps/web/{app,components,lib}/**/*.{ts,tsx}`, `apps/web/e2e/**/*.spec.ts`, `apps/web/__tests__/**/*.test.{ts,tsx}`), registrando comando/caminho, gatilho, modo de falha concreto e data.
- **Pode editar:** `.claude/rules/web-bff-e-estilo.md`, `.claude/rules/web-e2e-playwright.md`, `.claude/rules/web-testes-vitest.md`.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, `apps/web/**`, `.github/**`.
- **Dificuldade:** `Hydrogen`
- **Estimativa:** 25 min
- **Dependências:** T16
- **Critério de pronto verificável:**
  1. Cada arquivo em `.claude/rules/` possui frontmatter `paths:` válido sem `src/`, tem ≤ 100 linhas e traz data e modo de falha observável.
  2. O total combinado de caracteres em `.claude/rules/*.md` é < 12.000 (bem abaixo do teto de 40k).

#### T18 — Memória Camada 3: saneamento de `frontend-web` e 2 skills do loop
- **Objetivo:** Corrigir as divergências reais encontradas em `.claude/skills/frontend-web/` (trocar `"SQLite de teste"` por PostgreSQL 18 / stub+Prism e `"npm run test:run"` por `pnpm --filter web test`) e criar duas skills enxutas sob padrão aberto *Agent Skills* (`/verify-web` para Cadência 1+2 com `disable-model-invocation: true` onde há build/execução e `/e2e-a11y-audit` com `context: fork` para auditoria a11y+teclado), mantendo **≤ 3 skills ativas** no front-end e < 500 linhas por `SKILL.md`.
- **Pode editar:** `.claude/skills/frontend-web/SKILL.md`, `.claude/skills/frontend-web/references/testes/e2e-playwright.md`, `.claude/skills/verify-web/SKILL.md`, `.claude/skills/e2e-a11y-audit/SKILL.md`.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, `.claude/skills/hyperresearch*`, `.github/**`.
- **Dificuldade:** `Neon`
- **Estimativa:** 40 min
- **Dependências:** T08, T10, T17
- **Critério de pronto verificável:**
  1. `git grep -n "SQLite\|npm run test:run" .claude/skills/frontend-web/` retorna vazio.
  2. `.claude/skills/verify-web/SKILL.md` e `.claude/skills/e2e-a11y-audit/SKILL.md` têm frontmatter YAML válido (`name`, `description` ≤ 1.536 chars, `context: fork` em `e2e-a11y-audit`), < 500 linhas cada, regras críticas no topo e contrato explícito de aplicabilidade + fallback.
  3. Total de skills de front-end em `.claude/skills/` é exatamente 3 (`frontend-web`, `verify-web`, `e2e-a11y-audit`).

#### T19 — Protocolo de funil quinzenal, quarentena e A/B do índice de docs
- **Objetivo:** Formalizar o ritual quinzenal de curadoria de memória sobre 20–30 traços brutos de falha da Cadência 3 (*open coding* → taxonomia axial → promoção prioritária para ESLint/TS/hooks/Playwright e só o residual como delta de 1–3 linhas), a política estrita de quarentena na ingestão (nenhuma sessão exposta a conteúdo web/externo pode gravar em memória versionada), a regra de eliminação assimétrica (`git revert` na 1ª regressão ou após 2 falhas) e o protocolo de teste A/B pareado para um eventual índice ≤ 8 KB de `node_modules/next/dist/docs/` e Tailwind v4.
- **Pode editar:** `docs/piloto-loop/funil-curadoria.md`, `docs/piloto-loop/registro-tracos.template.md`.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, `apps/web/**`, `.github/**`.
- **Dificuldade:** `Hydrogen`
- **Estimativa:** 30 min
- **Dependências:** T16, T17, T18
- **Critério de pronto verificável:**
  1. `docs/piloto-loop/funil-curadoria.md` contém: (a) checklist de quarentena na ingestão, (b) hierarquia de promoção (código/lint/teste antes de prosa), (c) regra de delta de 1–3 linhas sem reescrita integral, (d) critério de A/B pareado (ganho líquido + overhead ≤ 15%) e (e) checklist de poda mensal e revalidação em bumps *minor/major* (`/doctor prompt-audit`, `/skill-doctor`).
  2. `docs/piloto-loop/registro-tracos.template.md` possui tabela pronta para classificação axial de 20–30 falhas reais.

---

### Fase 4 — Consolidação Go/No-Go e Protocolo de Rollback (Semana 4)

> **Meta da fase (Seção 6.7):** decidir com dados objetivos se o loop fica ativo para os Marcos 2–4 ou se sofre rollback mantendo o piso determinístico de CI.

#### T20 — Benchmark `pass^3`, consolidação dos 4 eixos e decisão Go/No-Go — `PRECISA DO CAIO`
- **Objetivo:** Executar o conjunto fixo de 5–8 tarefas do Marco 1 (definido na T05) três vezes (`pass^3`) após estabilização das Fases 1–3, consolidar os quatro eixos em tensão (*lead time* ponta a ponta, estabilidade pós-merge/DORA, consistência `pass^3`, custo/LOC/revisão/*flake*) contra o baseline da Semana 0, revisar com Caio o impacto em `oasdiff`, fila cruzada e fronteira `apps/web` × `apps/api`, e registrar a decisão Go/No-Go.
- **Pode editar:** `docs/piloto-loop/relatorio-go-no-go.md`, `docs/piloto-loop/metricas-piloto.csv`.
- **NÃO pode tocar:** `apps/api/**`, `packages/contrato/**`, `apps/web/**`, `.github/**`.
- **Dificuldade:** `Neon`
- **Estimativa:** 40 min
- **Dependências:** T05, T15a, T18, T19
- **Critério de pronto verificável:**
  1. `docs/piloto-loop/metricas-piloto.csv` contém medições preenchidas de Semana 0 (baseline) e Semana 4 (piloto) nos 4 eixos.
  2. `docs/piloto-loop/relatorio-go-no-go.md` traz tabela comparativa direta contra os critérios da Seção `6.7` (**Go:** *lead time* ≤ baseline, estabilidade/DORA ≥ baseline, `pass^3` estável e *flake* < 2%; **No-Go / Rollback:** se *lead time* > +10% ou retrabalho subir → desligar automação de loop e **manter todo o CI determinístico** das Fases 0–2) e parecer conjunto registrado com Caio.

---

## 4. Ordem recomendada de execução e paralelismo sem conflito de arquivos

Para evitar conflitos de merge (especialmente em `apps/web/package.json`, `apps/web/playwright.config.ts` e `pnpm-lock.yaml`), execute em **seis ondas**:

| Onda | Tarefas em paralelo (arquivos disjuntos) | Ponto de atenção / serialização |
|---|---|---|
| **Onda 0** | `T01`, `T03`, `T04`, `T05`, `T06` *(Caio)*, `T07` | Zero conflito de arquivos: todas as 6 podem rodar ao mesmo tempo em worktrees separadas. Já abrir PR da `T06` cedo para não travar a `T15a`. |
| **Onda 1** | `T02`, `T08`, `T09a`, `T10` | `T08` e `T09a` adicionam scripts em `apps/web/package.json`: desenvolver os scripts em `scripts/front-loop/` e `apps/web/e2e/mocks/` em paralelo e serializar apenas o patch de 2 linhas em `apps/web/package.json`. |
| **Onda 2** | `T09b` *(Caio)*, `T11`, `T12` + (`T13` → `T14`) *(Caio)* | `T13` (LHCI) e `T14` (StrykerJS) alteram `pnpm-lock.yaml` e `apps/web/package.json`: rodar **`T13` e `T14` em sequência** (ou num único PR conjunto de `devDependencies` para o Caio), em paralelo com `T09b`, `T11` e `T12`. |
| **Onda 3** | `T15a` *(Caio)*, `T16` *(Caio)* | Ambas exigem revisão do Caio e não conflitam entre si (`.github/workflows/ci.yml` vs. `AGENTS.md`/`CLAUDE.md`). |
| **Onda 4** | `T15b` *(Caio)*, `T17` → `T18` → `T19` | `T15b` (`.github/workflows/web-agent-pr.yml`) roda em paralelo com a trilha sequencial de memória (`T17` → `T18` → `T19`). |
| **Onda 5** | `T20` *(Caio)* | Fechamento do piloto após merge das ondas anteriores e coleta dos dados reais do Marco 1. |

**Caminho crítico mínimo:** `T04 → T10/T12 → T15a → T20` (paralelo à trilha `T01 → T08 → T16 → T17 → T18 → T19 → T20`). Antecipar o alinhamento com Caio nas tarefas `T06`, `T09b`, `T13/T14` e `T15a` elimina o maior risco de fila cruzada.

---

## 5. Riscos, protocolos de rollback e itens adiados (contexto trabalho de faculdade)

### 5.1 Riscos principais e mitigação

| Risco | Sinal de alerta | Ação imediata / Rollback |
|---|---|---|
| **Escape de escopo para `apps/api` ou `packages/contrato`** | Qualquer tentativa de escrita bloqueada em log ou fuga fora de `apps/web/` | Congelar execução autônoma na hora, corrigir `guard-frontend-scope.mjs` e manter contenção remota via `validar-patch-front.mjs` (Camada 4). |
| **Bloqueio de fila cruzada com Caio** | PRs de `T06`, `T13/T14` ou `T15a` parados por vários dias | As Fases 0 e 1 solo (`T01`–`T05`, `T07`, `T08`, `T09a`, `T10`–`T12`) já entregam quase todo o valor local sem depender de merge no CI compartilhado. |
| **Falsos positivos de *pixel diff* (`toHaveScreenshot`)** | > 10% dos PRs falhando por *diff* visual espúrio por 2 semanas | Restringir `toHaveScreenshot()` a `/design-system` e ancorar *holdouts* de rotas de negócio em ARIA, estado de rede e contrato (Seção `6.7`). |
| **Flake de timing no LHCI em runner compartilhado** | *Flake* > 5% em `LCP` ou `TBT` | Manter `LCP` e `TBT` estritamente em `warn` (nunca `error`), travando merge apenas em bytes de script (`pessimistic`) e `CLS ≤ 0.1`. |
| **Inchaço ou envenenamento da memória (`AGENTS.md` / skills)** | Overhead > 15% de tokens/tempo ou 1ª regressão pós-mudança | `git revert` imediato (eliminação assimétrica); bloquear escrita em memória de qualquer sessão que leu conteúdo externo. |
| **PRs inflados gerando fadiga de revisão** | Mediana > 300 LOC/PR ou tempo de revisão > +25% vs. Sem. 0 | Fatiar `feature_list.json` em micro-entregas ≤ 200 LOC; no limite (Sem. 4), desligar loop e manter o CI determinístico. |

### 5.2 Itens da Seção 6 deliberadamente adiados (não valem a pena agora)

Para um projeto acadêmico de dois mantenedores (Gustavo no front, Caio no back) focado em entregar os Marcos 1 a 4 no prazo, sete componentes citados na Seção 6 têm relação custo/benefício negativa agora e ficam **explicitamente adiados**:

1. **RUM `web-vitals` em produção com janela p75 de 7 dias (Seções `6.4` e `6.7`):** exige usuários reais em produção por uma semana contínua e infraestrutura de coleta/armazenamento de beacons. Sem tráfego real, não há amostra p75 válida; o LHCI local/CI (bytes + CLS + warn em LCP/TBT) cobre suficientemente o trabalho acadêmico.
2. **Testes de contrato Pact V4 (`@pact-foundation/pact`, Seção `6.3`):** exige manter artefatos `pacts/` e um harness de verificação *provider* dentro de `apps/api` (invadindo o tempo do Caio). Como front e back dividem o mesmo monorepo com OpenAPI 3.1 único (`@loja/contrato`), `prism proxy --errors` + `oasdiff` + `web-e2e` contra `apps/api` real já fecham a fronteira sem duplicar ferramenta.
3. **Crítico visual VLM 4D síncrono (`/visual-polish`, 1–2 ciclos pareados + `keep-best`, Seções `6.2`, `6.4` e `6.7`):** multiplica o custo em tokens (no relatório, 3 ciclos chegam a 20,4×), perde precisão em diffs multi-arquivo e já contamos com protótipos HTML fechados (`docs/prototipos/*.html`) + regressão visual determinística em Docker Linux. Fica como experimento opcional apenas após o veredito `Go` da Semana 4.
4. **GitHub *Push Rulesets* (`Restrict file paths`, Seção `6.6` Camada 5):** recurso restrito a planos pagos GitHub Team/Enterprise, fora da realidade de repositório acadêmico Free/Pro. A proteção equivalente fica garantida pela combinação Camada 2 (hooks locais) + Camada 4 (`validar-patch-front.mjs` no CI *two-job*) + revisão humana obrigatória.
5. **Runner dedicado exclusivo para Lighthouse CI (≥ 2–4 cores, 2–8 GB não concorrente, Seção `6.4`):** exige máquina auto-hospedada ou plano pago de runners. Mitigado rodando 5 corridas sequenciais com `median` e restringindo `error` a métricas determinísticas (bytes de JS e CLS).
6. **Ativação de `experimental.testProxy: true` em `apps/web/next.config.ts` (Seção `6.3`):** contraria a decisão arquitetural `DEC-10` (`docs/frontend.md` §1.3), é API experimental do Next.js e não valida OpenAPI. O stub determinístico atrás de `prism proxy --errors` (T09a + T11) cumpre o papel sem violar `DEC-10`.
7. **Otimizadores automáticos de prompt/harness e avaliação LLM automatizada (`GEPA`, `MIPROv2`, `claude plugin eval` com juiz LLM antes de acordo > 90%, Seções `3` e `6.5`):** custo computacional e risco de sobreajuste desproporcionais para a escala do projeto. A curadoria quinzenal manual sobre 20–30 traços brutos (T19) e o `pass^3` fixo (T20) entregam o mesmo aprendizado com transparência total.
