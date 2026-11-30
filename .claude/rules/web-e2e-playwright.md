---
paths:
  - "apps/web/e2e/**/*.spec.ts"
---

# Regras Escopadas: Testes E2E (`apps/web/e2e`)

Atualizado em: `2026-11-29` (complementa `apps/web/AGENTS.md` sem repeti-lo).

1. **Build antes de rodar `test:e2e` (`playwright.config.ts`)**
   - **Gatilho:** editar specs em `apps/web/e2e/*.spec.ts` ou validar mudanças de `apps/web/`.
   - **Regra:** `apps/web/playwright.config.ts` usa `webServer` com `pnpm start -p 3000 -H 127.0.0.1` (`reuseExistingServer: !process.env.CI`). Rode sempre `pnpm --filter web build` antes de `pnpm --filter web run test:e2e`.
   - **Modo de falha:** sem build atualizado em `.next/`, `next start` falha ao subir ou executa artefatos defasados gerando falso negativo/positivo.

2. **Serialização da trava do stub `4011` e `beforeEach` (`e2e/erros-bff.spec.ts`)**
   - **Gatilho:** escrever testes que usam `POST /__cenario` ou `POST /__reset` em `127.0.0.1:4011` (`apps/web/e2e/mocks/stub-api.mjs`).
   - **Regra:** como `playwright.config.ts` ativa `fullyParallel: true` e o stub tem estado único em memória, serialize os blocos que mutam o stub usando trava em arquivo (`adquirirTravaStub()` / `liberarTravaStub()`, padrão de `apps/web/e2e/erros-bff.spec.ts`) e execute `POST /__reset` no `test.beforeEach`.
   - **Modo de falha:** workers paralelos (`mobile` e `desktop`) sobrescrevem cenários HTTP concorrentes, causando *flake* intermitente entre testes.

3. **Helpers de a11y, tema por breakpoint e teclado (`e2e/helpers/a11y.ts`)**
   - **Gatilho:** adicionar verificações de acessibilidade, tema ou teclado em `*.spec.ts`.
   - **Regra:** reutilize `executarAuditoriaA11y(page, testInfo, nome)` (exige `passes > 0` e anexa `axe-incomplete-<nome>.json` via `testInfo.attach()`), `definirTema(page, 'dark')` (alterna automaticamente entre `[data-theme-set]` >= 768 px e `[data-theme-cycle]` < 768 px), `verificarSemOverflowHorizontal`, `verificarAlvosMinimos(page, 24)` e `verificarNavegacaoTecladoEFocoVisivel` (iniciando pelo primeiro `Tab` em `a.skip-link`, como em `apps/web/e2e/teclado-reflow.spec.ts`).
   - **Modo de falha:** clicar um único seletor de tema falha no projeto `mobile` (`375×812`) ou `desktop` (`1280×800`); omitir `executarAuditoriaA11y` deixa sem o anexo `axe-incomplete-*.json`.

4. **Depuração sem adulterar oráculos**
   - **Gatilho:** investigar spec E2E que falhou em `apps/web/e2e/*.spec.ts`.
   - **Regra:** **não desativar nem isolar testes** nos `.spec.ts`; inspecione os artefatos gravados em `apps/web/test-results/` pelo `trace: 'retain-on-failure'` de `apps/web/playwright.config.ts`.
   - **Modo de falha:** `.claude/hooks/guard-flags.mjs` bloqueia a edição (`exit 2`) e `forbidOnly: Boolean(process.env.CI)` falha no CI.
