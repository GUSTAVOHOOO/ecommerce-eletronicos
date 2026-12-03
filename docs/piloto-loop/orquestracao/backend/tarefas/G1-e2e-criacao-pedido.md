TAREFA G1 (aceite do Marco 2) — e2e da revisao e da criacao de Pedido (TC-PED-02 a TC-PED-08) e marcacao dos TC-CAR

Branch base: feat/aceite-backend-marco2.

Objetivo: os casos de aceite do M2-BE-03/04 nunca ganharam e2e commitado (o PR #25 cita testes "em PostgreSQL isolado" que nao estao no repositorio). Escreva os e2e contra o PostgreSQL real. VOCE ESCREVE; O COORDENADOR RODA.

Casos (docs/requisitos/casos-de-teste.md, leia cada um inteiro): TC-PED-02, TC-PED-03, TC-PED-04, TC-PED-05, TC-PED-06, TC-PED-07, TC-PED-08. Alem disso, nos testes JA existentes de test/carrinho.e2e-spec.ts, acrescente o ID do caso ao nome quando o teste cobrir TC-CAR-01, TC-CAR-02 ou TC-CAR-04 (so renomear; se algum desses casos nao estiver coberto, escreva o teste que falta).

Ja existe (leia antes):
- Rotas: src/modules/pedidos/revisao-pedido.* e criacao-pedido.* (POST /v1/pedidos/revisao e POST /v1/pedidos com Idempotency-Key), src/common/idempotencia/idempotencia.ts (situacoes 1 a 4 do ADR-0007), carrinho em src/modules/carrinho/.
- Padrao e helpers de e2e: test/carrinho.e2e-spec.ts (monta carrinho e revisao pela API), test/apoio-pagamentos.ts (app, cliente com login, Produto/Pedido por SQL). Reaproveite e estenda os helpers.
- AUTH_E2E_DATABASE=1 liga os e2e com banco (padrao `executar = ... ? describe : describe.skip`). JOBS_HABILITADOS=false nos e2e.
- Licoes: docs/piloto-loop/orquestracao/backend/README.md secao 8.

Exigencias por caso:
- TC-PED-02: Cliente sem e-mail verificado nao compra (status/codigo do contrato) e o 4o Pedido em AGUARDANDO_PAGAMENTO e recusado (LIMITE_PEDIDOS_PENDENTES) sem reservar Estoque (confira movimentacoes_estoque e produtos.estoque).
- TC-PED-03: criacao atomica (Pedido, itens, Historico, Reserva, Cupom, Carrinho vazio) e rollback integral sob falha injetada. Injete a falha sem mexer em src (ex.: Produto cuja reserva viola uma constraint, ou trigger temporario criado e removido pelo proprio teste num Produto unico do teste); depois confira que nada foi gravado.
- TC-PED-04: preco ou Estoque alterado entre revisao e confirmacao -> 409 VALORES_ALTERADOS / ESTOQUE_INSUFICIENTE sem reservar nada.
- TC-PED-05: 10 requisicoes simultaneas pela ultima unidade -> 1 criado e 9 x 409, repetido em 100 rodadas; e 50 pares simultaneos [P2,P3]/[P3,P2] sem deadlock (nenhum 500). Ao fim, invariante produtos.estoque = SUM(movimentacoes_estoque.quantidade) nos Produtos do teste. Use clientes distintos por requisicao (o limite de 3 pendentes e o de requisicoes por minuto nao podem mascarar o resultado: confira LIMITE_REQUISICOES_EXCEDIDO e ajuste os dados). Mantenha o tempo total razoavel (alvo < 2 min); se nao couber, explique no worker_done.
- TC-PED-06: concorrencia de Cupom LIMITADO1 e UNICO15 (leia o seed/guia para a semantica de cada um; crie cupons equivalentes no teste se o seed nao existir no banco de teste) com o indice uq_usos_cupom_um_por_cliente garantindo um uso, e devolucao apos cancelamento/expiracao (pode usar o ExpiracaoPrazoJob.processarLote() com um Pedido vencido do proprio teste).
- TC-PED-07 e TC-PED-08: sem Idempotency-Key -> 400; repeticao com mesma chave e corpo -> mesmo Pedido, sem duplicar; mesma chave com corpo diferente -> 422; chamada simultanea em andamento -> 409 IDEMPOTENCIA_EM_ANDAMENTO.
- ID do caso no nome de cada teste; dados unicos por teste; nao apagar dados de outros testes.

Arquivos: so apps/api/test/ (ex.: test/pedidos.e2e-spec.ts, test/pedidos-concorrencia.e2e-spec.ts, extensoes de helpers e renomeacoes em test/carrinho.e2e-spec.ts). NAO altere src/**; bug em src lendo o codigo: descreva no worker_done.

Verificacao do worker: typecheck, lint e test (unitarios). NAO rode test:e2e.

Teto de LOC: 0 de producao. Modelo: dificil.
