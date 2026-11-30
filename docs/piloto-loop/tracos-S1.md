# Traços do piloto — Semana S1 (Lote B, com loop)

Entrada do funil de curadoria quinzenal (`funil-curadoria.md`). Cada traço é um erro que o agente cometeu ou uma lacuna que encontrou, com a regra sugerida. Nada aqui é regra ainda: só vira regra depois da curadoria.

| # | Tarefa | O que aconteceu | Regra ou check sugerido | Camada candidata |
|---|---|---|---|---|
| 1 | MT-05 | Primeira versão passou do teto de LOC (312 > 240) sem aviso do `verify:tarefa`. | `cadencia1-check.mjs` reportar LOC total (tracked + untracked em `apps/web`) contra `max_loc`. | Script (camada 1) |
| 2 | MT-05 | Quase exportou uma constante num arquivo `'use server'`. | Em `actions.ts` com `'use server'`, exportar só funções `async` e tipos. | `.claude/rules/web-bff-e-estilo.md` |
| 3 | MT-01 | `vi.fn()` dentro de `vi.hoisted()` não registrou a chamada feita no import do módulo (`react.cache`). | Para wrappers aplicados no import, usar contador explícito em `vi.hoisted()` ou `vi.resetModules()` + `import()` dinâmico. | `.claude/rules/web-testes-vitest.md` |
| 4 | MT-01 | Bug real: `resultadoDeErro()` escondia `503 SERVICO_CEP_INDISPONIVEL` atrás do guard `status >= 500`; o teste só contava as 63 chaves. | Testes de dicionário contratual (`ERROS_API`) devem chamar a função pública com o status HTTP do contrato para cada chave, inclusive 5xx mapeados. | `.claude/rules/web-testes-vitest.md` |
| 5 | MT-12 | 358 linhas na 1ª volta, sem conferir o teto antes (mesmo padrão do traço 1). `loc_pr` = 429 porque a remoção obrigatória da `app/page.tsx` antiga (209 linhas) conta. | Conferir LOC antes da 1ª volta; definir no protocolo de métricas como contar remoções obrigatórias de código legado. | Script + `baseline-marco1.md` |
| 6 | Coordenador | `verify:main` falhou no typecheck por tipos velhos em `apps/web/.next/types` depois que uma rota foi removida (não era erro do código). | `verify-main.mjs` apagar `apps/web/.next/types` (ou rodar `next typegen`) antes do typecheck. | Script (camada 1) |
| 7 | MT-02 | Teste de renovação proativa falhou no mobile: o stub gera `iat` em segundos inteiros, então login e refresh no mesmo segundo dão o mesmo `accessToken`. | Em `web-e2e-playwright.md`: nos testes de renovação contra o stub, validar limpeza e restauração do cookie e a rotação do `refreshToken`, sem exigir `accessToken` diferente no mesmo segundo. | `.claude/rules/web-e2e-playwright.md` |
| 8 | MT-02 | A trava do stub (`adquirirTravaStub`/`liberarTravaStub`) custou ~30 linhas repetidas e estourou o teto no 1º rascunho. | Extrair um helper compartilhado em `apps/web/e2e/helpers/`. | Tarefa futura (código) |
| 9 | MT-16 | 13 erros de TypeScript por acesso indexado com `noUncheckedIndexedAccess` ligado. | Nota em `web-bff-e-estilo.md`: usar guard clause ou `.at()` com checagem ao indexar arrays e mapas. | `.claude/rules/web-bff-e-estilo.md` |
| 10 | MT-16 | `getByText` sem âncora casou duas vezes porque preço e parcela aparecem no resumo e na tabela. | Nota em `web-testes-vitest.md`: em componentes de preço/parcelas, usar regex ancorada ou `within()`. | `.claude/rules/web-testes-vitest.md` |
