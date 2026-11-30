TAREFA M2-23-STUB-FIX (Marco 2 do front) — Contorno temporario P-43 no proxy frontal de stub-api.mjs para respostas 409 de POST /pedidos e POST /pedidos/revisao (bug oneOf em openapi.yaml). Modo: SEM loop.
Vinculos: TC-PED-11, RN-PED-04, RN-PED-06, ADR-0007.
Contexto (ver pendencia P-43 em docs/pendencias.md):
`packages/contrato/openapi.yaml` (linhas 1395-1398 e 1537-1541, que sao do Caio e NAO podem ser editadas) declara respostas `409` de `POST /pedidos/revisao` e `POST /pedidos` com `oneOf` misturando schemas especializados (`ProblemaEstoqueInsuficiente`, `ProblemaValoresAlterados`, `ProblemaLimitePedidosPendentes`) com `Problema` base sem `codigo` exclusivo. Por isso, o `prism proxy --errors` rejeita qualquer `409` especializado valido do stub com HTTP `500` (`Response body must match exactly one schema in oneOf`), bloqueando `TC-PED-11`.
Resumo:
1. Em `apps/web/e2e/mocks/stub-api.mjs` (mesmo processo onde rodam o stub `instancia` e o proxy frontal `proxyFrontal`):
   - Quando o stub devolver resposta `409` em `POST /pedidos` ou `POST /pedidos/revisao` (ou `tratarRotaPedidos`), armazene temporariamente `{ status: 409, headers, corpoSerializado }` num pequeno `Map` em memoria indexado por `correlationId` (com limpeza por TTL curto, ex. 30 s, e remocao ao ler).
   - No `proxyFrontal` (quando `comPrism` esta ativo), para `POST /pedidos`, `POST /v1/pedidos`, `POST /pedidos/revisao` e `POST /v1/pedidos/revisao`: encaminhe normalmente ao Prism (`--errors`) para manter 100% da validacao de entrada e das respostas 200/201/400/401/403/404/422. Se o Prism devolver `status === 500`, leia o corpo de erro do Prism; se contiver `must match exactly one schema in oneOf` (violacao P-43) E existir o `409` correspondente no `Map` para o `x-correlation-id` da requisicao/resposta, devolva o `409` original armazenado (SEM reexecutar o `POST` no stub!) com comentario `// TODO(P-43): remover quando openapi.yaml trocar oneOf por anyOf em 409`. Se nao for essa violacao exata, devolva o `500` do Prism intacto!
2. Em `apps/web/__tests__/stub-pedidos.test.ts` (ou teste pequeno dedicado), garanta cobertura para que `stub-pedidos` continue intacto e valide o contorno em portas proprias (`stub-api.mjs --prism` devolvendo `409 ESTOQUE_INSUFICIENTE` em `POST /pedidos` e mantendo `404 NO_PATH_MATCHED_ERROR` do Prism em rota invalida).
3. NUNCA edite `packages/contrato/openapi.yaml`.
Arquivos: apps/web/e2e/mocks/stub-api.mjs, apps/web/__tests__/stub-pedidos.test.ts (se precisar). Teto: 80 LOC.
Criterio: `pnpm --filter web lint`, `pnpm --filter web typecheck`, `pnpm --filter web test:run`, `pnpm --filter web build` verdes e sonda em portas proprias confirmando `409 ESTOQUE_INSUFICIENTE` via `stub-api.mjs --prism`.


REGRAS COMUNS (Marco 2 — tarefa SEM loop):
- Voce roda numa WORKTREE FILHA (branch propria) criada a partir de integracao/marco2. Trabalhe e escreva SO nela.
- Leia apps/web/AGENTS.md antes de codar (convencoes do front). Nao precisa usar os scripts do loop (verify:tarefa, loop:c1).
- Escopo: so apps/web/ (fora apps/web/e2e/holdout/** e apps/web/e2e/__screenshots__/**). NUNCA edite apps/api/**, packages/contrato/**, infra/**, .github/**, .claude/**, pnpm-lock.yaml, apps/web/app/(cliente)/conta/**, apps/web/app/(cliente)/enderecos/**, nem instale dependencias. components/CabecalhoVitrine.tsx so se a sua tarefa disser.
- SO ESTE REPOSITORIO: nada de configuracao global (~/.claude, ~/.codex, ~/.gemini, agy, git config --global, npm/pnpm -g).
- Se node_modules faltar: `pnpm install --frozen-lockfile` na raiz da worktree.
- Respeite o teto de LOC da sua tarefa. Nao implemente nada de outras tarefas; se faltar algo de uma tarefa anterior, registre no worker_done.
- No fim rode: `pnpm --filter web lint`, `pnpm --filter web typecheck`, `pnpm --filter web test:run`, `pnpm --filter web build` e cole pass/fail.
- LIMITES: no maximo ~40 minutos e 50% da sua janela de contexto. Se chegar perto, pare, commite o que estiver consistente e mande worker_done dizendo o que falta.
- No fim: UM commit (Conventional Commits em portugues, ex.: "fix(web): ..."), sem push. worker_done com: hash, arquivos alterados, saida de `git diff --shortstat HEAD~1 -- apps/web`, resultados dos comandos e desvios.
