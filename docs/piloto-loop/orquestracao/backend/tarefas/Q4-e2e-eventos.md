TAREFA Q4 (M2-BE-06) — testes e2e do relay, do SSE e do job de expiracao

Branch base: feat/eventos-sse-marco2.

Objetivo: escrever os e2e da API (Jest + supertest + PostgreSQL real) que provam o M2-BE-06. VOCE ESCREVE; O COORDENADOR RODA (o banco local e compartilhado). Leia com cuidado os e2e existentes e o codigo: o teste precisa passar de primeira.

Casos (docs/requisitos/casos-de-teste.md, leia inteiros): TC-SIS-07, TC-SIS-08 e a parte de API do TC-PED-10 (evento de Pedido pago chega pelo stream em <= 2 s apos o webhook + relay).

Ja existe (leia antes):
- e2e de referencia: apps/api/test/pagamentos.e2e-spec.ts, webhook-pagamentos.e2e-spec.ts e o helper test/apoio-pagamentos.ts (app com listen(0,'127.0.0.1'), cliente+login, Pedido por SQL, webhook assinado). Reaproveite o helper; pode estender.
- Os e2e com banco so rodam com AUTH_E2E_DATABASE=1 (veja o padrao `executar = ... ? describe : describe.skip` nos arquivos existentes e siga igual).
- JOBS_HABILITADOS=false nos e2e (test/setup-e2e-env.ts): os jobs NAO rodam sozinhos; o teste obtem o job do app (app.get(RelayOutboxJob), app.get(ExpiracaoPrazoJob)) e chama processarLote().
- Codigo: src/modules/notificacoes/relay-outbox.job.ts, regras-notificacao.ts, barramento-eventos.ts, fluxo-notificacoes.controller.ts/.service.ts; src/modules/pagamentos/expiracao-prazo.job.ts.
- Licoes do fluxo: docs/piloto-loop/orquestracao/backend/README.md secao 8.

Exigencias:
- TC-SIS-07: crie 100 Pedidos vencidos (prazo_pagamento_em no passado) com itens que reservaram Estoque (movimentacao de reserva coerente, como a criacao faz) e alguns com Cupom. Suba DUAS instancias do app (dois createNestApplication sobre o mesmo banco) e chame processarLote() das duas ao mesmo tempo (Promise.all). Esperado: 100 CANCELADO, Pagamentos pendentes EXPIRADO, exatamente 1 movimentacao DEVOLUCAO por item, invariante produtos.estoque = SUM(movimentacoes_estoque) para os Produtos do teste, Cupom devolvido uma vez (usos_cupom.devolvido_em e cupons.usos), 100 historicos SISTEMA e 100 outbox PEDIDO_STATUS_ALTERADO, tudo em < 60 s. Inclua 1 Pedido vencido cujo PIX e aprovado por webhook ANTES do job: ele fica PAGO.
- TC-SIS-08: (a) relay com duas instancias em paralelo sobre >= 120 eventos: cada evento publicado uma vez, Notificacoes sem duplicata (uq_notificacoes_evento), lotes de ate 50; (b) evento que falha nao trava os seguintes e para no teto de tentativas (provoque a falha de forma controlada, sem quebrar outros testes; se nao houver jeito limpo, descreva no worker_done e pule apenas esse subitem); (c) Last-Event-ID: abra o stream, receba eventos, feche, gere mais eventos, reconecte com o ultimo id e receba so os que faltaram, em ordem; (d) a 6a conexao simultanea do mesmo Usuario recebe 429 LIMITE_CONEXOES_SSE; fechar uma libera vaga.
- TC-PED-10 (API): stream aberto pelo Cliente; webhook PAGAMENTO_APROVADO de um PIX; relay.processarLote(); o evento PEDIDO_STATUS_ALTERADO com statusNovo PAGO chega no stream em <= 2 s.
- Stream no teste: use http.get / fetch com leitura incremental do corpo e um parser minimo de SSE (id/event/data). ABORTE toda conexao SSE no fim de cada teste ANTES de app.close(), senao o teardown trava (achado da Q2).
- Cada teste cria os proprios dados com ids/e-mails unicos; nao apague dados de outros testes; ponha o ID do caso no nome do teste.

Arquivos: so apps/api/test/ (ex.: test/eventos-expiracao.e2e-spec.ts, test/relay-sse.e2e-spec.ts e extensoes de test/apoio-pagamentos.ts). NAO altere src/**. Bug em src encontrado lendo: descreva no worker_done (arquivo, linha, cenario), nao corrija.

Verificacao do worker: typecheck, lint e test (unitarios). NAO rode test:e2e.

Teto de LOC: 0 de producao. Modelo: dificil.
