TAREFA P6 (M2-BE-05) — testes e2e da API de Pagamentos e do webhook

Objetivo: escrever os testes ponta a ponta da API (Jest + supertest + PostgreSQL real) que provam os casos de teste de aceite do M2-BE-05. VOCE ESCREVE; O COORDENADOR RODA (o banco local e compartilhado e voce nao tem acesso a ele). Por isso capriche na leitura dos e2e existentes e do codigo: o teste precisa passar de primeira.

Casos (docs/requisitos/casos-de-teste.md, leia cada um inteiro): TC-PAG-02, TC-PAG-04, TC-PAG-05, TC-SIS-01, TC-SIS-02, TC-SIS-03, TC-SIS-04, TC-SIS-05. Mais um teste simples de listarPagamentosPedido e detalharPagamento (inclusive 404 para Pedido de outro Cliente).

Ja existe (leia antes de escrever):
- Padrao dos e2e com banco: apps/api/test/carrinho.e2e-spec.ts (montagem do app com Test.createTestingModule + configurarAplicacao, criacao de usuario/sessao, limpeza, DataSource para conferir o banco) e test/setup-e2e-env.ts. Os e2e rodam com --runInBand. Veja tambem como os testes de criacao de Pedido do M2-BE-04 montam um Pedido (se nao houver e2e de pedido, crie o Pedido pela API: carrinho -> POST /v1/pedidos/revisao -> POST /v1/pedidos com Idempotency-Key, ou por SQL direto como o teste vizinho fizer).
- Rotas: src/modules/pagamentos/criacao-pagamento.*, consulta-pagamentos.*, webhook-pagamentos.* ; webhook assinado com assinarWebhook de src/common/webhook/hmac-webhook.ts (use-o; nao reimplemente HMAC). Envie o corpo como string JSON exata (o HMAC e sobre os bytes) com Content-Type application/json.
- Gateway Simulado: tabela de cartoes em docs/guia-desenvolvimento.md 5.1 (4242... aprova; 4000000000000002 recusa; 4000000000000069 da timeout na 1a chamada da chave e aprova na repeticao -> 503 GATEWAY_PAGAMENTO_INDISPONIVEL e depois 201).
- Contrato packages/contrato/openapi.yaml para status e corpos.

Exigencias por caso (alem do texto do TC):
- TC-PAG-02: depois do pagamento aprovado, procure o numero completo do cartao e o CVV em TODAS as colunas de texto/jsonb de pagamentos, idempotency_keys, outbox_eventos e historico_pedido (ex.: consulta que converte a linha em texto: `SELECT count(*) FROM pagamentos p WHERE p::text LIKE '%4242424242424242%'`). Esperado: zero. Pedido PAGO.
- TC-PAG-04: exatamente 1 Pagamento APROVADO no Pedido apos 503 + repeticao com a mesma Idempotency-Key.
- TC-PAG-05: boleto com expiraEm = prazo do Pedido (3 dias corridos) e troca boleto<->PIX/cartao -> 409 FORMA_PAGAMENTO_NAO_PERMITIDA.
- TC-SIS-01: assinatura invalida -> 401; timestamp com mais de 300 s -> 400; conferir que nenhuma linha nova apareceu em webhook_eventos_processados, pagamentos (status inalterado), historico_pedido e outbox_eventos.
- TC-SIS-02: 5 envios iguais em paralelo (Promise.all) + 1 em sequencia -> todos 200; efeito unico: 1 transicao, 1 historico, 1 outbox, 1 linha em webhook_eventos_processados.
- TC-SIS-03: evento PAGAMENTO_RECUSADO depois de APROVADO nao regride (200, status continua APROVADO); valor divergente -> 200, evento gravado, Pagamento continua PENDENTE.
- TC-SIS-04: PIX pendente + PAGAMENTO_APROVADO -> Pagamento APROVADO, Pedido PAGO, historico com autor SISTEMA, outbox PEDIDO_STATUS_ALTERADO.
- TC-SIS-05: PIX/boleto + PAGAMENTO_RECUSADO ou PAGAMENTO_EXPIRADO dentro do prazo -> Pedido segue AGUARDANDO_PAGAMENTO, outbox para o Cliente.
- Cada teste cria os proprios dados (Cliente, Produto/Estoque se precisar, Pedido) com ids/e-mails unicos e nao depende da ordem dos outros; nada de apagar dados de outros testes.
- Ponha o ID do caso no nome do teste (ex.: it('TC-SIS-02 ...')).

Arquivos: so apps/api/test/ (ex.: test/pagamentos.e2e-spec.ts e test/webhook-pagamentos.e2e-spec.ts, e um helper em test/ se ajudar). NAO altere src/**. Se descobrir um bug em src lendo o codigo, NAO corrija: descreva no worker_done (arquivo, linha, cenario) para o coordenador abrir a correcao.

Verificacao do worker: typecheck e lint (o lint cobre test/) e os unitarios (test). NAO rode test:e2e.

Criterio de pronto: e2e escritos para todos os casos acima, typecheck/lint/test verdes, e no worker_done a lista de testes por caso e qualquer suposicao sobre dados de seed.

Teto de LOC: 0 de producao (so testes). Modelo: dificil.
