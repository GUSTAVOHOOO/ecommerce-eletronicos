TAREFA X2 (aceite do Marco 3) — e2e de logistica, Avaliacoes, Lista de Desejos e Notificacoes, e conserto do TC-SIS-08

Branch base: feat/backend-marco3 (tem L1, L2, A1, W1, N1). Use --base-branch dela.

Objetivo: e2e com PostgreSQL real (gated por AUTH_E2E_DATABASE=1) dos casos de API restantes do Marco 3, mais o conserto de um e2e que a L2 tornou invalido. So testes: nao mude codigo de producao. Se achar defeito, descreva no worker_done (arquivo:linha, cenario e saida) em vez de corrigir.

0. PRIMEIRO, conserte test/relay-sse.e2e-spec.ts (TC-SIS-08).
   - Problema: perto da linha 113, o teste insere um evento OCORRENCIA_ABERTA com `agregado_id = randomUUID()` e payload sem Ocorrencia real. Era o comportamento do Marco 2, em que esse tipo nao notificava.
   - Desde a L2, a regra notifica os Administradores com `ocorrencia_id`, a FK `fk_notificacoes_ocorrencia` recusa o INSERT e o evento nunca publica; o laco do teste espera todos os eventos e falha em 60 rodadas.
   - Correcao: crie uma Ocorrencia real (pedido do teste, aberta_por = um Operador), use o id dela como agregado e ponha `ocorrenciaId`/`numeroPedido` no payload, como a acao real faz (acoes-logisticas.service.ts).
   - Ajuste as asserts para esperar a Notificacao OCORRENCIA_ABERTA aos Administradores ativos, sem duplicar entre as duas instancias.

Casos (docs/requisitos/casos-de-teste.md e plano §8.5): TC-LOG-02, TC-LOG-03, TC-LOG-04, TC-LOG-05, TC-AVA-01, TC-AVA-02, TC-CAR-06 e TC-NOT-02. Ponha o ID no nome de cada it().

Ja existe (leia antes): test/apoio-pedidos.ts, apoio-pagamentos.ts, apoio-sse.ts, setup-e2e-env.ts e as suites vizinhas como modelo; producao em src/modules/logistica/, avaliacoes/, lista-desejos/, notificacoes/ e pedidos/transicao-pedido.ts.

Exigencias:
1. TC-LOG-02:
   - PAGO -> EM_SEPARACAO;
   - com Ocorrencia aberta da 409 PEDIDO_COM_OCORRENCIA_ABERTA;
   - dois Operadores ao mesmo tempo (Promise.all): um 200 e um 409.
2. TC-LOG-03:
   - registrar Ocorrencia nao muda o Status;
   - a segunda aberta da 409 OCORRENCIA_JA_ABERTA, inclusive com duas em paralelo: so uma grava;
   - a expedicao fica travada (409);
   - apos `RelayOutboxJob.processarLote()`, ha Notificacao OCORRENCIA_ABERTA para os Administradores com ocorrencia_id.
3. TC-LOG-04:
   - expedir com Transportadora da lista e Codigo de Rastreio;
   - transportadora fora da lista da 400;
   - a segunda expedicao da 409 e o rastreio fica imutavel;
   - corrida expedicao x cancelamento pelo Cliente: exatamente um vence.
4. TC-LOG-05:
   - ENVIADO -> ENTREGUE;
   - dois Operadores confirmando juntos: os dois 200 e um unico registro no historico;
   - outra origem da 409.
5. TC-AVA-01:
   - sem Pedido ENTREGUE com o Produto da 403 AVALIACAO_NAO_PERMITIDA;
   - nota fora de 1..5 e comentario com mais de 2.000 caracteres dao 400;
   - criar recalcula `nota_media` e o total do Produto na hora (confira na leitura publica);
   - duplicata da 409 AVALIACAO_JA_EXISTE, inclusive em paralelo.
6. TC-AVA-02: o autor edita e o recalculo acontece; outro Cliente recebe 404; nao surge segunda Avaliacao.
7. TC-CAR-06:
   - Lista de Desejos com teto de 100: o 101o da 409, inclusive em paralelo;
   - sem duplicata;
   - nao reserva Estoque;
   - Produto Desativado e esgotado aparecem sinalizados.
8. TC-NOT-02:
   - marcar individual, inclusive Notificacao cujo Pedido o Cliente nao acessa mais;
   - Notificacao de outro usuario da 404;
   - marcar todas zera `totalNaoLidas`;
   - isolamento entre Cliente A e B.

Use os usuarios de cada papel que o seed/apoio ja criam (Operador Logistico, Administrador, Clientes); se faltar, crie no apoio com nomes unicos. Para chegar a ENTREGUE, use as rotas reais (pagar com cartao 4242..., separar, expedir, entregar).

Arquivos: test/relay-sse.e2e-spec.ts (conserto) e novos test/logistica.e2e-spec.ts, test/avaliacoes.e2e-spec.ts e test/lista-desejos-notificacoes.e2e-spec.ts (nomes livres), e extensoes nos apoios. Nao rode e2e nem migracoes. Rode typecheck e lint.

Criterio de pronto: typecheck e lint verdes; no worker_done, a lista de it() com o ID do caso e o que foi alterado no TC-SIS-08.

Teto: sem teto de producao. Modelo: dificil.
