# Integração do back-end do Marco 2 na `main`

Branch `integracao/backend-marco2`, criada a partir da `main` depois do #31. Ela leva para a `main` a stack do back-end (PRs #18 a #32) num único merge, como foi feito com a `integracao/marcos` (#26 e #27). Data: 01/12/2026.

## Resumo

**O que entra na API**

- **Base do Marco 2.**
  - Migração do esquema transacional: Carrinhos, Pedidos, movimentações de Estoque, Pagamentos, outbox e Notificações. Inclui os gatilhos de transição e o invariante `estoque = SUM(movimentações)`.
  - Motor de totais em centavos.
- **Carrinho** de visitante e de Cliente, com fusão no login.
- **Pedido.** São três operações:
  - revisão, com `revisaoHash`;
  - criação atômica, com reserva de Estoque, Cupom e idempotência (ADR-0007);
  - consulta do detalhe e do comprovante.
- **Pagamentos (M2-BE-05).**
  - Interface `GatewayPagamento` e Gateway Simulado; criação de tentativa idempotente; listagem e detalhe.
  - Webhook assinado com HMAC sobre o corpo cru, com deduplicação por `(provedor, evento_id)`.
  - O CLI `dev:simular-webhook` agora envia o webhook de verdade.
  - O 503 `GATEWAY_PAGAMENTO_INDISPONIVEL` passa pelo filtro também em produção.
- **Eventos (M2-BE-06).**
  - Relay do outbox (`FOR UPDATE SKIP LOCKED`, até 10 tentativas), que gera Notificações.
  - Barramento em memória e stream SSE com replay por `Last-Event-ID`, até 5 conexões por usuário.
  - Job de expiração do Prazo de Pagamento: devolve o Estoque e os usos do Cupom.
  - A variável `JOBS_HABILITADOS` liga e desliga os jobs.
- **Correções.**
  - O tamanho da senha é contado em pontos de código depois da normalização NFC (#19).
  - O `RETURNING` de UPDATE passa a ser lido por CTE. No TypeORM 1.1.3, o `m.query` devolve `[linhas, contagem]`; uma regra de ESLint impede o padrão antigo.

**Contrato**

- O `criarPagamento` passa a declarar a resposta 503 `GATEWAY_PAGAMENTO_INDISPONIVEL` em `openapi.yaml`, `dtos.md` e nos tipos gerados.
- Pela regra do §3.2, essa mudança precisa da aprovação dos dois CODEOWNERS.

**O que entra no front (só a parte do back)**

- **Limite de requisições do BFF por IP confiável (#18):** `lib/ip-bff.ts`, `lib/limite-requisicoes-bff.ts`, `proxy.ts` e `lib/api.ts`.
- **Catálogo de erros:** recebe `GATEWAY_PAGAMENTO_INDISPONIVEL`, e os testes passam a contar 64 códigos.

**O que ficou de fora**

- **As telas do #15, #16 e #17** (cadastro e recuperação, Conta e Endereços, vitrine e Comparador). A `main` já tem a versão redesenhada do Gustavo, e nos 28 arquivos em conflito ficou a versão da `main`.
- **A parte de front do #19** (senha NFC nos esquemas do BFF), porque os arquivos de esquema mudaram na `main`.
  - Hoje o front ainda conta o tamanho em unidades UTF-16. Para senhas com emoji, isso é mais restritivo que a API, mas não é inseguro.
  - Fica para o Gustavo portar para `lib/schemas/auth.ts` e `lib/schemas/conta.ts`.
- **Os status do Marco 1** no `README.md` e no `docs/plano-de-implementacao.md`. Ficou o texto da `main`, porque marcar o gate do Marco 1 é decisão de quem fecha o front.
- **`.claude/settings.json`:** ficou o da `main`.

**Testes**

- **e2e com PostgreSQL:**
  - Pagamentos e webhook: `TC-PAG-02/04/05` e `TC-SIS-01..05`.
  - Relay, SSE e expiração com duas instâncias: `TC-SIS-07` e `TC-SIS-08`.
  - Revisão e criação de Pedido, `TC-PED-02..08`, com 100 rodadas de concorrência pela última unidade.
  - Carrinho: `TC-CAR-01/02/04`.
- **Suíte de contrato sob `prism proxy --errors`:** 7 de 7, sem violação.

## Verificação

Na branch de integração, com PostgreSQL 18 local:

- **API:**
  - lint, typecheck e build ok;
  - 203 testes unitários (34 suítes);
  - `test:rate-limit` ok;
  - migrações ok;
  - 69 e2e (16 suítes).
- **Web:** lint, typecheck e build ok; 207 testes (35 arquivos).
- **Contrato:** `redocly lint` ok; os tipos gerados batem com o `openapi.yaml`.

## Pontos em aberto

- **Para decidir:**
  - O 409 `VALORES_ALTERADOS` sai com `novosValores.alteracoes` sempre vazio.
  - O `revisaoHash` inclui o Estoque.
  - A criação do Pedido não grava outbox.
  - A expiração pelo webhook vai para o outbox como `PAGAMENTO_RECUSADO`.
  - `X-Webhook-Timestamp` aceita só 10 dígitos.
  - A chamada ao Gateway acontece dentro da transação.
- **Com o Gustavo:**
  - Retry do 503 com a mesma `Idempotency-Key` no M2-FE-04.
  - `docs/frontend.md`.
  - Porte do NFC no front.
  - Fluxos Playwright `TC-PED-10/11` e `TC-PAG-03`.

## Arquivos alterados em relação à `main`

Total: 119 files changed, 10457 insertions(+), 163 deletions(-)

Legenda: **A** = arquivo novo, **M** = arquivo alterado. Linhas: `+inseridas -removidas`.

### API: código de produção

- **M** `apps/api/src/app.module.ts` (+15 -1)
- **M** `apps/api/src/app.setup.ts` (+7 -1)
- **M** `apps/api/src/app-core.module.ts` (+0 -8)
- **M** `apps/api/src/cli/simular-webhook.ts` (+54 -3)
- **M** `apps/api/src/common/auth/acesso.guard.ts` (+9 -2)
- **M** `apps/api/src/common/auth/acesso.ts` (+2 -0)
- **M** `apps/api/src/common/filters/problem-details.filter.ts` (+15 -1)
- **A** `apps/api/src/common/idempotencia/idempotencia.ts` (+135 -0)
- **M** `apps/api/src/config/env.ts` (+42 -21)
- **A** `apps/api/src/database/migrations/1764374403000-CarrinhosEPedidos.ts` (+176 -0)
- **A** `apps/api/src/database/migrations/1764374404000-PagamentosEEventos.ts` (+183 -0)
- **M** `apps/api/src/modules/auth/auth.controller.ts` (+5 -1)
- **M** `apps/api/src/modules/auth/cadastro.controller.ts` (+2 -1)
- **M** `apps/api/src/modules/auth/recuperacao-senha.controller.ts` (+4 -4)
- **M** `apps/api/src/modules/auth/senha.service.ts` (+4 -3)
- **A** `apps/api/src/modules/auth/senha-validacao.ts` (+4 -0)
- **A** `apps/api/src/modules/carrinho/carrinho.controller.ts` (+104 -0)
- **M** `apps/api/src/modules/carrinho/carrinho.module.ts` (+8 -5)
- **A** `apps/api/src/modules/carrinho/carrinho.service.ts` (+397 -0)
- **A** `apps/api/src/modules/carrinho/limpeza-carrinhos.job.ts` (+41 -0)
- **M** `apps/api/src/modules/catalogo/frete-calculo.ts` (+19 -26)
- **M** `apps/api/src/modules/catalogo/parcelamento.ts` (+7 -11)
- **M** `apps/api/src/modules/conta/conta.controller.ts` (+7 -3)
- **A** `apps/api/src/modules/notificacoes/barramento-eventos.ts` (+27 -0)
- **A** `apps/api/src/modules/notificacoes/fluxo-notificacoes.controller.ts` (+35 -0)
- **A** `apps/api/src/modules/notificacoes/fluxo-notificacoes.service.ts` (+140 -0)
- **M** `apps/api/src/modules/notificacoes/notificacoes.module.ts` (+10 -1)
- **A** `apps/api/src/modules/notificacoes/regras-notificacao.ts` (+74 -0)
- **A** `apps/api/src/modules/notificacoes/relay-outbox.job.ts` (+148 -0)
- **A** `apps/api/src/modules/pagamentos/consulta-pagamentos.controller.ts` (+24 -0)
- **A** `apps/api/src/modules/pagamentos/consulta-pagamentos.service.ts` (+51 -0)
- **A** `apps/api/src/modules/pagamentos/criacao-pagamento.controller.ts` (+58 -0)
- **A** `apps/api/src/modules/pagamentos/criacao-pagamento.service.ts` (+158 -0)
- **A** `apps/api/src/modules/pagamentos/expiracao-prazo.job.ts` (+139 -0)
- **A** `apps/api/src/modules/pagamentos/gateway-pagamento.ts` (+47 -0)
- **A** `apps/api/src/modules/pagamentos/gateway-simulado.ts` (+79 -0)
- **M** `apps/api/src/modules/pagamentos/pagamentos.module.ts` (+20 -1)
- **A** `apps/api/src/modules/pagamentos/pagamento-saida.ts` (+39 -0)
- **A** `apps/api/src/modules/pagamentos/webhook-pagamentos.controller.ts` (+69 -0)
- **A** `apps/api/src/modules/pagamentos/webhook-pagamentos.service.ts` (+155 -0)
- **A** `apps/api/src/modules/pedidos/consulta-pedidos.controller.ts` (+20 -0)
- **A** `apps/api/src/modules/pedidos/consulta-pedidos.service.ts` (+215 -0)
- **A** `apps/api/src/modules/pedidos/criacao-pedido.controller.ts` (+51 -0)
- **A** `apps/api/src/modules/pedidos/criacao-pedido.service.ts` (+188 -0)
- **M** `apps/api/src/modules/pedidos/pedidos.module.ts` (+10 -1)
- **A** `apps/api/src/modules/pedidos/revisao-pedido.controller.ts` (+25 -0)
- **A** `apps/api/src/modules/pedidos/revisao-pedido.service.ts` (+260 -0)
- **A** `apps/api/src/modules/totais/calculo.ts` (+161 -0)

### API: testes unitários

- **A** `apps/api/src/app.setup.spec.ts` (+41 -0)
- **M** `apps/api/src/cli/simular-webhook.spec.ts` (+62 -2)
- **M** `apps/api/src/common/auth/acesso.guard.spec.ts` (+47 -4)
- **M** `apps/api/src/common/filters/problem-details.filter.spec.ts` (+72 -0)
- **A** `apps/api/src/common/idempotencia/idempotencia.spec.ts` (+146 -0)
- **M** `apps/api/src/config/env.spec.ts` (+33 -15)
- **A** `apps/api/src/modules/auth/senha-entrada.spec.ts` (+41 -0)
- **A** `apps/api/src/modules/auth/senha-unicode.spec.ts` (+25 -0)
- **A** `apps/api/src/modules/carrinho/carrinho.service.spec.ts` (+87 -0)
- **A** `apps/api/src/modules/notificacoes/fluxo-notificacoes.spec.ts` (+244 -0)
- **A** `apps/api/src/modules/notificacoes/regras-notificacao.spec.ts` (+55 -0)
- **A** `apps/api/src/modules/notificacoes/relay-outbox.job.spec.ts` (+205 -0)
- **A** `apps/api/src/modules/pagamentos/consulta-pagamentos.spec.ts` (+108 -0)
- **A** `apps/api/src/modules/pagamentos/criacao-pagamento.spec.ts` (+261 -0)
- **A** `apps/api/src/modules/pagamentos/expiracao-prazo.job.spec.ts` (+289 -0)
- **A** `apps/api/src/modules/pagamentos/gateway-simulado.spec.ts` (+73 -0)
- **A** `apps/api/src/modules/pagamentos/webhook-pagamentos.spec.ts` (+339 -0)
- **A** `apps/api/src/modules/pedidos/consulta-pedidos.spec.ts` (+206 -0)
- **A** `apps/api/src/modules/pedidos/criacao-pedido.spec.ts` (+148 -0)
- **A** `apps/api/src/modules/pedidos/revisao-pedido.spec.ts` (+132 -0)
- **A** `apps/api/src/modules/totais/calculo.spec.ts` (+129 -0)

### API: testes e2e

- **A** `apps/api/test/apoio-pagamentos.ts` (+233 -0)
- **A** `apps/api/test/apoio-pedidos.ts` (+275 -0)
- **A** `apps/api/test/apoio-sse.ts` (+188 -0)
- **A** `apps/api/test/carrinho.e2e-spec.ts` (+553 -0)
- **A** `apps/api/test/contrato-prism.e2e-spec.ts` (+491 -0)
- **A** `apps/api/test/eventos-expiracao.e2e-spec.ts` (+296 -0)
- **A** `apps/api/test/pagamentos.e2e-spec.ts` (+214 -0)
- **A** `apps/api/test/pedidos.e2e-spec.ts` (+343 -0)
- **A** `apps/api/test/pedidos-concorrencia.e2e-spec.ts` (+251 -0)
- **A** `apps/api/test/relay-sse.e2e-spec.ts` (+364 -0)
- **M** `apps/api/test/setup-e2e-env.ts` (+2 -0)
- **A** `apps/api/test/webhook-pagamentos.e2e-spec.ts` (+234 -0)

### API: configuração e documentação

- **M** `apps/api/.env.example` (+2 -0)
- **M** `apps/api/eslint.config.mjs` (+12 -0)
- **M** `apps/api/package.json` (+1 -0)
- **M** `apps/api/README.md` (+28 -5)

### Web

- **M** `apps/web/__tests__/erros-api.test.ts` (+4 -4)
- **A** `apps/web/__tests__/limite-requisicoes-bff.test.ts` (+35 -0)
- **M** `apps/web/lib/api.ts` (+3 -3)
- **M** `apps/web/lib/erros-api.ts` (+3 -0)
- **A** `apps/web/lib/ip-bff.ts` (+20 -0)
- **A** `apps/web/lib/limite-requisicoes-bff.ts` (+25 -0)
- **M** `apps/web/proxy.ts` (+38 -9)

### Contrato

- **M** `docs/contrato/dtos.md` (+1 -0)
- **M** `packages/contrato/openapi.yaml` (+12 -2)
- **M** `packages/contrato/src/gerado/api.d.ts` (+14 -1)

### Documentação do projeto

- **M** `docs/frontend.md` (+2 -2)
- **M** `docs/guia-desenvolvimento.md` (+8 -3)
- **M** `docs/modelo-de-dados.md` (+9 -7)
- **M** `docs/plano-de-implementacao.md` (+18 -12)

### Orquestração (fluxo de workers)

- **A** `docs/piloto-loop/orquestracao/backend/integrar-backend.ps1` (+28 -0)
- **A** `docs/piloto-loop/orquestracao/backend/plano-aceite-marco2.md` (+26 -0)
- **A** `docs/piloto-loop/orquestracao/backend/plano-m2-be-05.md` (+21 -0)
- **A** `docs/piloto-loop/orquestracao/backend/plano-m2-be-06.md` (+27 -0)
- **A** `docs/piloto-loop/orquestracao/backend/README.md` (+84 -0)
- **A** `docs/piloto-loop/orquestracao/backend/spec-comum-backend.md` (+18 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/G1-e2e-criacao-pedido.md` (+28 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/G2-validacao-contrato.md` (+28 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/P2-criar-pagamento.md` (+26 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/P3-consultar-pagamentos.md` (+22 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/P4-webhook-pagamentos.md` (+27 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/P5-cli-simular-webhook.md` (+26 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/P6-e2e-pagamentos.md` (+31 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/P7-filtro-503.md` (+16 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/Q1-relay-outbox.md` (+30 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/Q2-stream-sse.md` (+27 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/Q3-expiracao-prazo.md` (+25 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/Q4-e2e-eventos.md` (+27 -0)
- **A** `docs/piloto-loop/orquestracao/backend/tarefas/R1-update-returning.md` (+25 -0)
- **A** `docs/piloto-loop/orquestracao/backend/verificar-backend.ps1` (+50 -0)

Fora da contagem: este próprio resumo, `docs/piloto-loop/orquestracao/backend/resumo-integracao-marco2.md` (novo).
