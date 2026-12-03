TAREFA E1 (M3-BE-02, parte 1) — Solicitacao e envio de Estorno

Branch base: feat/backend-marco3. Use --base-branch dela.

Objetivo: registrar a solicitacao de Estorno de forma idempotente e envia-la ao Gateway fora da transacao de negocio, com reenvio automatico a cada 1 min. A conclusao (webhook) e a E2.

Vinculos: UC-SIS-03 (com extensoes); RN-CAN-03, RN-PAG-07, RN-PAG-08; D-46, D-57, D-58; ADR-0003, ADR-0007, ADR-0008, ADR-0009; RNF-CON-05, RNF-CON-09. Leia docs/guia-desenvolvimento.md §5.2 (linha ESTORNO_FALHOU e ESTORNO_CONCLUIDO) e §5.3. Casos (e2e ficam para a X1): TC-PAG-06, TC-PAG-07.

Ja existe (leia antes):
- Migracao 1764374404000: tabela `estornos` (status SOLICITADO|CONCLUIDO|FALHOU, FK (pagamento_id, valor_centavos) -> pagamentos, UNIQUE pagamento_id, UNIQUE referencia_externa, ck_estornos_conclusao). O teto "estornado <= pago" (RNF-CON-09) ja e garantido pelo esquema: o Estorno e sempre integral e unico por Pagamento. Nao recalcule.
- src/modules/pagamentos/gateway-pagamento.ts (interface GatewayPagamento, ErroGatewayPagamento, token GATEWAY_PAGAMENTO) e gateway-simulado.ts (+ spec).
- src/common/webhook/hmac-webhook.ts e src/cli/simular-webhook.ts: como assinar e montar o corpo do webhook (cabecalhos X-Webhook-*).
- Padrao de job: src/modules/pagamentos/expiracao-prazo.job.ts (setInterval 60 s, JOBS_HABILITADOS, trava de reentrada, processarLote(), FOR UPDATE SKIP LOCKED, uma transacao por item).
- src/config/env.ts (zod) e test/setup-e2e-env.ts.

Comportamento exigido:
1. GatewayPagamento ganha `solicitarEstorno({ estornoId, referenciaPagamento, forma, valorCentavos })` que devolve `{ referenciaExterna }` de forma sincrona (aceite) ou lanca ErroGatewayPagamento. A conclusao nunca e sincrona (D-46).
2. Simulador:
   - devolve uma `referenciaExterna` nova a cada chamada (prefixo `est_sim_`);
   - agenda (~200 ms, setTimeout com unref) a emissao de um webhook ESTORNO_FALHOU quando `valorCentavos === 99907` e for a 1a tentativa daquele `estornoId` (conjunto em memoria), e ESTORNO_CONCLUIDO nos demais casos;
   - `eventoId` unico, `referenciaExterna` = a do Estorno, `valorCentavos` = o do Estorno;
   - a emissao passa por uma porta injetavel `EmissorWebhookSimulado` (token proprio). A implementacao padrao assina com hmac-webhook.ts e faz POST com fetch para `GATEWAY_SIMULADO_WEBHOOK_URL`, com padrao `http://127.0.0.1:${PORT}/v1/webhooks/pagamentos`. Falha de POST so gera log (o reenvio e do job).
3. Env (src/config/env.ts, apps/api/.env.example e test/setup-e2e-env.ts):
   - `GATEWAY_SIMULADO_WEBHOOK_URL` (opcional);
   - `GATEWAY_SIMULADO_EMITIR_WEBHOOKS` (true|false, padrao true; no setup do e2e, `??= 'false'`). Com false, o simulador aceita mas nao emite.
4. `EstornosService.solicitar(m, { pagamentoId, motivo, solicitadoPorId | null })`: dentro da transacao do chamador; `INSERT INTO estornos (pagamento_id, valor_centavos, motivo, solicitado_por_id) SELECT id, valor_centavos, ... FROM pagamentos WHERE id = $1 AND status = 'APROVADO' ON CONFLICT (pagamento_id) DO NOTHING`; devolve o Estorno (novo ou o ja existente) ou null se o Pagamento nao estiver APROVADO. Nao chama o Gateway.
5. `EnvioEstornosJob` (a cada 60 s, respeita JOBS_HABILITADOS, trava de reentrada):
   - `processarLote()` seleciona `status = 'FALHOU' OR (status = 'SOLICITADO' AND referencia_externa IS NULL)` com `FOR UPDATE SKIP LOCKED`, uma transacao por Estorno;
   - dentro dela chama `solicitarEstorno` (mesmo estorno.id, D-57) e grava `referencia_externa` nova e `status = 'SOLICITADO'`;
   - erro do Gateway deixa o Estorno como estava e segue para o proximo;
   - metodo publico `enviar(estornoId)` para o chamador disparar logo depois do commit (fire-and-forget, erro so gera log; o job cobre).
   - Sem limite de tentativas (D-57).
6. Logs sem dados pessoais: estornoId, pagamentoId e codigo.

Arquivos: gateway-pagamento.ts, gateway-simulado.ts (+ spec), novos src/modules/pagamentos/estornos.service.ts, envio-estornos.job.ts e emissor-webhook-simulado.ts (+ specs), pagamentos.module.ts, src/config/env.ts (+ spec se houver), apps/api/.env.example e test/setup-e2e-env.ts. Nao toque no webhook-pagamentos.service.ts (E2) nem em pedidos/ (C1).

Criterio de pronto: unitarios cobrindo sentinela (1a falha, 2a conclui, outro valor conclui), emissor desligado, solicitar idempotente e com Pagamento nao aprovado, job (selecao, FALHOU -> SOLICITADO com referencia nova, erro do Gateway preservando o estado, JOBS_HABILITADOS false); typecheck, lint e test verdes.

Teto de LOC: 280 linhas de producao. Modelo: dificil.
