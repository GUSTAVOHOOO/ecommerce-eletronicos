---
paths:
  - "apps/web/__tests__/**/*.test.{ts,tsx}"
---

# Regras Escopadas: Testes Vitest (`apps/web/__tests__`)

Atualizado em: `2026-11-29` (complementa `apps/web/AGENTS.md` sem repeti-lo).

1. **Setup já provido por `vitest.config.ts` e `vitest.setup.ts`**
   - **Gatilho:** criar ou editar arquivos `*.test.ts` ou `*.test.tsx` em `apps/web/__tests__/`.
   - **Regra:** `apps/web/vitest.config.ts` já define `environment: 'jsdom'`, `globals: true`, alias `@/*` → `./*` e alias `server-only` → `apps/web/__tests__/mocks/server-only.ts`; `apps/web/vitest.setup.ts` já importa `@testing-library/jest-dom/vitest` e executa `cleanup()` em `afterEach`. Não crie mocks extras de `server-only` nem duplique `cleanup()`.
   - **Modo de falha:** arquivos fora do glob `__tests__/**/*.test.{ts,tsx}` não são executados por `pnpm --filter web test`.

2. **Hoisting de mocks, `redirect()` sentinela e limpeza de `fetch`**
   - **Gatilho:** testar `lib/api.ts`, `lib/dal.ts`, `lib/auth.ts`, `proxy.ts` ou `actions.ts`.
   - **Regra:** declare espiões compartilhados com `vi.hoisted(...)` antes de `vi.mock(...)`; ao mockar `next/navigation` (`redirect`), lance um erro sentinela (ex.: `throw new Error('REDIRECT:...')`, padrão de `apps/web/__tests__/dal.test.ts`), pois o `redirect()` real interrompe o fluxo. Em testes de `lib/api.ts`, use `vi.stubGlobal('fetch', fetchMock)` com `vi.unstubAllGlobals()` e `vi.useRealTimers()` em `afterEach` (`apps/web/__tests__/api.test.ts`).
   - **Modo de falha:** `vi.mock` referenciando variável não hoisted lança `ReferenceError`; mock de `redirect` sem `throw` deixa código pós-redirect executar; `stubGlobal`/timers sem reset vazam para outros arquivos.

3. **Ambiente `jsdom` para tema e validação assíncrona em RTL**
   - **Gatilho:** testar `AlternadorTema` ou formulários React Hook Form (`FormularioLogin`, `FormularioTroca`).
   - **Regra:** defina `window.matchMedia` e limpe `window.localStorage`, classe `dark` e `dataset.tema` de `document.documentElement` em `beforeEach` (`apps/web/__tests__/componentes.test.tsx`); interaja com `userEvent.setup()` e aguarde mensagens/foco do `zodResolver` com `waitFor`/`findByText` (`apps/web/__tests__/formularios-auth.test.tsx`).
   - **Modo de falha:** `TypeError: window.matchMedia is not a function` no `jsdom` ou falha intermitente em asserções síncronas após `submit`.

4. **Asserções de segredos e integridade da suíte**
   - **Gatilho:** testar `lib/env.ts`, `lib/api.ts`, `lib/erros-api.ts` ou depurar falha unitária.
   - **Regra:** verifique explicitamente que `COOKIE_SECRET`, `BFF_PROXY_SHARED_SECRET` e tokens Bearer não vazam em logs ou mensagens de erro (`apps/web/__tests__/env.test.ts`, `api.test.ts`). **Não desativar nem isolar testes** nos arquivos `*.test.{ts,tsx}`.
   - **Modo de falha:** regressão silenciosa com vazamento de credencial ou bloqueio imediato pelo hook `.claude/hooks/guard-flags.mjs` (`exit 2`).
   - **Comando:** `pnpm --filter web test`

5. **Consultas RTL quando texto/preço/parcela repete na tela**
   - **Regra:** quando preço, parcela ou texto aparece mais de uma vez na tela (ex.: resumo e tabela), use regex ancorada (`/^...$/`) ou `within()` em vez de `getByText` solto (`2026-11-29`).

6. **Testes de dicionário contratual (`ERROS_API` em `lib/erros-api.ts`)**
   - **Regra:** testes de `ERROS_API` chamam a função pública (`resultadoDeErro()`) com o status HTTP do contrato para cada chave, inclusive `5xx` mapeados (ex.: `503`), não apenas contagem de chaves (`2026-11-29`).

7. **Wrappers aplicados no import do módulo (`react.cache` em `lib/dal.ts`)**
   - **Regra:** para *wrappers* executados no import do módulo, use contador explícito em `vi.hoisted()` ou `vi.resetModules()` + `import()` dinâmico — `vi.fn()` em `vi.hoisted()` perde chamadas do import após limpeza de mocks (`2026-11-29`).
