# Marco 3 no back-end (fatias)

Branch única: **`feat/backend-marco3`**, a partir da `main` (01/12/2026). Todo worker usa `--base-branch feat/backend-marco3`; as fatias entram por cherry-pick. No fim, um PR só para a `main`. Referência: `docs/plano-de-implementacao.md` §8.3 (backlog), §8.4 (18 operações), §8.5 (casos) e §8.6 (gate).

## Decisões de desenho (valem para todas as fatias)

1. **Transição de Status num lugar só.**
   - A T1 cria `transicionarPedido` em `src/modules/pedidos/transicao-pedido.ts`. Ela trava o Pedido com `FOR UPDATE`, confere a matriz da RN-PED-08 por papel, grava os carimbos (`pago_em`, `cancelado_em`, `enviado_em`, `entregue_em`), escreve o `historico_pedido` e grava o outbox `PEDIDO_STATUS_ALTERADO`.
   - Cancelamento, logística e a matriz das 36 transições usam esse helper.
   - A S1 põe no banco o gatilho `tg_pedidos_transicao` como defesa em profundidade, no mesmo padrão de `tg_pagamentos_transicao`.
2. **Devolução de reservas num lugar só.** A T1 extrai do job de expiração a devolução de Estoque (`DEVOLUCAO`) e do Cupom (`devolvido_em`). O job e o cancelamento passam a chamar a mesma função.
3. **Estorno.**
   - O teto do valor é estrutural: há FK em `(pagamento_id, valor_centavos)` e UNIQUE em `pagamento_id`. O estorno é sempre integral, e `soma ≤ pago` vale pelo esquema (RNF-CON-09).
   - A solicitação grava `estornos` em `SOLICITADO` na transação do cancelamento, com `ON CONFLICT (pagamento_id) DO NOTHING`, o que a torna idempotente. **O Gateway não é chamado dentro da transação.**
   - O envio ao Gateway (`solicitarEstorno`) acontece depois do commit e por um job que roda a cada 1 min com `FOR UPDATE SKIP LOCKED` (D-57). O job pega `FALHOU` e `SOLICITADO` sem `referencia_externa`.
   - A conclusão chega sempre por webhook (D-46): `ESTORNO_CONCLUIDO` ou `ESTORNO_FALHOU`.
   - No simulador, o valor `99907` falha na 1ª tentativa de cada `estorno.id` e conclui na 2ª. O simulador guarda isso num conjunto em memória.
4. **Eventos.**
   - Toda transição grava `PEDIDO_STATUS_ALTERADO`. A regra existente já notifica o Cliente e, em `PAGO`, os Operadores (`NOVO_PEDIDO_PAGO`).
   - O Estorno concluído grava `ESTORNO_CONCLUIDO`.
   - A Ocorrência grava `OCORRENCIA_ABERTA`, cuja regra para Administradores entra na L2. A S1 libera o CHECK `ck_notificacoes_ocorrencia_pendente`.
5. **Dias úteis** (RN-LOG-06): função pura em `src/common/tempo/dias-uteis.ts`, no fuso `America/Sao_Paulo`, de segunda a sexta. A Administração (M4) vai reusar.
6. **Fora do Marco 3:** resolução de Ocorrência pelo Administrador (RN-LOG-04) e moderação de Avaliações ficam para o M4. O cancelamento administrativo com Ocorrência aberta só cancela; quem resolve a Ocorrência é o M4.

## Fatias

| # | Fatia | Entrega | Modelo | Depende de | Estado |
|---|---|---|---|---|---|
| S1 | Migração `PosVendaELogistica`: `itens_lista_desejos`, `ocorrencias`, FK de `notificacoes.ocorrencia_id` sem o CHECK temporário, gatilho `tg_pedidos_transicao` | base | Opus | — | |
| T1 | `transicionarPedido` (matriz RN-PED-08 por papel) e devolução de reservas compartilhada com o job de expiração | base | Opus | — | |
| N1 | Notificações REST: listar, marcar lida, marcar todas | M3-BE-05 | Sonnet | — | |
| E1 | Estorno, parte 1: `solicitarEstorno` no Gateway e no simulador (sentinela `99907`), `EstornosService.solicitar`, job de envio e reintento | M3-BE-02 | Opus | — | |
| E2 | Estorno, parte 2: webhook `ESTORNO_CONCLUIDO`/`ESTORNO_FALHOU` e Estorno automático na aprovação tardia ou duplicada (D-54, D-55) | M3-BE-02 | Opus | E1 | |
| C1 | Cancelamento pelo Cliente e pelo Administrador | M3-BE-01 | Opus | T1, E1 | |
| P1 | `GET /v1/pedidos` (Meus Pedidos) | M3-BE-01 | Sonnet | — | |
| W1 | Lista de Desejos | M3-BE-03 | Sonnet | S1 | |
| A1 | Avaliações do Cliente e recálculo de `nota_media` | M3-BE-04 | Sonnet | — | |
| L1 | Logística, leitura: fila FIFO com `atrasado`, detalhe e `dias-uteis` | M3-BE-06 | Sonnet | S1 | |
| L2 | Logística, ações: separação, Ocorrência, expedição, entrega e regra `OCORRENCIA_ABERTA` | M3-BE-06 | Opus | S1, T1, L1 | |
| X1 | e2e: `TC-CAN-02..05`, `TC-PAG-06/07`, `TC-SIS-06`, `TC-NOT-03` | aceite | Opus | C1, E2 | |
| X2 | e2e: `TC-LOG-02..05`, `TC-AVA-01/02`, `TC-CAR-06`, `TC-NOT-02` | aceite | Opus | L2, A1, W1, N1 | |
| X3 | e2e: matriz das 36 transições (`TC-SEG-03`, passo 2) e a suíte de contrato estendida às 18 operações | aceite | Opus | tudo | |

**Levas** (até 2 workers em paralelo):

1. S1 + T1
2. N1 + E1
3. E2 + C1
4. P1 + W1
5. A1 + L1
6. L2
7. X1 + X2
8. X3

**Regras:**
- A S1 é verificada sozinha (`migration:run` e `migration:revert` no banco local) antes da leva 2.
- As fatias de leitura (P1, A1, N1) podem adiantar se sobrar um slot livre.

## Registro

- 01/12: leva 1 disparada: S1 (`be-s1`, `ctx_836f841d27e6`) e T1 (`be-t1`, `ctx_4ab310108192`), as duas no Opus.
  - S1: `ix_ocorrencias_abertas` fica como índice comum, seguindo o modelo à risca. O limite de 1 Ocorrência aberta é da aplicação: a L2 trava o Pedido com `FOR UPDATE` (modelo de dados §5).
  - T1: a matriz tem 11 triplas `(de, para, papel)`, as mesmas do `ck_historico_transicao`. A `criacao-pagamento.service.ts` também passa a usar `transicionarPedido`, com carimbo opcional `pagoEm` para manter o `aprovadoEm` do Gateway.
- Specs da leva 2 prontas: N1 e E1.
- 01/12: S1 (`87ed5d7`) e T1 (`fe982cf`) integradas.
  - Verificação completa: lint, typecheck, build, `test:rate-limit` e migrações ok; 69 e2e. O `app.setup.spec` estourou o tempo sob carga e passou isolado.
  - A migração foi revertida e reaplicada sem erro.
- 01/12: N1 integrada (`b164177`). P1 disparada no Sonnet (`be-p1`, `ctx_44d5a669dee5`).
- E1 entregue (`643e877`) e devolvida para um ajuste.
  - Problema: a corrida entre o webhook do simulador (~200 ms) e o commit do job podia deixar o Estorno `SOLICITADO` com uma referência que nunca concluiria.
  - Ajuste: o job também reenvia `SOLICITADO` parado há mais de 2 min (D-57). A E2 responde 200 e só registra log quando não acha a referência.
- Pendência do coordenador: incluir `GATEWAY_SIMULADO_EMITIR_WEBHOOKS=true` e `# GATEWAY_SIMULADO_WEBHOOK_URL=...` no `apps/api/.env.example`. O deny `Read(./.env*)` bloqueia agentes, então quem inclui é o dono.
- Specs da leva 3 prontas: E2 e C1.
- E1 integrada (`101cf69` e `1417150`). P1 integrada (`c748eb6`): `totalItens` é a soma das quantidades.
  - O worker da P1 bateu no limite de uso e foi fechado. O commit já estava pronto, então só limpei a worktree à mão.
- E2 (`ctx_832568343bff`) parou no limite de uso sem mudanças e foi retomada. C1 disparada no Opus (`be-c1`, `ctx_e15ecb3c97ff`).
- Specs das levas 4 e 5 prontas: W1, A1 e L1.
- 01/12: C1 integrada (`1d4b98c`).
  - O Administrador cancela com motivo de 5 a 500 caracteres.
  - A saída de admin traz o Cliente, `atrasado: false` e as Ocorrências reais, lidas por `listarOcorrenciasDoPedido` em `ocorrencias-saida.ts`, que a L1 e a L2 reusam.
- E2 integrada (`047bb41`).
  - Aprovação tardia ou duplicada grava `duplicado_para_estorno = true`, por causa do `uq_pagamentos_aprovado`. A X1 precisa cobrir o Pedido PAGO com um segundo Pagamento.
  - Fix `4bab0f0`: timeout de 30 s no `app.setup.spec`, que estourava 5 s sob carga.
- W1 e L1 disparadas no Sonnet.
  - A W1 travou na tela de aviso do autocompact do Claude Code. Fechei com Esc, mas o texto da tarefa se perdeu, e ela foi redisparada com `--retry-of` na mesma worktree (`ctx_826d2eb0e5be`).
- A verificação de C1 + E2 deu 8 e2e por timeout (Carrinho e Pedidos) com 3 workers rodando. Com a máquina quieta, as duas suítes passaram (13/13).
- L1 integrada (`c8071a5`).
  - Campo de saída `temOcorrenciaAberta`.
  - Ordem da fila: PAGO < EM_SEPARACAO < ENVIADO, depois `pago_em` ASC.
  - `inicioDoAtraso` em `common/tempo/dias-uteis.ts`.
- W1 integrada (`cc943e9`).
  - Produto inexistente ou desativado dá 404.
  - DELETE de item ausente dá 404.
  - Produto esgotado pode ser adicionado.
- A1 integrada (`a7d13a1`). `AVALIACAO_NAO_PERMITIDA` é 403. Recalcula `nota_media` e `total_avaliacoes` só sobre as visíveis.
- W1 e A1 foram rebaseadas na worktree delas para resolver o `app.module.ts`.
- L2 disparada no Opus (`be-l2`, `ctx_2487084aec84`).
- Verificação com L1 + W1 + A1: 484 unitários passaram, mas 14 e2e falharam (`saude`, `cep`, `catalogo-produtos`) e o `test:rate-limit` também.
  - Causa: `LogisticaModule` estava no `AppCoreModule` desde o Marco 1 e ganhou `OperacaoPedidosService` (DataSource) na L1.
  - A correção foi pedida à L2 como commit separado. A regra entrou na spec comum.
- 01/12: L2 integrada (`2f5106b` com o fix do núcleo e `8713351` com as ações). Verificação: 524 unitários e 68 de 69 e2e.
  - Falhou o TC-SIS-08: o teste insere um `OCORRENCIA_ABERTA` falso (Ocorrência inexistente), que agora notifica Administradores. A FK recusa, o evento nunca publica e o laço do teste esgota.
  - O relay está certo; o conserto do teste ficou com a X2.
- Decisões do dono (01/12):
  - (1) Guardar a revisão no servidor e preencher `alteracoes`: R2.
  - (2) `revisaoHash` sem Estoque, só "insuficiente" barra: R2. Avisar o Gustavo da leitura nova da RN-PED-06.
  - (3) Gateway fora da transação em `criarPagamento` e timestamp de 10 a 13 dígitos: G4.
  - (4) Evento `PEDIDO_CRIADO` e evento próprio de expiração: exigem mudança de contrato (`TipoEventoOutbox`/`TipoNotificacao`) e ficam para uma fatia de contrato K1 no fim, com a aprovação dos dois.
  - (5) Bloqueio de `apps/api`: seguir liberando nas worktrees.
- X1 (`ctx_e5421b5a37c8`) e X2 (`ctx_c817beeb4a85`) disparadas no Opus. Depois: R2 e G4, e por fim a X3.
- X2 integrada (`dcf6995`). As 4 suítes (relay-sse consertado, logística, Avaliações, Lista e Notificações) passaram no PostgreSQL: 13 de 13.
  - Achados para uma fatia pequena (F1):
    - a Notificação de Enviado sai sem Transportadora e Rastreio;
    - o 409 da corrida de separação é genérico, sem dizer quem assumiu.
- R2 disparada no Opus (`be-r2`, `ctx_43de87af543e`).
- X1 integrada (`0e50a48`). O conflito com a X2 nos apoios (helpers duplicados) foi resolvido na worktree da X1; `pedidoPago` da X1 virou `pedidoPagoNoCartao`.
  - Suítes de cancelamento e Estorno no PostgreSQL: 11 de 11.
- G4 disparada no Opus (`be-g4`, `ctx_c22dcb8d1085`).
- R2 integrada (`76ce6ca`).
  - Migração `1764374406000-RevisoesPedido` aplicada, revertida e reaplicada sem erro.
  - `alteracoes` preenche produtoId, motivo e preços anterior/atual. Frete e desconto do Cupom alterados saem com `produtoId: null`.
  - Suítes de pedidos e pedidos-concorrência verdes.
  - O `carrinho.e2e` (linha 453) ainda espera hash diferente quando o Estoque muda: regra antiga, ajuste incluído na F1.
- F1 disparada no Sonnet (`be-f1`, `ctx_aa2923680ee1`).
- Pendência de docs: `revisoes_pedido` no `docs/modelo-de-dados.md` e a leitura nova da RN-PED-06.
- 02/12: G4 e F1 pararam no limite de uso e foram retomadas com as mudanças preservadas.
  - F1 integrada (`a406869`); as suítes de Carrinho e logística passaram no PostgreSQL (12 de 12).
- X3 disparada no Opus (`be-x3`, `ctx_bcf9cbed060b`).
- G4 integrada (`02ecc8d` e `532a73a`).
  - `criarPagamento`: T1 curta sem gravar, depois o Gateway sem transação, depois a T2 revalida e aplica.
  - Cartão aprovado com o Pedido encerrado no meio: APROVADO `duplicado_para_estorno` com Estorno automático.
  - Advisory lock de sessão por Cliente+Pedido e pela Idempotency-Key: uma segunda tentativa simultânea dá 409 `PAGAMENTO_PENDENTE_EXISTENTE` sem chamar o Gateway.
  - Webhook aceita timestamp de 10 ou 13 dígitos.
  - Suítes de pagamentos, webhook, Estorno e cancelamento no PostgreSQL: 22 de 22.
- X3 integrada (`e865f00`). Verificação completa: 554 unitários; e2e 88 de 102.
  - Na rodada completa, a suíte de contrato pegou `ECONNREFUSED` no Prism; sozinha, deu 4 falhas reais do Prism: `totalItens >= 1` na fila do Operador e em Meus Pedidos, e 403 na Avaliação.
  - Causa: helpers de e2e criam Pedidos por SQL sem `itens_pedido`. No banco local são ~135 em status operacionais, e eles poluem a fila global.
  - Y1 disparada no Opus (`be-y1`, `ctx_491c1a2f79ac`) para que todo Pedido de teste tenha item. Depois: limpar o banco local e investigar o `ECONNREFUSED` do Prism na rodada completa.
- Y1 integrada (`71fbaae`). Banco local limpo: 130 Pedidos sem item cancelados e 5 entregues.
  - Verificação completa: 554 unitários; e2e 101 de 102. A suíte de contrato passou, inclusive sem o `ECONNREFUSED`.
  - Falha restante: `carrinho.e2e` afirma zero Pedidos do Cliente, mas desde a Y1 sobra o Pedido de outro `it()`. Y2 disparada no Sonnet (`ctx_989558bbbf50`).
- 02/12: Y2 integrada (`0713621`).
  - Verificação final: lint, typecheck, build, 554 unitários, `test:rate-limit`, migrações e 102 e2e (23 suítes, contrato incluído). Tudo verde.
- PR #34 (`feat/backend-marco3` -> `main`) aberto; CI `qualidade-e-contrato` verde.
- Fica fora deste PR (K1): eventos `PEDIDO_CRIADO` e expiração própria, que exigem mudança de contrato com a aprovação dos dois.
