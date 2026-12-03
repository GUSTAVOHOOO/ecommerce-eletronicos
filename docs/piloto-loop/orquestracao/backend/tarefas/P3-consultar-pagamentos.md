TAREFA P3 (M2-BE-05) — GET /v1/pedidos/{pedidoId}/pagamentos (listarPagamentosPedido) e GET /v1/pedidos/{pedidoId}/pagamentos/{pagamentoId} (detalharPagamento)

Objetivo: o Cliente consulta as tentativas de Pagamento do proprio Pedido (inclusive PIX/boleto em aberto e cartoes recusados), vendo do cartao so bandeira e 4 ultimos digitos.

Vinculos: UC-COM-02 (2a), UC-COM-04 (2a), UC-COM-05; RN-PAG-04, RN-PAG-09, RN-CON-08.

Ja existe (reaproveite, nao reescreva):
- apps/api/src/modules/pagamentos/pagamento-saida.ts: COLUNAS_PAGAMENTO, PagamentoLinha e mapearPagamentoSaida (feitos na P2). Use-os; nao crie outro mapeamento.
- Padrao de leitura do Cliente autenticado: src/modules/pedidos/consulta-pedidos.controller.ts / consulta-pedidos.service.ts (como obtem o clienteId, como responde 404 para Pedido alheio, como faz a transacao de leitura). Siga o mesmo padrao.
- Contrato: ListaPagamentosSaida, PagamentoSaida, PagamentoIdPath e as respostas 200/401/403/404 das duas operacoes.

Comportamento exigido:
1. Pedido inexistente, de outro Cliente ou id que nao e UUID -> 404 RECURSO_NAO_ENCONTRADO (sem revelar se o Pedido existe).
2. Lista: todas as tentativas do Pedido, na ordem que o contrato/UC indicar (se nada indicar, mais recente primeiro) e no formato ListaPagamentosSaida.
3. Detalhe: Pagamento que nao pertence ao Pedido informado -> 404.
4. Nenhum campo alem do contrato; cartao so com bandeira e 4 ultimos digitos.

Arquivos: crie em apps/api/src/modules/pagamentos/ (ex.: consulta-pagamentos.controller.ts, consulta-pagamentos.service.ts, consulta-pagamentos.spec.ts) e registre no pagamentos.module.ts. Nao altere criacao-pagamento.* nem arquivos de webhook. O PagamentosModule fica so em src/app.module.ts (nao no app-core.module.ts).

Criterio de pronto: unitarios cobrindo os itens 1–4; typecheck, lint e test verdes.

Teto de LOC: 150 linhas de producao. Modelo: simples.
