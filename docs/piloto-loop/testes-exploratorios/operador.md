# Relatório de Teste Exploratório — Operador Logístico (`operador`)

- **Data:** 2026-12-01
- **Papel testado:** Operador Logístico (`operador@loja-eletronicos.local` / `OperadorDev2026!`)
- **Escopo:** Marco 4 — Fluxos do Operador Logístico em `apps/web` contra o stub + Prism (`PLAYWRIGHT_PORT=3247`, `PRISM_PORT=5094`, `STUB_API_PORT=5095`)
- **Projetos Playwright executados:** `desktop` (`1280×800`, 6/6 specs passando) e `mobile` (`375×812`, 6/6 specs passando)
- **Especificação executada:** [operador.spec.ts.txt](operador.spec.ts.txt)

## Resumo

| Status | Quantidade |
|---|---:|
| **OK** | 14 |
| **FALHA** | 4 |
| **BLOQUEADO** | 1 |
| **Total** | **19** |

---

## Resultados por fluxo

| # | UC / TC | Fluxo | Passos resumidos | Esperado | Obtido | Status | Evidência |
|---|---|---|---|---|---|---|---|
| 1 | `TC-CON-05` | Login padrão do Operador | Entrar em `/login` com `operador@loja-eletronicos.local` e navegar para `/operacao/pedidos` | Autentica via cookie `HttpOnly` e permite acesso à fila (queda em `/conta` é conhecida em M4-FIX-04) | Autenticou em `/conta` e abriu `/operacao/pedidos` normalmente via URL | **OK** | — |
| 2 | `TC-CON-08` | Troca de senha obrigatória (Operador) | Criar Operador com senha temporária, logar, tentar ir para `/operacao/pedidos`, tentar senha de 11 chars e salvar senha de 17 chars | Bloqueia `/operacao/pedidos`, recusa `< 12` chars e libera acesso após troca | Redirecionou para `/trocar-senha-obrigatoria`, recusou 11 chars e liberou `/operacao/pedidos` após troca | **OK** | [01-troca-senha-obrigatoria-validacao.png](operador/01-troca-senha-obrigatoria-validacao.png) |
| 3 | `UC-LOG-01` (2a) | Fila vazia | Abrir `/operacao/pedidos` sem pedidos pagos | Exibe estado vazio informando chegada automática via SSE | Exibiu `"Fila de separação vazia"` (ver defeito menor sobre ausência de atalho para Enviados no card vazio) | **OK** | [02-fila-vazia.png](operador/02-fila-vazia.png) |
| 4 | `UC-LOG-01`, `TC-LOG-01`, `RN-LOG-06` | Fila FIFO e pedido atrasado | Criar 23 pedidos, marcar 2 atrasados (`3` e `5` dias úteis) e abrir `/operacao/pedidos` em desktop e mobile | Lista FIFO (5 dias antes de 3 dias) com destaque visual/textual de atraso e sem botão cancelar | Ordem FIFO correta, borda e selo `"Atrasado: mais de 2 dias úteis"`, zero overflow mobile (ver defeito de card sem resumo de itens/CEP) | **OK** | [03-fila-fifo-atrasados-pag1.png](operador/03-fila-fifo-atrasados-pag1.png), [20-mobile-fila.png](operador/20-mobile-fila.png) |
| 5 | `UC-LOG-01`, `UC-LOG-04` | Filtros por status na fila | Clicar nos filtros `Fila ativa`, `Pago`, `Em Separação` e `Enviado` | Filtra corretamente por status e exibe transportadora/rastreio em `Enviado` | Filtros existentes funcionaram (`19`, `2`, `1` itens); ausência de filtro `Entregue`/`Atrasado`/`Ocorrência` registrada em Defeitos | **OK** | [04-fila-filtro-enviado.png](operador/04-fila-filtro-enviado.png) |
| 6 | `RNF-INT-14` | Paginação e página fora do intervalo | Navegar para página 2 (`21` itens, `20`/página) e depois acessar `?page=99` | Página 2 exibe o 21º item; `?page=99` exibe a última página válida | Página 2 exibiu 1 item corretamente, mas `?page=99` manteve a URL e exibiu `"Fila de separação vazia"` | **FALHA** | [03-fila-fifo-atrasados-pag1.png](operador/03-fila-fifo-atrasados-pag1.png) |
| 7 | `UC-LOG-01`, `DESIGN.md` §6.6 | Detalhe do pedido operacional | Abrir `/operacao/pedidos/[id]` de pedido atrasado | Exibe itens/quantidades, endereço completo, linha do tempo, prazo e atraso, sem dados financeiros nem cancelamento | Exibiu todos os campos operacionais esperados em desktop e mobile sem botão cancelar | **OK** | [05-detalhe-pedido-atrasado.png](operador/05-detalhe-pedido-atrasado.png), [21-mobile-detalhe.png](operador/21-mobile-detalhe.png) |
| 8 | `UC-LOG-01`, `TC-LOG-02` | Iniciar separação | Clicar em `"Iniciar separação"` no detalhe de pedido `PAGO` | Transiciona para `EM_SEPARACAO`, grava histórico com `Operador Logístico` e abre formulário de expedição | Transicionou, exibiu alerta de sucesso, atualizou linha do tempo e exibiu `Expedir Pedido` | **OK** | [06-separacao-iniciada.png](operador/06-separacao-iniciada.png) |
| 9 | `UC-LOG-01` (6a), `TC-LOG-02` | Iniciar separação concorrente (`409`) | Abrir pedido `PAGO`, assumir separação via API por outro operador e clicar em `"Iniciar separação"` | Recebe `409`, atualiza tela e informa que outro operador já iniciou | Exibiu alerta `"Outro operador já iniciou a separação deste pedido."` e atualizou o status | **OK** | [07-separacao-409-concorrente.png](operador/07-separacao-409-concorrente.png) |
| 10 | `UC-LOG-03`, `TC-LOG-04` | Expedir pedido (validação, lista fixa e 2 passos) | Validar campos vazios, conferir 4 transportadoras, abrir diálogo, clicar `"Revisar dados"`, depois `"Confirmar expedição"` | Exige transportadora fixa e rastreio >= 3 chars, alerta imutabilidade em 2 passos, muda para `ENVIADO` e oculta formulário/ocorrência | Tudo conforme esperado; exibiu `Transporte e Rastreio` com `Jadlog · JD987654321BR` e ocultou `Registrar Ocorrência` | **OK** | [08-expedicao-confirmacao-dialogo.png](operador/08-expedicao-confirmacao-dialogo.png), [09-pedido-enviado.png](operador/09-pedido-enviado.png) |
| 11 | `UC-LOG-03` (4a) | Expedir pedido cancelado concorrentemente (`409`) | Abrir pedido `EM_SEPARACAO`, cancelar pelo cliente na API e clicar `"Confirmar expedição"` | Exibe banner `409` informando cancelamento e orientando devolver produtos à prateleira | `revalidatePath` trocou status para `Cancelado` e `FormExpedicao` retornou `null`, ocultando `errors.root` sem alerta algum | **FALHA** | [10-expedicao-409-cancelado.png](operador/10-expedicao-409-cancelado.png) |
| 12 | `UC-LOG-04`, `TC-LOG-05` | Confirmar entrega manual e idempotência | Clicar `"Confirmar entrega"`, testar `"Voltar"`, confirmar `"Sim, confirmar entrega"` e repetir via API | Exige confirmação de status final, permite desistir, muda para `ENTREGUE` e é idempotente (`200`) | Exibiu `"Entrega confirmada (status final)"`, removeu botão e API respondeu `200` idempotente | **OK** | [11-entrega-confirmada.png](operador/11-entrega-confirmada.png) |
| 13 | `UC-LOG-02`, `TC-LOG-03` | Registrar ocorrência e travar pedido | Validar campos vazios, registrar `ESTOQUE_DIVERGENTE` em `PAGO` e `AVARIA` em `EM_SEPARACAO`; testar 2ª ocorrência na API | Mantém status do pedido, bloqueia separação/expedição na fila e detalhe, e retorna `409 OCORRENCIA_JA_ABERTA` | Tudo conforme esperado; badge `"Ocorrência aberta — separação bloqueada"` na fila e `409` na API | **OK** | [12-ocorrencia-registrada-bloqueio.png](operador/12-ocorrencia-registrada-bloqueio.png) |
| 14 | `UC-LOG-02` (4a) | Registrar ocorrência em pedido cancelado concorrentemente (`409`) | Abrir pedido `PAGO`, cancelar pelo cliente na API e submeter `"Registrar Ocorrência"` | Exibe alerta `409` informando que o pedido foi cancelado | `revalidatePath` trocou status para `Cancelado` e `FormOcorrencia` retornou `null`, ocultando `errors.root` sem alerta | **FALHA** | — |
| 15 | `UC-ADM-09`, `TC-ADM-12` | Resolução de ocorrência + retomada + `409 OCORRENCIA_JA_RESOLVIDA` | Admin libera `oc1`, testa `409` com cenário `OCORRENCIA_JA_RESOLVIDA` em `oc2`, cancela `oc3`; operador retoma `pedOc1` | Operador vê histórico resolvido e retoma `pedOc1`; `pedOc3` sai da fila; `409` no admin exibe resolução existente | Todos os três desfechos funcionaram corretamente no navegador | **OK** | [13-ocorrencia-resolvida-liberada.png](operador/13-ocorrencia-resolvida-liberada.png), [14-ocorrencia-409-ja-resolvida.png](operador/14-ocorrencia-409-ja-resolvida.png) |
| 16 | `UC-LOG-01` (2a), `TC-LOG-01` | Atualização ao vivo da fila via SSE | Abrir `/operacao/pedidos` vazio e aprovar 2 pagamentos PIX via `/__webhook` | Stream `/api/notificacoes/stream` conecta e novos pedidos aparecem na fila sem reload com anúncio `aria-live` | Novos pedidos `#100001` e `#100002` surgiram na fila em `< 5s` sem recarregar a página | **OK** | [15-sse-fila-sem-sino.png](operador/15-sse-fila-sem-sino.png) |
| 17 | `TC-LOG-01`, `UC-SIS-04` | Sino de notificações nas telas do Operador | Verificar cabeçalho de `/operacao/pedidos` e `/operacao/notificacoes` (e comparar com `/conta`) | Sino visível no cabeçalho operacional incrementando em tempo real via SSE | `(logistica)/layout.tsx` não renderiza `<SinoNotificacoes />`; o sino só aparece quando o Operador abre `/conta` | **FALHA** | [15-sse-fila-sem-sino.png](operador/15-sse-fila-sem-sino.png), [17-conta-com-sino.png](operador/17-conta-com-sino.png) |
| 18 | `UC-SIS-04`, `TC-NOT-02` | Página `/operacao/notificacoes` (leitura e marcação) | Navegar para `/operacao/notificacoes`, filtrar `Não lidas` e marcar notificações como lidas | Lista notificações `PEDIDO_PAGO` do operador, permite marcar individual e todas como lidas e abrir pedido | Página e filtros renderizam em claro/escuro/mobile, mas o stub (`stub-pagamentos.mjs:53`) não grava em `estado.notificacoes` ao aprovar pagamento (`0` itens em `GET /notificacoes`), bloqueando o teste de leitura na UI | **BLOQUEADO** | [16-operacao-notificacoes.png](operador/16-operacao-notificacoes.png), [18-notificacoes-tema-escuro.png](operador/18-notificacoes-tema-escuro.png), [22-mobile-notificacoes.png](operador/22-mobile-notificacoes.png) |
| 19 | `TC-SEG-03`, `RN-CAN-04` | Acesso negado (RBAC) em `/admin/*`, rotas de cliente e cancelamento API | Acessar 10 rotas `/admin/*`, 6 rotas de cliente (`/enderecos`, `/pedidos`, `/lista-desejos`, `/avaliacoes`, `/notificacoes`, `/checkout`) e chamar `POST .../cancelamento` | Redireciona todas as rotas para `/acesso-negado` e retorna `403` na API de cancelamento | Todas as 16 rotas restritas redirecionaram para `/acesso-negado` e a API retornou `403` (nota: `/carrinho` abriu normalmente por estar no grupo `(loja)` público) | **OK** | [19-acesso-negado-admin.png](operador/19-acesso-negado-admin.png) |

---

## Defeitos

### 1. [Alta] Sino de Notificações ausente no cabeçalho da área operacional (`/operacao/*`)
- **Passos para reproduzir:**
  1. Autenticar como `operador@loja-eletronicos.local` (`OperadorDev2026!`).
  2. Navegar para `/operacao/pedidos` ou `/operacao/notificacoes`.
  3. Inspecionar o cabeçalho superior direito (`Área Operacional`).
- **Esperado:** O cabeçalho do Operador Logístico deve exibir o sino de Notificações conectado ao SSE, incrementando o contador quando um novo Pedido passa a `Pago` e abrindo o popover com link para `/operacao/notificacoes` e `/operacao/pedidos/[id]`.
- **Obtido:** O cabeçalho operacional exibe apenas nome/papel, alternador de tema e botão `"Sair"`. O sino só aparece se o Operador visitar `/conta` (que usa `CabecalhoVitrine`), onde inclusive recebe o evento SSE e aponta corretamente para `/operacao/notificacoes`.
- **Fonte:** [`docs/requisitos/casos-de-teste.md#L795`](../../../docs/requisitos/casos-de-teste.md#L795) (`TC-LOG-01`), [`docs/casos-de-uso/06-sistema.md#L214`](../../../docs/casos-de-uso/06-sistema.md#L214) (`UC-SIS-04`).
- **Arquivo suspeito:** [`apps/web/app/(logistica)/layout.tsx#L12-L22`](../../../apps/web/app/(logistica)/layout.tsx#L12-L22) (não renderiza [`SinoNotificacoes`](../../../apps/web/components/notificacoes/SinoNotificacoes.tsx#L7-L20), embora o componente já possua o mapeamento `OPERADOR_LOGISTICO: '/operacao/notificacoes'`).
- **Evidência:** [15-sse-fila-sem-sino.png](operador/15-sse-fila-sem-sino.png) vs [17-conta-com-sino.png](operador/17-conta-com-sino.png).

### 2. [Alta] `FormExpedicao` desaparece e suprime mensagem de erro `409` ao expedir pedido recém-cancelado
- **Passos para reproduzir:**
  1. Como Operador, abrir `/operacao/pedidos/[id]` de um pedido `EM_SEPARACAO`.
  2. Antes de confirmar a expedição, o Cliente ou Administrador cancela o pedido (`POST /pedidos/{id}/cancelamento`).
  3. Preencher Transportadora e Código de Rastreio, clicar `"Expedir pedido"` e confirmar em `"Confirmar expedição"`.
- **Esperado:** Exibir banner `role="alert"` informando que o pedido foi cancelado durante a separação e orientando o Operador a não despachar o pacote e devolver os produtos à prateleira, enquanto atualiza o status exibido para `Cancelado`.
- **Obtido:** A Server Action `expedirPedido` chama `revalidar(caminhoPedido)` (`revalidatePath`), o servidor re-renderiza a página com `status = 'CANCELADO'`, `permitido` passa a `false` em `FormExpedicao` e o componente retorna `null` porque a guarda verifica apenas `if (!permitido && !anuncio)` (esquecendo `&& !errors.root`). O usuário vê apenas o badge mudar para `Cancelado`, sem nenhum aviso de erro ou instrução.
- **Fonte:** [`docs/casos-de-uso/05-logistica.md#L141-L143`](../../../docs/casos-de-uso/05-logistica.md#L141-L143) (`UC-LOG-03`, extensões 4a–4c), [`DESIGN.md#L884`](../../../DESIGN.md#L884) (§6.6).
- **Arquivo suspeito:** [`apps/web/components/operacao/FormExpedicao.tsx#L18-L19`](../../../apps/web/components/operacao/FormExpedicao.tsx#L18-L19) e [`apps/web/app/(logistica)/operacao/pedidos/actions.ts#L78`](../../../apps/web/app/(logistica)/operacao/pedidos/actions.ts#L78) (comparar com [`BotaoIniciarSeparacao.tsx#L21`](../../../apps/web/components/operacao/BotaoIniciarSeparacao.tsx#L21), que verifica `&& !erro`).
- **Evidência:** [10-expedicao-409-cancelado.png](operador/10-expedicao-409-cancelado.png).

### 3. [Média] `FormOcorrencia` desaparece e suprime mensagem de erro `409` ao registrar ocorrência em pedido recém-cancelado
- **Passos para reproduzir:**
  1. Como Operador, abrir `/operacao/pedidos/[id]` de um pedido `PAGO` ou `EM_SEPARACAO`.
  2. Antes de submeter o formulário de ocorrência, o Cliente ou Administrador cancela o pedido.
  3. Selecionar tipo, preencher descrição e clicar em `"Registrar Ocorrência"`.
- **Esperado:** Exibir alerta informando que o pedido foi cancelado e nada foi gravado, atualizando o pedido para `Cancelado`.
- **Obtido:** A Server Action `registrarOcorrencia` chama `revalidar(caminhoPedido)`, a página re-renderiza com `status = 'CANCELADO'` e `FormOcorrencia` retorna `null` em `if (!permitido && !sucesso)` sem checar `&& !errors.root`, suprimindo o alerta de conflito.
- **Fonte:** [`docs/casos-de-uso/05-logistica.md#L88`](../../../docs/casos-de-uso/05-logistica.md#L88) (`UC-LOG-02`, extensão 4a).
- **Arquivo suspeito:** [`apps/web/components/operacao/FormOcorrencia.tsx#L17-L18`](../../../apps/web/components/operacao/FormOcorrencia.tsx#L17-L18) e [`apps/web/app/(logistica)/operacao/pedidos/actions.ts#L48`](../../../apps/web/app/(logistica)/operacao/pedidos/actions.ts#L48).

### 4. [Média] Card da fila (`/operacao/pedidos`) omite resumo de produtos/quantidades e destino (cidade/UF e CEP)
- **Passos para reproduzir:**
  1. Abrir `/operacao/pedidos` com pedidos pagos na fila.
  2. Inspecionar os cards listados na fila FIFO.
- **Esperado:** Exibir lista resumida de produtos e quantidades (ex.: `2× Hub USB-C...`) e resumo do destino (cidade/UF e CEP).
- **Obtido:** O card exibe apenas número do pedido, badge de status, selo de atraso/ocorrência, data de pagamento e contagem agregada (`1 item`, `2 itens`). Isso decorre também de o schema OpenAPI `PedidoOperacaoResumoSaida` não retornar itens nem cidade/UF/CEP na listagem.
- **Fonte:** [`DESIGN.md#L870-L872`](../../../DESIGN.md#L870-L872) (§6.6).
- **Arquivos suspeitos:** [`apps/web/components/operacao/FilaOperacao.tsx#L38-L41`](../../../apps/web/components/operacao/FilaOperacao.tsx#L38-L41) e [`packages/contrato/openapi.yaml#L7093-L7140`](../../../packages/contrato/openapi.yaml#L7093-L7140) (`PedidoOperacaoResumoSaida`).
- **Evidência:** [03-fila-fifo-atrasados-pag1.png](operador/03-fila-fifo-atrasados-pag1.png).

### 5. [Baixa] Filtros faltantes na fila (`Entregue`, `Atrasado`, `Ocorrência aberta`) e estado vazio sem atalho rápido
- **Passos para reproduzir:**
  1. Abrir `/operacao/pedidos` (vazio e populado).
  2. Observar os filtros disponíveis na barra e dentro do card de estado vazio.
- **Esperado:** Estado vazio com filtro rápido para consultar `Enviados`/`Entregues`, além de acesso aos filtros operacionais disponíveis na API (`atrasado`, `ocorrenciaAberta`) e pedidos `Entregues`.
- **Obtido:** A barra possui apenas `"Fila ativa"`, `"Pago"`, `"Em Separação"` e `"Enviado"`. Não existe filtro na UI para pedidos `Entregue` (dificultando consultar pedidos já entregues após sair da lista de `Enviado`), nem filtros para `atrasado=true` / `ocorrenciaAberta=true` já suportados no contrato OpenAPI `GET /operacao/pedidos`. No estado vazio da fila ativa, não há botão/link rápido dentro do card para `Enviado`.
- **Fonte:** [`DESIGN.md#L887`](../../../DESIGN.md#L887) (§6.6), [`packages/contrato/openapi.yaml#L2131-L2140`](../../../packages/contrato/openapi.yaml#L2131-L2140).
- **Arquivos suspeitos:** [`apps/web/components/operacao/FilaOperacao.tsx#L11-L31`](../../../apps/web/components/operacao/FilaOperacao.tsx#L11-L31) e [`apps/web/app/(logistica)/operacao/pedidos/page.tsx#L13-L14`](../../../apps/web/app/(logistica)/operacao/pedidos/page.tsx#L13-L14).
- **Evidência:** [02-fila-vazia.png](operador/02-fila-vazia.png).

### 6. [Baixa] Paginação além da última página (`/operacao/pedidos?page=99`) exibe estado vazio
- **Passos para reproduzir:**
  1. Com 21 pedidos na fila ativa (2 páginas), navegar para `/operacao/pedidos?page=99`.
- **Esperado:** Exibir a última página válida (página 2), seguindo o comportamento especificado no sistema para paginação fora do intervalo.
- **Obtido:** A página mantém `?page=99`, a API retorna `itens: []` com `total: 21`, e a UI exibe `"Mostrando 0 de 21 pedidos"` + `"Fila de separação vazia"` sem controles de paginação para voltar.
- **Fonte:** [`docs/requisitos/casos-de-teste.md#L45-L46`](../../../docs/requisitos/casos-de-teste.md#L45-L46) (`TC-CAT-02`, padrão de página além do total).
- **Arquivos suspeitos:** [`apps/web/app/(logistica)/operacao/pedidos/page.tsx#L14`](../../../apps/web/app/(logistica)/operacao/pedidos/page.tsx#L14) e [`apps/web/components/operacao/FilaOperacao.tsx#L25-L31`](../../../apps/web/components/operacao/FilaOperacao.tsx#L25-L31).

### 7. [Baixa — Stub] Stub não persiste notificação de `PEDIDO_PAGO` para o Operador em `GET /notificacoes`
- **Passos para reproduzir:**
  1. Aprovar pedido PIX via `POST /__webhook` (`PAGAMENTO_APROVADO`).
  2. Autenticar como Operador Logístico e abrir `/operacao/notificacoes` (ou consultar `GET /notificacoes`).
- **Esperado:** O evento de pedido pago deve gerar uma notificação persistida para os Operadores Logísticos ativos além do quadro SSE.
- **Obtido:** `aprovarPedido` no stub chama `publicarEventoSse` diretamente (sem chamar `registrarNotificacao`), de modo que o evento chega ao vivo via SSE, mas `GET /notificacoes` retorna `0` itens e `/operacao/notificacoes` fica sempre vazia no stub.
- **Fonte:** [`docs/casos-de-uso/06-sistema.md#L209`](../../../docs/casos-de-uso/06-sistema.md#L209) (`UC-SIS-04`).
- **Arquivo suspeito:** [`apps/web/e2e/mocks/stub-pagamentos.mjs#L53`](../../../apps/web/e2e/mocks/stub-pagamentos.mjs#L53) vs [`apps/web/e2e/mocks/stub-m3-notificacoes.mjs#L46-L59`](../../../apps/web/e2e/mocks/stub-m3-notificacoes.mjs#L46-L59).
- **Evidência:** [16-operacao-notificacoes.png](operador/16-operacao-notificacoes.png).

---

## Não coberto

- **Marcação individual e em lote de notificações na página `/operacao/notificacoes` com dados reais de `PEDIDO_PAGO`:** bloqueado na execução contra o stub pelo defeito #7 (`stub-pagamentos.mjs:53` não popula `estado.notificacoes` para o Operador). O estado vazio, filtros `Todas`/`Não lidas`, link de retorno e tema escuro foram verificados na UI; o componente compartilhado `ListaNotificacoes` e o endpoint `/notificacoes` funcionam em si (já validados no fluxo de Cliente), restando validar apenas com a API real ou ajuste do stub.
- **Navegador `firefox` e `webkit`:** `webkit` não está instalado no ambiente (restrição conhecida); os testes completos foram rodados em `desktop` (Chromium `1280×800`) e `mobile` (Chromium `375×812`).
- **Reconexão SSE com `Last-Event-ID` após queda de rede específica na tela `/operacao/pedidos`:** não foi simulada queda forçada de rede na fila operacional (apenas conexão contínua e recepção em tempo real em `AtualizadorFilaAoVivo` e `SinoAoVivo`).
- **Testes de erro `503` / `500` de BFF (`error.tsx`) e `404` de `/operacao/pedidos/[uuid-inexistente]`:** não priorizados dentro do orçamento de tempo/escopo.
