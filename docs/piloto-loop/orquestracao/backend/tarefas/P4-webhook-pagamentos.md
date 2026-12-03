TAREFA P4 (M2-BE-05) — POST /v1/webhooks/pagamentos (operationId receberWebhookPagamento), eventos PAGAMENTO_*

Objetivo: receber eventos assinados do Gateway Simulado e aplicar ao Pagamento/Pedido de forma segura e idempotente.

Vinculos: UC-SIS-01 (com extensoes); RN-PAG-06, RN-PAG-07; D-53; ADR-0003, ADR-0008; RNF-SEG-16, RNF-CON-07; TC-SIS-01, TC-SIS-02, TC-SIS-03, TC-SIS-04, TC-SIS-05 (os e2e ficam para a P6; aqui, unitarios).

Ja existe (reaproveite, nao reescreva):
- apps/api/src/common/webhook/hmac-webhook.ts (validarWebhook, JANELA_TOLERANCIA_WEBHOOK_SEGUNDOS) e apps/api/src/cli/simular-webhook.ts (formato exato que o gateway envia).
- rawBody: true ja esta em apps/api/src/main.ts. Valide a assinatura SOBRE OS BYTES BRUTOS (req.rawBody), nunca sobre JSON re-serializado. Confira tambem configurarAplicacao em app.setup.ts, que os e2e usam, e garanta que rawBody funciona por la.
- Tabelas webhook_eventos_processados (deduplicacao por (provedor, evento_id), imutavel), pagamentos (gatilho tg_pagamentos_transicao), historico_pedido e outbox_eventos (migracoes 1764374403000 e 1764374404000).
- Rota publica: veja como outras rotas sem autenticacao sao marcadas no guard de acesso (common/auth) e siga o padrao.
- Contrato: WebhookPagamentoEntrada, TipoEventoWebhook e as respostas de receberWebhookPagamento.

Comportamento exigido:
1. Assinatura invalida -> 401; timestamp fora de +/-300 s -> 400; corpo invalido -> 400. Nada e escrito no banco nesses casos (TC-SIS-01). Comparacao em tempo constante.
2. Deduplicacao: insert em webhook_eventos_processados na MESMA transacao do efeito; evento repetido (em paralelo ou em sequencia) responde 200 com efeito unico (TC-SIS-02). Use o indice unico, nao um SELECT antes.
3. PAGAMENTO_APROVADO para Pagamento PENDENTE de Pedido AGUARDANDO_PAGAMENTO: Pagamento APROVADO, Pedido PAGO, historico_pedido (ator SISTEMA) e outbox PEDIDO_STATUS_ALTERADO na mesma transacao (TC-SIS-04).
4. PAGAMENTO_RECUSADO / PAGAMENTO_EXPIRADO dentro do prazo: Pagamento RECUSADO/EXPIRADO, Pedido segue AGUARDANDO_PAGAMENTO, outbox para notificar o Cliente (TC-SIS-05).
5. Nao regressao (RN-PAG-07): evento que levaria APROVADO/ESTORNADO para tras e ignorado com 200, sem efeito (TC-SIS-03).
6. Valor divergente (D-53): grava o evento processado, responde 200, NAO aprova e registra erro no log com correlationId (TC-SIS-03).
7. Fora do escopo desta fatia (fica para a P5): Pedido ja CANCELADO ou ja PAGO recebendo aprovacao (RN-PAG-08, Estorno automatico) e eventos ESTORNO_*. Nesses casos, grave o evento processado, responda 200, registre log de aviso e deixe um ponto de extensao claro (um metodo/ramo nomeado) para a P5 preencher.

Arquivos: crie em apps/api/src/modules/pagamentos/ (ex.: webhook-pagamentos.controller.ts, webhook-pagamentos.service.ts, webhook-pagamentos.spec.ts) e registre no pagamentos.module.ts. Nao toque nos arquivos da P2 (criacao-pagamento.*).

Criterio de pronto: unitarios cobrindo os itens 1–7; typecheck, lint e test verdes.

Teto de LOC: 250 linhas de producao. Modelo: dificil.
