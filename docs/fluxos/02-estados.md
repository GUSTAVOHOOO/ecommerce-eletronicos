# Fluxos: máquinas de estado

O ciclo de vida das entidades que mudam de situação: Pedido, Pagamento, Estorno, Ocorrência, conta de Usuário, Cupom e Produto. Cada seta diz quem dispara a mudança e a regra que a permite. Qualquer transição que não está no diagrama é recusada pela API.

---

## Status do Pedido

Todo Pedido nasce em Aguardando Pagamento (RN-PED-08). Daí ele vai para Pago quando um Pagamento é aprovado, ou para Cancelado pelo Cliente, pelo Administrador ou pelo Sistema quando o Prazo de Pagamento passa. Depois de Pago, só o Operador Logístico faz o Pedido avançar, e uma Ocorrência aberta impede o avanço sem mudar o Status (RN-LOG-03). O cancelamento de um Pedido já pago gera Estorno (RN-CAN-03). Entregue e Cancelado são finais. Toda mudança entra no Histórico do Pedido (RN-PED-09) e grava um evento no outbox (ADR-0008).

```mermaid
stateDiagram-v2
    state "Aguardando Pagamento" as AG
    state "Pago" as PG
    state "Em Separação" as SEP
    state "Enviado" as ENV
    state "Entregue" as ENT
    state "Cancelado" as CAN

    [*] --> AG : Cliente cria o Pedido (RN-PED-01 a RN-PED-07)
    AG --> PG : Sistema, Pagamento aprovado (RN-PAG-05)
    AG --> CAN : Cliente ou Administrador, a qualquer momento (RN-CAN-01)
    AG --> CAN : Sistema, Prazo de Pagamento vencido (RN-PAG-03)
    PG --> SEP : Operador Logístico, sem Ocorrência aberta (RN-LOG-03)
    PG --> CAN : Cliente ou Administrador, gera Estorno (RN-CAN-03)
    SEP --> CAN : Cliente ou Administrador, gera Estorno (RN-CAN-03)
    SEP --> ENV : Operador Logístico, Transportadora e Código de Rastreio, sem Ocorrência aberta (RN-LOG-01)
    ENV --> ENT : Operador Logístico, à mão (RN-LOG-05)
    ENT --> [*]
    CAN --> [*]

    note right of CAN
        Todo cancelamento devolve o Estoque
        e o uso do Cupom (RN-CAN-06).
        O Administrador exige motivo (RN-CAN-02).
    end note
    note left of ENV
        Ninguém cancela depois de Enviado
        (RN-CAN-05).
    end note
```

| De | Para | Quem | Condição | Regra |
|---|---|---|---|---|
| Aguardando Pagamento | Pago | Sistema | Um Pagamento do Pedido foi aprovado. | RN-PAG-05 |
| Aguardando Pagamento | Cancelado | Cliente ou Administrador | A qualquer momento. | RN-CAN-01 |
| Aguardando Pagamento | Cancelado | Sistema | O Prazo de Pagamento passou. | RN-PAG-03, ADR-0009 |
| Pago | Em Separação | Operador Logístico | Não há Ocorrência aberta. | RN-LOG-03 |
| Pago, Em Separação | Cancelado | Cliente ou Administrador | Gera Estorno. | RN-CAN-01, RN-CAN-03 |
| Em Separação | Enviado | Operador Logístico | Transportadora e Código de Rastreio informados, sem Ocorrência aberta. | RN-LOG-01, RN-LOG-03 |
| Enviado | Entregue | Operador Logístico | Nenhuma. | RN-LOG-05 |

O cancelamento pelo Administrador pode vir também da resolução de uma Ocorrência (RN-LOG-04).

**Regras:** RN-PED-08, RN-PED-09, RN-PAG-03, RN-PAG-05, RN-CAN-01 a RN-CAN-06, RN-LOG-01, RN-LOG-03 a RN-LOG-05, ADR-0008, ADR-0009.

---

## Pagamento

Cada tentativa de pagar um Pedido é um Pagamento novo (RN-PAG-04). Ele nasce Pendente. O cartão sai de Pendente na mesma chamada, porque o gateway responde na hora; PIX e boleto saem quando chega o webhook (RN-PAG-06). As transições só avançam: um Pagamento Aprovado ou Estornado nunca volta para Pendente, e um webhook atrasado não desfaz uma aprovação (RN-PAG-07, ADR-0008). Um Pedido tem no máximo um Pagamento Aprovado e no máximo um Pendente (RN-PAG-05).

```mermaid
stateDiagram-v2
    state "Pendente" as PEN
    state "Aprovado" as APR
    state "Recusado" as REC
    state "Expirado ou Cancelado" as EXP
    state "Estornado" as EST

    [*] --> PEN : Cliente inicia a tentativa (RN-PAG-04)
    PEN --> APR : gateway aprova (cartão na resposta, PIX e boleto por webhook)
    PEN --> REC : gateway recusa (só cartão)
    PEN --> EXP : Prazo de Pagamento vence ou Pedido cancelado (RN-PAG-03, UC-COM-06)
    EXP --> APR : confirmação chega depois do cancelamento (RN-PAG-08)
    APR --> EST : Estorno concluído (RN-CAN-03, RN-PAG-08)
    REC --> [*]
    EXP --> [*]
    EST --> [*]
    APR --> [*] : Pedido segue o fluxo normal

    note right of APR
        Nunca volta para Pendente
        (RN-PAG-07).
    end note
```

> **Decisão pendente (P-15):** o diagrama trata a confirmação que chega depois do cancelamento (RN-PAG-08) como uma transição de Expirado ou Cancelado para Aprovado. O dinheiro entrou, então o Pagamento precisa constar como Aprovado para que o Estorno tenha o que devolver. O Pedido continua Cancelado.

> **Decisão pendente (P-16):** os documentos não dizem quem marca o Pagamento pendente como Expirado quando o Prazo de Pagamento vence. A proposta é que o job de expiração faça isso na mesma transação que cancela o Pedido (ADR-0009), como o cancelamento manual faz no UC-COM-06, passo 4.

**Regras:** RN-PAG-03 a RN-PAG-08, RN-CAN-03, ADR-0003, ADR-0008, UC-COM-02, UC-COM-03, UC-COM-04.

---

## Estorno

O Estorno nasce Solicitado quando um Pedido Pago ou Em Separação é cancelado (RN-CAN-03), ou quando uma confirmação chega para um Pedido já Cancelado (RN-PAG-08). Ele devolve o valor total pago, pelo mesmo meio do Pagamento, e nunca passa do valor pago. Quando o gateway conclui, o Pagamento passa a Estornado. Se o gateway falhar, o Estorno fica em Falhou e volta a Solicitado numa nova tentativa, sempre com a mesma chave de idempotência, para que nenhuma repetição devolva o valor duas vezes (ADR-0007).

```mermaid
stateDiagram-v2
    state "Solicitado" as SOL
    state "Concluído" as CON
    state "Falhou" as FAL

    [*] --> SOL : Pedido pago cancelado (RN-CAN-03) ou confirmação tardia (RN-PAG-08)
    SOL --> CON : gateway confirma a devolução do valor
    SOL --> FAL : gateway recusa ou não responde
    FAL --> SOL : nova tentativa com a mesma chave (ADR-0007)
    CON --> [*]

    note right of CON
        Pagamento passa a Estornado.
        Total estornado nunca passa
        do valor pago (RN-CAN-03).
    end note
```

> **Decisão pendente (P-17):** os documentos não dizem quem dispara a nova tentativa de um Estorno que falhou, nem quantas vezes. A proposta mais simples é o sistema tentar de novo a cada minuto, junto com o job de expiração, e o Administrador ver o Estorno com falha no Pedido (UC-ADM-08, passo 3).

**Regras:** RN-CAN-03, RN-PAG-08, ADR-0007, UC-COM-06, UC-ADM-08.

---

## Ocorrência

O Operador Logístico abre a Ocorrência num Pedido Pago ou Em Separação (RN-LOG-02). Enquanto ela está Aberta, o Pedido não avança, mas o Status não muda (RN-LOG-03). Só o Administrador a resolve, uma vez só, de uma de duas formas: liberando a separação, com observação, ou cancelando o Pedido, com motivo (RN-LOG-04, UC-ADM-09).

```mermaid
stateDiagram-v2
    state "Aberta" as ABE
    state "Resolvida" as RES {
        state "Liberada" as LIB
        state "Com cancelamento" as CNC
    }

    [*] --> ABE : Operador Logístico, Pedido Pago ou Em Separação (RN-LOG-02)
    ABE --> LIB : Administrador libera a separação, com observação (RN-LOG-04)
    ABE --> CNC : Administrador cancela o Pedido, com motivo (RN-LOG-04, RN-CAN-02)
    RES --> [*]

    note right of ABE
        Impede o avanço do Pedido,
        sem mudar o Status (RN-LOG-03).
    end note
```

**Regras:** RN-LOG-02 a RN-LOG-04, RN-CAN-02, RN-NOT-03, UC-ADM-09.

---

## Conta de Usuário

Contas nunca são excluídas, só desativadas (RN-CON-06). O Cliente se cadastra com o e-mail ainda não verificado e já entra na loja, mas só cria Pedido depois de verificar (RN-CON-04, RN-PED-01). As contas internas nascem com senha temporária, que precisa ser trocada no primeiro acesso (RN-CON-05). Um Administrador desativa e reativa contas internas, e a reativação gera uma nova senha temporária (UC-ADM-07, extensão \*d). A exclusão pedida pelo Cliente anonimiza os dados pessoais e desativa o Usuário, sem volta (RN-LEG-05, UC-CON-09). Toda desativação encerra as sessões abertas (RN-CON-09).

```mermaid
stateDiagram-v2
    state "Conta de Cliente" as CLI {
        state "E-mail não verificado" as NV
        state "Ativa" as CA
        [*] --> NV : Visitante se cadastra (UC-CON-01)
        NV --> CA : Cliente abre o link de verificação (UC-CON-02)
    }
    state "Anonimizada" as ANO

    state "Conta interna" as INT {
        state "Senha temporária" as TMP
        state "Ativa" as IA
        state "Desativada" as DES
        [*] --> TMP : Administrador cria a conta ou seed do primeiro Administrador (RN-CON-05)
        TMP --> IA : troca de senha no primeiro acesso (UC-CON-07)
        IA --> TMP : Administrador redefine a senha (UC-ADM-07)
        IA --> DES : Administrador desativa (RN-CON-06, RN-CON-07)
        DES --> TMP : Administrador reativa, nova senha temporária (UC-ADM-07)
    }

    [*] --> CLI
    [*] --> INT
    CLI --> ANO : Cliente exclui a conta, todos os Pedidos finalizados (RN-LEG-05, RN-LEG-08)
    ANO --> [*]
```

> **Decisão pendente (P-10):** nenhum caso de uso descreve o Administrador desativando um Cliente. O diagrama mostra a desativação só nas contas internas (UC-ADM-07). Para o Cliente, a única saída é a exclusão pela LGPD (UC-CON-09), que também desativa o Usuário.

> **Decisão pendente (P-11):** o seed cria o primeiro Administrador (D-19), mas os documentos não dizem se ele também começa com senha temporária. O diagrama supõe que sim, igual às outras contas internas.

**Regras:** RN-CON-04 a RN-CON-07, RN-CON-09, RN-PED-01, RN-LEG-05, RN-LEG-08, UC-CON-01, UC-CON-02, UC-CON-07, UC-CON-09, UC-ADM-07.

---

## Cupom

Só a situação (ativo ou desativado) é guardada e mudada pelo Administrador (RN-PRC-15). Esgotado e vencido são calculados a partir dos usos e da validade, e por isso podem voltar a ativo: quando um cancelamento devolve um uso (RN-PRC-14), quando o Administrador aumenta o limite de usos ou quando ele estende a validade (RN-PRC-15). Antes do início da validade o Cupom também não é aceito (RN-PRC-07). Um Cupom desativado continua valendo nos Pedidos já feitos (UC-ADM-05, extensão \*a).

```mermaid
stateDiagram-v2
    state "Antes do início da validade" as ANT
    state "Ativo" as ATI
    state "Esgotado" as ESG
    state "Vencido" as VEN
    state "Desativado" as DES

    [*] --> ANT : Administrador cria com início futuro (UC-ADM-05)
    [*] --> ATI : Administrador cria com início hoje (UC-ADM-05)
    ANT --> ATI : início da validade chega
    ATI --> ESG : uso atinge o limite total (RN-PRC-07)
    ESG --> ATI : cancelamento devolve um uso (RN-PRC-14) ou limite aumentado (RN-PRC-15)
    ATI --> VEN : fim da validade passa (RN-PRC-07)
    VEN --> ATI : Administrador estende a validade (RN-PRC-15)
    ATI --> DES : Administrador desativa (UC-ADM-05)
    ESG --> DES : Administrador desativa
    VEN --> DES : Administrador desativa
    ANT --> DES : Administrador desativa
    DES --> ATI : Administrador reativa (RN-PRC-15)

    note right of ATI
        Só no Ativo o Cupom é aceito
        em novos Pedidos (RN-PRC-07).
    end note
```

Ao reativar um Cupom desativado (RN-PRC-15), ele volta a Ativo só se ainda estiver dentro da validade e abaixo do limite (RN-PRC-07); fora disso, aparece como Vencido ou Esgotado. O diagrama mostra o caso comum.

**Regras:** RN-PRC-04, RN-PRC-07, RN-PRC-14, RN-PRC-15, UC-ADM-05.

---

## Produto

Todo Produto nasce desativado e com Estoque zero (UC-ADM-02, passo 3). O Administrador só o ativa se ele tiver pelo menos 1 imagem (RN-CAT-05). Desativar é a única forma de "remover": o Produto Desativado some da loja e do Carrinho, mas continua nos Pedidos antigos (RN-CAT-07, RN-CAT-08). Não há estado final, porque o Produto nunca é excluído.

```mermaid
stateDiagram-v2
    state "Desativado" as DES
    state "Ativo" as ATI

    [*] --> DES : Administrador cadastra, Estoque zero (UC-ADM-02)
    DES --> ATI : Administrador ativa, com pelo menos 1 imagem (RN-CAT-05)
    ATI --> DES : Administrador desativa (RN-CAT-07)

    note right of DES
        Fora da busca, da listagem e do Carrinho.
        Indisponível na Lista de Desejos (RN-CAT-08, RN-CAR-07).
    end note
```

A remoção da última imagem de um Produto ativo é recusada com `409 ULTIMA_IMAGEM_PRODUTO_ATIVO`, para manter RN-CAT-05 verdadeira enquanto o Produto estiver Ativo (`openapi.yaml`, `DELETE /v1/admin/produtos/{produtoId}/imagens/{imagemId}`).

**Regras:** RN-CAT-05, RN-CAT-07, RN-CAT-08, RN-CAR-07, UC-ADM-02, `openapi.yaml`.
