# Fluxos: sequências da compra

Como Navegador, Next, API, PostgreSQL e gateway simulado conversam durante a compra: criação do Pedido, os três meios de pagamento, a disputa pela última unidade e o cancelamento com Estorno. Os fluxogramas de tela estão em [`../casos-de-uso/03-compra-e-pos-venda.md`](../casos-de-uso/03-compra-e-pos-venda.md), e a publicação dos eventos pelo relay está em [04-sequencias-sistema.md](04-sequencias-sistema.md#relay-do-outbox-notificações-e-sse). Os caminhos de endpoint são ilustrativos (ADR-0001).

---

## Criar Pedido com Idempotency-Key

O Next gera a `Idempotency-Key` quando a tela de revisão abre e a reaproveita em qualquer nova tentativa da mesma confirmação (D-16, ADR-0007). A API grava a chave na mesma transação que cria o Pedido, e por isso há quatro situações: primeira vez, repetição de uma chamada concluída (devolve a mesma resposta), repetição enquanto a primeira ainda roda (`409`) e mesma chave com outro corpo (`422`). Na primeira vez, a API confere os limites, recalcula os valores no servidor (RN-PRC-13) e, se algo mudou desde a revisão, responde `409` com os novos valores (RN-PED-06). Senão, reserva o Estoque de todos os itens com `UPDATE` atômico na ordem do `produto_id`, para evitar deadlock (ADR-0005). Se um único item falhar, nada é gravado (RN-EST-03).

```mermaid
sequenceDiagram
    autonumber
    participant NAV as Navegador
    participant BFF as Next (BFF)
    participant API as API (Pedidos)
    participant PG as PostgreSQL

    NAV->>BFF: abre a tela de revisão
    BFF->>BFF: gera Idempotency-Key K (UUID v4)
    BFF->>API: calcula a revisão (itens, Cupom, Frete)
    API-->>BFF: itens, desconto, Frete, prazo e total
    BFF-->>NAV: tela de revisão (RN-PED-05)
    NAV->>BFF: Confirmar (Server Action)
    BFF->>API: POST /v1/pedidos, Idempotency-Key K, revisaoHash
    API->>PG: BEGIN
    API->>PG: trava a chave K do Usuário sem esperar
    API->>PG: SELECT em idempotency_keys por (usuario_id, K)
    alt Chave nova (primeira vez)
        API->>PG: confere e-mail verificado e limites (RN-PED-01, RN-PED-03, RN-PED-04)
        API->>API: recalcula subtotal, Cupom, Frete, total e hash (RN-PRC-10, RN-PRC-13)
        alt Hash diferente do revisaoHash da revisão
            API->>PG: ROLLBACK
            API-->>BFF: 409 Problem Details com os novos valores (RN-PED-06)
            BFF-->>NAV: mostra o que mudou e pede nova confirmação
        else Valores iguais
            loop Cada item, em ordem crescente de produto_id
                API->>PG: UPDATE produtos SET estoque = estoque - qtd WHERE id = p AND estoque >= qtd
                API->>PG: INSERT movimentacoes_estoque (Reserva)
            end
            alt Algum UPDATE afetou 0 linhas
                API->>PG: ROLLBACK
                API-->>BFF: 409 Problem Details com o item esgotado (RN-EST-03)
                BFF-->>NAV: item marcado como esgotado
            else Todas as Reservas feitas
                API->>PG: INSERT pedido e itens com a cópia dos valores (RN-PED-02)
                API->>PG: INSERT uso do Cupom, Histórico do Pedido e Prazo de Pagamento
                API->>PG: esvazia o Carrinho (UC-COM-01, passo 9)
                API->>PG: INSERT idempotency_keys (usuario_id, K, hash SHA-256, status 201 e corpo)
                API->>PG: COMMIT
                API-->>BFF: 201 Pedido em Aguardando Pagamento
                BFF-->>NAV: segue para o pagamento
            end
        end
    else Chave existe, resposta gravada e mesmo hash
        API->>PG: ROLLBACK
        API-->>BFF: mesmo status e mesmo corpo gravados (UC-COM-01, 8d)
        BFF-->>NAV: mesmo Pedido, sem criar outro
    else Chave travada por outra requisição (em andamento)
        API->>PG: ROLLBACK
        API-->>BFF: 409 Problem Details, em andamento (UC-COM-01, 8e)
        BFF->>API: tenta de novo com a mesma chave K
    else Chave existe com outro hash de corpo
        API->>PG: ROLLBACK
        API-->>BFF: 422 Problem Details
    end
    Note over API,PG: As chaves são apagadas depois de 24 horas (ADR-0007).
```

A trava imediata por `pg_try_advisory_xact_lock` sobre `(usuario_id, chave)` numa única transação, sem estado `EM_ANDAMENTO`, vem da ADR-0007 e da D-44 (alinhada a `docs/modelo-de-dados.md`, seção 4.3). Para detectar mudanças entre a revisão e a confirmação (RN-PED-06) sem aceitar campos calculados na entrada (RN-PRC-13, RNF-SEG-03), o contrato usa `revisaoHash` retornado por `POST /v1/pedidos/revisao` e reenviado em `POST /v1/pedidos` (`openapi.yaml`).

**Regras:** RN-PED-01 a RN-PED-07, RN-PRC-10, RN-PRC-13, RN-EST-03, ADR-0005, ADR-0007, D-16, D-25, D-44, UC-COM-01, `openapi.yaml`.

---

## Pagamento PIX completo

A API cria o Pagamento PIX no gateway com a expiração igual ao fim do Prazo de Pagamento, e o Next mostra o QR Code (UC-COM-02). Quando o Cliente paga, o gateway chama o webhook da API. A API valida a assinatura HMAC sobre o corpo bruto, recusa timestamps com mais de 5 minutos e grava `(provedor, evento_id)` com `UNIQUE` na mesma transação que aprova o Pagamento, muda o Pedido para Pago e grava o evento no outbox (ADR-0008). Uma reentrega do mesmo evento não tem efeito (RN-PAG-06). O relay publica o evento, cria as Notificações e o envia pelo SSE, que o Next repassa até a tela do Cliente (ADR-0006).

```mermaid
sequenceDiagram
    autonumber
    participant NAV as Navegador
    participant BFF as Next (BFF)
    participant API as API (Pagamentos)
    participant GW as Gateway simulado
    participant PG as PostgreSQL
    participant REL as Relay do outbox
    participant SSE as Fluxo SSE da API

    NAV->>BFF: escolhe pagar com PIX
    BFF->>API: POST /v1/pedidos/123/pagamentos, Idempotency-Key, forma PIX
    API->>PG: confere Aguardando Pagamento, prazo e Pagamento pendente (RN-PAG-05)
    alt Já existe PIX pendente
        API-->>BFF: o mesmo PIX, sem criar outro
    else Nenhum Pagamento pendente
        API->>GW: cria PIX com expiração no fim do Prazo de Pagamento
        GW-->>API: id externo, QR Code e código copia e cola
        API->>PG: INSERT pagamento Pendente e resposta da chave
        API-->>BFF: 201 com QR Code, copia e cola, valor e expiração
    end
    BFF-->>NAV: tela com QR Code e contador regressivo
    NAV->>BFF: EventSource no Route Handler de eventos
    BFF->>API: GET /v1/eventos (SSE), Bearer
    API-->>BFF: fluxo aberto
    Note over NAV,GW: O Cliente paga no app do banco. Em desenvolvimento, um gatilho interno simula o pagamento.
    GW->>API: POST /v1/webhooks/pagamentos, assinatura HMAC-SHA256 e timestamp
    API->>API: valida a assinatura sobre o corpo bruto e o timestamp
    alt Assinatura inválida
        API-->>GW: 401, sem efeito (UC-SIS-01 2a, RNF-SEG-16)
    else Timestamp com mais de 5 min
        API-->>GW: 400, sem efeito (UC-SIS-01 2b, RNF-SEG-16)
    else Assinatura e timestamp válidos
        API->>PG: BEGIN
        API->>PG: INSERT webhook_eventos (provedor, evento_id) UNIQUE
        alt Evento repetido (violação do UNIQUE)
            API->>PG: ROLLBACK
            API-->>GW: 200, sem efeito (RN-PAG-06)
        else Evento novo
            API->>PG: SELECT pedido FOR UPDATE
            alt Pedido em Aguardando Pagamento
                API->>PG: UPDATE pagamento Aprovado, só se estava Pendente (RN-PAG-07)
                API->>PG: UPDATE pedido Pago e INSERT Histórico (RN-PED-09)
                API->>PG: INSERT outbox_eventos (Pedido Pago)
                API->>PG: COMMIT
                API-->>GW: 200
            else Pedido já Cancelado
                Note over API,PG: Pedido continua Cancelado e o valor é estornado (RN-PAG-08). Ver a última seção.
            end
        end
    end
    REL->>PG: lê outbox_eventos FOR UPDATE SKIP LOCKED
    REL->>PG: INSERT Notificações do Cliente e dos Operadores (RN-NOT-01, RN-NOT-02)
    REL->>SSE: publica o evento com id
    REL->>PG: marca o evento como publicado e COMMIT
    SSE-->>BFF: id e Status Pago
    BFF-->>NAV: repassa o evento
    NAV->>NAV: mostra 'Pagamento aprovado' e leva ao comprovante (RN-PED-10)
```

**Regras:** RN-PAG-03, RN-PAG-05 a RN-PAG-08, RN-PED-09, RN-PED-10, RN-NOT-01, RN-NOT-02, ADR-0003, ADR-0006, ADR-0007, ADR-0008, UC-COM-02.

---

## Pagamento com cartão

O cartão é síncrono: o gateway simulado decide pelo número de cartão de teste e responde na mesma chamada (ADR-0003). Cada tentativa é um Pagamento novo, com uma `Idempotency-Key` nova (UC-COM-03, passo 3, RN-PAG-04). Do cartão ficam só a bandeira e os 4 últimos dígitos (RN-PAG-09). Se o cartão for recusado, o Cliente recebe uma Notificação (RN-NOT-01) e pode tentar outro cartão ou trocar para PIX enquanto houver prazo. Se a resposta não chegar, o Next repete com a mesma chave, sem risco de Pagamento duplo (UC-COM-03, extensão 4b).

```mermaid
sequenceDiagram
    autonumber
    participant NAV as Navegador
    participant BFF as Next (BFF)
    participant API as API (Pagamentos)
    participant GW as Gateway simulado
    participant PG as PostgreSQL

    NAV->>NAV: confere Luhn, validade e CVV antes do envio
    NAV->>BFF: envia cartão e parcelas
    BFF->>BFF: gera Idempotency-Key K1 para esta tentativa
    BFF->>API: POST /v1/pedidos/123/pagamentos, K1, cartão de teste, parcelas
    API->>PG: confere Aguardando Pagamento, prazo e parcelas (RN-PAG-02, RN-PAG-03)
    API->>GW: autoriza o cartão de teste
    alt Aprovado
        GW-->>API: aprovado, bandeira e 4 últimos dígitos
        API->>PG: BEGIN
        API->>PG: INSERT pagamento Aprovado só com bandeira e final (RN-PAG-09)
        API->>PG: UPDATE pedido Pago, Histórico e outbox_eventos
        API->>PG: grava a resposta da chave K1 e COMMIT
        API-->>BFF: 201 Pagamento Aprovado
        BFF-->>NAV: comprovante do Pedido
    else Recusado
        GW-->>API: recusado e motivo
        API->>PG: INSERT pagamento Recusado, outbox_eventos e resposta da chave K1
        API-->>BFF: Pagamento Recusado e motivo
        BFF-->>NAV: mostra o motivo e mantém Endereço, Cupom e parcelas
        opt Ainda há Prazo de Pagamento
            NAV->>BFF: envia outro cartão
            BFF->>API: POST /v1/pedidos/123/pagamentos com nova chave K2
            Note over BFF,API: Ou o Cliente troca para PIX (UC-COM-02). Boleto não é aceito (RN-PAG-04).
        end
    else Sem resposta (timeout)
        BFF->>API: repete com a mesma chave K1
        alt Primeira chamada ainda em andamento
            API-->>BFF: 409 Problem Details, em andamento
            BFF->>API: repete com K1 logo depois
        else Primeira chamada já concluída
            API-->>BFF: mesma resposta gravada para K1
        end
        opt Continua sem resposta
            BFF-->>NAV: 'Não foi possível confirmar, tente de novo'
            NAV->>BFF: tenta de novo
            BFF->>API: mesma chave K1, nenhum Pagamento duplo
        end
    end
```

O evento de Pagamento recusado entra no mesmo `outbox_eventos` (ADR-0008), para gerar a Notificação do Cliente (RN-NOT-01) e chegar pelo SSE.

**Regras:** RN-PAG-02 a RN-PAG-05, RN-PAG-07, RN-PAG-09, RN-NOT-01, ADR-0003, ADR-0007, ADR-0008, UC-COM-03.

---

## Boleto

O boleto é gerado logo depois da criação do Pedido, com vencimento no fim do Prazo de Pagamento, 3 dias corridos (RN-PAG-03, UC-COM-04). A compensação chega dias depois por webhook, e o processamento é o mesmo do PIX: assinatura, deduplicação e transação com outbox (ADR-0008). Se o vencimento passar antes, o job de expiração cancela o Pedido (ADR-0009). Depois da criação, o Cliente não troca o boleto por outra forma de pagamento (RN-PAG-04).

```mermaid
sequenceDiagram
    autonumber
    participant NAV as Navegador
    participant BFF as Next (BFF)
    participant API as API (Pagamentos)
    participant GW as Gateway simulado
    participant PG as PostgreSQL
    participant JOB as Job de expiração

    NAV->>BFF: Pedido criado com boleto
    BFF->>API: POST /v1/pedidos/123/pagamentos, Idempotency-Key, forma boleto
    API->>PG: confere que não há boleto em aberto (RN-PAG-05)
    API->>GW: gera boleto com nome, CPF, Endereço e vencimento em 3 dias
    GW-->>API: linha digitável, código de barras e PDF
    API->>PG: INSERT pagamento Pendente
    API-->>BFF: 201 com linha digitável, vencimento e PDF
    BFF-->>NAV: mostra o boleto com botão de copiar
    Note over NAV,GW: Dias depois
    alt Compensação antes do vencimento
        GW->>API: webhook assinado, boleto compensado
        API->>PG: mesma transação do PIX: deduplica, aprova, Pedido Pago, outbox
        API-->>GW: 200
        Note over API,NAV: O relay cria a Notificação e o Cliente vê a mudança em Meus Pedidos (RN-NOT-01).
    else Vencimento passa sem compensação
        JOB->>PG: cancela o Pedido vencido (ADR-0009)
        Note over JOB,PG: Detalhe em 04-sequencias-sistema.md
        opt Compensação chega depois do cancelamento
            GW->>API: webhook assinado, boleto compensado
            API->>PG: Pedido segue Cancelado e o Estorno é solicitado (RN-PAG-08)
            API-->>GW: 200
        end
    end
```

**Regras:** RN-PAG-03 a RN-PAG-06, RN-PAG-08, RN-NOT-01, ADR-0008, ADR-0009, UC-COM-04.

---

## Disputa pela última unidade

Dois Clientes confirmam um Pedido do mesmo Produto, que tem 1 unidade em Estoque, ao mesmo tempo. Os dois `UPDATE ... WHERE estoque >= qtd` disputam a mesma linha do Produto. O PostgreSQL trava a linha para o primeiro, e o segundo espera. Quando o primeiro faz `COMMIT`, o segundo reavalia a condição sobre o valor novo, que agora é 0, e o `UPDATE` não afeta nenhuma linha. O segundo Pedido não é criado, nada é reservado para ele e o Cliente recebe `409` com o item esgotado (RN-EST-03, ADR-0005). O `CHECK (estoque >= 0)` garante o mesmo resultado mesmo se a aplicação errar (ADR-0011). Este é um dos fluxos críticos dos testes de ponta a ponta (D-38).

```mermaid
sequenceDiagram
    autonumber
    participant A as Cliente A (via Next)
    participant B as Cliente B (via Next)
    participant API as API (Pedidos)
    participant PG as PostgreSQL

    Note over PG: Produto P com Estoque 1
    par Confirmações simultâneas
        A->>API: POST /v1/pedidos, chave KA, 1 unidade de P
    and
        B->>API: POST /v1/pedidos, chave KB, 1 unidade de P
    end
    API->>PG: transação A: UPDATE produtos SET estoque = estoque - 1 WHERE id = P AND estoque >= 1
    PG-->>API: 1 linha afetada, linha de P travada para A
    API->>PG: transação B: mesmo UPDATE em P
    Note over PG: B espera a trava da linha de P
    API->>PG: transação A: Movimentação de Reserva, Pedido, Histórico, COMMIT
    PG-->>API: transação B reavalia a condição com Estoque 0
    PG-->>API: transação B: 0 linhas afetadas
    API->>PG: transação B: ROLLBACK
    API-->>A: 201 Pedido criado
    API-->>B: 409 Problem Details, item esgotado (RN-EST-03)
    Note over B: O Cliente B vê o item marcado como esgotado (UC-COM-01, 8c)
```

**Regras:** RN-EST-01, RN-EST-03, RN-PED-06, ADR-0005, ADR-0011, D-38, UC-COM-01.

---

## Cancelamento com Estorno e Pagamento depois do cancelamento

Quando o Cliente cancela um Pedido Pago ou Em Separação, a API trava o Pedido, confere de novo o Status e, numa transação, muda para Cancelado, grava o Histórico, devolve o Estoque de cada item e o uso do Cupom, e cria o Estorno em Solicitado com o valor total pago (RN-CAN-03, RN-CAN-06, UC-COM-06). Um clique duplo encontra o Pedido já Cancelado e não repete os efeitos (UC-COM-06, extensão 4b). O Estorno é pedido ao gateway com o próprio `id` como chave de idempotência e permanece em Solicitado até o retorno por webhook (`ESTORNO_CONCLUIDO` ou `ESTORNO_FALHOU`), para todos os meios de pagamento (D-46). Quando `ESTORNO_CONCLUIDO` chega, a API marca o Estorno como Concluído, o Pagamento como Estornado e grava um evento no outbox para notificar o Cliente (RN-NOT-01, D-59). Se a chamada falhar ou chegar `ESTORNO_FALHOU`, um job a cada minuto com `FOR UPDATE SKIP LOCKED` tenta de novo sem limite de tentativas (D-57). Se um Pagamento for aprovado depois que o Pedido foi cancelado, por exemplo um PIX pago no último segundo, o Pedido continua Cancelado e o valor é estornado pelo mesmo fluxo (RN-PAG-08).

```mermaid
sequenceDiagram
    autonumber
    participant NAV as Navegador
    participant BFF as Next (BFF)
    participant API as API (Pedidos e Pagamentos)
    participant PG as PostgreSQL
    participant GW as Gateway simulado

    NAV->>BFF: confirma 'Cancelar Pedido'
    BFF->>API: POST /v1/pedidos/123/cancelamento, Bearer
    API->>PG: BEGIN e SELECT pedido FOR UPDATE
    alt Pedido já Cancelado
        API->>PG: ROLLBACK
        API-->>BFF: 200 Pedido Cancelado, sem repetir efeitos (UC-COM-06, 4b)
    else Pedido Enviado ou Entregue
        API->>PG: ROLLBACK
        API-->>BFF: 409 Problem Details com o Status atual (RN-CAN-05)
    else Pedido Pago ou Em Separação
        API->>PG: UPDATE pedido Cancelado e INSERT Histórico (RN-PED-09)
        loop Cada item, em ordem crescente de produto_id
            API->>PG: UPDATE produtos SET estoque = estoque + qtd e Movimentação de devolução (RN-EST-04)
        end
        API->>PG: devolve o uso do Cupom (RN-PRC-14)
        API->>PG: INSERT estorno Solicitado com o valor pago (RN-CAN-03)
        API->>PG: INSERT outbox_eventos (Pedido Cancelado) e COMMIT
        API-->>BFF: 200 Pedido Cancelado, Estorno Solicitado
        BFF-->>NAV: 'o valor será devolvido pelo mesmo meio'
        API->>GW: solicita Estorno, chave = id do Estorno (ADR-0007)
        alt Gateway aceita a solicitação
            GW-->>API: 202 Estorno aceito (segue Solicitado até o webhook, D-46)
            GW->>API: POST /v1/webhooks/pagamentos (HMAC-SHA256, ESTORNO_CONCLUIDO ou ESTORNO_FALHOU)
            alt Webhook ESTORNO_CONCLUIDO
                API->>PG: BEGIN, INSERT webhook_eventos UNIQUE
                API->>PG: UPDATE estorno Concluído, UPDATE pagamento Estornado
                API->>PG: INSERT outbox_eventos (ESTORNO_CONCLUIDO, D-59) e COMMIT
                API-->>GW: 200
            else Webhook ESTORNO_FALHOU
                API->>PG: BEGIN, INSERT webhook_eventos UNIQUE, UPDATE estorno Falhou, COMMIT
                API-->>GW: 200
                Note over API,PG: Job a cada minuto com SKIP LOCKED tenta de novo com a mesma chave (D-57).
            end
        else Gateway falha ou não responde
            API->>PG: mantém estorno Solicitado (sem referencia_externa) para retentativa pelo job a cada minuto (D-57, UC-SIS-03 3a)
        end
    end

    Note over NAV,GW: Outro caso: Pagamento aprovado depois do cancelamento
    GW->>API: webhook assinado, PIX ou boleto aprovado
    API->>PG: BEGIN, INSERT webhook_eventos UNIQUE e SELECT pedido FOR UPDATE
    Note over API,PG: Pedido está Cancelado (pelo Cliente ou pelo prazo)
    API->>PG: UPDATE pagamento Aprovado (D-55), Pedido continua Cancelado (RN-PAG-08)
    API->>PG: INSERT estorno Solicitado e COMMIT
    API-->>GW: 200
    API->>GW: solicita Estorno, chave = id do Estorno
    GW-->>API: 202 Estorno aceito (segue Solicitado até o webhook, D-46)
    GW->>API: POST /v1/webhooks/pagamentos (ESTORNO_CONCLUIDO)
    API->>PG: UPDATE estorno Concluído, pagamento Estornado e outbox (ESTORNO_CONCLUIDO, D-59)
    API-->>GW: 200
```

O Estorno não tem endpoint próprio: nasce do cancelamento (UC-COM-06, UC-ADM-08) ou da confirmação tardia/duplicada (RN-PAG-08, D-54). A proteção do cancelamento vem da checagem de Status com `FOR UPDATE`, a API usa o id do Estorno como chave de idempotência na chamada ao gateway (ADR-0007), e a conclusão chega sempre por webhook (`ESTORNO_CONCLUIDO` ou `ESTORNO_FALHOU`) em `POST /v1/webhooks/pagamentos`, para todos os meios de pagamento (D-46, `openapi.yaml`).

**Regras:** RN-CAN-01, RN-CAN-03, RN-CAN-05, RN-CAN-06, RN-EST-04, RN-PRC-14, RN-PAG-07, RN-PAG-08, RN-PED-09, RN-NOT-01, D-46, D-54, D-55, D-57, D-59, ADR-0007, ADR-0008, ADR-0009, UC-COM-06, UC-ADM-08, UC-SIS-03, `openapi.yaml`.
