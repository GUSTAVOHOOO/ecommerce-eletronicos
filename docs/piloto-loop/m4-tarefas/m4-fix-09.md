TAREFA M4-FIX-09 (Marco 4 do front) — Comando pronto para "dar baixa" (aprovar, recusar ou expirar) um pagamento no stub, para o dono usar na apresentacao. Modo: SEM loop. Modelo: gemini-4-hydrogen-high.

CONTEXTO: nao existe tela para aprovar pagamento, e isso e correto: quem confirma e o gateway simulado, por webhook (`POST /v1/webhooks/pagamentos`, contrato so leitura). Com o front rodando no stub (`pnpm --filter web run front:stub`), o "gateway" e o endpoint de controle `POST http://127.0.0.1:4011/__webhook` de `apps/web/e2e/mocks/stub-pagamentos.mjs`, que hoje exige `pedidoId`. Na apresentacao, o dono quer copiar o que estiver na tela e rodar UM comando.

1. Stub (`apps/web/e2e/mocks/stub-pagamentos.mjs`, funcao `processarWebhookTeste`): aceite, alem de `pedidoId`, `numeroPedido` (inteiro, ex.: 100001) OU so `pagamentoId` (uuid), e localize o pedido no estado em memoria. Mantenha o formato atual de resposta e de erro (400 sem nenhum identificador, 404 se nao achar). Nao mude nada do caminho `pedidoId` que ja funciona.
2. Script `apps/web/scripts/dar-baixa-pagamento.mjs` (Node puro, sem dependencias novas). Uso:
   `pnpm --filter web run pagamento:baixa -- <entrada> [--recusar [motivo] | --expirar]`
   - `<entrada>` pode ser qualquer um destes, copiado da tela:
     - link do pedido do cliente, do admin ou do operador (`http://127.0.0.1:3000/pedidos/<uuid>`, `/admin/pedidos/<uuid>`, `/operacao/pedidos/<uuid>`) → `pedidoId`;
     - o "PIX copia e cola" do checkout (o uuid do pagamento vem depois de `BR.GOV.BCB.PIX0136`) → `pagamentoId`;
     - numero do pedido (`100001` ou `#100001`) → `numeroPedido`;
     - um uuid solto → tente como `pedidoId` e, se o stub devolver 404, como `pagamentoId`.
   - Padrao: `PAGAMENTO_APROVADO`. `--recusar` → `PAGAMENTO_RECUSADO` (motivo opcional); `--expirar` → `PAGAMENTO_EXPIRADO`.
   - URL do stub: `STUB_CONTROL_URL` ou `STUB_API_URL` se definidas; senao `http://127.0.0.1:4011`.
   - Saida em portugues, curta e clara: numero do pedido, status do pagamento e do pedido (ex.: "Pedido #100001: pagamento APROVADO, pedido agora PAGO."); `duplicado: true` → "ja estava aprovado". Erros com mensagem amigavel e exit code 1 (entrada nao reconhecida, stub fora do ar, pedido nao encontrado). Sem argumento: mostrar o uso com exemplos.
   - Separe a interpretacao da entrada numa funcao exportada pura (para teste unitario) e so faca o `fetch` no fluxo principal.
3. `apps/web/package.json`: script `"pagamento:baixa": "node scripts/dar-baixa-pagamento.mjs"`. Nao mexa em dependencias nem no `pnpm-lock.yaml`.
4. `scripts/front-loop/subir-front-stub.mjs`: no banner que ja imprime "Login de teste do stub", acrescente 2 linhas com o comando de baixa e um exemplo.
5. Documentacao curta (ate ~25 linhas) em `docs/piloto-loop/roteiro-pagamento-apresentacao.md`: como comprar com PIX/boleto, como copiar o link ou o PIX copia e cola, o comando, o que acontece na tela (pedido vira Pago, sino do cliente e do operador), e os cartoes de teste (`4242424242424242` aprova, `4000000000000002` recusa). Diga que vale so para o stub; com o back real o equivalente e `pnpm --filter api dev:simular-webhook` (do Caio, nao mexa).

Arquivos (lista fechada): `apps/web/e2e/mocks/stub-pagamentos.mjs`, `apps/web/scripts/dar-baixa-pagamento.mjs` (novo), `apps/web/package.json` (so o script), `scripts/front-loop/subir-front-stub.mjs` (so o banner), `docs/piloto-loop/roteiro-pagamento-apresentacao.md` (novo) e testes em `apps/web/__tests__/**`. Se `scripts/front-loop/**` ou `apps/web/scripts/**` estiverem fora do `eslint`/`tsconfig`, nao mude configs: so garanta que o `lint` continua verde.

Teto: 200 LOC (sem contar testes e o .md).

TESTES:
- unitario da interpretacao da entrada (os 4 formatos, PIX copia e cola real do stub, entrada invalida);
- unitario do stub (`__tests__/stub-pagamentos.test.ts` ja existe): `__webhook` por `numeroPedido`, por `pagamentoId` e o 404;
- prova manual: suba o stub sozinho em porta propria (`$env:STUB_API_PORT = 5001 + 2*N; node apps/web/e2e/mocks/stub-api.mjs`), crie um pedido PIX pela API do stub (login de `cliente.a` como nos testes existentes) e rode o comando com o link, com o PIX copia e cola e com o numero; cole as saidas no worker_done.

VERIFICACAO (portas proprias, NUNCA 3000/3100/4010/4011, porque o front do dono esta no ar e e nele que o dono vai testar):
- `pnpm --filter web lint`, `typecheck`, `test:run` e `build` verdes. E2E nao e necessario.

ENTREGA: UM commit (`feat(web): comando para dar baixa em pagamento no stub`), sem push. No worker_done: hash, arquivos, shortstat, resultados e as saidas da prova manual.



REGRAS COMUNS (Marco 4 — tarefa SEM loop):
- Voce roda numa WORKTREE FILHA (branch propria) criada a partir de integracao/marco4. Trabalhe e escreva SO nela.
- Leia apps/web/AGENTS.md antes de codar (convencoes do front). Nao precisa usar os scripts do loop (verify:tarefa, loop:c1).
- Fontes da tarefa: docs/piloto-loop/plano-marco4.md (secao 1 e a descricao da SUA tarefa na secao 3: escopo, caminhos, criterio, teto de LOC); docs/plano-de-implementacao.md secao 9.2 (linha da sua entrega M4-FE-0X); DESIGN.md e o prototipo citado em docs/prototipos/ quando houver; docs/frontend.md por trechos (secao 8.4 para o Painel do Administrador); docs/frontend-cache.md; packages/contrato/openapi.yaml (so leitura) para as operacoes usadas. Ao implementar um caso de uso (UC-*), leia o fluxo principal E todas as extensoes.
- A API real do Marco 4 nao existe: o front roda contra o stub (apps/web/e2e/mocks/). Nos unitarios, simule fetch; so use o stub em E2E.
- Escopo: so apps/web/ (fora apps/web/e2e/holdout/** e apps/web/e2e/__screenshots__/**). NUNCA edite apps/api/**, packages/contrato/**, infra/**, .github/**, .claude/**, pnpm-lock.yaml, apps/web/app/(cliente)/enderecos/**, nem instale dependencias. apps/web/app/(cliente)/conta/** e components/CabecalhoVitrine.tsx so se a sua tarefa disser explicitamente (e apps/web/app/(cliente)/conta/** exige OK previo do dono).
- SO ESTE REPOSITORIO: nada de configuracao global (~/.claude, ~/.codex, ~/.gemini, agy, git config --global, npm/pnpm -g).
- Se node_modules faltar: `pnpm install --frozen-lockfile` na raiz da worktree.
- Respeite o teto de LOC da sua tarefa. Nao implemente nada de outras tarefas; se faltar algo de uma tarefa anterior, registre no worker_done.
- Se a tarefa pedir teste E2E, rode so o arquivo novo e SEMPRE em portas proprias, nunca nas fixas 3000/3100/4010/4011 (sao do `verify:main` dos orquestradores; usa-las derruba a verificacao de outra worktree). Antes do comando, sorteie um numero N entre 1 e 89 e defina, no mesmo shell: `$env:PLAYWRIGHT_PORT = 3200 + N; $env:PRISM_PORT = 5000 + 2*N; $env:STUB_API_PORT = 5001 + 2*N; $env:STUB_API_URL = "http://127.0.0.1:$env:STUB_API_PORT"` (os specs E2E chamam o stub por STUB_API_URL; sem ela o /__reset cai no stub de outra worktree). Depois: `pnpm --filter web exec playwright test <arquivo> --project=desktop` e diga o resultado e as portas usadas. Se alguma porta estiver ocupada, sorteie outro N; nunca mate processos alheios.
- No fim rode: `pnpm --filter web lint`, `pnpm --filter web typecheck`, `pnpm --filter web test:run`, `pnpm --filter web build` e cole pass/fail.
- LIMITES: no maximo ~40 minutos e 50% da sua janela de contexto. Se chegar perto, pare, commite o que estiver consistente e mande worker_done dizendo o que falta.
- No fim: UM commit (Conventional Commits em portugues, ex.: "feat(web): ..."), sem push. worker_done com: hash, arquivos alterados, saida de `git diff --shortstat HEAD~1 -- apps/web`, resultados dos comandos e desvios.
