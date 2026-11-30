# Verificação nível tarefa (`verify:tarefa` e Cadência 1)

Durante a execução da tarefa, use **apenas** `pnpm --filter web run verify:tarefa` (leve: `typecheck`, ESLint apenas dos arquivos alterados e Vitest só dos testes relacionados, sem build nem E2E). Deixe `verify:main` apenas para antes de juntar na branch de integração/`main`.

## 0. Checagem rápida de escopo

```bash
git status --short
git diff --stat
```

Confirme que o diff está contido em `apps/web/` (e dentro do teto de micro-tarefa em `apps/web/AGENTS.md`). Se houver dúvida sobre regra específica de código/teste, consulte `.claude/rules/web-bff-e-estilo.md`, `.claude/rules/web-testes-vitest.md` ou `.claude/rules/web-e2e-playwright.md`.

## 1. Comando padrão da tarefa e harness da Cadência 1

```bash
pnpm --filter web run verify:tarefa
```

Quando usar o harness completo da Cadência 1 (`scripts/front-loop/cadencia1-check.mjs`, máx. 3–5 voltas):

```bash
pnpm --filter web run loop:c1
```

Opções úteis do `loop:c1`:
- Validar só `feature_list.json`: `pnpm --filter web run loop:c1 -- --validate-only`
- ESLint em todo `apps/web/` (não só arquivos alterados): `pnpm --filter web run loop:c1 -- --eslint-all`
- Pular sondas `*.agent.spec.ts`: `pnpm --filter web run loop:c1 -- --skip-probes`
- Controlar volta e estagnação: `-- --round <n> --previous-issues <n> --stagnant-rounds <n>`

Comandos individuais reais para isolar uma falha:
- `pnpm --filter web typecheck`
- `pnpm --filter web lint`
- `pnpm --filter web test` (alias equivalente: `pnpm --filter web run test:run`)

## Política de parada obrigatória (`cadencia1-check.mjs`)

- **Exit `0`:** verificação leve verde → prossiga na tarefa (e rode `verify:main` só antes de integrar na `main`).
- **Exit `1`:** falhas acionáveis → corrija a causa raiz (sem silenciar lint/tipos/testes) e rode nova volta, até o teto (`max_rounds <= 5`).
- **Exit `2`:** erro de manifesto (`feature_list.json`), argumentos ou ambiente (*fail-closed*) → corrija a configuração antes de prosseguir.
- **Exit `3`:** teto atingido (voltas, turnos, orçamento ou estagnação de `remaining_delta`) → **pare imediatamente** e reporte ao humano para revisão.
