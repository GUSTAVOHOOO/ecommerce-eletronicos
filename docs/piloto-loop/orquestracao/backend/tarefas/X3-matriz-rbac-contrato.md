TAREFA X3 (gate do Marco 3) — Matriz das 36 transicoes, RBAC das rotas internas e contrato das 18 operacoes

Branch base: feat/backend-marco3 (tudo do Marco 3 integrado). Use --base-branch dela.

Objetivo: os tres itens automatizados do gate do plano §8.6 que faltam. So testes; nao mude codigo de producao. Se achar defeito, descreva no worker_done (arquivo:linha, cenario e saida) em vez de corrigir.

Vinculos: TC-SEG-03 (docs/requisitos/casos-de-teste.md: passo 1 RBAC, passo 2 matriz), RNF-ADQ-04, RNF-SEG-02, RN-PED-08, RNF-MAN-02, TC-SEG-04. Plano §8.4 (18 operacoes) e §8.6.

Ja existe (leia antes):
- test/contrato-prism.e2e-spec.ts e o script `test:contrato`: API real atras do `prism proxy --errors`, falhando em qualquer `sl-violations`. Hoje cobre as 14 operacoes do Marco 2 e as do Marco 1 usadas no fluxo.
- src/modules/pedidos/transicao-pedido.ts (`transicaoPermitida`, `transicionarPedido`) e o gatilho `tg_pedidos_transicao` (migracao 1764374405000).
- Apoios: test/apoio-pedidos.ts, apoio-pagamentos.ts (criarUsuarioInternoAutenticado), apoio-logistica.ts e apoio-sse.ts; suites cancelamento/estorno/logistica como modelo.

Exigencias:
1. test/transicoes.e2e-spec.ts (TC-SEG-03 passo 2), contra o PostgreSQL real:
   a. Para cada um dos 36 pares (origem, destino) dos 6 Status e cada papel (CLIENTE, ADMINISTRADOR, OPERADOR_LOGISTICO, SISTEMA):
      - monte um Pedido ja no Status de origem por INSERT direto, preenchendo as colunas que os CHECK ck_pedidos_* exigem (o gatilho so atua em UPDATE);
      - chame `transicionarPedido` numa transacao real;
      - so as 11 triplas previstas sao aceitas; as outras dao 409 TRANSICAO_INVALIDA sem alterar o Pedido, o historico_pedido nem o outbox;
      - destino igual a origem segue a regra do helper (`mudou: false`, sem escrita).
   b. Para os 36 pares, um UPDATE direto de status: o gatilho aceita exatamente as 7 transicoes de Status e recusa as demais com o SQLSTATE do gatilho.
   c. Pelas rotas HTTP reais, por papel, as transicoes que tem rota (cancelamento Cliente/Admin, separacao, expedicao, entrega) em cada Status de origem: codigos e efeitos coerentes com a matriz.
2. test/rbac-rotas-internas.e2e-spec.ts (TC-SEG-03 passo 1):
   - enumere TODAS as operacoes com x-papeis administrador ou operador_logistico no packages/contrato/openapi.yaml, lendo o YAML no teste (o pacote `yaml` ou `js-yaml` ja estiver nas dependencias? Confira; nao instale nada; se nao houver parser, use a lista gerada em @loja/contrato ou um parser simples com justificativa);
   - para cada uma: sem token da 401, com token de Cliente da 403, com o token do papel trocado da 403;
   - operacoes ainda nao implementadas (Marco 4) aparecem como 404 de rota; liste-as em `pendentes` e trate-as em separado, sem falhar o teste por elas, para que o M4 as tire da lista.
3. Estenda test/contrato-prism.e2e-spec.ts as 18 operacoes do Marco 3 (§8.4), com pelo menos um sucesso e os erros de dominio principais de cada (409/403/404/400), sem nenhuma `sl-violations`.
   - Mantenha o padrao da suite: 401 antes de abrir stream, nomes unicos.
   - Se o Prism recusar algo antes de encaminhar (como no M2), anote em `foraDoPrism` com o motivo.

Arquivos: os dois specs novos, test/contrato-prism.e2e-spec.ts e extensoes nos apoios. Gate padrao dos e2e: copie a linha identica da test/pedidos.e2e-spec.ts:11; se o hook bloquear, ajuste o hook so nesta worktree (ja com skip-worktree, sem commitar).

Criterio de pronto: typecheck e lint verdes; no worker_done, a contagem de combinacoes testadas em 1a/1b/1c, a lista de operacoes de 2 (cobertas e pendentes) e as 18 operacoes de 3 (cobertas e foraDoPrism).

Teto: sem teto de producao. Modelo: dificil.
