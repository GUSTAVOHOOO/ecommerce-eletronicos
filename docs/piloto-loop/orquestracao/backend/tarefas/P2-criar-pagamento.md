TAREFA P2 (M2-BE-05) — POST /v1/pedidos/{pedidoId}/pagamentos (operationId criarPagamento)

Objetivo: o Cliente cria uma tentativa de Pagamento (PIX, cartao de credito ate 12x ou boleto) para o proprio Pedido em AGUARDANDO_PAGAMENTO, de forma idempotente, usando o GatewayPagamento ja existente.

Vinculos: UC-COM-02, UC-COM-03, UC-COM-04 (com extensoes); RN-PAG-01 a RN-PAG-05, RN-PAG-09, RN-CON-08; D-08; ADR-0003, ADR-0007; RNF-SEG-15, RNF-FLX-03; TC-PAG-02, TC-PAG-03, TC-PAG-04, TC-PAG-05 (os e2e ficam para a P6; aqui, unitarios).

Ja existe (reaproveite, nao reescreva):
- apps/api/src/modules/pagamentos/gateway-pagamento.ts e gateway-simulado.ts (P1). Registre o GatewayPagamentoSimulado como provider por um token de injecao, para trocar de provedor sem mudar o servico (RNF-FLX-03).
- apps/api/src/common/idempotencia/idempotencia.ts (executarIdempotente, OperacaoIdempotente 'CRIAR_PAGAMENTO'). Veja como criacao-pedido.service.ts / criacao-pedido.controller.ts usam isso e siga o mesmo padrao (validacao do header, eco de Idempotency-Key, 409 IDEMPOTENCIA_EM_ANDAMENTO, 422 corpo diferente).
- Tabelas pagamentos, outbox_eventos e historico_pedido (migracoes 1764374403000 e 1764374404000). Leia as colunas, os indices unicos uq_pagamentos_aprovado / uq_pagamentos_pendente e o gatilho tg_pagamentos_transicao antes de escrever SQL.
- Contrato: CriarPagamentoEntrada, PagamentoSaida e as respostas 400/401/403/404/409/422 de criarPagamento em packages/contrato/openapi.yaml.

Comportamento exigido:
1. Pedido de outro Cliente ou inexistente -> 404. Pedido fora de AGUARDANDO_PAGAMENTO -> 409 TRANSICAO_INVALIDA. Prazo de Pagamento vencido -> 409 PRAZO_PAGAMENTO_EXPIRADO.
2. Forma: o Pedido foi criado com uma forma_pagamento. Troca de/para BOLETO -> 409 FORMA_PAGAMENTO_NAO_PERMITIDA (RN-PAG-04). Troca entre PIX e cartao segue RN-PAG-0X/UC-COM-03 extensoes (leia e aplique).
3. PIX com Pagamento PENDENTE valido do mesmo Pedido: reutiliza o pendente (RN/UC-COM-02 2a) em vez de criar outro. Outro pendente que impede nova tentativa -> 409 PAGAMENTO_PENDENTE_EXISTENTE conforme o contrato.
4. Cartao APROVADO: na MESMA transacao grava Pagamento APROVADO, move Pedido para PAGO, grava historico_pedido (ator SISTEMA) e outbox_eventos (PEDIDO_STATUS_ALTERADO), como no guia-desenvolvimento 5.2.
5. Cartao RECUSADO: grava Pagamento RECUSADO com motivoRecusa, Pedido continua AGUARDANDO_PAGAMENTO sem renovar o prazo (D-08) e grava outbox PAGAMENTO_RECUSADO. Resposta 201 com status RECUSADO (confira no contrato).
6. GATEWAY_TIMEOUT do gateway: nao grava Pagamento nem resposta idempotente concluida, para que a repeticao com a MESMA Idempotency-Key reprocesse e aprove sem duplicar (TC-PAG-04). Escolha o status HTTP de erro olhando o contrato; se o contrato nao tiver um adequado, pergunte com `ask`.
7. Persistir so bandeira e 4 ultimos digitos. Numero completo e CVV nunca vao para banco, log, erro, idempotency_keys (corpo/hash) nem resposta. Confirme como executarIdempotente guarda o corpo: se ele persistir o corpo da requisicao, o cartao NAO pode ir junto — ajuste o que for passado a ele e cubra com teste.

Arquivos: crie em apps/api/src/modules/pagamentos/ (ex.: criacao-pagamento.service.ts, criacao-pagamento.controller.ts, mapeamento de saida pagamento-saida.ts reutilizavel pela P3, criacao-pagamento.spec.ts) e registre no pagamentos.module.ts. Nao implemente os GET (P3) nem o webhook (P4).

Criterio de pronto: unitarios cobrindo os itens 1–7 (inclusive um teste que prova que numero completo e CVV nao aparecem em nada que e persistido); typecheck, lint e test verdes.

Teto de LOC: 300 linhas de producao. Modelo: dificil.
