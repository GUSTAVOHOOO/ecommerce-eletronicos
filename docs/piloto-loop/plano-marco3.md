# Plano de micro-tarefas do Marco 3 do front (`apps/web`)

Escrito em 30/11/2026 pelo orquestrador do Marco 3. Fonte: `docs/plano-de-implementacao.md` §8 (`M3-FE-01`..`M3-FE-05`, 21 testes de aceite). Branch de integração: `integracao/marco3`. Formato igual ao de `docs/piloto-loop/plano-marco2.md`.

## 1. Premissas

- A API do Marco 3 (`apps/api`) ainda não existe: o front roda contra o **stub** (`apps/web/e2e/mocks/stub-api.mjs` + Prism `--errors`).
- **Stub modular do Marco 3.** A `M3-01` cria um carregador no `stub-api.mjs` que descobre sozinho todo arquivo `apps/web/e2e/mocks/stub-m3-*.mjs` (ordem alfabética) e o coloca **antes** dos módulos do Marco 2 em `MODULOS_ROTAS` (assim `GET /pedidos` da listagem é atendido antes de `tratarRotaPedidos`). Depois disso nenhuma tarefa edita a lista de módulos. Contrato de cada módulo:
  - `export async function tratarRota({ req, res, estado, metodo, caminho, url, instance, correlationId, enviarJson, enviarProblema, lerCorpoJson })` → `true` se atendeu, `false` se a rota não é dele (mesma assinatura de `tratarRotaPedidos`);
  - opcional `export function aplicarCenario(corpo, estado)` → objeto ou `null` (entra em `MODULOS_CENARIO`, rota `POST /__cenario`);
  - uma função pura `manipular*({ metodo, caminho, query, headers, corpo, estado, agoraMs })` → `{ status, corpo } | null`, testada direto no Vitest.
- **Notificações do stub:** `stub-m3-notificacoes.mjs` (`M3-01`) exporta `registrarNotificacao(estado, usuarioIds, dados, agoraMs)`, que grava a `NotificacaoSaida` de cada usuário **e** publica o evento SSE (com `notificacaoId`) pelo `publicarEventoSse` de `stub-pagamentos.mjs` (que passa a ser exportado). Os módulos de cancelamento e logística usam essa função; ninguém mais escreve em `estado.eventosSse`. O contrato não tem `NOVO_PEDIDO_PAGO` em `TipoEventoOutbox`: a fila do Operador reage a `PEDIDO_STATUS_ALTERADO` com `statusNovo: 'PAGO'`.
- Os testes de aceite "Ponta a ponta da API" (`TC-CAR-06`, `TC-PAG-06`, `TC-PAG-07`, `TC-CAN-02`..`05`, `TC-AVA-01`, `TC-AVA-02`, `TC-NOT-02`, `TC-NOT-03`, `TC-LOG-02`..`05`, `TC-SIS-06`) são do Caio. O front entrega os de nível Playwright: `TC-PED-09`, `TC-CAN-01`, `TC-NOT-01`, `TC-LOG-01`, `TC-LEG-02`.
- Teto de **250 LOC** por tarefa (adições + remoções em `apps/web/`), um commit por tarefa.
- **Loop** (`spec-comum-m3-com-loop.md`) só nas tarefas de risco (decisão do dono): cancelamento + estorno, Linha do Tempo e `SinoNotificacoes` via SSE (`Last-Event-ID`, deduplicação), RBAC `(logistica)` e transições/ocorrências, e os E2E críticos. As demais usam `spec-comum-m3-sem-loop.md`.
- **Modelo:** Neon (`gemini-4-neon-high`) para complexas; Hydrogen (`gemini-4-hydrogen-high`) para simples.
- Não mexer em `app/(cliente)/conta/**` nem `app/(cliente)/enderecos/**`. `components/CabecalhoVitrine.tsx` só na `M3-16`, **com aviso ao dono antes**, carregando a parte interativa sob demanda (teto de 185.000 B de JS na Home).
- Armadilhas do Marco 2 que valem para todas as tarefas: Server Component nunca importa valor runtime de arquivo `'use client'`; nada de `redirect()` dentro de `executarAcaoComSessao`; rota com `notFound()` não ganha `loading.tsx`; specs E2E stateful usam `adquirirTravaStub()`/`liberarTravaStub()` + `test.describe.configure({ mode: 'serial' })` + `POST ${STUB_CONTROL_URL}/__reset`; se uma rota de ocorrência bater no `500` de `oneOf` do Prism (`P-43`), estender o contorno `TODO(P-43)` do proxy frontal do `stub-api.mjs`, sem editar `openapi.yaml`.
- Até **4 agentes em paralelo**, com arquivos disjuntos. Se aparecer falha instável por carga, baixar para 3. As levas abaixo são a ordem de dependência; uma tarefa da leva seguinte começa assim que as dependências dela estiverem integradas (não espera a leva inteira).

## 2. Levas e paralelismo

| Leva | Tarefas | Depende de |
|---|---|---|
| 0 — Fundação | `M3-01` carregador + stub de notificações · `M3-02` stub da Lista de Desejos · `M3-03` tela `/pedidos` · `M3-04` BFF + tela `/notificacoes` | — |
| 1 — Stubs de risco e detalhe | `M3-05` stub cancelamento + estorno · `M3-06` stub logística (fila, detalhe, separação) · `M3-07` stub de avaliações · `M3-08` tela `/pedidos/[id]` | `M3-01` (`M3-08` depende de `M3-03`) |
| 2 — Pedido ao vivo e cancelamento | `M3-09` Linha do Tempo ao vivo · `M3-10` cancelar pedido · `M3-11` stub logística (ocorrência, expedição, entrega) · `M3-12` tela `/lista-desejos` | `M3-08`, `M3-05`, `M3-06`, `M3-02` |
| 3 — Logística, desejos, avaliações, sino | `M3-13` grupo `(logistica)` + fila · `M3-14` botão de desejo na PDP e nos cards · `M3-15` tela `/avaliacoes` · `M3-16` `SinoNotificacoes` | `M3-06`, `M3-12`, `M3-07`, `M3-04` |
| 4 — Operação | `M3-17` fila ao vivo + iniciar separação · `M3-18` detalhe do operador + ocorrência · `M3-19` avaliar a partir do pedido · `M3-20` notificações do operador e do admin | `M3-13`, `M3-11`, `M3-15` + `M3-08`, `M3-04` + `M3-13` |
| 5 — Expedição e fluxos críticos | `M3-21` expedir + confirmar entrega · `M3-22` E2E `TC-CAN-01` · `M3-23` E2E `TC-PED-09` · `M3-24` E2E `TC-NOT-01` | `M3-18`; `M3-09`, `M3-10`; `M3-16` |
| 6 — Fechamento | `M3-25` E2E `TC-LOG-01` · `M3-26` E2E `TC-LEG-02` | `M3-17`, `M3-21`; `M3-08` |

## 3. Micro-tarefas

### Fundação do stub

1. **`M3-01` (sem loop · Neon):** **Carregador de módulos do Marco 3 + stub de Notificações**
   - **Vínculos:** `UC-COM-08`, `RN-NOT-01`..`04`, `D-27`, `D-59`, `ADR-0006`.
   - **Escopo (≤ 240 LOC):** no `stub-api.mjs`, carregador (`readdirSync` + `import()` dinâmico, top-level `await`) dos arquivos `stub-m3-*.mjs`, prefixando `tratarRota` em `MODULOS_ROTAS` e `aplicarCenario` em `MODULOS_CENARIO`; exportar `publicarEventoSse` de `stub-pagamentos.mjs` (sem mudar comportamento); criar `stub-m3-notificacoes.mjs` com `registrarNotificacao(...)` (ver §1), `GET /notificacoes` (paginado, `naoLidas` se o contrato tiver, mais recente primeiro, isolado por `usuario_id`), `PATCH /notificacoes/{notificacaoId}/leitura` (`404` para notificação de outro usuário) e `POST /notificacoes/leitura-todas` (`204`). Não tocar em `GET /notificacoes/stream` (continua no `stub-pagamentos.mjs`).
   - **Caminhos:** `apps/web/e2e/mocks/stub-api.mjs` (carregador), `apps/web/e2e/mocks/stub-pagamentos.mjs` (só o `export`), `apps/web/e2e/mocks/stub-m3-notificacoes.mjs`, `apps/web/__tests__/stub-notificacoes.test.ts`.
   - **Critério:** unitários cobrem isolamento entre dois clientes, ordenação, marcar uma/todas e evento SSE publicado com `notificacaoId`; `pnpm --filter web run e2e:stub` continua subindo e os E2E do Marco 2 não mudam.

2. **`M3-02` (sem loop · Neon):** **Stub da Lista de Desejos**
   - **Vínculos:** `UC-CAR-02`, `RN-CAR-06`, `RN-CAR-07`, `RN-CAT-08`, `D-34`.
   - **Escopo (≤ 200 LOC):** `stub-m3-lista-desejos.mjs` (contrato do módulo na §1) com `GET /lista-desejos` (paginado, cada item com produto, flag de desativado e de esgotado a partir do estado do catálogo/estoque), `POST /lista-desejos/itens` (teto 100, duplicata no formato do contrato, só `CLIENTE`) e `DELETE /lista-desejos/itens/{produtoId}`; sem reserva de estoque; `aplicarCenario` para desativar/zerar estoque de um produto se ainda não houver cenário equivalente no carrinho.
   - **Caminhos:** `apps/web/e2e/mocks/stub-m3-lista-desejos.mjs`, `apps/web/__tests__/stub-lista-desejos.test.ts`.
   - **Critério:** unitários do handler cobrem teto 100, duplicata, remoção, produto desativado/esgotado e `403` para não cliente.

### `M3-FE-01` — Meus Pedidos e cancelamento

3. **`M3-03` (sem loop · Neon):** **Tela `/pedidos` (listagem)**
   - **Vínculos:** `UC-COM-05`, `RN-PED-08`, `RN-PED-10`, `D-09`, `RNF-INT-15`.
   - **Escopo (≤ 230 LOC):** `listarMeusPedidos({ status, page })` em `lib/pedidos.ts` (`no-store`, Zod de `PedidoResumoSaida`), `app/(cliente)/pedidos/page.tsx` (Server Component, `exigirPapel('CLIENTE')`) com filtro por Status (`searchParams`), mais novo primeiro, `PaginacaoExplicita`, estado vazio e link para `/pedidos/[id]`. Seguir `docs/prototipos/pedidos.html` e `DESIGN.md`.
   - **Critério:** testes de componente para lista, vazio, filtro e paginação; status inválido na URL cai no "todos".

4. **`M3-04` (sem loop · Neon):** **BFF de Notificações + tela `/notificacoes`**
   - **Vínculos:** `UC-COM-08`, `RN-NOT-01`..`04`, `D-27`, `RNF-INT-07`.
   - **Escopo (≤ 240 LOC):** `lib/notificacoes.ts` (`listarNotificacoes`, schemas), actions `marcarNotificacaoLida` e `marcarTodasNotificacoesLidas` (via `executarAcaoComSessao`, revalidando a página), componente reutilizável `components/notificacoes/ListaNotificacoes.tsx` (recebe itens e as actions; vai ser reaproveitado pela `M3-20`) e `app/(cliente)/notificacoes/page.tsx`. Seguir `docs/prototipos/notificacoes.html`.
   - **Critério:** unitários do BFF e das actions (sucesso, `404` de recurso inacessível tratado sem quebrar a tela) e teste de componente da lista (lida/não lida, "Marcar todas como lidas").

5. **`M3-05` (com loop · Neon):** **Stub de cancelamento e estorno**
   - **Vínculos:** `UC-COM-06`, `UC-SIS-03`, `RN-CAN-01`, `RN-CAN-03`, `RN-CAN-05`, `RN-EST-04`, `RN-PRC-14`, `D-59`, `ADR-0007`.
   - **Escopo (≤ 250 LOC):** `stub-m3-pedidos-cliente.mjs` com `GET /pedidos` (listagem do cliente: `status`, `page`, `size`, mais novo primeiro, `PedidoResumoSaida`) e `POST /pedidos/{pedidoId}/cancelamento` (só `CLIENTE` dono; `AGUARDANDO_PAGAMENTO`/`PAGO`/`EM_SEPARACAO` → `CANCELADO` com histórico, devolução de estoque e do uso de cupom; estorno `SOLICITADO` quando houver pagamento `APROVADO`; idempotente sobre já `CANCELADO`; `409` em `ENVIADO`/`ENTREGUE`; `403` para outro papel); evento `PEDIDO_STATUS_ALTERADO` via `registrarNotificacao`. `aplicarCenario` com `ESTORNO_CONCLUIDO` (estorno `CONCLUIDO`, pagamento `ESTORNADO`, notificação `ESTORNO_CONCLUIDO` única mesmo se repetido) e `PEDIDO_STATUS` (força status/datas de um pedido para os E2E, ex.: `ENTREGUE` há N dias).
   - **Critério:** unitários cobrem cada status de origem, idempotência, `409`, `403`, estoque/cupom devolvidos, estorno e notificação sem duplicar.

6. **`M3-08` (com loop · Neon):** **Tela `/pedidos/[id]` (detalhe)**
   - **Vínculos:** `UC-COM-05`, `RN-PED-08`..`10`, `RN-LEG-03`, `D-13`, `D-18`, `RNF-INT-15`.
   - **Escopo (≤ 240 LOC):** `app/(cliente)/pedidos/[id]/page.tsx` com `detalharMeuPedido`: cabeçalho com status, itens e totais, endereço, Linha do Tempo do Histórico (componente `components/pedido/LinhaDoTempo.tsx`, estático nesta tarefa), situação do estorno, Transportadora + Código de Rastreio quando houver, aviso de arrependimento de 7 dias em `ENVIADO`/`ENTREGUE` e link para o comprovante. Deixar dois pontos de encaixe marcados por comentário (`{/* M3-09 */}` na Linha do Tempo e `{/* M3-10 */}` nas ações) para as tarefas seguintes. Sem `loading.tsx` (rota usa `notFound()`). Seguir `docs/prototipos/pedido-detalhe.html`.
   - **Critério:** testes de componente da Linha do Tempo e da página por status (com/sem rastreio, com estorno, prazo de 7 dias).

7. **`M3-09` (com loop · Neon):** **Linha do Tempo ao vivo via SSE**
   - **Vínculos:** `ADR-0006`, `RNF-DES-04`, `RNF-INT-07`, `RNF-CON-06`, `TC-PED-09`.
   - **Escopo (≤ 200 LOC):** ilha cliente pequena que usa `assinar()` de `lib/sse-cliente.ts` (singleton existente; não criar outro `EventSource`), filtra eventos do `pedidoId` (`PEDIDO_STATUS_ALTERADO`, `ESTORNO_CONCLUIDO`), chama `router.refresh()` (a Linha do Tempo vem do servidor, sem duplicar) e também no `aoAbrir` (reconexão), anunciando a mudança em `aria-live="polite"`.
   - **Critério:** unitários com `EventSource` falso: evento de outro pedido ignorado, sequência repetida não refaz, reconexão refaz uma vez, limpeza ao desmontar.

8. **`M3-10` (com loop · Neon):** **Cancelar pedido em até 2 cliques**
   - **Vínculos:** `UC-COM-06`, `RN-CAN-01`, `RN-CAN-05`, `RNF-INT-15`, `D-09`.
   - **Escopo (≤ 230 LOC):** action `cancelarMeuPedido` (em `app/(cliente)/pedidos/[id]/actions.ts`, sem `redirect()` no callback de `executarAcaoComSessao`), botão "Cancelar Pedido" só nos status permitidos e modal de confirmação acessível (clique 1 abre, clique 2 confirma); `409` mostra a mensagem do contrato e recarrega o pedido; sucesso revalida e anuncia.
   - **Critério:** unitários da action (sucesso, já cancelado, `409`, `403`) e teste de componente do modal (foco, Esc, 2 cliques).

### `M3-FE-02` — Lista de Desejos

9. **`M3-12` (sem loop · Neon):** **Tela `/lista-desejos`**
   - **Vínculos:** `UC-CAR-02`, `RN-CAR-06`, `RN-CAR-07`, `RN-CAT-08`, `D-34`.
   - **Escopo (≤ 240 LOC):** `lib/lista-desejos.ts` (listar + schemas), actions `removerDaListaDesejos` e `moverParaCarrinho` (reaproveitando a action de carrinho existente), `app/(cliente)/lista-desejos/page.tsx` usando `CardProduto` na variante `listaDesejos`, com "indisponível" para desativado, "esgotado" para estoque 0 (mover bloqueado nesses casos) e estado vazio.
   - **Critério:** unitários das actions e testes de componente (ativo, desativado, esgotado, vazio).

10. **`M3-14` (sem loop · Hydrogen):** **Botão de Lista de Desejos na PDP e nos cards**
    - **Vínculos:** `UC-CAR-02`, `RN-CAR-06`, `RNF-SEG-01`.
    - **Escopo (≤ 180 LOC):** action `alternarListaDesejos` e ligação do `BotaoDesejosCard` já existente em `AcoesCardProduto.tsx` na PDP e nos cards; visitante vai para o login com retorno validado; sem aumentar o JS da Home além do necessário (informar o tamanho no `worker_done`).
    - **Critério:** unitários da action (adicionar, remover, teto 100, visitante) e build verde.

### `M3-FE-03` — Avaliações

11. **`M3-07` (sem loop · Neon):** **Stub de avaliações do cliente**
    - **Vínculos:** `UC-COM-07`, `RN-AVA-01`..`05`, `D-12`.
    - **Escopo (≤ 220 LOC):** `stub-m3-avaliacoes.mjs` com `POST /produtos/{produtoId}/avaliacoes` (exige pedido `ENTREGUE` do cliente contendo o produto, nota 1–5, comentário ≤ 2.000, uma por produto), `GET /avaliacoes/minhas` e `PATCH /avaliacoes/{avaliacaoId}` (só o autor), recalculando `notaMedia`/`totalAvaliacoes` do produto só com avaliações visíveis; `aplicarCenario` `AVALIACAO_OCULTA` (com motivo). Não tocar no `GET /produtos/{id}/avaliacoes` público do `stub-api.mjs` além de ele passar a enxergar as novas avaliações, se isso couber sem editar o `stub-api.mjs`; senão registrar no `worker_done`.
    - **Critério:** unitários cobrem pedido não entregue, duplicata, validações, edição por outro cliente e recálculo da média.

12. **`M3-15` (sem loop · Neon):** **Tela `/avaliacoes` e formulário de estrelas**
    - **Vínculos:** `UC-COM-07`, `RN-AVA-03`, `RN-AVA-05`, `RNF-INT-01`.
    - **Escopo (≤ 240 LOC):** `lib/avaliacoes.ts` (listar minhas + schemas), componente `components/avaliacoes/FormAvaliacao.tsx` (estrelas com `<fieldset>`/`<legend>` + `<input type="radio">`, comentário com contador), `app/(cliente)/avaliacoes/page.tsx` listando as avaliações com edição e motivo quando ocultada.
    - **Critério:** testes de componente das estrelas pelo teclado, contador de 2.000 e avaliação oculta.

13. **`M3-19` (sem loop · Neon):** **Avaliar a partir do pedido + criar/editar**
    - **Vínculos:** `UC-COM-07`, `RN-AVA-01`, `RN-AVA-02`, `D-12`, `RNF-INT-15`.
    - **Escopo (≤ 220 LOC):** actions `criarAvaliacao`/`editarAvaliacao` com `updateTag` da PDP, ação "Avaliar" por item em `/pedidos/[id]` quando `ENTREGUE` (abre o `FormAvaliacao`), ligação da edição em `/avaliacoes`.
    - **Critério:** unitários das actions (sucesso, `409` duplicata vira edição, `422`), revalidação da tag da PDP.

### `M3-FE-04` — Notificações e sino

14. **`M3-16` (com loop · Neon):** **`SinoNotificacoes` no cabeçalho** *(avisar o dono antes: mexe em `CabecalhoVitrine.tsx`)*
    - **Vínculos:** `UC-COM-08`, `RN-NOT-01`, `D-27`, `ADR-0006`, `RNF-DES-04`, `RNF-INT-07`.
    - **Escopo (≤ 240 LOC):** contador de não lidas renderizado no servidor (só para sessão autenticada), em `aria-live="polite"`; ilha cliente carregada sob demanda que assina o SSE (`lib/sse-cliente.ts`) e incrementa/recarrega o contador, refaz a contagem no `aoAbrir` (reconexão limpa, sem duplicar); popover das últimas notificações carregado só ao abrir (`dynamic`/lazy), com link para `/notificacoes`.
    - **Critério:** unitários do contador e da ilha (incremento, deduplicação, reconexão); build verde e JS da Home ≤ 185.000 B informado no `worker_done`.

15. **`M3-20` (sem loop · Hydrogen):** **Notificações do Operador e do Administrador**
    - **Vínculos:** `UC-COM-08`, `RN-NOT-02`, `RN-NOT-03`.
    - **Escopo (≤ 150 LOC):** `app/(logistica)/operacao/notificacoes/page.tsx` e `app/(admin)/admin/notificacoes/page.tsx` (`exigirPapel('ADMINISTRADOR')`) reaproveitando `ListaNotificacoes` e as actions da `M3-04`.
    - **Critério:** testes de componente por papel; acesso com papel errado vai para `/acesso-negado`.

### `M3-FE-05` — Operador Logístico

16. **`M3-06` (com loop · Neon):** **Stub de logística: fila, detalhe e separação**
    - **Vínculos:** `UC-LOG-01`, `UC-LOG-02`, `RN-LOG-01`, `RN-LOG-02`, `RN-LOG-06`, `D-17`, `D-28`.
    - **Escopo (≤ 250 LOC):** `stub-m3-logistica.mjs` com `GET /operacao/pedidos` (FIFO de `PAGO` e `EM_SEPARACAO` por `pagoEm`, flag `atrasado` > 2 dias úteis em `America/Sao_Paulo` numa função pura exportada, flag de ocorrência aberta), `GET /operacao/pedidos/{pedidoId}` e `POST /operacao/pedidos/{pedidoId}/separacao` (`PAGO` → `EM_SEPARACAO`; `409` se já em separação/ocorrência aberta); só `OPERADOR_LOGISTICO` (`403` para os demais). Na aprovação de pagamento (`stub-pagamentos.mjs`), avisar os operadores com `PEDIDO_STATUS_ALTERADO` (`statusNovo: 'PAGO'`) via `registrarNotificacao`. `aplicarCenario` `PEDIDO_ATRASADO` (recua `pagoEm`).
    - **Critério:** unitários cobrem FIFO, dias úteis (sexta → segunda, fuso), corrida de dois operadores (`409`) e RBAC.

17. **`M3-11` (com loop · Neon):** **Stub de logística: ocorrência, expedição e entrega**
    - **Vínculos:** `UC-LOG-03`, `UC-LOG-04`, `RN-LOG-03`..`05`, `RN-CAN-04`, `RN-NOT-03`, `D-18`, `D-62`.
    - **Escopo (≤ 250 LOC):** `stub-m3-logistica-acoes.mjs` (reaproveita helpers exportados da `M3-06`) com `POST .../ocorrencias` (sem mudar status, máximo 1 aberta, notifica administradores com `OCORRENCIA_ABERTA`), `POST .../expedicao` (Transportadora da lista fixa + Código de Rastreio imutável; `409` com ocorrência aberta ou pedido cancelado) e `POST .../entrega` (`ENVIADO` → `ENTREGUE`, idempotente). Evento de status ao cliente via `registrarNotificacao`. Se o Prism devolver `500` de `oneOf` nos `409` de ocorrência, estender o contorno `TODO(P-43)` do proxy frontal do `stub-api.mjs`.
    - **Critério:** unitários cobrem limite de ocorrência, trava de expedição, imutabilidade do rastreio, entrega dupla e RBAC.

18. **`M3-13` (com loop · Neon):** **Grupo `(logistica)` + fila `/operacao/pedidos`**
    - **Vínculos:** `UC-LOG-01`, `RN-LOG-06`, `D-28`, `RNF-INT-01`, `RNF-INT-03`.
    - **Escopo (≤ 240 LOC):** `app/(logistica)/layout.tsx` com `exigirPapel('OPERADOR_LOGISTICO')` e navegação da operação; `lib/operacao.ts` (listar/detalhar + schemas); `app/(logistica)/operacao/pedidos/page.tsx` com a fila FIFO, marcador visual **e** textual de atraso, bloqueio visual de pedido com ocorrência aberta e paginação. Seguir `docs/prototipos/operador.html`.
    - **Critério:** testes de componente (atrasado, com ocorrência, vazio) e RBAC (cliente e visitante barrados).

19. **`M3-17` (com loop · Neon):** **Fila ao vivo + iniciar separação**
    - **Vínculos:** `UC-LOG-01`, `UC-LOG-02`, `RN-LOG-01`, `ADR-0006`, `RNF-DES-04`.
    - **Escopo (≤ 200 LOC):** ilha cliente na fila que assina o SSE e faz `router.refresh()` em `PEDIDO_STATUS_ALTERADO` (`statusNovo` `PAGO`, `CANCELADO`) e no `aoAbrir`, anunciando "novo pedido pago" em `aria-live`; action `iniciarSeparacao` com tratamento do `409` (outro operador já iniciou / ocorrência aberta).
    - **Critério:** unitários da ilha e da action.

20. **`M3-18` (com loop · Neon):** **Detalhe do operador + registrar ocorrência**
    - **Vínculos:** `UC-LOG-02`, `UC-LOG-03`, `RN-LOG-02`, `RN-LOG-03`, `D-17`.
    - **Escopo (≤ 240 LOC):** `app/(logistica)/operacao/pedidos/[id]/page.tsx` (itens, endereço, histórico, ocorrência aberta em destaque), botão iniciar separação (reusa a action da `M3-17`) e formulário de ocorrência (`estoque_divergente`/`avaria`/`endereco_invalido` + descrição) com erros do contrato. Deixar encaixe `{/* M3-21 */}` para expedição/entrega.
    - **Critério:** testes de componente e unitários da action de ocorrência (limite de 1 aberta).

21. **`M3-21` (com loop · Neon):** **Expedir + confirmar entrega**
    - **Vínculos:** `UC-LOG-04`, `RN-LOG-04`, `RN-LOG-05`, `D-18`, `D-62`.
    - **Escopo (≤ 230 LOC):** formulário de expedição (Transportadora da lista fixa + Código de Rastreio, aviso explícito de imutabilidade e confirmação) e botão de confirmar entrega manual, com actions e tratamento dos `409` (ocorrência aberta, cancelado, já entregue).
    - **Critério:** unitários das actions e teste de componente do aviso de imutabilidade.

### Fluxos críticos Playwright (`D-38`)

22. **`M3-22` (com loop · Neon):** **E2E `TC-CAN-01`** — cliente compra (pagamento aprovado pelo `/__webhook`), abre `/pedidos/[id]`, cancela em 2 cliques, vê a Linha do Tempo e o estorno `SOLICITADO`; `ESTORNO_CONCLUIDO` pelo `/__cenario` gera notificação; estoque devolvido conferido; zero violações axe. `apps/web/e2e/cancelamento.spec.ts`.
23. **`M3-23` (com loop · Neon):** **E2E `TC-PED-09`** — `/pedidos` com filtro, comprovante, ações por status, mudança de status ao vivo com reconexão SSE (`Last-Event-ID`) sem duplicar itens da Linha do Tempo e aviso de 7 dias em `ENTREGUE`. `apps/web/e2e/meus-pedidos.spec.ts`.
24. **`M3-24` (com loop · Neon):** **E2E `TC-NOT-01`** — contador do sino atualizado em ≤ 2 s em `aria-live`; cliente B não vê nada do cliente A; marcar todas zera o contador. `apps/web/e2e/notificacoes.spec.ts`.
25. **`M3-25` (com loop · Neon):** **E2E `TC-LOG-01`** — operador vê a fila FIFO, o atrasado marcado, o bloqueio de ocorrência e um pedido recém-pago chegando ao vivo; RBAC do cliente. `apps/web/e2e/operacao-fila.spec.ts`.
26. **`M3-26` (sem loop · Hydrogen):** **E2E `TC-LEG-02`** — PDP com preço à vista em destaque, parcelamento e garantia legal de 90 dias + contratual; arrependimento de 7 dias no pedido `ENTREGUE`. `apps/web/e2e/exibicao-legal.spec.ts`.

## 4. Métricas

Uma linha por tarefa em `docs/piloto-loop/metricas-marco3.csv` (mesmo cabeçalho de `metricas-marco2.csv`): `tarefa,modo,modelo,inicio,fim_integracao,lead_time_min,voltas_verify_tarefa,duracao_agente_min,loc,aprovado_primeira,testes_instaveis,obs`. Traços em `docs/piloto-loop/tracos-M3.md`. Regra de rollback: mediana do lead time acima de 18,7 min sem o loop barrar defeito relevante → avisar o dono.
