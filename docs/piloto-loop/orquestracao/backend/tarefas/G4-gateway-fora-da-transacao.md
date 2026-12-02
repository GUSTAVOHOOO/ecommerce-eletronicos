TAREFA G4 (correcao do M2, decidida pelo dono em 01/12) — Gateway fora da transacao em criarPagamento, e timestamp de webhook com 10 a 13 digitos

Branch base: feat/backend-marco3. Use --base-branch dela.

Objetivo:
- (a) `criarPagamento` deixa de chamar o Gateway com transacao aberta e linhas travadas;
- (b) o webhook aceita `X-Webhook-Timestamp` em segundos (10 digitos) ou milissegundos (13 digitos), como o contrato permite.

Vinculos: UC-COM-04 (pagamento, com extensoes); RN-PAG-01..07; ADR-0003, ADR-0007, ADR-0008; RNF-SEG-15, RNF-SEG-16; RNF-CON-04. Contrato (so leitura): `criarPagamento` (Idempotency-Key, 503 GATEWAY_PAGAMENTO_INDISPONIVEL, 409 PAGAMENTO_PENDENTE_EXISTENTE etc.) e `receberWebhookPagamento` (parametro X-Webhook-Timestamp com pattern ^[0-9]{10,13}$ e janela de 300 s). Casos ja cobertos por e2e que devem continuar verdes: TC-PAG-02/04/05, TC-SIS-01..05.

Ja existe (leia antes):
- src/modules/pagamentos/criacao-pagamento.service.ts (+ spec): hoje trava o Pedido, valida, chama `gateway.criarTentativa` dentro da transacao e grava o Pagamento. Para cartao aprovado, transiciona o Pedido para PAGO via transicionarPedido com carimbo pagoEm.
- src/common/idempotencia/idempotencia.ts (`executarIdempotente`, ADR-0007): como a chave e reservada e concluida e o que acontece em falha, inclusive no timeout simulado do cartao 4000000000000069, que aprova na repeticao.
- src/modules/pagamentos/envio-estornos.job.ts: exemplo de chamada ao Gateway fora da transacao de negocio.
- src/common/webhook/hmac-webhook.ts e webhook-pagamentos.controller.ts: onde o timestamp e validado.

Comportamento exigido:
(a) Gateway fora da transacao. Desenhe e explique no worker_done a ordem escolhida. A sugestao:
- T1 curta: trava o Pedido, valida (Status, prazo, Pagamento pendente existente, parcelamento) e grava o Pagamento em PENDENTE com a idempotencia reservada; commit.
- Chamada ao Gateway, sem transacao.
- T2: trava de novo e revalida. O Pedido pode ter sido cancelado ou expirado no meio; nesse caso nao aprove e siga o que RN-PAG-08 e a E2 ja fazem para aprovacao com Pedido encerrado.
- Ainda na T2: aplica o resultado (aprovado com transicao para PAGO e carimbo, recusado, PIX/boleto pendente com dados) e conclui a idempotencia.
- Falha/timeout do Gateway entre T1 e T2: o Pagamento nao pode ficar preso em PENDENTE bloqueando novas tentativas para sempre. Garanta que a repeticao com a mesma Idempotency-Key ou uma nova tentativa funcione. Para o cartao de timeout, a repeticao aprova (TC-PAG-04).
- Cartao (numero/CVV) continua so em memoria, sem nunca ir para banco ou log, inclusive entre T1 e T2.
- Respostas HTTP e codigos identicos ao contrato.
(b) Timestamp:
- 13 digitos e tratado como milissegundos, 10 como segundos; qualquer outro formato da 400, como hoje;
- a janela de 300 s vale nos dois casos;
- a assinatura continua sobre `<timestamp>.<rawBody>` com o timestamp exatamente como veio.

Arquivos: criacao-pagamento.service.ts (+ spec), idempotencia.ts so se for indispensavel (explique), hmac-webhook.ts e/ou webhook-pagamentos.controller.ts (+ specs). Nao toque em pedidos/ (a R2 roda em paralelo) nem no contrato.

Criterio de pronto:
- Unitarios cobrindo: nenhuma query entre o inicio e o fim da chamada ao Gateway (o fake do Gateway confere que nao ha transacao aberta); Pedido cancelado entre T1 e T2; timeout seguido de repeticao; recusa; PIX pendente; timestamp de 10 e de 13 digitos, fora da janela e com formato invalido.
- typecheck, lint e test verdes.

Teto de LOC: 200 linhas de producao (liquido). Modelo: dificil.
