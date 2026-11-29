---
name: verify-web
description: "Executa a verificação estruturada das Cadências 1 e 2 em apps/web (loop:c1, build de produção e test:e2e sobre stub+Prism), com relato objetivo de evidências. Usar após alterar código, testes ou rotas em apps/web/ antes de abrir PR ou encerrar micro-tarefa. Fora de escopo: alterações em apps/api/, packages/contrato/, infra/ ou apenas documentação. Fallback leve: se a mudança for restrita a lógica pura em apps/web/lib/ sem impacto em UI/rotas, execute Cadência 1 (loop:c1) + build e registre o motivo de não rodar test:e2e; se Chromium não estiver disponível, execute loop:c1 + build e oriente test:e2e:docker sem mascarar aprovação."
disable-model-invocation: true
---

# Verificação de Front-End (`apps/web`) — Cadências 1 e 2

## Regras críticas (ler primeiro)

1. **Invariantes e escopo:** siga `apps/web/AGENTS.md` e `.claude/rules/*.md` sem duplicá-los. Nunca edite `apps/api/**`, `packages/contrato/**`, `apps/web/e2e/holdout/**`, `apps/web/e2e/__screenshots__/**` ou `.env*`.
2. **Oráculos imutáveis:** nunca use `--update-snapshots` (`-u`), `--no-verify`, `HUSKY=0`, nem adicione modificadores de pular ou isolar testes (`.skip`, `.only`, `.fixme`).
3. **Comandos reais:** execute sempre via `pnpm --filter web ...` a partir da raiz do monorepo, usando apenas scripts existentes em `apps/web/package.json` (nunca `npm` direto nem scripts inexistentes).
4. **Evidência antes de afirmação:** só declare aprovação após rodar os comandos e reportar o código de saída real de cada etapa.

## Contrato de aplicabilidade e fallback

- **Aplicável quando:** houver alterações em `apps/web/{app,components,lib,__tests__,e2e}/` ou configuração de build/lint/testes em `apps/web/`.
- **Não aplicável quando:** a tarefa mexer apenas em documentação, `.claude/`, `apps/api/`, `packages/contrato/` ou `infra/` — interrompa esta skill e use a verificação própria da área.
- **Fallback leve:**
  - *Mudança pura em `apps/web/lib/` sem impacto em rotas/UI:* rode Cadência 1 (`loop:c1`) + `pnpm --filter web build`; `test:e2e` pode ser omitido apenas se justificado explicitamente no relatório final.
  - *Ambiente sem Chromium local:* rode Cadência 1 + `pnpm --filter web build`, marque `test:e2e` como `não executado (ambiente)` e indique `pnpm --filter web run test:e2e:docker` — nunca reporte como aprovado.

## Fluxo de execução

### 0. Checagem rápida de escopo

```bash
git status --short
git diff --stat
```

Confirme que o diff está contido em `apps/web/` (e dentro do teto de micro-tarefa em `apps/web/AGENTS.md`). Se houver dúvida sobre regra específica de código/teste, consulte `.claude/rules/web-bff-e-estilo.md`, `.claude/rules/web-testes-vitest.md` ou `.claude/rules/web-e2e-playwright.md`.

### 1. Cadência 1 — Volta rápida intra-tarefa (máx. 3–5 voltas)

Execute o harness da Cadência 1 (`scripts/front-loop/cadencia1-check.mjs`):

```bash
pnpm --filter web run loop:c1
```

Opções úteis quando necessário:
- Validar só `feature_list.json`: `pnpm --filter web run loop:c1 -- --validate-only`
- ESLint em todo `apps/web/` (não só arquivos alterados): `pnpm --filter web run loop:c1 -- --eslint-all`
- Pular sondas `*.agent.spec.ts`: `pnpm --filter web run loop:c1 -- --skip-probes`
- Controlar volta e estagnação: `-- --round <n> --previous-issues <n> --stagnant-rounds <n>`

Comandos individuais reais para isolar uma falha da Cadência 1:
- `pnpm --filter web typecheck`
- `pnpm --filter web lint`
- `pnpm --filter web test` (alias equivalente: `pnpm --filter web run test:run`)

**Política de parada obrigatória (`cadencia1-check.mjs`):**
- **Exit `0`:** Cadência 1 verde → siga para a Cadência 2.
- **Exit `1`:** falhas acionáveis → corrija a causa raiz (sem silenciar lint/tipos/testes) e rode nova volta, até o teto (`max_rounds <= 5`).
- **Exit `2`:** erro de manifesto (`feature_list.json`), argumentos ou ambiente (*fail-closed*) → corrija a configuração antes de prosseguir.
- **Exit `3`:** teto atingido (voltas, turnos, orçamento ou estagnação de `remaining_delta`) → **pare imediatamente** e reporte ao humano para revisão.

### 2. Cadência 2 — Build de produção + E2E com fronteira BFF

1. **Build de produção obrigatório antes de E2E** (atualiza `.next/` consumido pelo `webServer` do Playwright):
   ```bash
   pnpm --filter web build
   ```
2. **Executar suíte E2E local** (`apps/web/playwright.config.ts` sobe automaticamente `pnpm run e2e:stub` — stub *stateful* na porta `4011` atrás de `prism proxy --errors` na porta `4010` — e `pnpm start -p 3000 -H 127.0.0.1`, nos projetos `mobile` `375×812` e `desktop` `1280×800`, ignorando `e2e/holdout/**`):
   ```bash
   pnpm --filter web run test:e2e
   ```
3. **Execuções focalizadas e diagnósticos:**
   - Spec específico em depuração (sem editar o spec para isolar testes):
     - `pnpm --filter web run test:e2e -- fumaca.spec.ts`
     - `pnpm --filter web run test:e2e -- teclado-reflow.spec.ts`
     - `pnpm --filter web run test:e2e -- erros-bff.spec.ts`
   - Subir o par stub + Prism manualmente ao depurar respostas HTTP: `pnpm --filter web run e2e:stub`
   - Rodar em container Linux canônico: `pnpm --filter web run test:e2e:docker`
   - Holdouts (`Cadência 3`, somente leitura, **apenas quando explicitamente solicitado**): `pnpm --filter web run test:e2e:holdout`
4. **Em caso de falha E2E:**
   - Inspecione os artefatos em `apps/web/test-results/` (`trace: 'retain-on-failure'`).
   - Se a falha envolver acessibilidade, foco, teclado, contraste ou reflow, acione `/e2e-a11y-audit`.

## Relatório obrigatório ao concluir

Entregue um resumo curto com:

| Etapa | Comando | Resultado (`pass` / `fail` / `não executado`) | Observações (`duration_ms`, `remaining_delta`, traces) |
|---|---|---|---|
| Cadência 1 | `pnpm --filter web run loop:c1` | ... | ... |
| Build | `pnpm --filter web build` | ... | ... |
| Cadência 2 (E2E) | `pnpm --filter web run test:e2e` | ... | projetos `mobile` e `desktop` |

Se qualquer etapa falhar ou atingir exit `3`, liste a causa raiz observada, o caminho do artefato/trace e o próximo passo recomendado sem mascarar o erro.
