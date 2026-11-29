# Cenários de prova e verificação

Teste o erro tanto quanto o sucesso, e relate o que foi realmente executado (`pnpm --filter web lint`, `pnpm --filter web typecheck`, `pnpm --filter web test` ou `pnpm --filter web run test:run`, `pnpm --filter web run loop:c1`, `pnpm --filter web build`, `pnpm --filter web run test:e2e`, navegador). Para invariantes de escopo, BFF, Vitest e Playwright do monorepo, siga `apps/web/AGENTS.md` e `.claude/rules/*.md`; para verificação guiada, use `/verify-web` (Cadência 1+2) e `/e2e-a11y-audit` (WCAG 2.2 AA + teclado).

| Cenário | Esperado no front |
|---|---|
| Sem cookie em rota privada | `/login` |
| API responde 401 | `/sessao-expirada`, depois `/login`, cookie apagado |
| 403 | `/acesso-negado` |
| 404 | `notFound()` |
| 409 ou 422 com `codigo` | erro no campo ou mensagem geral, em português |
| 429 | mensagem de aguardar, sem repetir sozinho |
| 5xx ou API fora do ar | `error.tsx` com "Tentar de novo" que funciona |
| Lista vazia, `?pagina=abc` | estado vazio com ação; padrões, sem quebrar |
| Variável de ambiente ausente | a aplicação não sobe |
| Celular (375 px), só teclado | usável; foco sempre visível |
