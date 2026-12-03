TAREFA X1 (aceite do Marco 3) — e2e de cancelamento, Estorno e aprovacao tardia

Branch base: feat/backend-marco3 (tem C1, E1, E2, L2 e T1). Use --base-branch dela.

Objetivo: e2e com PostgreSQL real (gated por AUTH_E2E_DATABASE=1, como os vizinhos) dos casos da API de cancelamento e Estorno do Marco 3. So testes: nao mude codigo de producao. Se achar defeito, descreva no worker_done (arquivo:linha, cenario e saida) em vez de corrigir.

Casos (docs/requisitos/casos-de-teste.md e plano §8.5): TC-CAN-02, TC-CAN-03, TC-CAN-04, TC-CAN-05, TC-PAG-06, TC-PAG-07, TC-SIS-06, TC-NOT-03. Ponha o ID do caso no nome de cada it().

Ja existe (leia antes):
- test/apoio-pedidos.ts, test/apoio-pagamentos.ts (assinatura de webhook), test/apoio-sse.ts, test/setup-e2e-env.ts (JOBS_HABILITADOS=false e GATEWAY_SIMULADO_EMITIR_WEBHOOKS=false), e as suites pedidos*.e2e-spec.ts, pagamentos.e2e-spec.ts, webhook-pagamentos.e2e-spec.ts e relay-sse.e2e-spec.ts como modelo (nomes unicos por suite, limpeza, invariante de Estoque).
- Producao: cancelamento-pedido.* (C1), estornos.service.ts, envio-estornos.job.ts (`processarLote`, `enviar`), gateway-simulado.ts e emissor-webhook-simulado.ts (E1), webhook-pagamentos.* (E2), acoes-logisticas.* (L2), relay-outbox.job.ts (`processarLote`).

Exigencias:
1. TC-CAN-02:
   - 409 ao cancelar Pedido ENVIADO e ENTREGUE (pelo Cliente e pelo Admin);
   - corrida expedicao x cancelamento (Promise.all, varias rodadas): exatamente um vence;
   - nunca Estoque devolvido para Pedido que saiu ENVIADO; invariante `estoque = SUM(movimentacoes)` conferido.
2. TC-CAN-03: cancelar duas vezes (e concorrente) responde 200 e nao duplica Movimentacao DEVOLUCAO, devolucao de Cupom, historico nem Estorno.
3. TC-CAN-04: Admin sem motivo (e com motivo curto demais) da 400; com motivo, o motivo aparece no Historico e em `motivo_cancelamento`.
4. TC-CAN-05: Operador Logistico recebe 403 nas duas rotas de cancelamento em todos os Status.
5. TC-PAG-06:
   - cancelar Pedido PAGO por cartao cria um Estorno integral SOLICITADO;
   - repetir nao cria outro, e a soma estornada nunca passa do valor pago;
   - o webhook ESTORNO_CONCLUIDO assinado leva o Estorno a CONCLUIDO e o Pagamento a ESTORNADO;
   - reentrega do mesmo eventoId responde `duplicado: true`.
6. TC-PAG-07:
   - Pedido com total 99907 (Produto sentinela do seed ou fixture equivalente; veja guia-desenvolvimento §5.2 e o seed), Pago e cancelado.
   - Substitua o provider do EmissorWebhookSimulado por um que capture os eventos e os entregue via POST assinado (supertest) na propria app. Assim passam o HMAC, a deduplicacao e o processamento reais.
   - 1a tentativa: ESTORNO_FALHOU, Estorno FALHOU.
   - `EnvioEstornosJob.processarLote()`: reenvio com o mesmo estorno.id e referencia nova.
   - 2a tentativa: ESTORNO_CONCLUIDO, Estorno CONCLUIDO.
   - Duas instancias do job em paralelo nao enviam o mesmo Estorno duas vezes.
7. TC-SIS-06:
   - webhook PAGAMENTO_APROVADO para PIX de Pedido ja CANCELADO (por expiracao ou cancelamento): Pagamento APROVADO com `duplicado_para_estorno = true`, Pedido continua CANCELADO e Estorno automatico criado;
   - o mesmo para um segundo Pagamento aprovado num Pedido ja PAGO (cobre o indice parcial uq_pagamentos_aprovado, invisivel aos fakes).
8. TC-NOT-03: ESTORNO_CONCLUIDO gera, apos `RelayOutboxJob.processarLote()`, exatamente uma Notificacao ESTORNO_CONCLUIDO ao Cliente, e a reentrega do webhook nao duplica.

Arquivos: novos test/cancelamento.e2e-spec.ts e test/estorno.e2e-spec.ts (nomes livres, sufixo .e2e-spec.ts) e, se preciso, extensoes nos apoios. Nao rode e2e nem migracoes (e do coordenador). Rode typecheck e lint (o lint cobre test/). Use nomes unicos de categoria/produto/usuario por suite (licao da G1).

Criterio de pronto: typecheck e lint verdes; no worker_done, a lista de it() com o ID do caso e como cada exigencia acima foi coberta.

Teto: sem teto de producao (nao ha producao); mantenha as suites legiveis. Modelo: dificil.
