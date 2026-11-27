# Matriz de Rastreabilidade

Rastreabilidade bidirecional do projeto, ligando as origens (pesquisas, decisões do grilling, ADRs e legislação) às regras de negócio ([`../regras-de-negocio.md`](../regras-de-negocio.md)), casos de uso ([`../casos-de-uso/`](../casos-de-uso/README.md)), requisitos funcionais ([`funcionais.md`](funcionais.md)), requisitos não funcionais ([`nao-funcionais.md`](nao-funcionais.md)), casos de teste de aceitação ([`casos-de-teste.md`](casos-de-teste.md)) e endpoints do contrato OpenAPI 3.1 ([`../../packages/contrato/openapi.yaml`](../../packages/contrato/openapi.yaml) e [`../contrato/dtos.md`](../contrato/dtos.md)). Os termos seguem o [`GLOSSARY.md`](../../GLOSSARY.md).

## Cadeia de rastreabilidade do projeto

O diagrama abaixo mostra a cadeia completa adotada no projeto e um exemplo real de ponta a ponta (a Reserva de Estoque atômica na criação do Pedido):

```mermaid
flowchart LR
    subgraph Cadeia["Cadeia de rastreabilidade"]
        P["Pesquisa"] --> D["Decisões (D-xx)"]
        D --> AR["ADR e RN"]
        AR --> UC["Caso de Uso (UC)"]
        UC --> RF["RF e RNF"]
        RF --> TC["Caso de Teste (TC)"]
        TC --> EP["Endpoint e teste automatizado"]
    end

    subgraph Exemplo["Exemplo real: Reserva de Estoque atômica"]
        EP1["pesquisa/02-backend-api.md e 04-operacao-requisitos.md"] --> ED1["D-10 e D-38"]
        ED1 --> EAR1["ADR-0005 e RN-EST-03"]
        EAR1 --> EUC1["UC-COM-01 Finalizar compra"]
        EUC1 --> ERF1["RF-PED-03 e RNF-CON-01"]
        ERF1 --> ETC1["TC-PED-05 e TC-PED-11"]
        ETC1 --> EEP1["POST /v1/pedidos + e2e API e Playwright"]
    end

    P -. "exemplificado por" .-> EP1
```

---

## Matriz para a frente (RN → UC → RF → RNF → TC → Endpoint)

Contém todas as **108 regras de negócio** de [`../regras-de-negocio.md`](../regras-de-negocio.md). Qualquer RN sem UC, RF ou TC está marcada explicitamente como **sem cobertura**, com o motivo.

### RN-CAT: Catálogo

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-CAT-01 | UC-ADM-01, UC-CAT-01 | RF-ADM-01, RF-CAT-02 | — | TC-ADM-01, TC-CAT-02 | `GET /v1/categorias`, `GET /v1/admin/categorias`, `POST /v1/admin/categorias` |
| RN-CAT-02 | UC-ADM-02 | RF-ADM-02 | — | TC-ADM-02 | `POST /v1/admin/produtos`, `PATCH /v1/admin/produtos/{produtoId}` |
| RN-CAT-03 | UC-ADM-01 | RF-ADM-01 | — | TC-ADM-01 | `GET /v1/categorias`, `GET /v1/admin/categorias`, `POST /v1/admin/categorias`, `PATCH /v1/admin/categorias/{categoriaId}`, `DELETE /v1/admin/categorias/{categoriaId}` |
| RN-CAT-04 | UC-ADM-02 | RF-ADM-02 | — | TC-ADM-02 | `POST /v1/admin/produtos`, `PATCH /v1/admin/produtos/{produtoId}` |
| RN-CAT-05 | UC-ADM-02 | RF-ADM-03, RF-ADM-04 | RNF-SEG-20 | TC-ADM-03, TC-ADM-04 | `POST /v1/admin/produtos/{produtoId}/ativacao`, `POST /v1/admin/produtos/{produtoId}/imagens`, `PATCH /v1/admin/produtos/{produtoId}/imagens`, `DELETE /v1/admin/produtos/{produtoId}/imagens/{imagemId}` |
| RN-CAT-06 | UC-ADM-02 | RF-ADM-03 | RNF-DES-07, RNF-SEG-20 | TC-ADM-03 | `POST /v1/admin/produtos/{produtoId}/imagens`, `GET /v1/imagens/{arquivo}` |
| RN-CAT-07 | UC-ADM-02 | RF-ADM-04 | — | TC-ADM-04 | `GET /v1/admin/produtos`, `GET /v1/admin/produtos/{produtoId}`, `POST /v1/admin/produtos/{produtoId}/desativacao` |
| RN-CAT-08 | UC-CAT-01, UC-CAT-02, UC-CAT-03, UC-CAR-01, UC-CAR-02, UC-ADM-02 | RF-CAT-01, RF-CAT-03, RF-CAT-06, RF-CAT-07, RF-CAT-11, RF-CAR-01, RF-CAR-04, RF-CAR-08, RF-ADM-04 | — | TC-CAT-01, TC-CAT-03, TC-CAT-04, TC-CAT-06, TC-CAR-01, TC-CAR-03, TC-CAR-06, TC-ADM-04 | `GET /v1/produtos`, `GET /v1/produtos/comparacao`, `GET /v1/produtos/{slug}`, `GET /v1/carrinho`, `POST /v1/carrinho/itens`, `GET /v1/lista-desejos`, `POST /v1/admin/produtos/{produtoId}/desativacao` |
| RN-CAT-09 | UC-CAT-02, UC-ADM-02 | RF-CAT-06, RF-ADM-02, RF-LEG-02 | — | TC-CAT-03, TC-ADM-02, TC-LEG-02 | `GET /v1/produtos/{slug}`, `POST /v1/admin/produtos`, `PATCH /v1/admin/produtos/{produtoId}` |
| RN-CAT-10 | UC-CAT-01 | RF-CAT-01, RF-CAT-02, RF-CAT-03, RF-CAT-04, RF-CAT-05 | RNF-ADQ-07, RNF-DES-02 | TC-CAT-01, TC-CAT-02 | `GET /v1/produtos` |
| RN-CAT-11 | UC-CAT-03 | RF-CAT-10, RF-CAT-11 | — | TC-CAT-06 | `GET /v1/produtos/comparacao` |

### RN-PRC: Preço, Promoção e Cupom

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-PRC-01 | UC-ADM-04 | RF-ADM-06 | — | TC-ADM-06 | `GET /v1/admin/produtos/{produtoId}/promocoes`, `POST /v1/admin/produtos/{produtoId}/promocoes`, `POST /v1/admin/promocoes/{promocaoId}/encerramento`, `DELETE /v1/admin/promocoes/{promocaoId}` |
| RN-PRC-02 | UC-ADM-04 | RF-ADM-06 | — | TC-ADM-06 | `GET /v1/admin/produtos/{produtoId}/promocoes`, `POST /v1/admin/produtos/{produtoId}/promocoes` |
| RN-PRC-03 | UC-CAT-01, UC-CAT-02, UC-CAT-03, UC-CAR-01, UC-CAR-02, UC-COM-01, UC-ADM-04 | RF-CAT-01, RF-CAT-06, RF-CAT-10, RF-CAR-03, RF-CAR-07, RF-PED-02, RF-PED-03, RF-ADM-06 | RNF-ADQ-03 | TC-CAT-01, TC-CAT-03, TC-CAT-06, TC-CAR-01, TC-CAR-06, TC-PED-01, TC-ADM-06 | `GET /v1/produtos`, `GET /v1/produtos/comparacao`, `GET /v1/produtos/{slug}`, `POST /v1/frete/calcular`, `GET /v1/carrinho`, `GET /v1/lista-desejos`, `POST /v1/pedidos/revisao`, `POST /v1/pedidos`, `POST /v1/admin/produtos/{produtoId}/promocoes` |
| RN-PRC-04 | UC-CAR-01, UC-COM-01, UC-ADM-05 | RF-CAR-05, RF-PED-02, RF-PED-03, RF-ADM-07 | RNF-ADQ-03 | TC-CAR-04, TC-PED-01, TC-ADM-07 | `GET /v1/carrinho`, `POST /v1/pedidos/revisao`, `POST /v1/pedidos`, `GET /v1/admin/cupons`, `POST /v1/admin/cupons`, `GET /v1/admin/cupons/{cupomId}`, `PATCH /v1/admin/cupons/{cupomId}` |
| RN-PRC-05 | UC-CAR-01, UC-COM-01, UC-ADM-05 | RF-CAR-05, RF-PED-02, RF-PED-03, RF-ADM-07 | RNF-ADQ-03 | TC-CAR-04, TC-PED-01, TC-ADM-07 | `GET /v1/carrinho`, `POST /v1/pedidos/revisao`, `POST /v1/pedidos`, `POST /v1/admin/cupons`, `PATCH /v1/admin/cupons/{cupomId}` |
| RN-PRC-06 | UC-CAR-01, UC-COM-01, UC-ADM-05 | RF-CAR-05, RF-PED-02, RF-PED-03 | RNF-ADQ-03 | TC-CAR-04, TC-PED-01 | `GET /v1/carrinho`, `POST /v1/pedidos/revisao`, `POST /v1/pedidos` |
| RN-PRC-07 | UC-CAR-01, UC-COM-01, UC-ADM-05 | RF-CAR-05, RF-PED-02, RF-PED-03, RF-ADM-07 | RNF-ADQ-03, RNF-SEG-05 | TC-CAR-04, TC-PED-01, TC-PED-06, TC-ADM-07 | `GET /v1/carrinho`, `POST /v1/pedidos/revisao`, `POST /v1/pedidos` |
| RN-PRC-08 | UC-CAR-01, UC-COM-01, UC-ADM-05 | RF-CAR-05, RF-PED-02, RF-PED-03 | RNF-ADQ-03 | TC-CAR-04, TC-PED-01 | `GET /v1/carrinho`, `POST /v1/pedidos/revisao`, `POST /v1/pedidos` |
| RN-PRC-09 | UC-CAR-01, UC-COM-01, UC-ADM-05 | RF-CAR-05, RF-PED-02, RF-PED-03 | RNF-ADQ-03 | TC-CAR-04, TC-PED-01 | `GET /v1/carrinho`, `POST /v1/pedidos/revisao`, `POST /v1/pedidos` |
| RN-PRC-10 | UC-CAR-01, UC-COM-01 | RF-CAR-05, RF-PED-02, RF-PED-03 | RNF-ADQ-03 | TC-CAR-04, TC-PED-01 | `POST /v1/frete/calcular`, `GET /v1/carrinho`, `POST /v1/pedidos/revisao`, `POST /v1/pedidos` |
| RN-PRC-11 | UC-CAR-01, UC-COM-01 | RF-CAR-05, RF-PED-02, RF-PED-03 | RNF-ADQ-03 | TC-CAR-04, TC-PED-01 | `GET /v1/carrinho`, `POST /v1/pedidos/revisao`, `POST /v1/pedidos` |
| RN-PRC-12 | UC-COM-01 | RF-PED-02, RF-PED-03 | RNF-ADQ-01, RNF-ADQ-02 | TC-PED-01, TC-SEG-04 | `POST /v1/pedidos/revisao`, `POST /v1/pedidos` |
| RN-PRC-13 | UC-CAR-01, UC-COM-01 | RF-CAR-03, RF-CAR-05, RF-PED-02, RF-PED-03, RF-PED-05 | RNF-SEG-04 | TC-CAR-01, TC-CAR-04, TC-PED-03, TC-PED-04, TC-SEG-02 | `GET /v1/carrinho`, `POST /v1/pedidos/revisao`, `POST /v1/pedidos` |
| RN-PRC-14 | UC-COM-06, UC-ADM-05, UC-ADM-08, UC-SIS-02 | RF-CAN-01, RF-CAN-03, RF-ADM-07, RF-SIS-06 | RNF-SEG-05 | TC-PED-06, TC-CAN-01, TC-CAN-03, TC-ADM-07, TC-SIS-07 | `POST /v1/pedidos/{pedidoId}/cancelamento`, `POST /v1/admin/pedidos/{pedidoId}/cancelamento`, `POST /v1/admin/ocorrencias/{ocorrenciaId}/resolucao`, `GET /v1/admin/cupons/{cupomId}/usos` (+ job interno de expiração) |
| RN-PRC-15 | UC-ADM-05 | RF-ADM-07 | — | TC-ADM-07 | `GET /v1/admin/cupons/{cupomId}`, `PATCH /v1/admin/cupons/{cupomId}` |

### RN-FRT: Frete e endereço

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-FRT-01 | UC-CAT-02, UC-ADM-06 | RF-CAT-09, RF-ADM-08 | — | TC-CAT-05, TC-ADM-08 | `POST /v1/frete/calcular`, `GET /v1/admin/frete/regioes`, `PUT /v1/admin/frete/regioes/{digitoCep}` |
| RN-FRT-02 | UC-ADM-06 | RF-ADM-08 | — | TC-ADM-08 | `POST /v1/frete/calcular`, `GET /v1/admin/frete/regioes`, `PUT /v1/admin/frete/regioes/{digitoCep}` |
| RN-FRT-03 | UC-CAT-02, UC-CAR-01, UC-COM-01, UC-ADM-06 | RF-CAT-09, RF-CAR-05, RF-PED-02, RF-PED-03 | — | TC-CAT-05, TC-CAR-04 | `POST /v1/frete/calcular`, `GET /v1/carrinho`, `POST /v1/pedidos/revisao`, `POST /v1/pedidos` |
| RN-FRT-04 | UC-CAT-02, UC-CAR-01, UC-COM-01, UC-ADM-06 | RF-CAT-09, RF-CAR-05, RF-PED-02, RF-PED-03, RF-ADM-08 | RNF-ADQ-03 | TC-CAT-05, TC-CAR-04, TC-PED-01, TC-ADM-08 | `POST /v1/frete/calcular`, `GET /v1/carrinho`, `POST /v1/pedidos/revisao`, `POST /v1/pedidos`, `GET /v1/admin/configuracoes`, `PUT /v1/admin/configuracoes` |
| RN-FRT-05 | UC-CAT-02, UC-CON-06 | RF-CAT-09, RF-CON-11 | RNF-CON-10 | TC-CAT-05, TC-CON-11 | `POST /v1/frete/calcular`, `GET /v1/cep/{cep}`, `POST /v1/conta/enderecos` |
| RN-FRT-06 | UC-CON-06 | RF-CON-11 | — | TC-CON-11 | `GET /v1/conta/enderecos`, `POST /v1/conta/enderecos`, `PATCH /v1/conta/enderecos/{enderecoId}`, `DELETE /v1/conta/enderecos/{enderecoId}` |
| RN-FRT-07 | UC-ADM-06 | RF-ADM-08 | — | TC-ADM-08 | `GET /v1/admin/frete/regioes`, `PUT /v1/admin/frete/regioes/{digitoCep}` |

### RN-CAR: Carrinho e Lista de Desejos

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-CAR-01 | UC-CAR-01 | RF-CAR-01, RF-CAR-03 | — | TC-CAR-01, TC-CAR-03 | `GET /v1/carrinho`, `POST /v1/carrinho/itens`, `PATCH /v1/carrinho/itens/{produtoId}`, `DELETE /v1/carrinho/itens/{produtoId}` |
| RN-CAR-02 | UC-CAR-01 | RF-CAR-04 | — | TC-CAR-03 | `GET /v1/carrinho` |
| RN-CAR-03 | UC-CAR-01 | RF-CAR-02, RF-CAR-06 | — | TC-CAR-02, TC-CAR-05 | `GET /v1/carrinho`, `POST /v1/carrinho/itens` (+ job interno de limpeza após 30 dias) |
| RN-CAR-04 | UC-CAR-01, UC-CON-01, UC-CON-03 | RF-CAR-06, RF-CON-01 | RNF-INT-10 | TC-CAR-05, TC-CON-01 | `POST /v1/carrinho/uniao` |
| RN-CAR-05 | UC-CAR-01, UC-CON-03 | RF-CAR-06 | RNF-INT-10 | TC-CAR-05 | `POST /v1/carrinho/uniao` |
| RN-CAR-06 | UC-CAT-02, UC-CAR-02 | RF-CAT-08, RF-CAR-07 | — | TC-CAT-04, TC-CAR-06 | `GET /v1/lista-desejos`, `POST /v1/lista-desejos/itens`, `DELETE /v1/lista-desejos/itens/{produtoId}` |
| RN-CAR-07 | UC-CAR-02, UC-ADM-02 | RF-CAR-08, RF-ADM-04 | — | TC-CAR-06, TC-ADM-04 | `GET /v1/lista-desejos`, `POST /v1/admin/produtos/{produtoId}/desativacao` |

### RN-EST: Estoque

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-EST-01 | UC-CAT-02, UC-CAR-01, UC-COM-01, UC-ADM-03 | RF-CAT-08, RF-CAR-01, RF-CAR-04, RF-PED-03, RF-ADM-05 | RNF-CON-01, RNF-CON-03 | TC-CAT-04, TC-CAR-01, TC-CAR-03, TC-PED-03, TC-PED-05, TC-PED-11, TC-ADM-05 | `GET /v1/produtos/{slug}`, `GET /v1/carrinho`, `POST /v1/carrinho/itens`, `POST /v1/pedidos`, `GET /v1/admin/produtos/{produtoId}/movimentacoes-estoque`, `POST /v1/admin/produtos/{produtoId}/movimentacoes-estoque` |
| RN-EST-02 | UC-ADM-03 | RF-ADM-05 | RNF-CON-03 | TC-ADM-05 | `GET /v1/admin/produtos/{produtoId}/movimentacoes-estoque`, `POST /v1/admin/produtos/{produtoId}/movimentacoes-estoque` |
| RN-EST-03 | UC-COM-01 | RF-PED-03, RF-PED-04, RF-PED-05 | RNF-CON-01, RNF-DES-03, RNF-SEG-05 | TC-PED-02, TC-PED-03, TC-PED-04, TC-PED-05, TC-PED-10, TC-PED-11 | `POST /v1/pedidos` |
| RN-EST-04 | UC-COM-06, UC-ADM-08, UC-LOG-03, UC-SIS-02 | RF-CAN-01, RF-CAN-03, RF-LOG-04, RF-SIS-06 | RNF-CON-08 | TC-CAN-01, TC-CAN-03, TC-LOG-04, TC-SIS-07 | `POST /v1/pedidos/{pedidoId}/cancelamento`, `POST /v1/admin/pedidos/{pedidoId}/cancelamento`, `POST /v1/admin/ocorrencias/{ocorrenciaId}/resolucao` (+ job interno de expiração) |
| RN-EST-05 | UC-ADM-03 | RF-ADM-05 | — | TC-ADM-05 | `POST /v1/admin/produtos/{produtoId}/movimentacoes-estoque` |
| RN-EST-06 | UC-ADM-03, UC-ADM-11, UC-SIS-04 | RF-ADM-05, RF-ADM-13, RF-SIS-07 | — | TC-ADM-05, TC-ADM-13, TC-SIS-08 | `POST /v1/admin/produtos/{produtoId}/movimentacoes-estoque`, `GET /v1/admin/produtos`, `GET /v1/admin/painel`, `GET /v1/notificacoes/stream` |

### RN-PED: Pedido

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-PED-01 | UC-CON-02, UC-COM-01 | RF-CON-03, RF-PED-01, RF-PED-03 | — | TC-CON-03, TC-PED-02 | `POST /v1/auth/verificacao-email`, `POST /v1/pedidos/revisao`, `POST /v1/pedidos` |
| RN-PED-02 | UC-CON-06, UC-COM-01, UC-COM-05, UC-ADM-02, UC-ADM-04, UC-ADM-06 | RF-CON-11, RF-PED-03, RF-PED-07, RF-ADM-02, RF-ADM-06, RF-ADM-08 | — | TC-CON-11, TC-PED-03, TC-PED-09, TC-PED-10, TC-ADM-02, TC-ADM-06, TC-ADM-08 | `POST /v1/pedidos`, `GET /v1/pedidos/{pedidoId}`, `GET /v1/pedidos/{pedidoId}/comprovante`, `GET /v1/admin/pedidos/{pedidoId}`, `PATCH /v1/conta/enderecos/{enderecoId}`, `DELETE /v1/conta/enderecos/{enderecoId}`, `PATCH /v1/admin/produtos/{produtoId}`, `POST /v1/admin/promocoes/{promocaoId}/encerramento` |
| RN-PED-03 | UC-CAT-02, UC-CAR-01, UC-COM-01, UC-ADM-06 | RF-CAR-01, RF-CAR-06, RF-PED-03, RF-ADM-08 | RNF-SEG-04 | TC-CAR-01, TC-CAR-05, TC-PED-03, TC-ADM-08 | `POST /v1/carrinho/itens`, `PATCH /v1/carrinho/itens/{produtoId}`, `POST /v1/carrinho/uniao`, `POST /v1/pedidos/revisao`, `POST /v1/pedidos`, `GET /v1/admin/configuracoes`, `PUT /v1/admin/configuracoes` |
| RN-PED-04 | UC-COM-01, UC-ADM-06 | RF-PED-03, RF-PED-04, RF-ADM-08 | RNF-SEG-06 | TC-PED-02, TC-ADM-08 | `POST /v1/pedidos/revisao`, `POST /v1/pedidos`, `GET /v1/admin/configuracoes`, `PUT /v1/admin/configuracoes` |
| RN-PED-05 | UC-COM-01 | RF-PED-02, RF-PED-03 | RNF-INT-09 | TC-PED-03, TC-PED-10 | `POST /v1/pedidos/revisao`, `POST /v1/pedidos` |
| RN-PED-06 | UC-COM-01 | RF-PED-05 | RNF-INT-04 | TC-PED-04, TC-PED-11 | `POST /v1/pedidos` |
| RN-PED-07 | UC-COM-01 | RF-PED-06 | RNF-CON-05 | TC-PED-07, TC-PED-08 | `POST /v1/pedidos` |
| RN-PED-08 | UC-COM-01, UC-COM-03, UC-COM-05, UC-COM-06, UC-ADM-08, UC-LOG-01, UC-LOG-03, UC-LOG-04, UC-SIS-01, UC-SIS-02 | RF-PED-03, RF-PED-07, RF-PED-08, RF-PAG-03, RF-CAN-01, RF-CAN-02, RF-CAN-05, RF-LOG-02, RF-LOG-04, RF-LOG-05, RF-SIS-03, RF-SIS-06 | RNF-ADQ-04 | TC-PED-03, TC-PED-09, TC-PED-10, TC-PAG-02, TC-CAN-01, TC-CAN-02, TC-CAN-05, TC-LOG-02, TC-LOG-04, TC-LOG-05, TC-SIS-04, TC-SIS-07, TC-SEG-03 | `POST /v1/pedidos`, `POST /v1/pedidos/{pedidoId}/cancelamento`, `POST /v1/pedidos/{pedidoId}/pagamentos`, `POST /v1/admin/pedidos/{pedidoId}/cancelamento`, `POST /v1/operacao/pedidos/{pedidoId}/separacao`, `POST /v1/operacao/pedidos/{pedidoId}/expedicao`, `POST /v1/operacao/pedidos/{pedidoId}/entrega`, `POST /v1/webhooks/pagamentos` (+ job interno de expiração) |
| RN-PED-09 | UC-COM-01, UC-COM-03, UC-COM-05, UC-COM-06, UC-ADM-08, UC-ADM-09, UC-LOG-01, UC-LOG-03, UC-LOG-04, UC-SIS-01, UC-SIS-02 | RF-PED-03, RF-PED-07, RF-PED-08, RF-PAG-03, RF-CAN-01, RF-CAN-04, RF-ADM-11, RF-ADM-12, RF-LOG-02, RF-LOG-04, RF-LOG-05, RF-SIS-03, RF-SIS-06 | — | TC-PED-03, TC-PED-09, TC-PAG-02, TC-CAN-01, TC-CAN-04, TC-ADM-11, TC-ADM-12, TC-LOG-02, TC-LOG-04, TC-LOG-05, TC-SIS-04, TC-SIS-07 | `POST /v1/pedidos`, `GET /v1/pedidos/{pedidoId}`, `POST /v1/pedidos/{pedidoId}/cancelamento`, `GET /v1/admin/pedidos/{pedidoId}`, `POST /v1/admin/pedidos/{pedidoId}/cancelamento`, `POST /v1/admin/ocorrencias/{ocorrenciaId}/resolucao`, `POST /v1/operacao/pedidos/{pedidoId}/separacao`, `POST /v1/operacao/pedidos/{pedidoId}/expedicao`, `POST /v1/operacao/pedidos/{pedidoId}/entrega`, `POST /v1/webhooks/pagamentos` |
| RN-PED-10 | UC-COM-02, UC-COM-03, UC-COM-05 | RF-PED-07, RF-PAG-03 | — | TC-PED-09, TC-PED-10, TC-PAG-02 | `GET /v1/pedidos/{pedidoId}/comprovante` |

### RN-PAG: Pagamento

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-PAG-01 | UC-COM-01, UC-COM-02, UC-COM-03, UC-COM-04 | RF-PED-02, RF-PAG-01, RF-PAG-03, RF-PAG-06 | — | TC-PED-03, TC-PED-10, TC-PAG-01, TC-PAG-02, TC-PAG-05 | `POST /v1/pedidos/revisao`, `POST /v1/pedidos`, `POST /v1/pedidos/{pedidoId}/pagamentos` |
| RN-PAG-02 | UC-CAT-02, UC-COM-01, UC-COM-03, UC-ADM-06 | RF-CAT-06, RF-PED-02, RF-PAG-03, RF-ADM-08 | RNF-ADQ-02 | TC-CAT-03, TC-PED-01, TC-PAG-02, TC-ADM-08 | `GET /v1/produtos/{slug}`, `POST /v1/pedidos/revisao`, `POST /v1/pedidos`, `POST /v1/pedidos/{pedidoId}/pagamentos`, `GET /v1/admin/configuracoes`, `PUT /v1/admin/configuracoes` |
| RN-PAG-03 | UC-COM-01, UC-COM-02, UC-COM-03, UC-COM-04, UC-SIS-02 | RF-PED-03, RF-PAG-01, RF-PAG-02, RF-PAG-04, RF-PAG-06, RF-SIS-06 | RNF-DES-05, RNF-SEG-06 | TC-PED-03, TC-PED-10, TC-PAG-01, TC-PAG-03, TC-PAG-05, TC-SIS-07 | `POST /v1/pedidos`, `POST /v1/pedidos/{pedidoId}/pagamentos` (+ job interno de expiração, ADR-0009) |
| RN-PAG-04 | UC-COM-03, UC-COM-04, UC-SIS-01 | RF-PAG-04, RF-PAG-06, RF-SIS-04 | — | TC-PAG-03, TC-PAG-05, TC-SIS-05 | `POST /v1/pedidos/{pedidoId}/pagamentos`, `GET /v1/pedidos/{pedidoId}/pagamentos`, `POST /v1/webhooks/pagamentos` |
| RN-PAG-05 | UC-COM-02, UC-COM-03, UC-COM-04, UC-SIS-01 | RF-PAG-01, RF-PAG-03, RF-PAG-05, RF-PAG-06 | — | TC-PAG-01, TC-PAG-02, TC-PAG-04, TC-PAG-05 | `POST /v1/pedidos/{pedidoId}/pagamentos` |
| RN-PAG-06 | UC-COM-02, UC-SIS-01 | RF-SIS-01, RF-SIS-02, RF-SIS-03 | RNF-CON-07, RNF-SEG-16 | TC-PED-10, TC-SIS-01, TC-SIS-02, TC-SIS-03, TC-SIS-04 | `POST /v1/webhooks/pagamentos` |
| RN-PAG-07 | UC-COM-03, UC-SIS-01, UC-SIS-03 | RF-PAG-03, RF-PAG-07, RF-SIS-02, RF-SIS-03 | RNF-CON-07 | TC-PAG-02, TC-PAG-06, TC-SIS-03, TC-SIS-04 | `POST /v1/webhooks/pagamentos` |
| RN-PAG-08 | UC-COM-02, UC-COM-04, UC-SIS-01, UC-SIS-02, UC-SIS-03 | RF-PAG-07, RF-SIS-05 | RNF-CON-09 | TC-PAG-06, TC-SIS-06 | `POST /v1/webhooks/pagamentos` |
| RN-PAG-09 | UC-COM-03 | RF-PAG-03 | RNF-SEG-15 | TC-PAG-02 | `POST /v1/pedidos/{pedidoId}/pagamentos`, `GET /v1/pedidos/{pedidoId}/pagamentos`, `GET /v1/pedidos/{pedidoId}/pagamentos/{pagamentoId}` |
| RN-PAG-10 | UC-CAT-02, UC-COM-01, UC-COM-03 | RF-CAT-06, RF-PED-02, RF-PAG-03, RF-LEG-02 | RNF-INT-12 | TC-CAT-03, TC-PAG-02, TC-LEG-02 | `GET /v1/produtos/{slug}`, `POST /v1/pedidos/revisao` |

### RN-CAN: Cancelamento e Estorno

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-CAN-01 | UC-COM-06, UC-ADM-08 | RF-CAN-01, RF-CAN-04 | RNF-INT-15 | TC-CAN-01, TC-CAN-04 | `POST /v1/pedidos/{pedidoId}/cancelamento`, `POST /v1/admin/pedidos/{pedidoId}/cancelamento` |
| RN-CAN-02 | UC-ADM-08, UC-ADM-09 | RF-CAN-04, RF-ADM-12 | — | TC-CAN-04, TC-ADM-12 | `POST /v1/admin/pedidos/{pedidoId}/cancelamento`, `POST /v1/admin/ocorrencias/{ocorrenciaId}/resolucao` |
| RN-CAN-03 | UC-COM-06, UC-ADM-08, UC-SIS-01, UC-SIS-03 | RF-PAG-07, RF-PAG-08, RF-CAN-01, RF-CAN-03, RF-CAN-04, RF-SIS-05 | RNF-CON-05, RNF-CON-09 | TC-PAG-06, TC-PAG-07, TC-NOT-03, TC-CAN-01, TC-CAN-03, TC-CAN-04, TC-SIS-06 | `POST /v1/pedidos/{pedidoId}/cancelamento`, `POST /v1/admin/pedidos/{pedidoId}/cancelamento`, `POST /v1/admin/ocorrencias/{ocorrenciaId}/resolucao`, `POST /v1/webhooks/pagamentos` (Estorno sem endpoint próprio, ADR-0007) |
| RN-CAN-04 | UC-LOG-02 | RF-CAN-05, RF-LOG-03 | — | TC-CAN-05, TC-LOG-03, TC-SEG-03 | `POST /v1/operacao/pedidos/{pedidoId}/ocorrencias` (cancelamento recusado com `403` em `POST /v1/pedidos/{pedidoId}/cancelamento` e `POST /v1/admin/pedidos/{pedidoId}/cancelamento`) |
| RN-CAN-05 | UC-COM-05, UC-COM-06, UC-LOG-04 | RF-PED-07, RF-CAN-02, RF-LOG-05 | — | TC-PED-09, TC-CAN-02, TC-LOG-05 | `GET /v1/pedidos/{pedidoId}`, `POST /v1/pedidos/{pedidoId}/cancelamento`, `POST /v1/admin/pedidos/{pedidoId}/cancelamento` |
| RN-CAN-06 | UC-COM-06, UC-ADM-08, UC-SIS-02 | RF-CAN-01, RF-CAN-04, RF-SIS-06 | — | TC-CAN-01, TC-CAN-04, TC-SIS-07 | `POST /v1/pedidos/{pedidoId}/cancelamento`, `POST /v1/admin/pedidos/{pedidoId}/cancelamento` (+ job interno de expiração) |

### RN-LOG: Logística

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-LOG-01 | UC-LOG-03 | RF-LOG-04 | — | TC-LOG-04 | `POST /v1/operacao/pedidos/{pedidoId}/expedicao` |
| RN-LOG-02 | UC-LOG-02, UC-ADM-09 | RF-ADM-12, RF-LOG-03 | — | TC-ADM-12, TC-LOG-03 | `POST /v1/operacao/pedidos/{pedidoId}/ocorrencias`, `GET /v1/admin/ocorrencias`, `GET /v1/admin/ocorrencias/{ocorrenciaId}` |
| RN-LOG-03 | UC-LOG-01, UC-LOG-02, UC-LOG-03, UC-ADM-09 | RF-ADM-12, RF-LOG-01, RF-LOG-02, RF-LOG-03, RF-LOG-04 | — | TC-ADM-12, TC-LOG-01, TC-LOG-02, TC-LOG-03, TC-LOG-04 | `POST /v1/operacao/pedidos/{pedidoId}/separacao`, `POST /v1/operacao/pedidos/{pedidoId}/ocorrencias`, `POST /v1/operacao/pedidos/{pedidoId}/expedicao`, `POST /v1/admin/ocorrencias/{ocorrenciaId}/resolucao` |
| RN-LOG-04 | UC-LOG-02, UC-ADM-09 | RF-ADM-12, RF-LOG-03 | — | TC-ADM-12, TC-LOG-03 | `GET /v1/admin/ocorrencias`, `GET /v1/admin/ocorrencias/{ocorrenciaId}`, `POST /v1/admin/ocorrencias/{ocorrenciaId}/resolucao` |
| RN-LOG-05 | UC-LOG-04 | RF-LOG-05 | — | TC-LOG-05 | `POST /v1/operacao/pedidos/{pedidoId}/entrega` |
| RN-LOG-06 | UC-ADM-08, UC-ADM-11, UC-LOG-01 | RF-ADM-11, RF-ADM-13, RF-LOG-01 | — | TC-ADM-11, TC-ADM-13, TC-LOG-01 | `GET /v1/admin/pedidos`, `GET /v1/admin/painel`, `GET /v1/operacao/pedidos` |

### RN-AVA: Avaliação

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-AVA-01 | UC-COM-07, UC-LOG-04 | RF-AVA-01, RF-LOG-05 | — | TC-AVA-01, TC-LOG-05 | `POST /v1/produtos/{produtoId}/avaliacoes`, `POST /v1/operacao/pedidos/{pedidoId}/entrega` |
| RN-AVA-02 | UC-COM-07 | RF-AVA-01, RF-AVA-02 | — | TC-AVA-01, TC-AVA-02 | `POST /v1/produtos/{produtoId}/avaliacoes`, `PATCH /v1/avaliacoes/{avaliacaoId}` |
| RN-AVA-03 | UC-COM-07 | RF-AVA-01, RF-AVA-02 | — | TC-AVA-01, TC-AVA-02 | `POST /v1/produtos/{produtoId}/avaliacoes`, `PATCH /v1/avaliacoes/{avaliacaoId}` |
| RN-AVA-04 | UC-CAT-02, UC-COM-07, UC-ADM-10 | RF-CAT-06, RF-AVA-03 | RNF-INT-15 | TC-CAT-03, TC-AVA-03 | `GET /v1/produtos/{produtoId}/avaliacoes`, `GET /v1/admin/avaliacoes`, `POST /v1/admin/avaliacoes/{avaliacaoId}/ocultacao`, `POST /v1/admin/avaliacoes/{avaliacaoId}/exibicao` |
| RN-AVA-05 | UC-COM-07 | RF-AVA-03 | — | TC-AVA-03 | `GET /v1/avaliacoes/minhas`, `POST /v1/admin/avaliacoes/{avaliacaoId}/ocultacao` |

### RN-CON: Contas e acesso

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-CON-01 | UC-CON-01, UC-CON-03, UC-ADM-07 | RF-CON-01, RF-CON-05, RF-ADM-09, RF-ADM-10, RF-ADM-14 | RNF-SEG-02 | TC-CON-01, TC-CON-05, TC-ADM-09, TC-ADM-10, TC-ADM-14, TC-SEG-02, TC-SEG-03 | `POST /v1/auth/cadastro`, `GET /v1/conta`, `GET /v1/admin/contas-internas`, `POST /v1/admin/contas-internas` |
| RN-CON-02 | UC-CON-01 | RF-CON-01 | — | TC-CON-01 | `POST /v1/auth/cadastro` |
| RN-CON-03 | UC-CON-01, UC-CON-03, UC-CON-04, UC-CON-07, UC-ADM-07 | RF-CON-01, RF-CON-08, RF-CON-09, RF-CON-12, RF-ADM-09 | RNF-SEG-07, RNF-SEG-08 | TC-CON-01, TC-CON-08, TC-CON-09, TC-CON-12, TC-ADM-09 | `POST /v1/auth/cadastro`, `POST /v1/auth/login`, `POST /v1/auth/recuperacao-senha/confirmacao`, `PUT /v1/conta/senha`, `POST /v1/admin/contas-internas` |
| RN-CON-04 | UC-CON-01, UC-CON-02, UC-COM-01 | RF-CON-01, RF-CON-03, RF-PED-01 | — | TC-CON-01, TC-CON-03, TC-PED-02 | `POST /v1/auth/cadastro`, `POST /v1/auth/verificacao-email`, `POST /v1/auth/verificacao-email/reenvio`, `GET /v1/conta` |
| RN-CON-05 | UC-CON-03, UC-CON-07, UC-ADM-07 | RF-CON-08, RF-ADM-09 | RNF-FLX-01 | TC-CON-08, TC-ADM-09 | `POST /v1/auth/login`, `GET /v1/conta`, `PUT /v1/conta/senha`, `GET /v1/admin/contas-internas`, `POST /v1/admin/contas-internas`, `PATCH /v1/admin/contas-internas/{usuarioId}`, `POST /v1/admin/contas-internas/{usuarioId}/redefinicao-senha` |
| RN-CON-06 | UC-CON-03, UC-CON-09, UC-ADM-07 | RF-CON-02, RF-CON-05, RF-ADM-10, RF-LEG-04 | RNF-SEG-10 | TC-CON-02, TC-CON-05, TC-ADM-10, TC-LEG-04 | `POST /v1/auth/login`, `POST /v1/auth/renovacao`, `POST /v1/conta/exclusao`, `GET /v1/admin/contas-internas`, `PATCH /v1/admin/contas-internas/{usuarioId}` |
| RN-CON-07 | UC-ADM-07 | RF-ADM-10 | — | TC-ADM-10 | `PATCH /v1/admin/contas-internas/{usuarioId}` |
| RN-CON-08 | UC-CAR-02, UC-CON-06, UC-CON-08, UC-COM-05, UC-COM-07 | RF-CAR-07, RF-CON-11, RF-CON-13, RF-PED-07, RF-AVA-01, RF-AVA-02, RF-LEG-03 | RNF-SEG-01 | TC-CAR-06, TC-CON-11, TC-PED-09, TC-AVA-01, TC-AVA-02, TC-LEG-03, TC-SEG-01 | `GET /v1/conta`, `PATCH /v1/conta`, `GET /v1/conta/enderecos`, `POST /v1/conta/enderecos`, `PATCH /v1/conta/enderecos/{enderecoId}`, `DELETE /v1/conta/enderecos/{enderecoId}`, `POST /v1/conta/exportacao`, `GET /v1/lista-desejos`, `POST /v1/lista-desejos/itens`, `DELETE /v1/lista-desejos/itens/{produtoId}`, `GET /v1/pedidos`, `GET /v1/pedidos/{pedidoId}`, `POST /v1/pedidos/{pedidoId}/cancelamento`, `GET /v1/pedidos/{pedidoId}/comprovante`, `POST /v1/pedidos/{pedidoId}/pagamentos`, `GET /v1/pedidos/{pedidoId}/pagamentos`, `GET /v1/pedidos/{pedidoId}/pagamentos/{pagamentoId}`, `GET /v1/avaliacoes/minhas`, `POST /v1/produtos/{produtoId}/avaliacoes`, `PATCH /v1/avaliacoes/{avaliacaoId}` |
| RN-CON-09 | UC-CON-03, UC-CON-04, UC-CON-05, UC-CON-07, UC-CON-09, UC-ADM-07 | RF-CON-07, RF-CON-09, RF-CON-10, RF-CON-12, RF-ADM-09, RF-ADM-10, RF-LEG-04 | RNF-SEG-09, RNF-SEG-10, RNF-SEG-13 | TC-CON-07, TC-CON-09, TC-CON-10, TC-CON-12, TC-ADM-09, TC-ADM-10, TC-LEG-04 | `POST /v1/auth/login`, `POST /v1/auth/renovacao`, `POST /v1/auth/logout`, `POST /v1/auth/recuperacao-senha/confirmacao`, `PUT /v1/conta/senha`, `POST /v1/conta/exclusao`, `PATCH /v1/admin/contas-internas/{usuarioId}`, `POST /v1/admin/contas-internas/{usuarioId}/redefinicao-senha` |
| RN-CON-10 | UC-CON-03, UC-CON-07 | RF-CON-06 | RNF-SEG-14 | TC-CON-06, TC-CON-12 | `POST /v1/auth/login`, `PUT /v1/conta/senha` |
| RN-CON-11 | UC-CON-02 | RF-CON-03, RF-CON-04 | RNF-SEG-14 | TC-CON-03, TC-CON-04 | `POST /v1/auth/verificacao-email`, `POST /v1/auth/verificacao-email/reenvio` |
| RN-CON-12 | UC-CON-04 | RF-CON-09 | RNF-SEG-13, RNF-SEG-14 | TC-CON-09 | `POST /v1/auth/recuperacao-senha`, `POST /v1/auth/recuperacao-senha/confirmacao` |
| RN-CON-13 | UC-CON-01, UC-CON-03, UC-CON-04 | RF-CON-02, RF-CON-06, RF-CON-09 | RNF-SEG-13 | TC-CON-02, TC-CON-06, TC-CON-09 | `POST /v1/auth/cadastro`, `POST /v1/auth/login`, `POST /v1/auth/recuperacao-senha` |

### RN-NOT: Notificação

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-NOT-01 | UC-COM-03, UC-COM-04, UC-COM-06, UC-COM-08, UC-LOG-01, UC-LOG-03, UC-LOG-04, UC-SIS-01, UC-SIS-02, UC-SIS-03, UC-SIS-04 | RF-PAG-04, RF-PAG-07, RF-CAN-01, RF-LOG-02, RF-LOG-04, RF-LOG-05, RF-SIS-03, RF-SIS-04, RF-SIS-06, RF-SIS-07 | RNF-DES-04, RNF-INT-07 | TC-PED-10, TC-PAG-03, TC-PAG-06, TC-CAN-01, TC-NOT-01, TC-NOT-03, TC-LOG-02, TC-LOG-04, TC-LOG-05, TC-SIS-04, TC-SIS-05, TC-SIS-07, TC-SIS-08 | `GET /v1/notificacoes`, `GET /v1/notificacoes/stream` (geradas via outbox nas mutações de Pedido/Pagamento, no webhook `ESTORNO_CONCLUIDO` e no job de expiração) |
| RN-NOT-02 | UC-COM-08, UC-LOG-01, UC-SIS-01, UC-SIS-04 | RF-LOG-01, RF-SIS-03, RF-SIS-07 | RNF-DES-04 | TC-PED-10, TC-NOT-01, TC-LOG-01, TC-SIS-04, TC-SIS-08 | `GET /v1/notificacoes`, `GET /v1/notificacoes/stream` |
| RN-NOT-03 | UC-COM-08, UC-ADM-03, UC-LOG-02, UC-SIS-04 | RF-ADM-05, RF-LOG-03, RF-SIS-07 | RNF-DES-04 | TC-NOT-01, TC-ADM-05, TC-LOG-03, TC-SIS-08 | `GET /v1/notificacoes`, `GET /v1/notificacoes/stream`, `POST /v1/operacao/pedidos/{pedidoId}/ocorrencias`, `POST /v1/admin/produtos/{produtoId}/movimentacoes-estoque` |
| RN-NOT-04 | UC-COM-08, UC-SIS-04 | RF-NOT-01, RF-NOT-02, RF-NOT-03, RF-SIS-07 | — | TC-NOT-01, TC-NOT-02, TC-NOT-03, TC-SIS-08 | `GET /v1/notificacoes`, `PATCH /v1/notificacoes/{notificacaoId}/leitura`, `POST /v1/notificacoes/leitura-todas`, `GET /v1/notificacoes/stream` |

### RN-LEG: Obrigações legais e dados pessoais

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-LEG-01 | UC-CAT-01, UC-CAT-02 (vinculados por D-63; sem UC dedicado) | RF-LEG-01 | — | TC-LEG-01 | `GET /v1/pedidos/{pedidoId}/comprovante` (rodapé e página de contato são estáticos no front, D-40) |
| RN-LEG-02 | UC-CAT-02 | RF-CAT-06, RF-LEG-02 | RNF-ADQ-05 | TC-CAT-03, TC-LEG-02 | `GET /v1/produtos/{slug}` |
| RN-LEG-03 | UC-CAT-02, UC-COM-05, UC-COM-06 | RF-CAT-06, RF-LEG-02 | — | TC-CAT-03, TC-LEG-02 | `GET /v1/produtos/{slug}`, `GET /v1/pedidos/{pedidoId}/comprovante` |
| RN-LEG-04 | UC-CON-08 | RF-LEG-03 | RNF-SEG-18 | TC-LEG-03 | `POST /v1/conta/exportacao` |
| RN-LEG-05 | UC-CON-09 | RF-LEG-04 | RNF-SEG-18 | TC-LEG-04 | `POST /v1/conta/exclusao` |
| RN-LEG-06 | UC-CON-01 (coleta no cadastro), UC-CON-07 (ext. 2b, alteração e retirada) | RF-LEG-05 | RNF-INT-15, RNF-SEG-17 | TC-LEG-05 | `POST /v1/auth/cadastro`, `GET /v1/conta`, `PATCH /v1/conta` |
| RN-LEG-07 | UC-CON-08, UC-CON-09 | RF-LEG-03, RF-LEG-04 | RNF-SEG-18 | TC-LEG-03, TC-LEG-04 | `POST /v1/conta/exportacao`, `POST /v1/conta/exclusao` |
| RN-LEG-08 | UC-CON-09 | RF-LEG-04 | RNF-SEG-18 | TC-LEG-04 | `POST /v1/conta/exclusao` |

---

## Matriz para trás (RF → Origem → Endpoint)

Contém todos os **90 requisitos funcionais** de [`funcionais.md`](funcionais.md), rastreados de volta às regras, decisões, ADRs e leis que os originaram, e para frente aos endpoints de [`packages/contrato/openapi.yaml`](../../packages/contrato/openapi.yaml).

| RF | Origem (RN, D-xx, ADR, lei) | Endpoint |
|---|---|---|
| RF-CAT-01 | RN-CAT-08, RN-CAT-10, RN-PRC-03, D-20, D-30, ADR-0011 | `GET /v1/produtos`, `GET /v1/categorias` |
| RF-CAT-02 | RN-CAT-01, RN-CAT-10, UC-CAT-01 (ext. 1a) | `GET /v1/categorias`, `GET /v1/produtos` |
| RF-CAT-03 | RN-CAT-08, RN-CAT-10, D-20, D-30 | `GET /v1/produtos` |
| RF-CAT-04 | RN-CAT-10, UC-CAT-01 (ext. 2a, 3a) | `GET /v1/produtos`, `GET /v1/categorias` |
| RF-CAT-05 | RN-CAT-10, D-30, UC-CAT-01 (ext. 5a) | `GET /v1/produtos` |
| RF-CAT-06 | RN-CAT-08, RN-CAT-09, RN-PRC-03, RN-PAG-02, RN-PAG-10, RN-LEG-02, RN-LEG-03, RN-AVA-04, D-07, D-13, D-26, D-32, CDC arts. 26 II e 50, Lei 10.962, Decreto 5.903 art. 9º | `GET /v1/produtos/{slug}`, `GET /v1/produtos/{produtoId}/avaliacoes`, `GET /v1/imagens/{arquivo}` |
| RF-CAT-07 | RN-CAT-08, UC-CAT-02 (ext. 1a) | `GET /v1/produtos/{slug}`, `GET /v1/produtos` |
| RF-CAT-08 | RN-EST-01, RN-CAR-06, D-34, UC-CAT-02 (ext. 2a) | `GET /v1/produtos/{slug}`, `POST /v1/lista-desejos/itens` |
| RF-CAT-09 | RN-FRT-01, RN-FRT-03, RN-FRT-04, RN-FRT-05, D-11, D-24 | `POST /v1/frete/calcular` |
| RF-CAT-10 | RN-CAT-11, RN-PRC-03, D-21 | `GET /v1/produtos/comparacao` |
| RF-CAT-11 | RN-CAT-08, RN-CAT-11, D-21, UC-CAT-03 (ext. 1a, 1b, 3a, 4a) | `GET /v1/produtos/comparacao` |
| RF-CAR-01 | RN-CAR-01, RN-CAT-08, RN-PED-03, RN-EST-01, D-10, D-25 | `POST /v1/carrinho/itens` |
| RF-CAR-02 | RN-CAR-03, D-05, ADR-0002 | `POST /v1/carrinho/itens`, `GET /v1/carrinho` |
| RF-CAR-03 | RN-CAR-01, RN-PRC-03, RN-PRC-13, D-25, RNF-INT-13 | `GET /v1/carrinho`, `PATCH /v1/carrinho/itens/{produtoId}`, `DELETE /v1/carrinho/itens/{produtoId}` |
| RF-CAR-04 | RN-CAR-02, RN-CAT-08, RN-EST-01, D-25, UC-CAR-01 (ext. 4a, 4b, 4c) | `GET /v1/carrinho` |
| RF-CAR-05 | RN-PRC-04 a RN-PRC-11, RN-PRC-13, RN-FRT-03, RN-FRT-04, D-06, D-11, D-26 | `GET /v1/carrinho`, `POST /v1/frete/calcular` |
| RF-CAR-06 | RN-CAR-03, RN-CAR-04, RN-CAR-05, RN-PED-03, D-05, D-10, D-42 | `POST /v1/carrinho/uniao` |
| RF-CAR-07 | RN-CAR-06, RN-CON-08, RN-PRC-03, D-34 | `GET /v1/lista-desejos`, `POST /v1/lista-desejos/itens`, `DELETE /v1/lista-desejos/itens/{produtoId}`, `POST /v1/carrinho/itens` |
| RF-CAR-08 | RN-CAR-07, RN-CAT-08, D-34 | `GET /v1/lista-desejos` |
| RF-CON-01 | RN-CON-01 a RN-CON-04, RN-CAR-04, D-01, D-04, D-05, D-33, ADR-0010 | `POST /v1/auth/cadastro`, `POST /v1/carrinho/uniao` |
| RF-CON-02 | RN-CON-06, RN-CON-13, ADR-0010, UC-CON-01 (ext. 5a), UC-CON-03 (ext. 2a-2c), UC-CON-04 | `POST /v1/auth/cadastro`, `POST /v1/auth/login`, `POST /v1/auth/recuperacao-senha` |
| RF-CON-03 | RN-CON-04, RN-CON-11, RN-PED-01, D-04 | `POST /v1/auth/verificacao-email` |
| RF-CON-04 | RN-CON-11, D-04, UC-CON-02 (ext. 1a) | `POST /v1/auth/verificacao-email/reenvio` |
| RF-CON-05 | RN-CON-01, RN-CON-06, D-02, D-03, ADR-0002, ADR-0010 | `POST /v1/auth/login` |
| RF-CON-06 | RN-CON-10, RN-CON-13, RNF-SEG-14 | `POST /v1/auth/login`, `PUT /v1/conta/senha` |
| RF-CON-07 | RN-CON-09, D-02, D-48, D-49, ADR-0010 | `POST /v1/auth/renovacao` |
| RF-CON-08 | RN-CON-03, RN-CON-05, D-01, D-19, D-51, ADR-0010 | `POST /v1/auth/login`, `GET /v1/conta`, `PUT /v1/conta/senha` |
| RF-CON-09 | RN-CON-03, RN-CON-09, RN-CON-12, RN-CON-13, D-01, D-02, D-04, D-41, D-47, ADR-0010 | `POST /v1/auth/recuperacao-senha`, `POST /v1/auth/recuperacao-senha/confirmacao` |
| RF-CON-10 | RN-CON-09, D-02, D-41, ADR-0002, ADR-0010 | `POST /v1/auth/logout` |
| RF-CON-11 | RN-FRT-05, RN-FRT-06, RN-PED-02, RN-CON-08, D-24, D-33 | `GET /v1/cep/{cep}`, `GET /v1/conta/enderecos`, `POST /v1/conta/enderecos`, `PATCH /v1/conta/enderecos/{enderecoId}`, `DELETE /v1/conta/enderecos/{enderecoId}` |
| RF-CON-12 | RN-CON-03, RN-CON-09, D-01, D-02, D-41, ADR-0010 | `GET /v1/conta`, `PATCH /v1/conta`, `PUT /v1/conta/senha` |
| RF-CON-13 | RN-CON-08, RNF-SEG-01 | `GET /v1/pedidos/{pedidoId}`, `PATCH /v1/conta/enderecos/{enderecoId}`, `DELETE /v1/conta/enderecos/{enderecoId}`, `DELETE /v1/lista-desejos/itens/{produtoId}`, `PATCH /v1/avaliacoes/{avaliacaoId}` (transversal às rotas autenticadas do Cliente) |
| RF-PED-01 | RN-PED-01, RN-CON-04, D-04 | `POST /v1/pedidos/revisao`, `POST /v1/pedidos`, `POST /v1/auth/verificacao-email/reenvio` |
| RF-PED-02 | RN-PED-05, RN-PRC-03 a RN-PRC-13, RN-FRT-03, RN-FRT-04, RN-PAG-01, RN-PAG-02, RN-PAG-10, D-06, D-07, D-11, D-13, D-16, ADR-0007, Decreto 7.962 art. 4º, Lei 10.962, Decreto 5.903 art. 9º | `GET /v1/conta/enderecos`, `POST /v1/pedidos/revisao` |
| RF-PED-03 | RN-PED-01 a RN-PED-09, RN-PRC-03 a RN-PRC-13, RN-EST-01, RN-EST-03, RN-PAG-03, D-06, D-08, D-10, D-25, ADR-0005, ADR-0007, ADR-0008 | `POST /v1/pedidos` |
| RF-PED-04 | RN-PED-04, RN-EST-03, D-10, ADR-0005, RNF-SEG-06 | `POST /v1/pedidos`, `GET /v1/pedidos` |
| RF-PED-05 | RN-PED-06, RN-EST-03, RN-PRC-13, D-25, ADR-0005 | `POST /v1/pedidos` |
| RF-PED-06 | RN-PED-07, D-16, ADR-0007 | `POST /v1/pedidos`, `POST /v1/pedidos/{pedidoId}/pagamentos` |
| RF-PED-07 | RN-CON-08, RN-PED-02, RN-PED-08, RN-PED-09, RN-PED-10, RN-CAN-05, D-09, D-13, D-18, Decreto 7.962 art. 4º, CDC art. 49 | `GET /v1/pedidos`, `GET /v1/pedidos/{pedidoId}`, `GET /v1/pedidos/{pedidoId}/comprovante` |
| RF-PED-08 | RN-PED-08, RN-PED-09, ADR-0002, ADR-0006, ADR-0008 | `GET /v1/notificacoes/stream` |
| RF-PAG-01 | RN-PAG-01, RN-PAG-03, RN-PAG-05, D-08, ADR-0003 | `POST /v1/pedidos/{pedidoId}/pagamentos`, `GET /v1/pedidos/{pedidoId}/pagamentos`, `GET /v1/pedidos/{pedidoId}/pagamentos/{pagamentoId}` |
| RF-PAG-02 | RN-PAG-03, D-08, UC-COM-02 (ext. 4a) | — (interno: comportamento de tela ao receber expiração por `GET /v1/notificacoes/stream` e refazer o Carrinho com `POST /v1/carrinho/itens`) |
| RF-PAG-03 | RN-PAG-01, RN-PAG-02, RN-PAG-05, RN-PAG-07, RN-PAG-09, RN-PAG-10, RN-PED-08, RN-PED-09, RN-PED-10, D-07, D-13, ADR-0003, ADR-0007, Decreto 7.962 art. 4º | `POST /v1/pedidos/{pedidoId}/pagamentos`, `GET /v1/pedidos/{pedidoId}/comprovante` |
| RF-PAG-04 | RN-PAG-03, RN-PAG-04, RN-NOT-01, D-08, D-27 | `POST /v1/pedidos/{pedidoId}/pagamentos` |
| RF-PAG-05 | RN-PAG-05, ADR-0007, UC-COM-03 (ext. 4b) | `POST /v1/pedidos/{pedidoId}/pagamentos` |
| RF-PAG-06 | RN-PAG-01, RN-PAG-03, RN-PAG-04, RN-PAG-05, D-08, ADR-0003 | `POST /v1/pedidos/{pedidoId}/pagamentos`, `GET /v1/pedidos/{pedidoId}/pagamentos`, `GET /v1/pedidos/{pedidoId}/pagamentos/{pagamentoId}` |
| RF-PAG-07 | RN-CAN-03, RN-PAG-07, RN-PAG-08, RN-NOT-01, D-09, D-15, D-46, D-54, D-58, D-59, ADR-0003, ADR-0007, ADR-0008, ADR-0009, Decreto 7.962 art. 5º § 3º | — (interno: Estorno sem endpoint próprio pela ADR-0007; nasce no cancelamento ou webhook e é confirmado por `POST /v1/webhooks/pagamentos`) |
| RF-PAG-08 | RN-CAN-03, D-46, D-57, ADR-0007, ADR-0008, ADR-0009, UC-SIS-03 (ext. 3a) | — (interno: job agendado a cada minuto com `FOR UPDATE SKIP LOCKED` de retentativa de Estorno pendente ou com falha, UC-SIS-03) |
| RF-CAN-01 | RN-CAN-01, RN-CAN-03, RN-CAN-06, RN-EST-04, RN-PRC-14, RN-PED-08, RN-PED-09, RN-NOT-01, D-06, D-09, D-13, D-27, ADR-0005, ADR-0007, ADR-0008 | `POST /v1/pedidos/{pedidoId}/cancelamento` |
| RF-CAN-02 | RN-CAN-05, RN-PED-08, D-09, D-13, CDC art. 49 | `POST /v1/pedidos/{pedidoId}/cancelamento`, `POST /v1/admin/pedidos/{pedidoId}/cancelamento` |
| RF-CAN-03 | RN-CAN-03, RN-EST-04, RN-PRC-14, D-09, ADR-0007 | `POST /v1/pedidos/{pedidoId}/cancelamento`, `POST /v1/admin/pedidos/{pedidoId}/cancelamento` |
| RF-CAN-04 | RN-CAN-01, RN-CAN-02, RN-CAN-03, RN-CAN-06, RN-PED-09, D-09 | `POST /v1/admin/pedidos/{pedidoId}/cancelamento` |
| RF-CAN-05 | RN-CAN-04, RN-PED-08, D-09, D-17 | `POST /v1/pedidos/{pedidoId}/cancelamento`, `POST /v1/admin/pedidos/{pedidoId}/cancelamento` |
| RF-AVA-01 | RN-AVA-01, RN-AVA-02, RN-AVA-03, RN-CON-08, D-12 | `POST /v1/produtos/{produtoId}/avaliacoes` |
| RF-AVA-02 | RN-AVA-02, RN-AVA-03, RN-CON-08, D-12 | `GET /v1/avaliacoes/minhas`, `PATCH /v1/avaliacoes/{avaliacaoId}` |
| RF-AVA-03 | RN-AVA-04, RN-AVA-05, D-12 | `GET /v1/admin/avaliacoes`, `POST /v1/admin/avaliacoes/{avaliacaoId}/ocultacao`, `POST /v1/admin/avaliacoes/{avaliacaoId}/exibicao`, `GET /v1/avaliacoes/minhas` |
| RF-NOT-01 | RN-NOT-04, D-27, ADR-0002, ADR-0006, ADR-0008 | `GET /v1/notificacoes`, `GET /v1/notificacoes/stream` |
| RF-NOT-02 | RN-NOT-04, D-27, UC-COM-08 (ext. 5a) | `PATCH /v1/notificacoes/{notificacaoId}/leitura` |
| RF-NOT-03 | RN-NOT-04, D-27, UC-COM-08 (ext. 4a) | `POST /v1/notificacoes/leitura-todas` |
| RF-ADM-01 | RN-CAT-01, RN-CAT-03, D-31, D-65 | `GET /v1/admin/categorias`, `POST /v1/admin/categorias`, `PATCH /v1/admin/categorias/{categoriaId}`, `DELETE /v1/admin/categorias/{categoriaId}` |
| RF-ADM-02 | RN-CAT-02, RN-CAT-04, RN-CAT-09, RN-PED-02, D-31, D-32 | `GET /v1/admin/produtos`, `POST /v1/admin/produtos`, `GET /v1/admin/produtos/{produtoId}`, `PATCH /v1/admin/produtos/{produtoId}` |
| RF-ADM-03 | RN-CAT-05, RN-CAT-06, D-22, D-32, RNF-SEG-20 | `POST /v1/admin/produtos/{produtoId}/imagens`, `PATCH /v1/admin/produtos/{produtoId}/imagens`, `DELETE /v1/admin/produtos/{produtoId}/imagens/{imagemId}`, `GET /v1/imagens/{arquivo}` |
| RF-ADM-04 | RN-CAT-05, RN-CAT-07, RN-CAT-08, RN-CAR-07, D-22, D-32, D-34 | `POST /v1/admin/produtos/{produtoId}/ativacao`, `POST /v1/admin/produtos/{produtoId}/desativacao` |
| RF-ADM-05 | RN-EST-01, RN-EST-02, RN-EST-05, RN-EST-06, RN-NOT-03, D-27, ADR-0005, pesquisa 04 | `GET /v1/admin/produtos/{produtoId}/movimentacoes-estoque`, `POST /v1/admin/produtos/{produtoId}/movimentacoes-estoque` |
| RF-ADM-06 | RN-PRC-01, RN-PRC-02, RN-PRC-03, RN-PED-02, D-26 | `GET /v1/admin/produtos/{produtoId}/promocoes`, `POST /v1/admin/produtos/{produtoId}/promocoes`, `POST /v1/admin/promocoes/{promocaoId}/encerramento`, `DELETE /v1/admin/promocoes/{promocaoId}` |
| RF-ADM-07 | RN-PRC-04, RN-PRC-05, RN-PRC-07, RN-PRC-14, RN-PRC-15, D-06, D-26 | `GET /v1/admin/cupons`, `POST /v1/admin/cupons`, `GET /v1/admin/cupons/{cupomId}`, `PATCH /v1/admin/cupons/{cupomId}`, `GET /v1/admin/cupons/{cupomId}/usos` |
| RF-ADM-08 | RN-FRT-01, RN-FRT-02, RN-FRT-04, RN-FRT-07, RN-PED-02, RN-PED-03, RN-PED-04, RN-PAG-02, D-07, D-10, D-11 | `GET /v1/admin/frete/regioes`, `PUT /v1/admin/frete/regioes/{digitoCep}`, `GET /v1/admin/configuracoes`, `PUT /v1/admin/configuracoes` |
| RF-ADM-09 | RN-CON-01, RN-CON-03, RN-CON-05, RN-CON-09, D-01, D-02, D-19, ADR-0010 | `GET /v1/admin/contas-internas`, `POST /v1/admin/contas-internas`, `PATCH /v1/admin/contas-internas/{usuarioId}`, `POST /v1/admin/contas-internas/{usuarioId}/redefinicao-senha` |
| RF-ADM-10 | RN-CON-01, RN-CON-06, RN-CON-07, RN-CON-09, D-02, D-19, D-50, ADR-0010 | `PATCH /v1/admin/contas-internas/{usuarioId}` |
| RF-ADM-11 | RN-LOG-06, RN-PED-09, D-28, D-57 | `GET /v1/admin/pedidos`, `GET /v1/admin/pedidos/{pedidoId}` |
| RF-ADM-12 | RN-LOG-02, RN-LOG-03, RN-LOG-04, RN-CAN-02, RN-PED-09, D-09, D-17 | `GET /v1/admin/ocorrencias`, `GET /v1/admin/ocorrencias/{ocorrenciaId}`, `POST /v1/admin/ocorrencias/{ocorrenciaId}/resolucao` |
| RF-ADM-13 | RN-LOG-06, RN-EST-06, D-28 | `GET /v1/admin/painel`, `GET /v1/admin/produtos`, `GET /v1/admin/pedidos`, `GET /v1/admin/ocorrencias` |
| RF-ADM-14 | RN-CON-01, pesquisa 04, `04-administracao.md` | — (interno: trilha de auditoria gravada automaticamente nas rotas de escrita de `/v1/admin/*`) |
| RF-LOG-01 | RN-LOG-03, RN-LOG-06, RN-NOT-02, D-17, D-27, D-28, ADR-0006 | `GET /v1/operacao/pedidos`, `GET /v1/operacao/pedidos/{pedidoId}`, `GET /v1/notificacoes/stream` |
| RF-LOG-02 | RN-PED-08, RN-PED-09, RN-LOG-03, RN-NOT-01, D-17, D-27, ADR-0008 | `POST /v1/operacao/pedidos/{pedidoId}/separacao` |
| RF-LOG-03 | RN-LOG-02, RN-LOG-03, RN-LOG-04, RN-CAN-04, RN-NOT-03, D-17, D-27, ADR-0008 | `POST /v1/operacao/pedidos/{pedidoId}/ocorrencias` |
| RF-LOG-04 | RN-PED-08, RN-PED-09, RN-LOG-01, RN-LOG-03, RN-EST-04, RN-NOT-01, D-18, D-27, D-62, ADR-0008 | `POST /v1/operacao/pedidos/{pedidoId}/expedicao` |
| RF-LOG-05 | RN-PED-08, RN-PED-09, RN-LOG-05, RN-AVA-01, RN-CAN-05, RN-NOT-01, D-12, D-13, D-18, D-27, ADR-0008 | `POST /v1/operacao/pedidos/{pedidoId}/entrega` |
| RF-SIS-01 | RN-PAG-06, ADR-0008, RNF-SEG-16 | `POST /v1/webhooks/pagamentos` |
| RF-SIS-02 | RN-PAG-06, RN-PAG-07, D-53, ADR-0008, RNF-CON-07, RNF-SEG-16, pesquisa 03 | `POST /v1/webhooks/pagamentos` |
| RF-SIS-03 | RN-PAG-06, RN-PAG-07, RN-PED-08, RN-PED-09, RN-NOT-01, RN-NOT-02, D-27, ADR-0003, ADR-0008 | `POST /v1/webhooks/pagamentos` |
| RF-SIS-04 | RN-PAG-04, RN-NOT-01, D-08, D-27, ADR-0008 | `POST /v1/webhooks/pagamentos` |
| RF-SIS-05 | RN-PAG-08, RN-CAN-03, D-15, D-54, D-55, ADR-0009, UC-SIS-01 (ext. 6a, 6b) | `POST /v1/webhooks/pagamentos` |
| RF-SIS-06 | RN-PAG-03, RN-CAN-06, RN-EST-04, RN-PRC-14, RN-PED-08, RN-PED-09, RN-NOT-01, D-06, D-08, D-09, D-27, D-56, ADR-0005, ADR-0008, ADR-0009 | — (interno: job agendado a cada minuto com `FOR UPDATE SKIP LOCKED`, ADR-0009) |
| RF-SIS-07 | RN-NOT-01 a RN-NOT-04, RN-EST-06, D-27, D-43, D-45, D-59, D-60, ADR-0002, ADR-0006, ADR-0008 | `GET /v1/notificacoes/stream` (alimentado pelo relay interno do outbox transacional a cada 1 s em lotes de até 50, retido por 24 h, ADR-0008) |
| RF-LEG-01 | RN-LEG-01, D-13, D-40, D-63, Decreto 7.962 art. 2º | — (interno: rodapé institucional e página de contato estática no front, D-40; identificação também presente em `GET /v1/pedidos/{pedidoId}/comprovante`) |
| RF-LEG-02 | RN-LEG-02, RN-LEG-03, RN-CAT-09, RN-PAG-10, D-13, CDC arts. 26 II, 49 e 50, Lei 10.962 art. 2º, Decreto 5.903 art. 9º | `GET /v1/produtos/{slug}`, `POST /v1/pedidos/revisao`, `GET /v1/pedidos/{pedidoId}`, `GET /v1/pedidos/{pedidoId}/comprovante` |
| RF-LEG-03 | RN-LEG-04, RN-LEG-07, RN-CON-08, D-14, D-66, LGPD art. 18 | `POST /v1/conta/exportacao` |
| RF-LEG-04 | RN-LEG-05, RN-LEG-07, RN-LEG-08, RN-CON-06, RN-CON-09, D-14, D-66, D-67, LGPD art. 16 e 18, CTN art. 173 | `POST /v1/conta/exclusao` |
| RF-LEG-05 | RN-LEG-06, D-14, LGPD art. 8º | `POST /v1/auth/cadastro`, `PATCH /v1/conta` |

---

## Relatório de cobertura

### Totais e cobertura por teste e por contrato

| Artefato | Total no projeto | Cobertos por RF | Cobertos por TC | Com rota no `openapi.yaml` | Percentual coberto |
|---|---|---|---|---|---|
| **Regras de Negócio (RN)** | 108 | 108 | 108 | 108 (100% mapeadas a endpoints ou processos internos) | 100,0% por UC, RF e TC |
| **Casos de Uso (UC)** | 41 | 41 | 41 | 38 com rota HTTP direta + 3 processos internos (`UC-SIS-02`, `UC-SIS-03`, `UC-SIS-04`) | 100,0% por TC |
| **Requisitos Funcionais (RF)** | 90 (80 Must, 10 Should) | — | 90 (80 Must, 10 Should) | **84 com rota HTTP direta (93,3%)** + **6 internos/estáticos (6,7%)** | 100,0% por TC e 100,0% mapeados |
| **Casos de Teste de Aceitação (TC)** | 89 | — | — | — | — |
| **Operações no `openapi.yaml`** | 98 | 98 | — | 98 | 100,0% rastreadas |

Os **6 RF sem rota HTTP própria** (`— (interno: ...)`) são:

- `RF-PAG-02`: comportamento de tela ao receber expiração por `GET /v1/notificacoes/stream` e refazer o Carrinho com `POST /v1/carrinho/itens`.
- `RF-PAG-07`: Estorno sem endpoint próprio (ADR-0007), acionado internamente no cancelamento ou webhook e confirmado por `POST /v1/webhooks/pagamentos` (`ESTORNO_CONCLUIDO`, D-46, D-59).
- `RF-PAG-08`: job agendado a cada minuto com `FOR UPDATE SKIP LOCKED` de retentativa de Estorno pendente ou com falha (`UC-SIS-03`, D-57).
- `RF-ADM-14`: trilha de auditoria gravada internamente em toda escrita de `/v1/admin/*`.
- `RF-SIS-06`: job agendado de expiração do Prazo de Pagamento (`@nestjs/schedule`, ADR-0009, D-56).
- `RF-LEG-01`: rodapé institucional e página de contato estática no front (D-40, vinculado a `UC-CAT-01` e `UC-CAT-02` por D-63).

### Itens sem cobertura ou com cobertura parcial

**Nenhum item sem cobertura.** As 108 regras de negócio (incluindo as atualizações da rodada 4 de `decisoes.md`, D-41 a D-71), os 41 casos de uso, os 90 requisitos funcionais e as 98 operações do contrato estão 100% cobertos. A regra `RN-LEG-01` (rodapé institucional e página de contato estática, D-40) foi formalmente vinculada a `UC-CAT-01` e `UC-CAT-02` sem caso de uso dedicado pela decisão **D-63**.
