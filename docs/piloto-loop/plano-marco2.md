# Plano de micro-tarefas do Marco 2 do front (`apps/web`)

Escrito em 30/11/2026 pelo orquestrador do Marco 2. Fonte: `docs/plano-de-implementacao.md` §7 (`M2-FE-01`..`M2-FE-05`, 27 testes de aceite). Branch de integração: `integracao/marco2`. Formato igual ao de `docs/piloto-loop/baseline-marco1.md` §3.

## 1. Premissas

- A API do Marco 2 (`apps/api`) ainda não existe: o front roda contra o **stub** (`apps/web/e2e/mocks/stub-api.mjs` + Prism). As rotas novas do stub entram em **arquivos próprios** (`e2e/mocks/stub-carrinho.mjs`, `stub-pedidos.mjs`, `stub-pagamentos.mjs`) para que agentes em paralelo não disputem o `stub-api.mjs` (2.630 linhas).
- Os testes de aceite "Ponta a ponta da API" (`TC-CAR-01`, `TC-PED-02`..`08`, `TC-PAG-02`, `TC-PAG-04`, `TC-PAG-05`, `TC-SIS-*`) são do Caio. O front entrega os de nível Playwright: `TC-CAR-03`, `TC-CAR-05`, `TC-PED-10`, `TC-PED-11`, `TC-PAG-01`, `TC-PAG-03`.
- Teto de **250 LOC** por tarefa (adições + remoções em `apps/web/`), um commit por tarefa.
- **Loop** (`spec-comum-m2-com-loop.md`) só nas tarefas de risco: pagamento, checkout, `Idempotency-Key`/409, SSE e união de carrinhos. As demais usam `spec-comum-m2-sem-loop.md`.
- **Modelo:** Neon (`gemini-4-neon-high`) para complexas; Hydrogen (`gemini-4-hydrogen-high`) para simples.
- Não mexer em `app/(cliente)/conta/**` nem `app/(cliente)/enderecos/**` (redesenho do Marco 1). `components/CabecalhoVitrine.tsx` só na `M2-09`, com aviso ao dono.
- Até **4 agentes em paralelo**, com arquivos disjuntos. Se aparecer falha instável por carga, baixar para 3.

## 2. Levas e paralelismo

| Leva | Tarefas em paralelo | Depende de |
|---|---|---|
| 0 — Fundação | `M2-01` stub carrinho · `M2-02` BFF carrinho · `M2-03` utilitários de cartão/dinheiro · `M2-15` `Idempotency-Key` | — |
| 1 — Carrinho | `M2-04` stub pedidos · `M2-05` tela `/carrinho` · `M2-06` actions do carrinho · `M2-08` união de carrinhos | `M2-01`, `M2-02` |
| 1b | `M2-07` cupom e frete · `M2-09` contador no cabeçalho · `M2-10` E2E carrinho · `M2-04b` stub pagamentos/SSE | `M2-04`, `M2-05`, `M2-06` |
| 2 — Checkout | `M2-11` layout + identificação · `M2-12` endereço · `M2-13` forma de pagamento | Leva 1 |
| 2b | `M2-14` revisão · `M2-16` confirmar pedido e 409 | `M2-11`..`M2-13`, `M2-15` |
| 3 — Pagamento e SSE | `M2-17` painel PIX · `M2-18` cartão recusado e boleto · `M2-19` comprovante · `M2-20` Route Handler SSE | Leva 2, `M2-04b` |
| 3b | `M2-21` cliente `EventSource` | `M2-17`, `M2-20` |
| 4 — Fluxos críticos | `M2-22` E2E `TC-PED-10` · `M2-23` E2E `TC-PED-11` + `TC-PAG-01` · `M2-24` E2E `TC-PAG-03` | Levas 1–3 |

## 3. Micro-tarefas

### `M2-FE-01` — Carrinho

1. **`M2-01` (sem loop · Neon):** **Stub do carrinho com estado**
   - **Vínculos:** `UC-CAR-01`, `RN-CAR-01`..`05`, `RN-PED-03`, `D-05`, `D-25`, `D-42`.
   - **Escopo (≤ 250 LOC):** criar `apps/web/e2e/mocks/stub-carrinho.mjs` com `GET /carrinho` (query `cupomCodigo`, `cep`), `POST /carrinho/itens`, `PATCH`/`DELETE /carrinho/itens/{produtoId}` e `POST /carrinho/uniao`, por `X-Carrinho-Id` (visitante) ou Bearer (cliente), respostas no formato do `openapi.yaml`; avisos `D-25` (preço alterado, estoque reduzido, produto desativado) ativáveis por `/__cenario`. Ponto de extensão mínimo no `stub-api.mjs` (um `if` que delega) e fixtures em `fixtures-marco1.mjs` só se preciso.
   - **Caminhos:** `apps/web/e2e/mocks/stub-carrinho.mjs`, `apps/web/e2e/mocks/stub-api.mjs` (gancho), teste `apps/web/__tests__/stub-carrinho.test.ts`.
   - **Critério:** typecheck e unitários verdes; o teste chama o handler direto e cobre soma limitada ao estoque, união e aviso de produto desativado; `pnpm --filter web run e2e:stub` continua subindo.

2. **`M2-02` (com loop · Neon):** **BFF do carrinho (DAL + cookie do visitante + schemas)**
   - **Vínculos:** `UC-CAR-01`, `D-05`, `D-42`, `RNF-SEG-04`, `ADR-0002`.
   - **Escopo (≤ 220 LOC):** `lib/carrinho.ts` com `obterCarrinho({ cupomCodigo, cep })` (`server-only`, `no-store`), leitura/gravação do cookie `HttpOnly` do `X-Carrinho-Id` (mesmo padrão `__Host-`/`dev_` de `lib/cookie.ts`), escolha visitante × Bearer; `lib/schemas/carrinho.ts` (Zod das saídas usadas).
   - **Caminhos:** `apps/web/lib/carrinho.ts`, `apps/web/lib/schemas/carrinho.ts`, `apps/web/__tests__/carrinho-bff.test.ts`.
   - **Critério:** testes cobrem visitante sem cookie, visitante com cookie, cliente autenticado e cookie gravado quando a API cria o carrinho.

3. **`M2-03` (sem loop · Hydrogen):** **Utilitários de cartão e dinheiro**
   - **Vínculos:** `RN-PAG-02`, `RNF-INT-12`, `RNF-SEG-15`, `RNF-ADQ-01`.
   - **Escopo (≤ 180 LOC):** `lib/cartao.ts` (Luhn, máscara em grupos de 4, bandeira simples, validade MM/AA) e esquema Zod do formulário de cartão em `lib/schemas/pagamento.ts`; formatação de centavos em `lib/dinheiro.ts` se ainda não existir equivalente (procurar antes em `lib/utils.ts` e `components/TabelaParcelas.tsx`).
   - **Critério:** unitários cobrem números Luhn válidos e inválidos, máscara e validade vencida; o número nunca é logado.

4. **`M2-04` (sem loop · Neon):** **Stub de pedidos (revisão, criação, idempotência)**
   - **Vínculos:** `UC-COM-01`, `RN-PED-01`, `RN-PED-04`, `RN-PED-06`, `RN-PED-07`, `D-16`, `ADR-0007`.
   - **Escopo (≤ 250 LOC):** `apps/web/e2e/mocks/stub-pedidos.mjs` com `POST /pedidos/revisao` (`revisaoHash`), `POST /pedidos` (exige `Idempotency-Key`; mesma chave + mesmo corpo devolve o mesmo pedido; corpo diferente `422`; `409 VALORES_ALTERADOS`, `ESTOQUE_INSUFICIENTE`, `LIMITE_PEDIDOS_PENDENTES` via `/__cenario`; e-mail não verificado `403`), `GET /pedidos/{pedidoId}` e `GET /pedidos/{pedidoId}/comprovante`. Estoque compartilhado com o stub do carrinho (última unidade disputável).
   - **Critério:** teste unitário do handler cobre as quatro situações da `ADR-0007` e o `409 VALORES_ALTERADOS`.

5. **`M2-05` (sem loop · Neon):** **Tela `/carrinho`**
   - **Vínculos:** `UC-CAR-01`, `RN-FRT-04`, `D-25`, `RNF-INT-09`.
   - **Escopo (≤ 250 LOC):** `app/(loja)/carrinho/page.tsx` (Server Component) com lista de itens, resumo em centavos, barra de progresso para frete grátis (`> R$ 299,00`), faixa de avisos `D-25`, estado vazio e CTA para o checkout. Seguir `docs/prototipos/carrinho.html` e `DESIGN.md`. Controles de quantidade/remoção podem ser *placeholders* que a `M2-06` liga.
   - **Critério:** teste de componente cobre carrinho vazio, com itens e com cada tipo de aviso; sem `loading.tsx` que esconda 404.

6. **`M2-06` (sem loop · Neon):** **Server Actions do carrinho**
   - **Vínculos:** `UC-CAR-01`, `RN-CAR-01`..`05`, `RNF-INT-13`.
   - **Escopo (≤ 230 LOC):** `app/(loja)/carrinho/actions.ts` (`adicionarItemCarrinho`, `atualizarItemCarrinho`, `removerItemCarrinho`) e o componente cliente de quantidade/remoção que atualiza em 1 ação, sem botão "Atualizar"; botão "Adicionar ao carrinho" da PDP ligado à action (sem mexer no layout da PDP além do botão).
   - **Critério:** unitários das actions (sucesso, `409`/`422` do contrato mapeados por `lib/tratar-erro.ts`, revalidação).

7. **`M2-07` (sem loop · Hydrogen):** **Simulação de cupom e frete no carrinho**
   - **Vínculos:** `RN-PRC-03`..`13`, `RN-FRT-03`, `D-06`, `D-11`.
   - **Escopo (≤ 180 LOC):** formulário de cupom e CEP no `/carrinho` que recarrega via `searchParams` (`cupomCodigo`, `cep`), mostrando desconto, frete e motivo de recusa do cupom. Reaproveitar `components/CalculadoraFreteCep.tsx` se servir.
   - **Critério:** teste de componente para cupom aplicado, recusado e frete nunca abatido pelo cupom.

8. **`M2-08` (com loop · Neon):** **União de carrinhos no login e cadastro**
   - **Vínculos:** `UC-CAR-01`, `D-42`, `RNF-INT-10`.
   - **Escopo (≤ 220 LOC):** após login/cadastro bem-sucedido, chamar `POST /carrinho/uniao` com o `X-Carrinho-Id`, apagar o cookie do visitante e redirecionar: volta ao `/carrinho` se a união mudou algo, senão segue para o endereço do checkout quando o retorno era o checkout (`D-42`). Atenção: a operação dentro de `executarAcaoComSessao` não pode chamar `redirect()`.
   - **Caminhos:** actions de `app/(auth)/login` e `app/(auth)/cadastro`, `lib/carrinho.ts` (só a função de união).
   - **Critério:** unitários cobrem união com e sem mudança, falha da união sem bloquear o login e retorno validado (sem open redirect).

9. **`M2-09` (sem loop · Neon):** **Contador do carrinho no cabeçalho** *(avisar o dono antes: mexe em `CabecalhoVitrine.tsx`)*
   - **Vínculos:** `UC-CAR-01`, `RNF-DES-01`.
   - **Escopo (≤ 150 LOC):** contador carregado sob demanda (Server Component com `Suspense` de fallback do mesmo tamanho, ou ilha mínima), sem estourar o teto de 185.000 B de JS da Home.
   - **Critério:** build verde; tamanho de JS da Home informado no worker_done.

10. **`M2-10` (sem loop · Hydrogen):** **E2E `TC-CAR-03`**
    - **Vínculos:** `TC-CAR-03`, `RNF-INT-13`, `D-25`.
    - **Escopo (≤ 180 LOC):** `apps/web/e2e/carrinho.spec.ts`: alteração de quantidade e remoção sem botão "Atualizar" e os três avisos via `/__cenario`, com axe.

11. **`M2-04b` (sem loop · Neon):** **Stub de pagamentos, webhook simulado e SSE**
    - **Vínculos:** `UC-COM-02`..`04`, `UC-SIS-01`, `UC-SIS-04`, `RN-PAG-01`..`05`, `D-08`, `D-45`.
    - **Escopo (≤ 250 LOC):** `apps/web/e2e/mocks/stub-pagamentos.mjs` com `POST`/`GET /pedidos/{pedidoId}/pagamentos`, `GET .../pagamentos/{pagamentoId}` (PIX com `expiraEm` 30 min e reutilização do pendente; cartões determinísticos aprovado/recusado; boleto 3 dias e `409 FORMA_PAGAMENTO_NAO_PERMITIDA`), rota de teste `POST /__webhook` que aprova/recusa e publica evento, e `GET /notificacoes/stream` (SSE com `id` = `sequencia`, `Last-Event-ID`, heartbeat).

### `M2-FE-02` — Checkout em 4 etapas

12. **`M2-11` (com loop · Neon):** **Layout do checkout + etapa Identificação**
    - **Vínculos:** `UC-COM-01`, `RN-PED-01`, `D-07`, `RNF-INT-04`, `RNF-INT-09`.
    - **Escopo (≤ 230 LOC):** `app/(loja)/checkout/layout.tsx` (indicador de 4 etapas, sem cabeçalho de vitrine se o protótipo assim pedir), `page.tsx` com a etapa de identificação: exige sessão (retorno validado para `/checkout`) e e-mail verificado com CTA de reenvio; carrinho vazio volta ao `/carrinho`.

13. **`M2-12` (com loop · Neon):** **Etapa Endereço de Entrega**
    - **Vínculos:** `UC-COM-01`, `RN-PED-02`, `D-13`, `RNF-INT-05`.
    - **Escopo (≤ 230 LOC):** escolher endereço salvo ou cadastrar novo (ViaCEP) reaproveitando componentes e actions de endereços **sem alterar** `app/(cliente)/enderecos/**`; frete recalculado pelo CEP escolhido.

14. **`M2-13` (com loop · Neon):** **Etapa Forma de Pagamento**
    - **Vínculos:** `RN-PAG-01`, `RN-PAG-02`, `RN-PAG-10`, `RNF-INT-12`, `RNF-SEG-15`.
    - **Escopo (≤ 240 LOC):** PIX, Cartão (formulário com `lib/cartao.ts` da `M2-03`, parcelas até 12x reaproveitando `TabelaParcelas`) ou Boleto; dados do cartão nunca persistem em cookie, log ou URL.

15. **`M2-14` (com loop · Neon):** **Etapa Revisão**
    - **Vínculos:** `UC-COM-01`, `RN-PED-05`, `D-24`, `RNF-INT-06`.
    - **Escopo (≤ 220 LOC):** chamar `POST /pedidos/revisao` e mostrar itens, endereço, forma de pagamento, frete, descontos e total; botão "Confirmar Pedido" (ligado na `M2-16`).

### `M2-FE-03` — `Idempotency-Key` e conflitos 409

16. **`M2-15` (com loop · Neon):** **Ciclo da `Idempotency-Key` no BFF**
    - **Vínculos:** `D-16`, `ADR-0007`, `RNF-CON-05`.
    - **Escopo (≤ 200 LOC):** `lib/idempotencia.ts`: gera UUID v4 no servidor ao abrir a revisão, assina com `COOKIE_SECRET` (HMAC) num cookie `HttpOnly`, reutiliza em retentativas, renova se o `revisaoHash` mudar e rejeita assinatura adulterada.
    - **Critério:** unitários cobrem geração, reutilização, renovação, adulteração e expiração.

17. **`M2-16` (com loop · Neon):** **Confirmar pedido e tratar 409**
    - **Vínculos:** `RN-PED-04`, `RN-PED-06`, `RN-PED-07`, `D-10`, `D-25`, `RNF-INT-04`, `RNF-INT-08`.
    - **Escopo (≤ 240 LOC):** action `confirmarPedido` com a chave da `M2-15`; `409 VALORES_ALTERADOS` mostra as diferenças e pede nova confirmação (nova chave); `ESTOQUE_INSUFICIENTE` e `LIMITE_PEDIDOS_PENDENTES` com mensagem e caminho de saída; botão nunca desabilitado antes do clique; sucesso vai para `/checkout/[pedidoId]/pagamento`.

### `M2-FE-04` — Pagamento e comprovante

18. **`M2-17` (com loop · Neon):** **Tela de pagamento: painel PIX**
    - **Vínculos:** `UC-COM-02`, `RN-PAG-03`, `RN-PAG-09`, `RNF-INT-11`, `D-08`.
    - **Escopo (≤ 240 LOC):** `app/(loja)/checkout/[pedidoId]/pagamento/page.tsx` com QR Code, copia-e-cola acessível e cronômetro pelo `expiraEm` ajustado pelo relógio do servidor (erro ≤ 1 s); CTA "Refazer Pedido" ao expirar.

19. **`M2-18` (com loop · Neon):** **Cartão recusado com retentativa e painel de boleto**
    - **Vínculos:** `UC-COM-03`, `UC-COM-04`, `RN-PAG-04`, `RN-PAG-05`, `D-08`, `RNF-INT-05`.
    - **Escopo (≤ 240 LOC):** recusa mostra motivo e permite outro cartão ou troca para PIX sem renovar o prazo, preservando os dados digitados (menos número e CVV); painel de boleto com linha digitável copiável e vencimento.

20. **`M2-19` (sem loop · Hydrogen):** **Comprovante imprimível**
    - **Vínculos:** `RN-PED-10`, `UC-COM-02`.
    - **Escopo (≤ 180 LOC):** `app/(cliente)/pedidos/[id]/comprovante/page.tsx` com estilos de impressão; `notFound()` para pedido de outro cliente (sem `loading.tsx` na rota).

### `M2-FE-05` — SSE

21. **`M2-20` (com loop · Neon):** **Route Handler SSE**
    - **Vínculos:** `ADR-0006`, `D-45`, `D-52`, `RNF-CON-06`, `RNF-COM-04`.
    - **Escopo (≤ 220 LOC):** `app/api/notificacoes/stream/route.ts`: allowlist fixa `${env.API_BASE_URL}/v1/notificacoes/stream`, `redirect: 'error'`, repasse de `Last-Event-ID`, `AbortSignal` ligado ao `request.signal`, heartbeat 15 s, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`, emissor falso só com `SSE_MOCK_ENABLED=true` fora de produção.
    - **Critério:** unitários cobrem cabeçalhos, sem sessão (`401`), repasse do `Last-Event-ID`, abort e recusa do mock em produção.

22. **`M2-21` (com loop · Neon):** **Cliente `EventSource` único por aba**
    - **Vínculos:** `UC-SIS-04`, `RNF-DES-04`, `RNF-INT-07`.
    - **Escopo (≤ 200 LOC):** um único `EventSource` por aba (módulo singleton carregado sob demanda), deduplicação por `sequencia`, reconexão; a tela PIX troca para "Pagamento aprovado" em ≤ 2 s com `aria-live="polite"`.

### Fluxos críticos Playwright (`D-38`)

23. **`M2-22` (com loop · Neon):** **E2E `TC-PED-10`** — compra completa com PIX, aprovação pelo `/__webhook` do stub, confirmação via SSE em ≤ 2 s, comprovante e zero violações axe. `apps/web/e2e/compra-pix.spec.ts`.
24. **`M2-23` (com loop · Neon):** **E2E `TC-PED-11` e `TC-PAG-01`** — dois contextos pela última unidade (um avança, outro vê esgotado); reutilização do PIX pendente e cronômetro com relógio do navegador adiantado 10 min. `apps/web/e2e/checkout-concorrencia.spec.ts`.
25. **`M2-24` (com loop · Neon):** **E2E `TC-PAG-03`** — cartão recusado preservando dados e prazo, depois aprovado com outro cartão ou PIX. `apps/web/e2e/cartao-recusado.spec.ts`.

> `TC-CAR-05` (união no login) entra como E2E dentro da `M2-08` se couber no teto; senão vira `M2-08b`.

## 4. Métricas

Uma linha por tarefa em `docs/piloto-loop/metricas-marco2.csv`: `tarefa,modo,modelo,inicio,fim_integracao,lead_time_min,voltas_verify_tarefa,duracao_agente_min,loc,aprovado_primeira,testes_instaveis,obs`. Regra de rollback: mediana do lead time acima de 18,7 min sem o loop barrar defeito relevante → avisar o dono.
