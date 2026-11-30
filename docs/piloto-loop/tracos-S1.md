# Traços do piloto — Semana S1 (Lote B, com loop)

Entrada do funil de curadoria quinzenal (`funil-curadoria.md`). Cada traço é um erro que o agente cometeu ou uma lacuna que encontrou, com a regra sugerida. Nada aqui é regra ainda: só vira regra depois da curadoria.

| # | Tarefa | O que aconteceu | Regra ou check sugerido | Camada candidata |
|---|---|---|---|---|
| 1 | MT-05 | Primeira versão passou do teto de LOC (312 > 240) sem aviso do `verify:tarefa`. | `cadencia1-check.mjs` reportar LOC total (tracked + untracked em `apps/web`) contra `max_loc`. | Script (camada 1) |
| 2 | MT-05 | Quase exportou uma constante num arquivo `'use server'`. | Em `actions.ts` com `'use server'`, exportar só funções `async` e tipos. | `.claude/rules/web-bff-e-estilo.md` |
| 3 | MT-01 | `vi.fn()` dentro de `vi.hoisted()` não registrou a chamada feita no import do módulo (`react.cache`). | Para wrappers aplicados no import, usar contador explícito em `vi.hoisted()` ou `vi.resetModules()` + `import()` dinâmico. | `.claude/rules/web-testes-vitest.md` |
| 4 | MT-01 | Bug real: `resultadoDeErro()` escondia `503 SERVICO_CEP_INDISPONIVEL` atrás do guard `status >= 500`; o teste só contava as 63 chaves. | Testes de dicionário contratual (`ERROS_API`) devem chamar a função pública com o status HTTP do contrato para cada chave, inclusive 5xx mapeados. | `.claude/rules/web-testes-vitest.md` |
