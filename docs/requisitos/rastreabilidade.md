# Matriz de Rastreabilidade

Rastreabilidade bidirecional do projeto, ligando as origens (pesquisas, decisões do grilling, ADRs e legislação) às regras de negócio ([`../regras-de-negocio.md`](../regras-de-negocio.md)), casos de uso ([`../casos-de-uso/`](../casos-de-uso/README.md)), requisitos funcionais ([`funcionais.md`](funcionais.md)), requisitos não funcionais ([`nao-funcionais.md`](nao-funcionais.md)) e casos de teste de aceitação ([`casos-de-teste.md`](casos-de-teste.md)). A coluna **Endpoint** permanece como *"a definir no contrato"* até a escrita do `openapi.yaml` (ADR-0001). Os termos seguem o [`GLOSSARY.md`](../../GLOSSARY.md).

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
        ETC1 --> EEP1["POST /v1/pedidos (a definir no contrato) + e2e API e Playwright"]
    end

    P -. "exemplificado por" .-> EP1
```

---

## Matriz para a frente (RN → UC → RF → RNF → TC → Endpoint)

Contém todas as **108 regras de negócio** de [`../regras-de-negocio.md`](../regras-de-negocio.md). Qualquer RN sem UC, RF ou TC está marcada explicitamente como **sem cobertura**, com o motivo.

### RN-CAT: Catálogo

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-CAT-01 | UC-ADM-01, UC-CAT-01 | RF-ADM-01, RF-CAT-02 | — | TC-ADM-01, TC-CAT-02 | a definir no contrato |
| RN-CAT-02 | UC-ADM-02 | RF-ADM-02 | — | TC-ADM-02 | a definir no contrato |
| RN-CAT-03 | UC-ADM-01 | RF-ADM-01 | — | TC-ADM-01 | a definir no contrato |
| RN-CAT-04 | UC-ADM-02 | RF-ADM-02 | — | TC-ADM-02 | a definir no contrato |
| RN-CAT-05 | UC-ADM-02 | RF-ADM-03, RF-ADM-04 | RNF-SEG-20 | TC-ADM-03, TC-ADM-04 | a definir no contrato |
| RN-CAT-06 | UC-ADM-02 | RF-ADM-03 | RNF-DES-07, RNF-SEG-20 | TC-ADM-03 | a definir no contrato |
| RN-CAT-07 | UC-ADM-02 | RF-ADM-04 | — | TC-ADM-04 | a definir no contrato |
| RN-CAT-08 | UC-CAT-01, UC-CAT-02, UC-CAT-03, UC-CAR-01, UC-CAR-02, UC-ADM-02 | RF-CAT-01, RF-CAT-03, RF-CAT-06, RF-CAT-07, RF-CAT-11, RF-CAR-01, RF-CAR-04, RF-CAR-08, RF-ADM-04 | — | TC-CAT-01, TC-CAT-03, TC-CAT-04, TC-CAT-06, TC-CAR-01, TC-CAR-03, TC-CAR-06, TC-ADM-04 | a definir no contrato |
| RN-CAT-09 | UC-CAT-02, UC-ADM-02 | RF-CAT-06, RF-ADM-02, RF-LEG-02 | — | TC-CAT-03, TC-ADM-02, TC-LEG-02 | a definir no contrato |
| RN-CAT-10 | UC-CAT-01 | RF-CAT-01, RF-CAT-02, RF-CAT-03, RF-CAT-04, RF-CAT-05 | RNF-ADQ-07, RNF-DES-02 | TC-CAT-01, TC-CAT-02 | a definir no contrato |
| RN-CAT-11 | UC-CAT-03 | RF-CAT-10, RF-CAT-11 | — | TC-CAT-06 | a definir no contrato |

### RN-PRC: Preço, Promoção e Cupom

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-PRC-01 | UC-ADM-04 | RF-ADM-06 | — | TC-ADM-06 | a definir no contrato |
| RN-PRC-02 | UC-ADM-04 | RF-ADM-06 | — | TC-ADM-06 | a definir no contrato |
| RN-PRC-03 | UC-CAT-01, UC-CAT-02, UC-CAT-03, UC-CAR-01, UC-CAR-02, UC-COM-01, UC-ADM-04 | RF-CAT-01, RF-CAT-06, RF-CAT-10, RF-CAR-03, RF-CAR-07, RF-PED-02, RF-PED-03, RF-ADM-06 | RNF-ADQ-03 | TC-CAT-01, TC-CAT-03, TC-CAT-06, TC-CAR-01, TC-CAR-06, TC-PED-01, TC-ADM-06 | a definir no contrato |
| RN-PRC-04 | UC-CAR-01, UC-COM-01, UC-ADM-05 | RF-CAR-05, RF-PED-02, RF-PED-03, RF-ADM-07 | RNF-ADQ-03 | TC-CAR-04, TC-PED-01, TC-ADM-07 | a definir no contrato |
| RN-PRC-05 | UC-CAR-01, UC-COM-01, UC-ADM-05 | RF-CAR-05, RF-PED-02, RF-PED-03, RF-ADM-07 | RNF-ADQ-03 | TC-CAR-04, TC-PED-01, TC-ADM-07 | a definir no contrato |
| RN-PRC-06 | UC-CAR-01, UC-COM-01, UC-ADM-05 | RF-CAR-05, RF-PED-02, RF-PED-03 | RNF-ADQ-03 | TC-CAR-04, TC-PED-01 | a definir no contrato |
| RN-PRC-07 | UC-CAR-01, UC-COM-01, UC-ADM-05 | RF-CAR-05, RF-PED-02, RF-PED-03, RF-ADM-07 | RNF-ADQ-03, RNF-SEG-05 | TC-CAR-04, TC-PED-01, TC-PED-06, TC-ADM-07 | a definir no contrato |
| RN-PRC-08 | UC-CAR-01, UC-COM-01, UC-ADM-05 | RF-CAR-05, RF-PED-02, RF-PED-03 | RNF-ADQ-03 | TC-CAR-04, TC-PED-01 | a definir no contrato |
| RN-PRC-09 | UC-CAR-01, UC-COM-01, UC-ADM-05 | RF-CAR-05, RF-PED-02, RF-PED-03 | RNF-ADQ-03 | TC-CAR-04, TC-PED-01 | a definir no contrato |
| RN-PRC-10 | UC-CAR-01, UC-COM-01 | RF-CAR-05, RF-PED-02, RF-PED-03 | RNF-ADQ-03 | TC-CAR-04, TC-PED-01 | a definir no contrato |
| RN-PRC-11 | UC-CAR-01, UC-COM-01 | RF-CAR-05, RF-PED-02, RF-PED-03 | RNF-ADQ-03 | TC-CAR-04, TC-PED-01 | a definir no contrato |
| RN-PRC-12 | UC-COM-01 | RF-PED-02, RF-PED-03 | RNF-ADQ-01, RNF-ADQ-02 | TC-PED-01, TC-SEG-04 | a definir no contrato |
| RN-PRC-13 | UC-CAR-01, UC-COM-01 | RF-CAR-03, RF-CAR-05, RF-PED-02, RF-PED-03, RF-PED-05 | RNF-SEG-04 | TC-CAR-01, TC-CAR-04, TC-PED-03, TC-PED-04, TC-SEG-02 | a definir no contrato |
| RN-PRC-14 | UC-COM-06, UC-ADM-05, UC-ADM-08, UC-SIS-02 | RF-CAN-01, RF-CAN-03, RF-ADM-07, RF-SIS-06 | RNF-SEG-05 | TC-PED-06, TC-CAN-01, TC-CAN-03, TC-ADM-07, TC-SIS-07 | a definir no contrato |
| RN-PRC-15 | UC-ADM-05 | RF-ADM-07 | — | TC-ADM-07 | a definir no contrato |

### RN-FRT: Frete e endereço

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-FRT-01 | UC-CAT-02, UC-ADM-06 | RF-CAT-09, RF-ADM-08 | — | TC-CAT-05, TC-ADM-08 | a definir no contrato |
| RN-FRT-02 | UC-ADM-06 | RF-ADM-08 | — | TC-ADM-08 | a definir no contrato |
| RN-FRT-03 | UC-CAT-02, UC-CAR-01, UC-COM-01, UC-ADM-06 | RF-CAT-09, RF-CAR-05, RF-PED-02, RF-PED-03 | — | TC-CAT-05, TC-CAR-04 | a definir no contrato |
| RN-FRT-04 | UC-CAT-02, UC-CAR-01, UC-COM-01, UC-ADM-06 | RF-CAT-09, RF-CAR-05, RF-PED-02, RF-PED-03, RF-ADM-08 | RNF-ADQ-03 | TC-CAT-05, TC-CAR-04, TC-PED-01, TC-ADM-08 | a definir no contrato |
| RN-FRT-05 | UC-CAT-02, UC-CON-06 | RF-CAT-09, RF-CON-11 | RNF-CON-10 | TC-CAT-05, TC-CON-11 | a definir no contrato |
| RN-FRT-06 | UC-CON-06 | RF-CON-11 | — | TC-CON-11 | a definir no contrato |
| RN-FRT-07 | UC-ADM-06 | RF-ADM-08 | — | TC-ADM-08 | a definir no contrato |

### RN-CAR: Carrinho e Lista de Desejos

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-CAR-01 | UC-CAR-01 | RF-CAR-01, RF-CAR-03 | — | TC-CAR-01, TC-CAR-03 | a definir no contrato |
| RN-CAR-02 | UC-CAR-01 | RF-CAR-04 | — | TC-CAR-03 | a definir no contrato |
| RN-CAR-03 | UC-CAR-01 | RF-CAR-02, RF-CAR-06 | — | TC-CAR-02, TC-CAR-05 | a definir no contrato |
| RN-CAR-04 | UC-CAR-01, UC-CON-01, UC-CON-03 | RF-CAR-06, RF-CON-01 | RNF-INT-10 | TC-CAR-05, TC-CON-01 | a definir no contrato |
| RN-CAR-05 | UC-CAR-01, UC-CON-03 | RF-CAR-06 | — | TC-CAR-05 | a definir no contrato |
| RN-CAR-06 | UC-CAT-02, UC-CAR-02 | RF-CAT-08, RF-CAR-07 | — | TC-CAT-04, TC-CAR-06 | a definir no contrato |
| RN-CAR-07 | UC-CAR-02, UC-ADM-02 | RF-CAR-08, RF-ADM-04 | — | TC-CAR-06, TC-ADM-04 | a definir no contrato |

### RN-EST: Estoque

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-EST-01 | UC-CAT-02, UC-CAR-01, UC-COM-01, UC-ADM-03 | RF-CAT-08, RF-CAR-01, RF-CAR-04, RF-PED-03, RF-ADM-05 | RNF-CON-01, RNF-CON-03 | TC-CAT-04, TC-CAR-01, TC-CAR-03, TC-PED-03, TC-PED-05, TC-PED-11, TC-ADM-05 | a definir no contrato |
| RN-EST-02 | UC-ADM-03 | RF-ADM-05 | RNF-CON-03 | TC-ADM-05 | a definir no contrato |
| RN-EST-03 | UC-COM-01 | RF-PED-03, RF-PED-04, RF-PED-05 | RNF-CON-01, RNF-DES-03, RNF-SEG-05 | TC-PED-02, TC-PED-03, TC-PED-04, TC-PED-05, TC-PED-10, TC-PED-11 | a definir no contrato |
| RN-EST-04 | UC-COM-06, UC-ADM-08, UC-LOG-03, UC-SIS-02 | RF-CAN-01, RF-CAN-03, RF-LOG-04, RF-SIS-06 | RNF-CON-08 | TC-CAN-01, TC-CAN-03, TC-LOG-04, TC-SIS-07 | a definir no contrato |
| RN-EST-05 | UC-ADM-03 | RF-ADM-05 | — | TC-ADM-05 | a definir no contrato |
| RN-EST-06 | UC-ADM-03, UC-ADM-11, UC-SIS-04 | RF-ADM-05, RF-ADM-13, RF-SIS-07 | — | TC-ADM-05, TC-ADM-13, TC-SIS-08 | a definir no contrato |

### RN-PED: Pedido

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-PED-01 | UC-CON-02, UC-COM-01 | RF-CON-03, RF-PED-01, RF-PED-03 | — | TC-CON-03, TC-PED-02 | a definir no contrato |
| RN-PED-02 | UC-CON-06, UC-COM-01, UC-COM-05, UC-ADM-02, UC-ADM-04, UC-ADM-06 | RF-CON-11, RF-PED-03, RF-PED-07, RF-ADM-02, RF-ADM-06, RF-ADM-08 | — | TC-CON-11, TC-PED-03, TC-PED-09, TC-PED-10, TC-ADM-02, TC-ADM-06, TC-ADM-08 | a definir no contrato |
| RN-PED-03 | UC-CAT-02, UC-CAR-01, UC-COM-01, UC-ADM-06 | RF-CAR-01, RF-CAR-06, RF-PED-03, RF-ADM-08 | RNF-SEG-04 | TC-CAR-01, TC-CAR-05, TC-PED-03, TC-ADM-08 | a definir no contrato |
| RN-PED-04 | UC-COM-01, UC-ADM-06 | RF-PED-03, RF-PED-04, RF-ADM-08 | RNF-SEG-06 | TC-PED-02, TC-ADM-08 | a definir no contrato |
| RN-PED-05 | UC-COM-01 | RF-PED-02, RF-PED-03 | RNF-INT-09 | TC-PED-03, TC-PED-10 | a definir no contrato |
| RN-PED-06 | UC-COM-01 | RF-PED-05 | RNF-INT-04 | TC-PED-04, TC-PED-11 | a definir no contrato |
| RN-PED-07 | UC-COM-01 | RF-PED-06 | RNF-CON-05 | TC-PED-07, TC-PED-08 | a definir no contrato |
| RN-PED-08 | UC-COM-01, UC-COM-03, UC-COM-05, UC-COM-06, UC-ADM-08, UC-LOG-01, UC-LOG-03, UC-LOG-04, UC-SIS-01, UC-SIS-02 | RF-PED-03, RF-PED-07, RF-PED-08, RF-PAG-03, RF-CAN-01, RF-CAN-02, RF-CAN-05, RF-LOG-02, RF-LOG-04, RF-LOG-05, RF-SIS-03, RF-SIS-06 | RNF-ADQ-04 | TC-PED-03, TC-PED-09, TC-PED-10, TC-PAG-02, TC-CAN-01, TC-CAN-02, TC-CAN-05, TC-LOG-02, TC-LOG-04, TC-LOG-05, TC-SIS-04, TC-SIS-07, TC-SEG-03 | a definir no contrato |
| RN-PED-09 | UC-COM-01, UC-COM-03, UC-COM-05, UC-COM-06, UC-ADM-08, UC-ADM-09, UC-LOG-01, UC-LOG-03, UC-LOG-04, UC-SIS-01, UC-SIS-02 | RF-PED-03, RF-PED-07, RF-PED-08, RF-PAG-03, RF-CAN-01, RF-CAN-04, RF-ADM-11, RF-ADM-12, RF-LOG-02, RF-LOG-04, RF-LOG-05, RF-SIS-03, RF-SIS-06 | — | TC-PED-03, TC-PED-09, TC-PAG-02, TC-CAN-01, TC-CAN-04, TC-ADM-11, TC-ADM-12, TC-LOG-02, TC-LOG-04, TC-LOG-05, TC-SIS-04, TC-SIS-07 | a definir no contrato |
| RN-PED-10 | UC-COM-02, UC-COM-03, UC-COM-05 | RF-PED-07, RF-PAG-03 | — | TC-PED-09, TC-PED-10, TC-PAG-02 | a definir no contrato |

### RN-PAG: Pagamento

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-PAG-01 | UC-COM-01, UC-COM-02, UC-COM-03, UC-COM-04 | RF-PED-02, RF-PAG-01, RF-PAG-03, RF-PAG-06 | — | TC-PED-03, TC-PED-10, TC-PAG-01, TC-PAG-02, TC-PAG-05 | a definir no contrato |
| RN-PAG-02 | UC-CAT-02, UC-COM-01, UC-COM-03, UC-ADM-06 | RF-CAT-06, RF-PED-02, RF-PAG-03, RF-ADM-08 | RNF-ADQ-02 | TC-CAT-03, TC-PED-01, TC-PAG-02, TC-ADM-08 | a definir no contrato |
| RN-PAG-03 | UC-COM-01, UC-COM-02, UC-COM-03, UC-COM-04, UC-SIS-02 | RF-PED-03, RF-PAG-01, RF-PAG-02, RF-PAG-04, RF-PAG-06, RF-SIS-06 | RNF-DES-05, RNF-SEG-06 | TC-PED-03, TC-PED-10, TC-PAG-01, TC-PAG-03, TC-PAG-05, TC-SIS-07 | a definir no contrato |
| RN-PAG-04 | UC-COM-03, UC-COM-04, UC-SIS-01 | RF-PAG-04, RF-PAG-06, RF-SIS-04 | — | TC-PAG-03, TC-PAG-05, TC-SIS-05 | a definir no contrato |
| RN-PAG-05 | UC-COM-02, UC-COM-03, UC-COM-04, UC-SIS-01 | RF-PAG-01, RF-PAG-03, RF-PAG-05, RF-PAG-06 | — | TC-PAG-01, TC-PAG-02, TC-PAG-04, TC-PAG-05 | a definir no contrato |
| RN-PAG-06 | UC-COM-02, UC-SIS-01 | RF-SIS-01, RF-SIS-02, RF-SIS-03 | RNF-CON-07, RNF-SEG-16 | TC-PED-10, TC-SIS-01, TC-SIS-02, TC-SIS-03, TC-SIS-04 | a definir no contrato |
| RN-PAG-07 | UC-COM-03, UC-SIS-01, UC-SIS-03 | RF-PAG-03, RF-PAG-07, RF-SIS-02, RF-SIS-03 | RNF-CON-07 | TC-PAG-02, TC-PAG-06, TC-SIS-03, TC-SIS-04 | a definir no contrato |
| RN-PAG-08 | UC-COM-02, UC-COM-04, UC-SIS-01, UC-SIS-02, UC-SIS-03 | RF-PAG-07, RF-SIS-05 | RNF-CON-09 | TC-PAG-06, TC-SIS-06 | a definir no contrato |
| RN-PAG-09 | UC-COM-03 | RF-PAG-03 | RNF-SEG-15 | TC-PAG-02 | a definir no contrato |
| RN-PAG-10 | UC-CAT-02, UC-COM-01, UC-COM-03 | RF-CAT-06, RF-PED-02, RF-PAG-03, RF-LEG-02 | RNF-INT-12 | TC-CAT-03, TC-PAG-02, TC-LEG-02 | a definir no contrato |

### RN-CAN: Cancelamento e Estorno

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-CAN-01 | UC-COM-06, UC-ADM-08 | RF-CAN-01, RF-CAN-04 | RNF-INT-15 | TC-CAN-01, TC-CAN-04 | a definir no contrato |
| RN-CAN-02 | UC-ADM-08, UC-ADM-09 | RF-CAN-04, RF-ADM-12 | — | TC-CAN-04, TC-ADM-12 | a definir no contrato |
| RN-CAN-03 | UC-COM-06, UC-ADM-08, UC-SIS-01, UC-SIS-03 | RF-PED-06, RF-PAG-07, RF-PAG-08, RF-CAN-01, RF-CAN-03, RF-CAN-04, RF-SIS-05 | RNF-CON-05, RNF-CON-09 | TC-PED-07, TC-PED-08, TC-PAG-06, TC-PAG-07, TC-CAN-01, TC-CAN-03, TC-CAN-04, TC-SIS-06 | a definir no contrato |
| RN-CAN-04 | UC-LOG-02 | RF-CAN-05, RF-LOG-03 | — | TC-CAN-05, TC-LOG-03, TC-SEG-03 | a definir no contrato |
| RN-CAN-05 | UC-COM-05, UC-COM-06, UC-LOG-04 | RF-PED-07, RF-CAN-02, RF-LOG-05 | — | TC-PED-09, TC-CAN-02, TC-LOG-05 | a definir no contrato |
| RN-CAN-06 | UC-COM-06, UC-ADM-08, UC-SIS-02 | RF-CAN-01, RF-CAN-04, RF-SIS-06 | — | TC-CAN-01, TC-CAN-04, TC-SIS-07 | a definir no contrato |

### RN-LOG: Logística

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-LOG-01 | UC-LOG-03 | RF-LOG-04 | — | TC-LOG-04 | a definir no contrato |
| RN-LOG-02 | UC-LOG-02, UC-ADM-09 | RF-ADM-12, RF-LOG-03 | — | TC-ADM-12, TC-LOG-03 | a definir no contrato |
| RN-LOG-03 | UC-LOG-01, UC-LOG-02, UC-LOG-03, UC-ADM-09 | RF-ADM-12, RF-LOG-01, RF-LOG-02, RF-LOG-03, RF-LOG-04 | — | TC-ADM-12, TC-LOG-01, TC-LOG-02, TC-LOG-03, TC-LOG-04 | a definir no contrato |
| RN-LOG-04 | UC-LOG-02, UC-ADM-09 | RF-ADM-12, RF-LOG-03 | — | TC-ADM-12, TC-LOG-03 | a definir no contrato |
| RN-LOG-05 | UC-LOG-04 | RF-LOG-05 | — | TC-LOG-05 | a definir no contrato |
| RN-LOG-06 | UC-ADM-08, UC-ADM-11, UC-LOG-01 | RF-ADM-11, RF-ADM-13, RF-LOG-01 | — | TC-ADM-11, TC-ADM-13, TC-LOG-01 | a definir no contrato |

### RN-AVA: Avaliação

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-AVA-01 | UC-COM-07, UC-LOG-04 | RF-AVA-01, RF-LOG-05 | — | TC-AVA-01, TC-LOG-05 | a definir no contrato |
| RN-AVA-02 | UC-COM-07 | RF-AVA-01, RF-AVA-02 | — | TC-AVA-01, TC-AVA-02 | a definir no contrato |
| RN-AVA-03 | UC-COM-07 | RF-AVA-01, RF-AVA-02 | — | TC-AVA-01, TC-AVA-02 | a definir no contrato |
| RN-AVA-04 | UC-CAT-02, UC-COM-07, UC-ADM-10 | RF-CAT-06, RF-AVA-03 | RNF-INT-15 | TC-CAT-03, TC-AVA-03 | a definir no contrato |
| RN-AVA-05 | UC-COM-07 | RF-AVA-03 | — | TC-AVA-03 | a definir no contrato |

### RN-CON: Contas e acesso

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-CON-01 | UC-CON-01, UC-CON-03, UC-ADM-07 | RF-CON-01, RF-CON-05, RF-ADM-09, RF-ADM-10, RF-ADM-14 | RNF-SEG-02 | TC-CON-01, TC-CON-05, TC-ADM-09, TC-ADM-10, TC-ADM-14, TC-SEG-02, TC-SEG-03 | a definir no contrato |
| RN-CON-02 | UC-CON-01 | RF-CON-01 | — | TC-CON-01 | a definir no contrato |
| RN-CON-03 | UC-CON-01, UC-CON-03, UC-CON-04, UC-CON-07, UC-ADM-07 | RF-CON-01, RF-CON-08, RF-CON-09, RF-CON-12, RF-ADM-09 | RNF-SEG-07, RNF-SEG-08 | TC-CON-01, TC-CON-08, TC-CON-09, TC-CON-12, TC-ADM-09 | a definir no contrato |
| RN-CON-04 | UC-CON-01, UC-CON-02, UC-COM-01 | RF-CON-01, RF-CON-03, RF-PED-01 | — | TC-CON-01, TC-CON-03, TC-PED-02 | a definir no contrato |
| RN-CON-05 | UC-CON-03, UC-CON-07, UC-ADM-07 | RF-CON-08, RF-ADM-09 | RNF-FLX-01 | TC-CON-08, TC-ADM-09 | a definir no contrato |
| RN-CON-06 | UC-CON-03, UC-CON-09, UC-ADM-07 | RF-CON-02, RF-CON-05, RF-ADM-10, RF-LEG-04 | RNF-SEG-10 | TC-CON-02, TC-CON-05, TC-ADM-10, TC-LEG-04 | a definir no contrato |
| RN-CON-07 | UC-ADM-07 | RF-ADM-10 | — | TC-ADM-10 | a definir no contrato |
| RN-CON-08 | UC-CAR-02, UC-CON-06, UC-CON-08, UC-COM-05, UC-COM-07 | RF-CAR-07, RF-CON-11, RF-CON-13, RF-PED-07, RF-AVA-01, RF-AVA-02, RF-LEG-03 | RNF-SEG-01 | TC-CAR-06, TC-CON-11, TC-PED-09, TC-AVA-01, TC-AVA-02, TC-LEG-03, TC-SEG-01 | a definir no contrato |
| RN-CON-09 | UC-CON-03, UC-CON-04, UC-CON-05, UC-CON-07, UC-CON-09, UC-ADM-07 | RF-CON-07, RF-CON-09, RF-CON-10, RF-CON-12, RF-ADM-09, RF-ADM-10, RF-LEG-04 | RNF-SEG-10, RNF-SEG-13 | TC-CON-07, TC-CON-09, TC-CON-10, TC-CON-12, TC-ADM-09, TC-ADM-10, TC-LEG-04 | a definir no contrato |
| RN-CON-10 | UC-CON-03, UC-CON-07 | RF-CON-06 | RNF-SEG-14 | TC-CON-06, TC-CON-12 | a definir no contrato |
| RN-CON-11 | UC-CON-02 | RF-CON-03, RF-CON-04 | RNF-SEG-14 | TC-CON-03, TC-CON-04 | a definir no contrato |
| RN-CON-12 | UC-CON-04 | RF-CON-09 | RNF-SEG-13, RNF-SEG-14 | TC-CON-09 | a definir no contrato |
| RN-CON-13 | UC-CON-01, UC-CON-03, UC-CON-04 | RF-CON-02, RF-CON-06, RF-CON-09 | RNF-SEG-13 | TC-CON-02, TC-CON-06, TC-CON-09 | a definir no contrato |

### RN-NOT: Notificação

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-NOT-01 | UC-COM-03, UC-COM-04, UC-COM-06, UC-COM-08, UC-LOG-01, UC-LOG-03, UC-LOG-04, UC-SIS-01, UC-SIS-02, UC-SIS-04 | RF-PAG-04, RF-CAN-01, RF-LOG-02, RF-LOG-04, RF-LOG-05, RF-SIS-03, RF-SIS-04, RF-SIS-06, RF-SIS-07 | RNF-DES-04, RNF-INT-07 | TC-PED-10, TC-PAG-03, TC-CAN-01, TC-NOT-01, TC-LOG-02, TC-LOG-04, TC-LOG-05, TC-SIS-04, TC-SIS-05, TC-SIS-07, TC-SIS-08 | a definir no contrato |
| RN-NOT-02 | UC-COM-08, UC-LOG-01, UC-SIS-01, UC-SIS-04 | RF-LOG-01, RF-SIS-03, RF-SIS-07 | RNF-DES-04 | TC-PED-10, TC-NOT-01, TC-LOG-01, TC-SIS-04, TC-SIS-08 | a definir no contrato |
| RN-NOT-03 | UC-COM-08, UC-ADM-03, UC-LOG-02, UC-SIS-04 | RF-ADM-05, RF-LOG-03, RF-SIS-07 | RNF-DES-04 | TC-NOT-01, TC-ADM-05, TC-LOG-03, TC-SIS-08 | a definir no contrato |
| RN-NOT-04 | UC-COM-08, UC-SIS-04 | RF-NOT-01, RF-NOT-02, RF-NOT-03, RF-SIS-07 | — | TC-NOT-01, TC-NOT-02, TC-SIS-08 | a definir no contrato |

### RN-LEG: Obrigações legais e dados pessoais

| RN | UC | RF | RNF | TC | Endpoint |
|---|---|---|---|---|---|
| RN-LEG-01 | sem cobertura (não há caso de uso dedicado em `docs/casos-de-uso/`; regra transversal às páginas públicas da loja, vinculada a UC-CAT-01 e UC-CAT-02 no RF-LEG-01) | RF-LEG-01 | — | TC-LEG-01 | a definir no contrato |
| RN-LEG-02 | UC-CAT-02 | RF-CAT-06, RF-LEG-02 | RNF-ADQ-05 | TC-CAT-03, TC-LEG-02 | a definir no contrato |
| RN-LEG-03 | UC-CAT-02, UC-COM-05, UC-COM-06 | RF-CAT-06, RF-LEG-02 | — | TC-CAT-03, TC-LEG-02 | a definir no contrato |
| RN-LEG-04 | UC-CON-08 | RF-LEG-03 | RNF-SEG-18 | TC-LEG-03 | a definir no contrato |
| RN-LEG-05 | UC-CON-09 | RF-LEG-04 | RNF-SEG-18 | TC-LEG-04 | a definir no contrato |
| RN-LEG-06 | UC-CON-01 (coleta no cadastro); retirada sem cobertura de UC (não há caso de uso para retirar consentimento sem excluir a conta em `02-conta.md`) | RF-LEG-05 | RNF-INT-15, RNF-SEG-17 | TC-LEG-05 | a definir no contrato |
| RN-LEG-07 | UC-CON-08 | RF-LEG-03 | RNF-SEG-18 | TC-LEG-03 | a definir no contrato |
| RN-LEG-08 | UC-CON-09 | RF-LEG-04 | RNF-SEG-18 | TC-LEG-04 | a definir no contrato |

---

## Matriz para trás (RF → Origem → Endpoint)

Contém todos os **90 requisitos funcionais** de [`funcionais.md`](funcionais.md), rastreados de volta às regras, decisões, ADRs e leis que os originaram.

| RF | Origem (RN, D-xx, ADR, lei) | Endpoint |
|---|---|---|
| RF-CAT-01 | RN-CAT-08, RN-CAT-10, RN-PRC-03, D-20, D-30, ADR-0011 | a definir no contrato |
| RF-CAT-02 | RN-CAT-01, RN-CAT-10, UC-CAT-01 (ext. 1a) | a definir no contrato |
| RF-CAT-03 | RN-CAT-08, RN-CAT-10, D-20, D-30 | a definir no contrato |
| RF-CAT-04 | RN-CAT-10, UC-CAT-01 (ext. 2a, 3a) | a definir no contrato |
| RF-CAT-05 | RN-CAT-10, D-30, UC-CAT-01 (ext. 5a) | a definir no contrato |
| RF-CAT-06 | RN-CAT-08, RN-CAT-09, RN-PRC-03, RN-PAG-02, RN-PAG-10, RN-LEG-02, RN-LEG-03, RN-AVA-04, D-07, D-13, D-26, D-32, CDC arts. 26 II e 50, Lei 10.962, Decreto 5.903 art. 9º | a definir no contrato |
| RF-CAT-07 | RN-CAT-08, UC-CAT-02 (ext. 1a) | a definir no contrato |
| RF-CAT-08 | RN-EST-01, RN-CAR-06, D-34, UC-CAT-02 (ext. 2a) | a definir no contrato |
| RF-CAT-09 | RN-FRT-01, RN-FRT-03, RN-FRT-04, RN-FRT-05, D-11, D-24 | a definir no contrato |
| RF-CAT-10 | RN-CAT-11, RN-PRC-03, D-21 | a definir no contrato |
| RF-CAT-11 | RN-CAT-08, RN-CAT-11, D-21, UC-CAT-03 (ext. 1a, 1b, 3a, 4a) | a definir no contrato |
| RF-CAR-01 | RN-CAR-01, RN-CAT-08, RN-PED-03, RN-EST-01, D-10, D-25 | a definir no contrato |
| RF-CAR-02 | RN-CAR-03, D-05, ADR-0002 | a definir no contrato |
| RF-CAR-03 | RN-CAR-01, RN-PRC-03, RN-PRC-13, D-25, RNF-INT-13 | a definir no contrato |
| RF-CAR-04 | RN-CAR-02, RN-CAT-08, RN-EST-01, D-25, UC-CAR-01 (ext. 4a, 4b, 4c) | a definir no contrato |
| RF-CAR-05 | RN-PRC-04 a RN-PRC-11, RN-PRC-13, RN-FRT-03, RN-FRT-04, D-06, D-11, D-26 | a definir no contrato |
| RF-CAR-06 | RN-CAR-03, RN-CAR-04, RN-CAR-05, RN-PED-03, D-05, D-10 | a definir no contrato |
| RF-CAR-07 | RN-CAR-06, RN-CON-08, RN-PRC-03, D-34 | a definir no contrato |
| RF-CAR-08 | RN-CAR-07, RN-CAT-08, D-34 | a definir no contrato |
| RF-CON-01 | RN-CON-01 a RN-CON-04, RN-CAR-04, D-01, D-04, D-05, D-33, ADR-0010 | a definir no contrato |
| RF-CON-02 | RN-CON-06, RN-CON-13, ADR-0010, UC-CON-01 (ext. 5a), UC-CON-03 (ext. 2a-2c), UC-CON-04 | a definir no contrato |
| RF-CON-03 | RN-CON-04, RN-CON-11, RN-PED-01, D-04 | a definir no contrato |
| RF-CON-04 | RN-CON-11, D-04, UC-CON-02 (ext. 1a) | a definir no contrato |
| RF-CON-05 | RN-CON-01, RN-CON-06, D-02, D-03, ADR-0002, ADR-0010 | a definir no contrato |
| RF-CON-06 | RN-CON-10, RN-CON-13, RNF-SEG-14 | a definir no contrato |
| RF-CON-07 | RN-CON-09, D-02, ADR-0010 | a definir no contrato |
| RF-CON-08 | RN-CON-03, RN-CON-05, D-01, D-19, ADR-0010 | a definir no contrato |
| RF-CON-09 | RN-CON-03, RN-CON-09, RN-CON-12, RN-CON-13, D-01, D-02, D-04, ADR-0010 | a definir no contrato |
| RF-CON-10 | RN-CON-09, D-02, ADR-0002, ADR-0010 | a definir no contrato |
| RF-CON-11 | RN-FRT-05, RN-FRT-06, RN-PED-02, RN-CON-08, D-24, D-33 | a definir no contrato |
| RF-CON-12 | RN-CON-03, RN-CON-09, D-01, D-02, ADR-0010 | a definir no contrato |
| RF-CON-13 | RN-CON-08, RNF-SEG-01 | a definir no contrato |
| RF-PED-01 | RN-PED-01, RN-CON-04, D-04 | a definir no contrato |
| RF-PED-02 | RN-PED-05, RN-PRC-03 a RN-PRC-13, RN-FRT-03, RN-FRT-04, RN-PAG-01, RN-PAG-02, RN-PAG-10, D-06, D-07, D-11, D-13, D-16, ADR-0007, Decreto 7.962 art. 4º, Lei 10.962, Decreto 5.903 art. 9º | a definir no contrato |
| RF-PED-03 | RN-PED-01 a RN-PED-09, RN-PRC-03 a RN-PRC-13, RN-EST-01, RN-EST-03, RN-PAG-03, D-06, D-08, D-10, D-25, ADR-0005, ADR-0007, ADR-0008 | a definir no contrato |
| RF-PED-04 | RN-PED-04, RN-EST-03, D-10, ADR-0005, RNF-SEG-06 | a definir no contrato |
| RF-PED-05 | RN-PED-06, RN-EST-03, RN-PRC-13, D-25, ADR-0005 | a definir no contrato |
| RF-PED-06 | RN-PED-07, RN-CAN-03, D-16, ADR-0007 | a definir no contrato |
| RF-PED-07 | RN-CON-08, RN-PED-02, RN-PED-08, RN-PED-09, RN-PED-10, RN-CAN-05, D-09, D-13, D-18, Decreto 7.962 art. 4º, CDC art. 49 | a definir no contrato |
| RF-PED-08 | RN-PED-08, RN-PED-09, ADR-0002, ADR-0006, ADR-0008 | a definir no contrato |
| RF-PAG-01 | RN-PAG-01, RN-PAG-03, RN-PAG-05, D-08, ADR-0003 | a definir no contrato |
| RF-PAG-02 | RN-PAG-03, D-08, UC-COM-02 (ext. 4a) | a definir no contrato |
| RF-PAG-03 | RN-PAG-01, RN-PAG-02, RN-PAG-05, RN-PAG-07, RN-PAG-09, RN-PAG-10, RN-PED-08, RN-PED-09, RN-PED-10, D-07, D-13, ADR-0003, ADR-0007, Decreto 7.962 art. 4º | a definir no contrato |
| RF-PAG-04 | RN-PAG-03, RN-PAG-04, RN-NOT-01, D-08, D-27 | a definir no contrato |
| RF-PAG-05 | RN-PAG-05, ADR-0007, UC-COM-03 (ext. 4b) | a definir no contrato |
| RF-PAG-06 | RN-PAG-01, RN-PAG-03, RN-PAG-04, RN-PAG-05, D-08, ADR-0003 | a definir no contrato |
| RF-PAG-07 | RN-CAN-03, RN-PAG-07, RN-PAG-08, D-09, D-15, ADR-0003, ADR-0007, ADR-0009, Decreto 7.962 art. 5º § 3º | a definir no contrato |
| RF-PAG-08 | RN-CAN-03, ADR-0007, ADR-0008, ADR-0009, UC-SIS-03 (ext. 3a) | a definir no contrato |
| RF-CAN-01 | RN-CAN-01, RN-CAN-03, RN-CAN-06, RN-EST-04, RN-PRC-14, RN-PED-08, RN-PED-09, RN-NOT-01, D-06, D-09, D-13, D-27, ADR-0005, ADR-0007, ADR-0008 | a definir no contrato |
| RF-CAN-02 | RN-CAN-05, RN-PED-08, D-09, D-13, CDC art. 49 | a definir no contrato |
| RF-CAN-03 | RN-CAN-03, RN-EST-04, RN-PRC-14, D-09, ADR-0007 | a definir no contrato |
| RF-CAN-04 | RN-CAN-01, RN-CAN-02, RN-CAN-03, RN-CAN-06, RN-PED-09, D-09 | a definir no contrato |
| RF-CAN-05 | RN-CAN-04, RN-PED-08, D-09, D-17 | a definir no contrato |
| RF-AVA-01 | RN-AVA-01, RN-AVA-02, RN-AVA-03, RN-CON-08, D-12 | a definir no contrato |
| RF-AVA-02 | RN-AVA-02, RN-AVA-03, RN-CON-08, D-12 | a definir no contrato |
| RF-AVA-03 | RN-AVA-04, RN-AVA-05, D-12 | a definir no contrato |
| RF-NOT-01 | RN-NOT-04, D-27, ADR-0002, ADR-0006, ADR-0008 | a definir no contrato |
| RF-NOT-02 | RN-NOT-04, D-27, UC-COM-08 (ext. 5a) | a definir no contrato |
| RF-NOT-03 | RN-NOT-04, D-27, UC-COM-08 (ext. 4a) | a definir no contrato |
| RF-ADM-01 | RN-CAT-01, RN-CAT-03, D-31 | a definir no contrato |
| RF-ADM-02 | RN-CAT-02, RN-CAT-04, RN-CAT-09, RN-PED-02, D-31, D-32 | a definir no contrato |
| RF-ADM-03 | RN-CAT-05, RN-CAT-06, D-22, D-32, RNF-SEG-20 | a definir no contrato |
| RF-ADM-04 | RN-CAT-05, RN-CAT-07, RN-CAT-08, RN-CAR-07, D-22, D-32, D-34 | a definir no contrato |
| RF-ADM-05 | RN-EST-01, RN-EST-02, RN-EST-05, RN-EST-06, RN-NOT-03, D-27, ADR-0005, pesquisa 04 | a definir no contrato |
| RF-ADM-06 | RN-PRC-01, RN-PRC-02, RN-PRC-03, RN-PED-02, D-26 | a definir no contrato |
| RF-ADM-07 | RN-PRC-04, RN-PRC-05, RN-PRC-07, RN-PRC-14, RN-PRC-15, D-06, D-26 | a definir no contrato |
| RF-ADM-08 | RN-FRT-01, RN-FRT-02, RN-FRT-04, RN-FRT-07, RN-PED-02, RN-PED-03, RN-PED-04, RN-PAG-02, D-07, D-10, D-11 | a definir no contrato |
| RF-ADM-09 | RN-CON-01, RN-CON-03, RN-CON-05, RN-CON-09, D-01, D-02, D-19, ADR-0010 | a definir no contrato |
| RF-ADM-10 | RN-CON-01, RN-CON-06, RN-CON-07, RN-CON-09, D-02, D-19, ADR-0010 | a definir no contrato |
| RF-ADM-11 | RN-LOG-06, RN-PED-09, D-28 | a definir no contrato |
| RF-ADM-12 | RN-LOG-02, RN-LOG-03, RN-LOG-04, RN-CAN-02, RN-PED-09, D-09, D-17 | a definir no contrato |
| RF-ADM-13 | RN-LOG-06, RN-EST-06, D-28 | a definir no contrato |
| RF-ADM-14 | RN-CON-01, pesquisa 04, `04-administracao.md` | a definir no contrato |
| RF-LOG-01 | RN-LOG-03, RN-LOG-06, RN-NOT-02, D-17, D-27, D-28, ADR-0006 | a definir no contrato |
| RF-LOG-02 | RN-PED-08, RN-PED-09, RN-LOG-03, RN-NOT-01, D-17, D-27, ADR-0008 | a definir no contrato |
| RF-LOG-03 | RN-LOG-02, RN-LOG-03, RN-LOG-04, RN-CAN-04, RN-NOT-03, D-17, D-27, ADR-0008 | a definir no contrato |
| RF-LOG-04 | RN-PED-08, RN-PED-09, RN-LOG-01, RN-LOG-03, RN-EST-04, RN-NOT-01, D-18, D-27, ADR-0008 | a definir no contrato |
| RF-LOG-05 | RN-PED-08, RN-PED-09, RN-LOG-05, RN-AVA-01, RN-CAN-05, RN-NOT-01, D-12, D-13, D-18, D-27, ADR-0008 | a definir no contrato |
| RF-SIS-01 | RN-PAG-06, ADR-0008, RNF-SEG-16 | a definir no contrato |
| RF-SIS-02 | RN-PAG-06, RN-PAG-07, ADR-0008, RNF-CON-07, RNF-SEG-16, pesquisa 03 | a definir no contrato |
| RF-SIS-03 | RN-PAG-06, RN-PAG-07, RN-PED-08, RN-PED-09, RN-NOT-01, RN-NOT-02, D-27, ADR-0003, ADR-0008 | a definir no contrato |
| RF-SIS-04 | RN-PAG-04, RN-NOT-01, D-08, D-27, ADR-0008 | a definir no contrato |
| RF-SIS-05 | RN-PAG-08, RN-CAN-03, D-15, ADR-0009, UC-SIS-01 (ext. 6a, 6b) | a definir no contrato |
| RF-SIS-06 | RN-PAG-03, RN-CAN-06, RN-EST-04, RN-PRC-14, RN-PED-08, RN-PED-09, RN-NOT-01, D-06, D-08, D-09, D-27, ADR-0005, ADR-0008, ADR-0009 | a definir no contrato |
| RF-SIS-07 | RN-NOT-01 a RN-NOT-04, RN-EST-06, D-27, ADR-0002, ADR-0006, ADR-0008 | a definir no contrato |
| RF-LEG-01 | RN-LEG-01, D-13, D-40, Decreto 7.962 art. 2º | a definir no contrato |
| RF-LEG-02 | RN-LEG-02, RN-LEG-03, RN-CAT-09, RN-PAG-10, D-13, CDC arts. 26 II, 49 e 50, Lei 10.962 art. 2º, Decreto 5.903 art. 9º | a definir no contrato |
| RF-LEG-03 | RN-LEG-04, RN-LEG-07, RN-CON-08, D-14, LGPD art. 18 | a definir no contrato |
| RF-LEG-04 | RN-LEG-05, RN-LEG-08, RN-CON-06, RN-CON-09, D-14, LGPD art. 16 e 18, CTN art. 173 | a definir no contrato |
| RF-LEG-05 | RN-LEG-06, D-14, LGPD art. 8º | a definir no contrato |

---

## Relatório de cobertura

### Totais e cobertura por teste

| Artefato | Total no projeto | Cobertos por RF | Cobertos por TC | Percentual coberto por TC |
|---|---|---|---|---|
| **Regras de Negócio (RN)** | 108 | 108 | 108 | 100,0% |
| **Casos de Uso (UC)** | 41 | 41 | 41 | 100,0% |
| **Requisitos Funcionais (RF)** | 90 (80 Must, 10 Should) | — | 90 (80 Must, 10 Should) | 100,0% |
| **Casos de Teste de Aceitação (TC)** | 88 | — | — | — |

### Itens sem cobertura ou com cobertura parcial

| Item | O que ficou sem cobertura | Motivo |
|---|---|---|
| **RN-LEG-01** | Caso de uso (`UC`) | Não existe caso de uso dedicado em `docs/casos-de-uso/` para o rodapé institucional e a página de contato estática (D-40). A regra está coberta por `RF-LEG-01` (vinculado às telas públicas `UC-CAT-01` e `UC-CAT-02`) e testada por `TC-LEG-01`. |
| **RN-LEG-06** | Caso de uso (`UC`) para retirada de consentimento | `UC-CON-01` cobre a coleta do consentimento de marketing no cadastro, mas nenhum caso de uso em `docs/casos-de-uso/02-conta.md` descreve a retirada do consentimento a qualquer momento sem excluir a conta. O comportamento está especificado em `RF-LEG-05` (vinculado a `UC-CON-07`, marcado como decisão pendente) e testado por `TC-LEG-05`. |
| **Endpoints (`openapi.yaml`)** | Coluna `Endpoint` nas matrizes | O contrato `openapi.yaml` ainda será escrito na etapa seguinte (ADR-0001). Todas as linhas estão marcadas com *"a definir no contrato"* para preenchimento posterior. |
