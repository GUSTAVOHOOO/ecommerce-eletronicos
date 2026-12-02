TAREFA E2 (M3-BE-02, parte 2) — Conclusao do Estorno por webhook e Estorno automatico

Branch base: feat/backend-marco3 (ja tem a E1: EstornosService, EnvioEstornosJob, solicitarEstorno no Gateway e no simulador). Use --base-branch dela.

Objetivo: tratar ESTORNO_CONCLUIDO e ESTORNO_FALHOU no webhook, e pedir Estorno automatico quando um Pagamento for aprovado com o Pedido ja encerrado.

Vinculos: UC-SIS-01 e UC-SIS-03 (com extensoes); RN-PAG-06, RN-PAG-07, RN-PAG-08, RN-NOT-01; D-15, D-46, D-53, D-54, D-55, D-57, D-59; ADR-0008. Contrato (so leitura): operationId `receberWebhookPagamento` (descricao) e WebhookPagamentoEntrada (`referenciaExterna` dos eventos ESTORNO_* e a do Estorno). Casos (e2e ficam para a X1): TC-PAG-06, TC-PAG-07, TC-SIS-06, TC-NOT-03.

Ja existe (leia antes):
- src/modules/pagamentos/webhook-pagamentos.service.ts: `processar` ja desvia ESTORNO_* para `tratarEventoEstorno` (hoje so registra) e chama `tratarAprovacaoComPedidoEncerrado` (hoje so loga) quando o Pedido nao esta AGUARDANDO_PAGAMENTO. `registrarEvento` faz a deduplicacao (provedor, evento_id). `aprovar` ja usa transicionarPedido (T1).
- webhook-pagamentos.controller.ts: abre a transacao READ COMMITTED e chama `processar`.
- estornos.service.ts (`solicitar`, idempotente, dentro da transacao) e envio-estornos.job.ts (`enviar(estornoId)` depois do commit, nunca rejeita; o job reenvia FALHOU, SOLICITADO sem referencia e SOLICITADO parado ha mais de 2 min).
- Gatilho tg_pagamentos_transicao: APROVADO->ESTORNADO, EXPIRADO->APROVADO e CANCELADO->APROVADO sao permitidos.
- src/modules/notificacoes/regras-notificacao.ts: o caso ESTORNO_CONCLUIDO ja gera a Notificacao ao Cliente; confira o payload que ele espera (numeroPedido, agregado PEDIDO).

Comportamento exigido:
1. ESTORNO_CONCLUIDO / ESTORNO_FALHOU:
   - Trave o Estorno por `referencia_externa` com `FOR UPDATE`, junto com o Pagamento e o Pedido dele. A ordem das travas e a mesma do resto: Pedido, depois Pagamento, depois Estorno.
   - Registre o evento (deduplicacao).
   - Estorno nao encontrado: log `WEBHOOK_ESTORNO_NAO_ENCONTRADO` sem dados pessoais e 200. Pode ser a corrida com o commit do job; o reenvio do job cobre.
   - Valor divergente do Estorno: log de erro e 200, sem efeito (D-53).
2. CONCLUIDO:
   - Se o Estorno esta SOLICITADO ou FALHOU: Estorno -> CONCLUIDO com `concluido_em = now()`; Pagamento APROVADO -> ESTORNADO; outbox `ESTORNO_CONCLUIDO` (agregado PEDIDO, payload com o que a regra de notificacao usa, mais estornoId e valor).
   - Se ja esta CONCLUIDO: nada, idempotente.
   - O Status do Pedido nao muda.
3. FALHOU:
   - Se SOLICITADO: Estorno -> FALHOU. Sem Notificacao ao Cliente; o painel do Administrador e do M4.
   - Se CONCLUIDO: nada, porque um FALHOU atrasado nao desfaz a conclusao.
4. Aprovacao com Pedido encerrado (`tratarAprovacaoComPedidoEncerrado`; D-15, D-54, D-55; vale para Pedido CANCELADO, PAGO, EM_SEPARACAO, ENVIADO ou ENTREGUE):
   - Pagamento -> APROVADO, preenchendo as colunas de aprovacao como `aprovar` faz, sem mudar o Status do Pedido nem gravar historico de Pedido.
   - Em seguida `EstornosService.solicitar` com motivo fixo, por exemplo "Pagamento aprovado apos o encerramento do Pedido (RN-PAG-08)", e `solicitadoPorId` null.
5. Depois do commit, o controller chama `EnvioEstornosJob.enviar` para cada Estorno criado em 4. Para isso, `processar` devolve os ids junto com a saida, ou use outro mecanismo explicito; nao chame o Gateway dentro da transacao.
6. A resposta HTTP continua exatamente a do contrato.

Arquivos: webhook-pagamentos.service.ts, webhook-pagamentos.controller.ts e o spec do webhook. Nao toque no simulador, no job nem em pedidos/ (a C1 roda em paralelo).

Criterio de pronto:
- Unitarios cobrindo CONCLUIDO (SOLICITADO e FALHOU -> CONCLUIDO, ja concluido, nao encontrado, valor divergente), FALHOU (SOLICITADO -> FALHOU, atrasado apos CONCLUIDO), aprovacao tardia (Pedido CANCELADO) e duplicada (Pedido PAGO) gerando Estorno sem mudar o Pedido, e o disparo do envio so depois do commit.
- typecheck, lint e test verdes.

Teto de LOC: 200 linhas de producao. Modelo: dificil.
