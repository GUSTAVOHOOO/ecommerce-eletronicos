TAREFA M4-FIX-06 (Marco 4 do front) — Corrigir os defeitos da area do Operador Logistico achados no teste exploratorio. Modo: SEM loop. Modelo: gemini-4-neon-high.

FONTE: leia inteiro `docs/piloto-loop/testes-exploratorios/operador.md` desta worktree (secao "Defeitos", com passos, esperado, obtido, fonte e arquivo suspeito). Corrija os defeitos 1, 2, 3, 5, 6 e 7. O defeito 4 NAO entra: o card da fila nao mostra produtos nem destino porque o contrato `PedidoOperacaoResumoSaida` nao traz esses campos, e isso fica com o Caio.

1. [Alta] Sino de notificacoes ausente em `/operacao/*`: renderize `SinoNotificacoes` no cabecalho de `app/(logistica)/layout.tsx` do mesmo jeito que o `CabecalhoVitrine` faz (ilha lazy, contador renderizado no servidor, rotas do OPERADOR_LOGISTICO ja mapeadas no componente). Nao mexa no `CabecalhoVitrine.tsx`, que outro agente esta alterando.
2. [Alta] `components/operacao/FormExpedicao.tsx`: no 409 de pedido cancelado durante a separacao, o `revalidatePath` re-renderiza a pagina, `permitido` vira false e o componente retorna `null`, escondendo `errors.root`. A guarda deve manter o formulario (ou ao menos o alerta) visivel quando houver erro: siga o padrao de `BotaoIniciarSeparacao.tsx`, que checa `&& !erro`. O alerta `role="alert"` tem de dizer que o pedido foi cancelado e orientar a nao despachar e a devolver os produtos a prateleira (`UC-LOG-03` ext. 4a-4c).
   CUIDADO (traco M4-T5): o alerta tem de SOBREVIVER ao refresh. Se o estado do client se perder quando o `revalidatePath` re-renderiza, use o padrao da M4-FIX-02: a action devolve o erro, e a mensagem persistente vem do servidor por um parametro na URL (ex.: `?conflito=pedido-cancelado`) lido pela pagina.
3. [Media] `components/operacao/FormOcorrencia.tsx`: o mesmo problema no 409 de pedido cancelado (`UC-LOG-02` ext. 4a). Aplique a mesma solucao do item 2.
4. [Baixa] Defeito 5 (filtros `Entregue`, `Atrasado` e `Ocorrencia aberta`, e atalho no estado vazio): implemente so o que `DESIGN.md` §6.6 e `UC-LOG-*` pedem explicitamente E que `GET /operacao/pedidos` aceita no contrato (`packages/contrato/openapi.yaml`, so leitura). Se o contrato nao tiver o filtro, nao invente: registre no worker_done.
5. [Baixa] Defeito 6 (`?page=99` mostra a fila vazia): redirecione para a ultima pagina valida quando `page > total de paginas` e `total > 0`.
6. [Baixa/Stub] Defeito 7: no stub (`apps/web/e2e/mocks/stub-pagamentos.mjs`), ao aprovar um pagamento, grave a notificacao `PEDIDO_PAGO` do Operador por `registrarNotificacao` de `stub-m3-notificacoes.mjs`, que e o unico caminho para notificacao + SSE. Assim `GET /notificacoes` passa a listar essa notificacao.

TESTES:
- unitarios para as guardas dos itens 2 e 3 e para a pagina do item 5;
- 1 E2E novo (ou estendido) cobrindo: o sino em `/operacao/pedidos`, o 409 de expedicao de pedido cancelado com o alerta visivel DEPOIS do refresh, e uma notificacao `PEDIDO_PAGO` listada em `/operacao/notificacoes`;
- e PROIBIDO `MutationObserver` para "pegar" alerta (traco M4-T5).

VERIFICACAO (portas proprias, NUNCA 3000/3100/4010/4011):
- `pnpm --filter web lint`, `typecheck`, `test:run` e `build` verdes;
- `e2e/operacao-*.spec.ts`, `e2e/notificacoes*.spec.ts` e o spec novo nos projetos `desktop`, `mobile` e `firefox`, com N sorteado (`PLAYWRIGHT_PORT`, `PRISM_PORT`, `STUB_API_PORT`, `STUB_API_URL`).

Arquivos (lista fechada):
- `apps/web/app/(logistica)/**`;
- `apps/web/components/operacao/**`;
- `apps/web/components/notificacoes/**`, so se precisar expor algo para o layout;
- `apps/web/e2e/mocks/stub-pagamentos.mjs` e `apps/web/e2e/mocks/stub-m3-notificacoes.mjs`;
- testes em `apps/web/__tests__/**` e `apps/web/e2e/**`.

Teto: 250 LOC (sem contar os testes).

ENTREGA: UM commit (`fix(web): corrigir defeitos da area do operador do teste exploratorio`), sem push. No worker_done informe:
- o hash do commit e os arquivos alterados;
- o que foi feito em cada defeito, e o que ficou de fora e por que;
- os resultados por projeto;
- a secao "traco".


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
