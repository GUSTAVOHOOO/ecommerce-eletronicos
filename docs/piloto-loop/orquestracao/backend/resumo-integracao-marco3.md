# Integração do back-end do Marco 3 na `main`

Branch `feat/backend-marco3`, criada a partir da `main` em 01/12/2026 depois do #33. Ela entra pelo PR #34 com merge commit. Data: 02/12/2026.

Diferente do Marco 2, não houve stack: uma branch só, uma fatia por commit (cherry-pick dos workers) e um PR no fim. O plano, as decisões de desenho e o registro de cada fatia estão em `plano-m3.md`; as specs dos workers, em `tarefas/`.

## Resumo

**O que entra na API (Marco 3, plano §8.3)**

- **Base.**
  - Migração `PosVendaELogistica`: `itens_lista_desejos`, `ocorrencias` e a FK `fk_notificacoes_ocorrencia`, que substitui o CHECK temporário do Marco 2.
  - Gatilho `tg_pedidos_transicao`, que só aceita as 7 transições de Status da RN-PED-08.
  - `transicionarPedido` (`pedidos/transicao-pedido.ts`): o único caminho de mudança de Status. Faz `FOR UPDATE`, confere a matriz por papel (11 triplas), grava carimbos, histórico e outbox.
  - `devolverReservas` (`pedidos/devolucao-reservas.ts`): devolve Estoque e Cupom; o job de expiração e o cancelamento usam a mesma função.
- **Pedidos (M3-BE-01).**
  - `GET /v1/pedidos` (Meus Pedidos), com `totalItens` = soma das quantidades.
  - Cancelamento pelo Cliente, idempotente sobre Pedido já Cancelado.
  - Cancelamento pelo Administrador, com motivo de 5 a 500 caracteres.
  - O cancelamento devolve Estoque e Cupom e pede o Estorno na mesma transação.
- **Estorno (M3-BE-02).**
  - Integral e único por Pagamento, garantido pelo esquema (FK `(pagamento_id, valor_centavos)` e UNIQUE em `pagamento_id`).
  - O pedido grava `SOLICITADO` na transação; o envio ao Gateway acontece depois do commit e pelo `EnvioEstornosJob` (a cada 1 min, `SKIP LOCKED`, sem limite de tentativas, D-57). O job reenvia `FALHOU`, `SOLICITADO` sem referência e `SOLICITADO` parado há mais de 2 min.
  - Conclusão por webhook (`ESTORNO_CONCLUIDO` ou `ESTORNO_FALHOU`). No simulador, o valor `99907` falha na 1ª tentativa.
  - Aprovação tardia ou duplicada grava `duplicado_para_estorno = true` e gera Estorno automático (D-54, D-55).
- **Lista de Desejos (M3-BE-03):** até 100 Produtos, sem repetição e sem Reserva; sinaliza Produto Desativado e esgotado.
- **Avaliações (M3-BE-04):** exigem Pedido Entregue com o Produto; uma por Produto; `nota_media` e `total_avaliacoes` são recalculados só sobre as visíveis. `AVALIACAO_NAO_PERMITIDA` é 403.
- **Notificações REST (M3-BE-05):** listar, marcar uma como lida e marcar todas, isoladas por usuário.
- **Logística (M3-BE-06).**
  - Fila (PAGO < EM_SEPARACAO < ENVIADO, depois `pago_em`) com `atrasado` acima de 2 dias úteis em America/Sao_Paulo (`common/tempo/dias-uteis.ts`) e `temOcorrenciaAberta`.
  - Detalhe do Pedido e ações de separação, Ocorrência, expedição e entrega.
  - A Ocorrência notifica os Administradores; a Notificação de Enviado traz o rastreio.

**Correções do Marco 2 (decisões do dono em 01/12)**

- **Revisão guardada no servidor** (migração `RevisoesPedido`, tabela `revisoes_pedido`): o 409 `VALORES_ALTERADOS` passa a preencher `novosValores.alteracoes`.
- **`revisaoHash` sem Estoque:** só o Estoque insuficiente barra o Pedido. A RN-PED-06 foi reescrita em `docs/regras-de-negocio.md` (D-25, decisão de 01/12/2026).
- **Gateway fora da transação no `criarPagamento`:** T1 curta e sem escrita, chamada ao Gateway sem transação, T2 revalida. Um advisory lock de sessão por Cliente+Pedido e pela `Idempotency-Key` impede duas cobranças simultâneas.
- **Webhook:** `X-Webhook-Timestamp` aceita 10 ou 13 dígitos, como o contrato permite.

**Contrato, front e infra**

- Não mudam. O `packages/contrato`, o `apps/web` e o `infra` estão iguais aos da `main`.

**Testes**

- **e2e com PostgreSQL:**
  - Cancelamento: `TC-CAN-02..05`, inclusive a corrida entre expedição e cancelamento.
  - Estorno e aprovação tardia: `TC-PAG-06/07` e `TC-SIS-06`.
  - Notificações: `TC-NOT-02/03`.
  - Logística: `TC-LOG-02..05`.
  - Avaliações e Lista de Desejos: `TC-AVA-01/02` e `TC-CAR-06`.
- **Gate do Marco 3 (§8.6):**
  - Matriz das 36 transições por papel (`TC-SEG-03`, passo 2): 144 combinações no helper, 36 no gatilho e 90 chamadas HTTP.
  - RBAC das rotas internas (passo 1): 7 cobertas; as 41 do Marco 4 ficam em `PENDENTES_MARCO_4`, que o próprio teste cobra.
  - As 18 operações do Marco 3 sob `prism proxy --errors`, sem violação. Quatro casos de 400 são recusados pelo próprio Prism antes de chegar à API e estão listados à parte.
- **Higiene dos e2e:** todo Pedido criado por SQL nasce com item (Y1). Pedido sem item quebrava o contrato da fila do Operador (`totalItens >= 1`).

## Verificação

Na `feat/backend-marco3`, com PostgreSQL 18 local, `AUTH_E2E_DATABASE=1` e nenhum worker ativo:

- **API:**
  - lint, typecheck e build ok;
  - 554 testes unitários (49 suítes);
  - `test:rate-limit` ok;
  - migrações ok; `PosVendaELogistica` e `RevisoesPedido` também foram revertidas e reaplicadas;
  - 102 e2e (23 suítes), com a suíte de contrato sob `prism proxy --errors`.
- **CI:** `qualidade-e-contrato` verde no PR #34.

**O que a verificação pegou no caminho**

- O `LogisticaModule` estava no `AppCoreModule` (núcleo sem banco) e derrubou 14 e2e e o `test:rate-limit`. Saiu na L2, e a regra entrou na spec comum.
- O teste `TC-SIS-08` publicava um evento `OCORRENCIA_ABERTA` falso, que deixou de passar com a FK. A X2 passou a criar uma Ocorrência real.
- Helpers de teste criavam Pedidos sem itens (Y1), e um teste do Carrinho assumia zero Pedidos do Cliente (Y2).
- A corrida entre o webhook do simulador e o commit do job de Estorno podia deixar um `SOLICITADO` sem conclusão; o job passou a reenviar os parados há mais de 2 min.
- Timeouts e2e com workers rodando eram carga, e passaram com a máquina quieta. O `app.setup.spec` ganhou 30 s.

## Pontos em aberto

- **Aprovação:** o PR #34 entrou sem a aprovação do CODEOWNER do front (o Gustavo), a pedido do dono. Nenhum arquivo de contrato, front ou infra mudou.
- **K1 (precisa mudar o contrato):** evento `PEDIDO_CRIADO` na criação do Pedido e um evento próprio para a expiração (hoje sai como `PAGAMENTO_RECUSADO`). Mexe em `TipoEventoOutbox`/`TipoNotificacao`, no CHECK do banco e no catálogo do front; exige a aprovação dos dois devs.
- **`.env.example` (o dono inclui, agentes não podem):**
  - `GATEWAY_SIMULADO_EMITIR_WEBHOOKS=true`
  - `# GATEWAY_SIMULADO_WEBHOOK_URL=http://127.0.0.1:3001/v1/webhooks/pagamentos`
- **Com o Gustavo:**
  - Nova leitura da RN-PED-06; o checkout (M2-FE-03) recebe `alteracoes` preenchido no 409.
  - Telas do M2-FE e do M3-FE e os fluxos Playwright.
  - Porte do NFC no front (pendente desde o Marco 2).
  - Exclusão da branch `integracao/marcos`.
- **Marco 4:** resolver Ocorrência e mostrar Estornos com falha no painel do Administrador; esvaziar a `PENDENTES_MARCO_4`. Já em andamento na `feat/backend-marco4`.

## Arquivos alterados em relação à `main`

Total: 112 files changed, 8763 insertions(+), 376 deletions(-)

Legenda: **A** = arquivo novo, **M** = arquivo alterado. Linhas: `+inseridas -removidas`.

### API: código de produção

- **M** `apps/api/src/app-core.module.ts` (+0 -2)
- **M** `apps/api/src/app.module.ts` (+6 -0)
- **M** `apps/api/src/common/idempotencia/idempotencia.ts` (+4 -1)
- **A** `apps/api/src/common/tempo/dias-uteis.ts` (+45 -0)
- **M** `apps/api/src/common/webhook/hmac-webhook.ts` (+12 -7)
- **M** `apps/api/src/config/env.ts` (+9 -0)
- **A** `apps/api/src/database/migrations/1764374405000-PosVendaELogistica.ts` (+90 -0)
- **A** `apps/api/src/database/migrations/1764374406000-RevisoesPedido.ts` (+33 -0)
- **A** `apps/api/src/modules/avaliacoes/avaliacoes.controller.ts` (+46 -0)
- **A** `apps/api/src/modules/avaliacoes/avaliacoes.module.ts` (+7 -0)
- **A** `apps/api/src/modules/avaliacoes/avaliacoes.service.ts` (+132 -0)
- **A** `apps/api/src/modules/lista-desejos/lista-desejos.controller.ts` (+40 -0)
- **A** `apps/api/src/modules/lista-desejos/lista-desejos.module.ts` (+7 -0)
- **A** `apps/api/src/modules/lista-desejos/lista-desejos.service.ts` (+106 -0)
- **A** `apps/api/src/modules/logistica/acoes-logisticas.controller.ts` (+52 -0)
- **A** `apps/api/src/modules/logistica/acoes-logisticas.service.ts` (+136 -0)
- **M** `apps/api/src/modules/logistica/logistica.module.ts` (+10 -1)
- **A** `apps/api/src/modules/logistica/operacao-pedidos.controller.ts` (+35 -0)
- **A** `apps/api/src/modules/logistica/operacao-pedidos.service.ts` (+125 -0)
- **A** `apps/api/src/modules/notificacoes/notificacoes.controller.ts` (+42 -0)
- **M** `apps/api/src/modules/notificacoes/notificacoes.module.ts` (+4 -2)
- **A** `apps/api/src/modules/notificacoes/notificacoes.service.ts` (+98 -0)
- **M** `apps/api/src/modules/notificacoes/regras-notificacao.ts` (+21 -4)
- **M** `apps/api/src/modules/notificacoes/relay-outbox.job.ts` (+4 -4)
- **M** `apps/api/src/modules/pagamentos/criacao-pagamento.controller.ts` (+4 -20)
- **M** `apps/api/src/modules/pagamentos/criacao-pagamento.service.ts` (+171 -62)
- **A** `apps/api/src/modules/pagamentos/emissor-webhook-simulado.ts` (+56 -0)
- **A** `apps/api/src/modules/pagamentos/envio-estornos.job.ts` (+112 -0)
- **A** `apps/api/src/modules/pagamentos/estornos.service.ts` (+34 -0)
- **M** `apps/api/src/modules/pagamentos/expiracao-prazo.job.ts` (+7 -42)
- **M** `apps/api/src/modules/pagamentos/gateway-pagamento.ts` (+10 -0)
- **M** `apps/api/src/modules/pagamentos/gateway-simulado.ts` (+29 -3)
- **M** `apps/api/src/modules/pagamentos/pagamentos.module.ts` (+27 -2)
- **M** `apps/api/src/modules/pagamentos/webhook-pagamentos.controller.ts` (+8 -1)
- **M** `apps/api/src/modules/pagamentos/webhook-pagamentos.service.ts` (+105 -27)
- **A** `apps/api/src/modules/pedidos/admin-cancelamento-pedido.controller.ts` (+22 -0)
- **A** `apps/api/src/modules/pedidos/cancelamento-pedido.controller.ts` (+16 -0)
- **A** `apps/api/src/modules/pedidos/cancelamento-pedido.service.ts` (+110 -0)
- **M** `apps/api/src/modules/pedidos/consulta-pedidos.controller.ts` (+19 -1)
- **M** `apps/api/src/modules/pedidos/consulta-pedidos.service.ts` (+56 -7)
- **M** `apps/api/src/modules/pedidos/criacao-pedido.service.ts` (+78 -4)
- **A** `apps/api/src/modules/pedidos/devolucao-reservas.ts` (+39 -0)
- **A** `apps/api/src/modules/pedidos/ocorrencias-saida.ts` (+27 -0)
- **M** `apps/api/src/modules/pedidos/pedidos.module.ts` (+14 -2)
- **M** `apps/api/src/modules/pedidos/revisao-pedido.service.ts` (+41 -7)
- **A** `apps/api/src/modules/pedidos/transicao-pedido.ts` (+104 -0)

### API: testes unitários

- **M** `apps/api/src/app.setup.spec.ts` (+2 -1)
- **A** `apps/api/src/common/tempo/dias-uteis.spec.ts` (+32 -0)
- **A** `apps/api/src/common/webhook/hmac-webhook.spec.ts` (+52 -0)
- **M** `apps/api/src/config/env.spec.ts` (+15 -0)
- **A** `apps/api/src/database/pos-venda-e-logistica.migration.spec.ts` (+129 -0)
- **A** `apps/api/src/database/revisoes-pedido.migration.spec.ts` (+43 -0)
- **A** `apps/api/src/modules/avaliacoes/avaliacoes.spec.ts` (+164 -0)
- **A** `apps/api/src/modules/lista-desejos/lista-desejos.service.spec.ts` (+138 -0)
- **A** `apps/api/src/modules/logistica/acoes-logisticas.spec.ts` (+277 -0)
- **A** `apps/api/src/modules/logistica/operacao-pedidos.spec.ts` (+162 -0)
- **A** `apps/api/src/modules/notificacoes/notificacoes.service.spec.ts` (+89 -0)
- **M** `apps/api/src/modules/notificacoes/regras-notificacao.spec.ts` (+32 -2)
- **M** `apps/api/src/modules/notificacoes/relay-outbox.job.spec.ts` (+15 -4)
- **M** `apps/api/src/modules/pagamentos/criacao-pagamento.spec.ts` (+262 -29)
- **A** `apps/api/src/modules/pagamentos/emissor-webhook-simulado.spec.ts` (+63 -0)
- **A** `apps/api/src/modules/pagamentos/envio-estornos.job.spec.ts` (+166 -0)
- **A** `apps/api/src/modules/pagamentos/estornos.service.spec.ts` (+39 -0)
- **M** `apps/api/src/modules/pagamentos/expiracao-prazo.job.spec.ts` (+15 -8)
- **M** `apps/api/src/modules/pagamentos/gateway-simulado.spec.ts` (+52 -1)
- **M** `apps/api/src/modules/pagamentos/webhook-pagamentos.spec.ts` (+222 -48)
- **A** `apps/api/src/modules/pedidos/cancelamento-pedido.spec.ts` (+268 -0)
- **M** `apps/api/src/modules/pedidos/consulta-pedidos.spec.ts` (+80 -0)
- **M** `apps/api/src/modules/pedidos/criacao-pedido.spec.ts` (+109 -2)
- **A** `apps/api/src/modules/pedidos/devolucao-reservas.spec.ts` (+102 -0)
- **M** `apps/api/src/modules/pedidos/revisao-pedido.spec.ts` (+38 -5)
- **A** `apps/api/src/modules/pedidos/transicao-pedido.spec.ts` (+237 -0)

### API: testes e2e

- **A** `apps/api/test/apoio-contrato.ts` (+82 -0)
- **A** `apps/api/test/apoio-logistica.ts` (+166 -0)
- **M** `apps/api/test/apoio-pagamentos.ts` (+314 -25)
- **M** `apps/api/test/apoio-pedidos.ts` (+24 -0)
- **A** `apps/api/test/avaliacoes.e2e-spec.ts` (+151 -0)
- **A** `apps/api/test/cancelamento.e2e-spec.ts` (+331 -0)
- **M** `apps/api/test/carrinho.e2e-spec.ts` (+56 -39)
- **M** `apps/api/test/contrato-prism.e2e-spec.ts` (+290 -2)
- **A** `apps/api/test/estorno.e2e-spec.ts` (+376 -0)
- **A** `apps/api/test/lista-desejos-notificacoes.e2e-spec.ts` (+207 -0)
- **A** `apps/api/test/logistica.e2e-spec.ts` (+323 -0)
- **M** `apps/api/test/pedidos.e2e-spec.ts` (+25 -3)
- **A** `apps/api/test/rbac-rotas-internas.e2e-spec.ts` (+185 -0)
- **M** `apps/api/test/relay-sse.e2e-spec.ts` (+25 -2)
- **M** `apps/api/test/setup-e2e-env.ts` (+2 -0)
- **A** `apps/api/test/transicoes.e2e-spec.ts` (+407 -0)

### Documentação do projeto

- **M** `docs/modelo-de-dados.md` (+18 -0)
- **M** `docs/regras-de-negocio.md` (+1 -1)

### Orquestração (fluxo de workers)

- **M** `docs/piloto-loop/orquestracao/backend/README.md` (+30 -4)
- **A** `docs/piloto-loop/orquestracao/backend/plano-m3.md` (+145 -0)
- **M** `docs/piloto-loop/orquestracao/backend/spec-comum-backend.md` (+2 -1)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/A1-avaliacoes.md` (+28 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/C1-cancelamento.md` (+46 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/E1-estorno-solicitacao.md` (+39 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/E2-estorno-webhook.md` (+41 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/F1-ajustes-logistica.md` (+24 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/G4-gateway-fora-da-transacao.md` (+37 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/L1-logistica-leitura.md` (+32 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/L2-logistica-acoes.md` (+47 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/N1-notificacoes-rest.md` (+25 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/P1-meus-pedidos.md` (+24 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/R2-revisao-guardada.md` (+45 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/S1-migracao-pos-venda.md` (+29 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/T1-transicao-pedido.md` (+29 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/W1-lista-desejos.md` (+27 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/X1-e2e-cancelamento-estorno.md` (+42 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/X2-e2e-logistica-avaliacoes.md` (+59 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/X3-matriz-rbac-contrato.md` (+35 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/Y1-pedidos-de-teste-com-itens.md` (+22 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/Y2-carrinho-revisao-sem-pedido.md` (+16 -0)
- **A** `docs/piloto-loop/orquestracao/backend/resumo-integracao-marco3.md` (este arquivo)
