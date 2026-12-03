TAREFA OC1 (Marco 4, M4-BE-03) — Ocorrencias: consulta e resolucao unica

Branch base: feat/backend-marco4. Use --base-branch dela.

Operacoes: adminListarOcorrencias, adminDetalharOcorrencia, adminResolverOcorrencia.

Vinculos: UC-ADM-09 (fluxo, 3a, 4a), RN-LOG-02..04, RN-CAN-02, RN-CAN-03, RN-PED-09; modelo de dados 3.7 (`ocorrencias`, ck_ocorrencias_resolucao) e 3.5 (`historico_pedido`, ck_historico_transicao). Leia as decisoes 3 e 5 do plano-m4.md e a decisao P1 (cancelamento com Ocorrencia aberta) registrada nele.

Ja existe: src/modules/pedidos/cancelamento-pedido.service.ts (`cancelar` privado, abre transacao propria), transicao-pedido.ts, devolucao-reservas.ts, ocorrencias-saida.ts, logistica/acoes-logisticas.service.ts (abertura de Ocorrencia, ordem de travas).

Comportamento:
1. Refatoracao sem mudar comportamento: extraia de CancelamentoPedidoService a funcao `cancelarPedidoNaTransacao(m, ...)` (trava, transicionarPedido, devolverReservas, Estorno SOLICITADO, outbox). Os cancelamentos do Cliente e do Administrador passam a chamar ela; os specs existentes do cancelamento continuam verdes sem mudar o que afirmam. O bloco `if (ator.papel === 'ADMINISTRADOR') registrarAuditoria(...)` que a AU1 pos no cancelamento vai JUNTO para a funcao extraida, senao o cancelamento via Ocorrencia perde a trilha.
2. Resolver, numa transacao: trave o PEDIDO primeiro e depois a Ocorrencia (mesma ordem da L2); UPDATE da Ocorrencia `WHERE id = $1 AND status = 'ABERTA'` por CTE. Nenhuma linha: 409 OCORRENCIA_JA_RESOLVIDA com o corpo ProblemaOcorrenciaJaResolvida (resolucao e resolvidaEm da decisao ja tomada).
   - SEPARACAO_LIBERADA: grava `resolvida_por_id`, `resolvida_em`, observacao, e insere em historico_pedido uma linha com o MESMO Status, autor_papel ADMINISTRADOR e a observacao (transicionarPedido nao escreve quando de == para; o ck_historico_transicao aceita esta linha).
   - PEDIDO_CANCELADO: resolve e chama cancelarPedidoNaTransacao com o motivo. Pedido que nao permite mais cancelamento: 409 do contrato.
3. Decisao P1 do dono (aceita em 02/12): o cancelamento pelo Administrador (adminCancelarPedido) com Ocorrencia aberta a resolve como PEDIDO_CANCELADO na mesma transacao; com o Pedido ja CANCELADO (cancelado pelo Cliente), resolver com PEDIDO_CANCELADO so fecha a Ocorrencia, sem cancelar de novo.
4. Lista com filtros do contrato (situacao, tipo, periodo) e detalhe com tipo, descricao, quem abriu e quando, e o Pedido.
5. Auditoria: ALTERACAO em `ocorrencias` (status/resolucao antes e depois); o cancelamento grava tambem a auditoria do Pedido como o adminCancelarPedido.

Testes unitarios com fakes: ordem das travas, liberar com observacao e linha no historico, cancelar via a funcao extraida, 409 com o corpo da decisao, regra P1, auditoria.

NAO rode test:e2e, migration:run nem seed.

Criterio de pronto: typecheck, lint e test verdes; no worker_done confirme que os specs antigos do cancelamento nao mudaram de asserção.

Teto de LOC: 280 linhas de producao. Modelo: dificil.
