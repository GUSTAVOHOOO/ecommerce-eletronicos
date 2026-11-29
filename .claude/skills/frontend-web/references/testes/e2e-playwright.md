# Testes E2E com Playwright

### PROD-11: Testes E2E com Playwright sobre o build de produção e contrato/API real
**Fonte:** [DECISÃO] aprovada + [DOCS] `.../02-guides/testing/playwright.md` (rodar `build` e `start`, ou `webServer`)
**Regra:** Pasta `e2e/`, `playwright.config.ts` com `webServer` sobre o build de produção (`pnpm --filter web build` + `pnpm --filter web start`) acoplado a dois níveis de back-end: (1) localmente na Cadência 2, o stub determinístico *stateful* atrás de `prism proxy --errors` (`pnpm --filter web run e2e:stub`, iniciado automaticamente pelo `webServer` quando `API_BASE_URL` não aponta para outra origem) validando 100% do contrato OpenAPI 3.1; (2) no CI / Cadência 3, `apps/api` real com **PostgreSQL 18** descartável e semeado. Fluxos mínimos: login válido e inválido; rota privada sem sessão leva a `/login`; sem o papel leva a `/acesso-negado`; criar, editar e excluir um registro; erro de regra da API (409/422) aparece no campo ou na mensagem geral; lista vazia; paginação e filtro pela URL; axe (4 estados + `incomplete`) e teclado/reflow nas páginas principais (PROD-08, ver `/e2e-a11y-audit`). Seletores por papel e rótulo (`getByRole`, `getByLabel`). Login uma vez e reuso do estado (`storageState`) quando aplicável. Os fetches rodam no servidor do Next (BFF), então `page.route` do navegador **não** intercepta a API: provoque erros HTTP via `POST /__cenario` com `POST /__reset` em `beforeEach` no stub+Prism local (ver `apps/web/AGENTS.md` e `.claude/rules/web-e2e-playwright.md`) ou com dados semeados na API real com PostgreSQL 18.
**✅ Certo:**
```ts
test('sem sessão vai ao login', async ({ page }) => {
  await page.goto('/painel')
  await expect(page).toHaveURL(/\/login/) // [PROD-11]
})
```
**❌ Errado:** E2E contra `pnpm --filter web dev`; seletor por classe CSS; usar `page.route` para simular a API BFF ou mock fora do contrato OpenAPI; teste que depende da ordem de outro; alterar `apps/web/e2e/holdout/**` ou `apps/web/e2e/__screenshots__/**`.
**Como verificar:** `pnpm --filter web build && pnpm --filter web run test:e2e` passa do zero nos projetos `mobile` e `desktop` (ou `pnpm --filter web run test:e2e:docker` em Linux canônico; holdouts somente leitura via `pnpm --filter web run test:e2e:holdout`); relate quais fluxos rodaram.
