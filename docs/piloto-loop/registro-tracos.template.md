# Registro Quinzenal de Traços Brutos e Classificação Axial (Template — T19)

> **Instruções de uso:** copie este template para `docs/piloto-loop/registro-tracos-YYYY-MM-DD.md` a cada ciclo quinzenal (20–30 traços brutos de falha da Cadência 3).
> **Regra de isolamento:** registre **apenas** traços do **Lote B — Piloto** (`MT-01`, `MT-02`, `MT-05`, `MT-12`, `MT-16`, `MT-18`) ou de PRs reais da Cadência 3. **Nunca** inclua execuções do **Lote C (`pass^3`)** (`MT-04`, `MT-07`, `MT-09`, `MT-13`, `MT-14`, `MT-17`) antes da Semana 4 (`T20`).
> **Protocolo completo:** [`docs/piloto-loop/funil-curadoria.md`](funil-curadoria.md).

---

## 1. Metadados do Lote Quinzenal

- **Quinzena / Data de abertura:** `YYYY-MM-DD` a `YYYY-MM-DD`
- **Responsável pela curadoria (`evolver`):** `@GUSTAVOHOOO` (revisão cruzada com `@maiocacedo` apenas se envolver fronteira/`ci.yml`)
- **Commit-base do repositório no início do lote:** `<hash>`
- **Total de traços brutos analisados:** `0 / 20–30`
- **Versões em vigor (`apps/web/package.json`):** `next@16.4.6`, `react@19.3.0`, `tailwindcss@4.3.3`, `@playwright/test@1.65.1`, `vitest@5.1.2`

---

## 2. Legenda da Taxonomia Axial (`E1`–`E7`)

| Código | Eixo axial | Exemplos típicos em `apps/web` | Destino preferencial (Camada 0 primeiro) |
|---|---|---|---|
| `E1` | **Fronteira BFF & Contrato OpenAPI** | `fetch()` fora de `lib/api.ts`, erro RFC 9457 (`lib/tratar-erro.ts`), `PoliticaCacheFetch` ([`docs/frontend-cache.md`](../frontend-cache.md)), prefixo `/v1` no Prism (`127.0.0.1:4010`), `oasdiff` | [`apps/web/eslint.config.mjs`](../../apps/web/eslint.config.mjs), [`apps/web/__tests__/`](../../apps/web/__tests__/), [`.claude/rules/web-bff-e-estilo.md`](../../.claude/rules/web-bff-e-estilo.md) |
| `E2` | **Autenticação, DAL & Cookies `__Host-`** | Omissão de `verificarSessao()`/`exigirPapel()` em `page.tsx`, `redirect()` dentro de `try`, cookie `dev_` vs `__Host-`, open redirect em `retornoSeguro` | [`apps/web/__tests__/`](../../apps/web/__tests__/), [`.claude/rules/web-bff-e-estilo.md`](../../.claude/rules/web-bff-e-estilo.md) |
| `E3` | **Next.js 16, `STACK-01` & `DEC-10`** | Tentativa de criar `apps/web/src/`, uso de `experimental.*`, `middleware.ts`, `params`/`searchParams` sem `await`, fronteira Server/Client | [`scripts/front-loop/validar-patch-front.mjs`](../../scripts/front-loop/validar-patch-front.mjs), [`apps/web/AGENTS.md`](../../apps/web/AGENTS.md), [`.claude/skills/frontend-web/SKILL.md`](../../.claude/skills/frontend-web/SKILL.md) |
| `E4` | **A11y WCAG 2.2 AA, Teclado & Reflow** | `axe-incomplete-*.json` com contraste real, foco obstruído (`2.4.11`), `skip-link`, overflow `375px` (`1.4.10`), alvo `< 24px` (`2.5.8`), `role="alert"` | [`apps/web/e2e/helpers/a11y.ts`](../../apps/web/e2e/helpers/a11y.ts), [`apps/web/e2e/teclado-reflow.spec.ts`](../../apps/web/e2e/teclado-reflow.spec.ts), [`.claude/skills/e2e-a11y-audit/SKILL.md`](../../.claude/skills/e2e-a11y-audit/SKILL.md) |
| `E5` | **Testes Vitest, Playwright & Stub `4011`** | Falta de `build` antes de `test:e2e`, concorrência no stub (`adquirirTravaStub`), seletor de tema por breakpoint, `vi.hoisted`/`jsdom`, *flake* | [`apps/web/e2e/mocks/stub-api.mjs`](../../apps/web/e2e/mocks/stub-api.mjs), [`.claude/rules/web-e2e-playwright.md`](../../.claude/rules/web-e2e-playwright.md), [`.claude/rules/web-testes-vitest.md`](../../.claude/rules/web-testes-vitest.md) |
| `E6` | **Escopo, Guardrails & Anti-supressão** | Escape de `apps/web/`, edição em `holdout/`, `.skip`/`.only`, `--update-snapshots`, `eslint-disable` sem `-- `, `@ts-ignore`, PR `> 250 LOC` | [`apps/web/eslint.config.mjs`](../../apps/web/eslint.config.mjs), [`.claude/hooks/guard-frontend-scope.mjs`](../../.claude/hooks/guard-frontend-scope.mjs), [`scripts/front-loop/validar-patch-front.mjs`](../../scripts/front-loop/validar-patch-front.mjs) |
| `E7` | **Build, Ambiente & Cadência 1/2/3** | Estouro de `loop:c1` (`exit 3`), variável ausente em `lib/env.ts`, host `localhost` vs `127.0.0.1`, divergência Docker Playwright | [`scripts/front-loop/cadencia1-check.mjs`](../../scripts/front-loop/cadencia1-check.mjs), [`.claude/skills/verify-web/SKILL.md`](../../.claude/skills/verify-web/SKILL.md), [`apps/web/AGENTS.md`](../../apps/web/AGENTS.md) |

---

## 3. Tabela de Classificação Axial (20–30 Falhas Reais da Cadência 3)

> Preencha **Q1–Q6** antes de inserir cada linha (`Quarentena OK? = SIM` obrigatório; se `NÃO`, descarte o item da promoção para memória). Expurgue nomes específicos de produto/tarefa ao preencher **Causa-raiz generalizável**. Caso o lote atinja `26–30` traços, acrescente `TR-26`..`TR-30` seguindo o mesmo formato.

| ID | Data | Origem (Lote B / PR Cad. 3) | Quarentena OK? (`Q1..Q6`) | Artefato / Traço bruto (`test-results/`, `loop:c1`, CI) | *Open coding* (sintoma bruto observado) | Eixo axial (`E1`..`E7`) | Causa-raiz generalizável (sem IDs de tarefa) | Destino (`Camada 0/1/2/3`) & arquivo real | Ação / Delta (`1–3` linhas ou regra Camada 0) | Desfecho (`pending` / `helpful` / `harmful` / `revert`) |
|---|---|---|---|---|---|---|---|---|---|---|
| `TR-01` | | | | | | | | | | |
| `TR-02` | | | | | | | | | | |
| `TR-03` | | | | | | | | | | |
| `TR-04` | | | | | | | | | | |
| `TR-05` | | | | | | | | | | |
| `TR-06` | | | | | | | | | | |
| `TR-07` | | | | | | | | | | |
| `TR-08` | | | | | | | | | | |
| `TR-09` | | | | | | | | | | |
| `TR-10` | | | | | | | | | | |
| `TR-11` | | | | | | | | | | |
| `TR-12` | | | | | | | | | | |
| `TR-13` | | | | | | | | | | |
| `TR-14` | | | | | | | | | | |
| `TR-15` | | | | | | | | | | |
| `TR-16` | | | | | | | | | | |
| `TR-17` | | | | | | | | | | |
| `TR-18` | | | | | | | | | | |
| `TR-19` | | | | | | | | | | |
| `TR-20` | | | | | | | | | | |
| `TR-21` | | | | | | | | | | |
| `TR-22` | | | | | | | | | | |
| `TR-23` | | | | | | | | | | |
| `TR-24` | | | | | | | | | | |
| `TR-25` | | | | | | | | | | |

---

## 4. Consolidação Axial e Decisões da Quinzena

| Eixo axial | Total de traços | Falhas reais (`pass/fail`) | Ruído / *Flake* | Promovidos à Camada 0 | Deltas em Camada 2 / 3 / 1 (`1–3` linhas) | Reversões (`git revert` 1ª regressão ou 2 falhas) |
|---|---|---|---|---|---|---|
| `E1` — BFF & Contrato | 0 | 0 | 0 | 0 | 0 | 0 |
| `E2` — Auth, DAL & Cookies | 0 | 0 | 0 | 0 | 0 | 0 |
| `E3` — Next.js 16 & `STACK-01`/`DEC-10` | 0 | 0 | 0 | 0 | 0 | 0 |
| `E4` — A11y, Teclado & Reflow | 0 | 0 | 0 | 0 | 0 | 0 |
| `E5` — Testes Vitest/Playwright/Stub | 0 | 0 | 0 | 0 | 0 | 0 |
| `E6` — Escopo & Anti-supressão | 0 | 0 | 0 | 0 | 0 | 0 |
| `E7` — Build, Env & Cadência 1/2/3 | 0 | 0 | 0 | 0 | 0 | 0 |
| **Total** | **0** | **0** | **0** | **0** | **0** | **0** |

---

## 5. Registro do Teste A/B Pareado — Índice de Docs ≤ 8 KB (Next.js 16 + Tailwind v4)

> Preencher somente quando executar o protocolo da Seção 6 de [`funil-curadoria.md`](funil-curadoria.md) sobre tarefas do **Lote B** (nunca Lote C). Consolidar também em [`docs/piloto-loop/metricas-piloto.csv`](metricas-piloto.csv).

| Tarefa (`Lote B`) | Braço (`A` controle / `B` índice ≤ 8 KB) | Modelo / CLI | Repetições (`k`) | Aprovado na 1ª (`%`) | `lead_time_min` médio | `custo_usd` médio | Overhead tempo (`%`) | Overhead custo (`%`) | Tamanho `apps/web/AGENTS.md` (linhas / bytes) | Decisão (`manter` / `git revert`) |
|---|---|---|---|---|---|---|---|---|---|---|
| | `A` | | 3 | | | | — | — | / | — |
| | `B` | | 3 | | | | | | / | |

- **Veredito final do A/B:** `Pendente` *(critério: ganho líquido > 0 **e** overhead de tempo e custo ≤ 15% **e** `apps/web/AGENTS.md` ≤ 150 linhas / ≤ 12.288 bytes).*

---

## 6. Assinatura de Poda / Revalidação (se aplicável no ciclo)

- [ ] Checklist de poda mensal (`P1`–`P4` em [`funil-curadoria.md`](funil-curadoria.md)) executado em `YYYY-MM-DD`.
- [ ] Bump *minor/major* detectado? (`Não` / `Sim`: especificar pacote/CLI) → `/doctor prompt-audit` e `/skill-doctor` executados (`R1`–`R5`).
- [ ] Orçamentos conferidos: `apps/web/AGENTS.md` (`__ / 150` linhas, `__ / 12.288` bytes), `.claude/rules/*.md` (`__ / 12.000` chars), `.claude/skills/` (`3` skills de front-end, `< 500` linhas cada).
