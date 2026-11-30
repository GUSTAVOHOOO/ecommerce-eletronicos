# Níveis de Verificação (`apps/web` e CI)

> **Decisão:** manter a verificação **leve e rápida durante as tarefas** (`< 1 min`) e reservar o conjunto **pesado/completo** para a proteção da `main` (merge local e PR/push na `main`).

## Matriz de níveis

| Nível / Comando | Quando usar | O que roda | Tempo medido (local) |
|---|---|---|---|
| **`verify:tarefa`** *(leve)*<br>`pnpm --filter web run verify:tarefa` | Durante o desenvolvimento e ao encerrar micro-tarefas/branches de trabalho | `tsc --noEmit --incremental` + `eslint` só nos arquivos alterados + `vitest related` só nos testes relacionados aos arquivos alterados (sem `build`, sem E2E) + linha `LOC da tarefa: N / teto T` em `apps/web` (adições + remoções desde o `merge-base`, incluindo alterações não commitadas e arquivos novos não rastreados, destacando quantas são só remoções; emite aviso não bloqueante se passar do teto). Cai automaticamente para toda a suíte unitária se alterar config/setup ou se não houver arquivo alterado detectável. | **11,63 s** *(1 arquivo em `lib/env.ts` → 1 arquivo de teste, 6 testes)*<br>**12,40 s** *(fallback sem arquivos alterados → 14 arquivos, 107 testes)*<br>**14,03 s** *(fallback por `package.json` alterado → 14 arquivos, 107 testes)* |
| **`loop:c1`** *(Cadência 1 — compatibilidade)*<br>`pnpm --filter web run loop:c1` | Harness da Cadência 1 (comportamento original preservado; equivalente a `--full`) | Validação de `feature_list.json` + `tsc --noEmit --incremental` + `eslint` incremental + `vitest run` completo + sondas `*.agent.spec.ts` + linha `LOC da tarefa: N / teto T`. | **14,73 s** *(14 arquivos de teste, 107 testes)* |
| **`verify:main`** *(completo)*<br>`pnpm --filter web run verify:main` | Antes de abrir/integrar PR na `main` ou validar regressão ponta a ponta | `lint` (todo `apps/web`) + limpeza de `apps/web/.next/types` *(preservando o restante de `.next` para evitar tipos gerados velhos após remoção de rota)* + `typecheck` + `test` (todos os unitários) + `build` (`next build`) + `test:e2e` (`mobile` e `desktop`) + `lhci:autorun` (Lighthouse CI sobre o build já gerado, porta `3100`, 3 corridas/rota em `/` e `/design-system`, relatórios apenas em `apps/web/.lighthouseci/`) + `test:e2e:holdout` *(somente se existirem baselines `.png` em `apps/web/e2e/__screenshots__/`; caso contrário, avisa e segue)*. Falha imediatamente se qualquer etapa falhar. | **2m 57,1s** *(sem baselines de holdout; inclui LHCI `1m 33,2s`)* |
| **`test:mutation`** *(ocasional — fora dos dois níveis)*<br>`pnpm --filter web run test:mutation` | Na revisão quinzenal (funil de curadoria) ou sob demanda ao alterar lógica pura em `apps/web/lib/` (**não** entra em `verify:tarefa` nem em `verify:main`) | StrykerJS (`apps/web/stryker.config.mjs`) em modo incremental com `testRunner: vitest` e `ignoreStatic: true` apenas em `apps/web/lib/**/*.ts` (exclui `*.test.ts`, `*.spec.ts`, `*.d.ts`, `*.tsx` e snapshots), limiar `break: 75` e relatórios apenas locais (`clear-text`, `progress`, `html` em `apps/web/reports/mutation/`). | **12m 20s** *(1ª execução completa, 787 mutantes ativos, score **77,51%**)*<br>**50 s** *(2ª execução incremental reaproveitando `787/1057` resultados)* |
| **CI — Push em branches ≠ `main`** *(proposta `verificacao-leve`)* | A cada `push` em branches de tarefa/feature | `pnpm install --frozen-lockfile` + `pnpm lint` + `pnpm typecheck` + `pnpm test` (unitários web + api). Sem PostgreSQL, `oasdiff`, `web build` nem Playwright. | ~1m10s – 1m50s *(estimado em `ubuntu-latest`, cache quente)* |
| **CI — PR / push para `main`** *(proposta completa)* | Abertura/atualização de PR para `main` e `push` na `main` | `qualidade-e-contrato` (contrato + lint + typecheck + unitários + `api test:e2e` com PostgreSQL 18) + `oasdiff` (breaking changes OpenAPI) + `web-e2e` (`api`/`web build` + API real + `test:e2e` + `test:e2e:holdout`). | ~3m30s – 4m30s wall-clock *(estimado em paralelo, cache quente)* |

## Detalhamento dos tempos medidos localmente (`29/11/2026`, Windows)

### `verify:tarefa` (`apps/web/lib/env.ts` alterado na árvore de trabalho)
- `typecheck` (`tsc --noEmit --incremental`): **3,01 s**
- `eslint` (incremental em `apps/web/lib/env.ts`): **5,49 s**
- `vitest related` (`apps/web/__tests__/env.test.ts`, 6 testes): **3,06 s**
- **Total:** **11,63 s**

### `verify:main` (árvore completa de `apps/web`)
- `lint` (`eslint` em todo `apps/web`): **8,83 s**
- `typecheck` (`tsc --noEmit`): **5,83 s**
- `test` (`vitest run`, 14 arquivos / 107 testes): **14,04 s**
- `build` (`next build` com Turbopack): **10,60 s**
- `test:e2e` (`playwright test`, 30 testes em `mobile` e `desktop`): **44,62 s**
- `lhci:autorun` (`lhci autorun` sobre `next start` na porta `3100`, reaproveitando o build, 3 corridas × 2 rotas = 6 corridas, `upload.target: 'filesystem'` em `apps/web/.lighthouseci/`): **1m 33,2s**
  - *Nota de calibração (`T13`):* com `numberOfRuns: 5` (10 corridas), o LHCI levou **163,1 s** (> 120 s) localmente no Windows; foi reduzido para `numberOfRuns: 3` mantendo `aggregationMethod: 'median'`. Orçamentos calibrados (`+20%` sobre o medido, `error` + `pessimistic`): `/` = `153.727 B` → teto `185.000 B`; `/design-system` = `158.579 B` → teto `191.000 B`; `CLS <= 0.1` (`error`); `LCP <= 2500 ms` e `TBT <= 200 ms` (`warn`).
- `test:e2e:holdout`: **SKIP (0 ms)** — aviso emitido por ausência de baselines `.png` em `apps/web/e2e/__screenshots__/`
- **Total:** **2m 57,1s**

### `test:mutation` (comando ocasional — fora de `verify:tarefa` e `verify:main`)
- **Escopo:** 12 arquivos em `apps/web/lib/**/*.ts` (`1.057` mutantes instrumentados; `787` ativos testados + `270` mutantes estáticos de topo de módulo ignorados via `ignoreStatic: true` para evitar recarga de grafo Vitest estimada em ~95% do tempo total).
- **1ª execução (completa, sem cache incremental):** **12m 20s** *(743,44 s wall-clock)* — score **77,51%** (`81,66%` coberto; `609` killed, `1` timeout, `137` survived, `40` no coverage, `0` errors) — **aprovado** (`>= break: 75`).
- **2ª execução (incremental, reaproveitando `apps/web/reports/mutation/stryker-incremental.json`):** **50 s** *(53,96 s wall-clock; `787` de `1.057` resultados reaproveitados, `0` arquivos alterados)* — score **77,51%**.
- **Artefatos locais (ignorados no Git):** `.stryker-tmp/` e `apps/web/reports/mutation/` (`mutation.html` e `stryker-incremental.json`); nenhum reporter envia dados para serviços externos.

## Regras de fallback e flags

- **`scripts/front-loop/cadencia1-check.mjs`** suporta `--related` (usado por `verify:tarefa`), `--full` (padrão do `loop:c1`) e `--max-loc <n>`.
- **Medição de LOC da tarefa (`verify:tarefa` / `loop:c1`):** calcula adições + remoções em `apps/web/` desde `git merge-base HEAD integracao/marcos` (ou `origin/main` se ausente), incluindo alterações não commitadas e linhas de arquivos novos não rastreados, e exibe sempre `LOC da tarefa: N / teto T` com a parcela de remoções separada. O teto `T` vem de `--max-loc N`, senão do `max_loc` da feature `in_progress` em `apps/web/feature_list.json` (se existir), senão `250`. Acima do teto, imprime um aviso visível sem falhar o comando.
- **Limpeza pré-typecheck (`verify:main`):** `scripts/front-loop/verify-main.mjs` apaga apenas `apps/web/.next/types` antes do `typecheck`, preservando o restante de `.next/`, para evitar falhas por tipos gerados velhos quando rotas são removidas.
- No modo `--related`, o script cai automaticamente para todos os testes unitários (`vitest run`) e registra o motivo explícito na saída (`stderr` + `checks.vitest.note`) quando:
  1. Algum arquivo de configuração/setup é alterado (`vitest.config.*`, `vitest.setup.*`, `tsconfig*.json`, `package.json`, `eslint.config.*`);
  2. Não há nenhum arquivo alterado detectável em `apps/web/`;
  3. Apenas arquivos removidos são detectados em `apps/web/`.
- **Proposta de CI (não aplicada em `.github/`):** os detalhes, o YAML validado e o diff aplicável estão em [`docs/piloto-loop/proposta-caio-ci.md`](proposta-caio-ci.md).
