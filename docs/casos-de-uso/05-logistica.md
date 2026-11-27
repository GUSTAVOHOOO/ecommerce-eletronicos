# Casos de uso: logística

Do Pedido Pago até a entrega. O ator é sempre o Operador Logístico, que separa, expede e confirma a entrega, e que registra uma Ocorrência quando algo impede o Pedido de seguir. O Operador Logístico não cancela Pedidos (RN-CAN-04). O modelo está no [índice](README.md).

Toda mudança de Status destes casos de uso é feita numa transação que confere o Status atual antes de mudar, grava o Histórico do Pedido com o Operador Logístico como autor (RN-PED-09) e grava o evento no outbox (ADR-0008). As Notificações saem desse evento pelo UC-SIS-04.

---

## UC-LOG-01 Iniciar separação

- **Ator principal:** Operador Logístico.
- **Objetivo:** assumir um Pedido Pago e começar a separar os Produtos.
- **Pré-condições:** o Operador Logístico está logado.
- **Garantia mínima:** um Pedido com Ocorrência aberta nunca entra em separação. Dois Operadores Logísticos nunca iniciam a separação do mesmo Pedido.
- **Garantia de sucesso:** o Pedido está Em Separação, com o Operador Logístico como autor no Histórico do Pedido, e o Cliente recebeu uma Notificação.

**Fluxo principal**

1. O Operador Logístico abre a fila de separação.
2. O sistema lista os Pedidos Pagos, do que passou a Pago há mais tempo para o mais recente, com número, data em que passou a Pago e quantidade de itens. Os Pedidos atrasados aparecem destacados (RN-LOG-06), e os que têm Ocorrência aberta aparecem marcados.
3. O Operador Logístico abre um Pedido.
4. O sistema mostra os itens com quantidades, o Endereço de Entrega e o Histórico do Pedido.
5. O Operador Logístico escolhe "Iniciar separação".
6. O sistema confere, na transação, que o Pedido ainda está Pago e não tem Ocorrência aberta (RN-LOG-03). Então muda o Status para Em Separação, grava o Histórico do Pedido e o evento no outbox.
7. O sistema mostra o Pedido Em Separação, pronto para a expedição (UC-LOG-03).
8. O Cliente recebe uma Notificação da mudança de Status (RN-NOT-01, UC-SIS-04).

**Extensões**

- **2a.** Não há Pedidos Pagos: o sistema mostra a fila vazia. Um Pedido que passa a Pago aparece na fila em tempo real, e os Operadores Logísticos recebem uma Notificação (RN-NOT-02).
- **4a.** O Pedido tem Ocorrência aberta: o sistema mostra a Ocorrência e não oferece "Iniciar separação" até o Administrador resolvê-la (UC-ADM-09).
- **6a.** Outro Operador Logístico iniciou a separação do mesmo Pedido um instante antes: a mudança de Status só acontece se o Pedido ainda estiver Pago, então a segunda tentativa recebe `409` e nada muda. O sistema mostra o Pedido Em Separação, com o autor da mudança, e o retira da fila.
- **6b.** Enquanto o Operador Logístico decidia, o Cliente ou o Administrador cancelou o Pedido (UC-COM-06, UC-ADM-08): o sistema responde `409`, nada muda, e o sistema mostra o Pedido Cancelado.
- **6c.** Uma Ocorrência foi aberta no Pedido depois que a tela foi carregada: o sistema responde `409`, nada muda, e mostra a Ocorrência.
- **\*a.** Durante a separação, o Operador Logístico encontra um problema (estoque divergente, avaria ou endereço inválido): ele registra uma Ocorrência (UC-LOG-02).

**Regras:** RN-PED-08, RN-PED-09, RN-LOG-03, RN-LOG-06, RN-NOT-01, RN-NOT-02, ADR-0008.

```mermaid
flowchart TD
    A(["Início"]) --> B["Operador abre a fila de separação"]
    B --> C{"Há Pedidos Pagos?"}
    C -- "Não" --> D["Fila vazia; novos Pedidos Pagos aparecem em tempo real"]
    D --> C
    C -- "Sim" --> E["Lista do mais antigo ao mais novo, atrasados destacados"]
    E --> F["Operador abre um Pedido"]
    F --> G["Itens, quantidades, Endereço de Entrega e Histórico"]
    G --> H{"Ocorrência aberta?"}
    H -- "Sim" --> I["Mostra a Ocorrência; sem 'Iniciar separação'"]
    I --> Z(["Fim"])
    H -- "Não" --> J["Operador escolhe 'Iniciar separação'"]
    J --> K{"Na transação: ainda Pago e sem Ocorrência?"}
    K -- "Outro Operador iniciou antes" --> L["409; mostra o Pedido Em Separação e o autor"]
    K -- "Pedido foi cancelado" --> M["409; mostra o Pedido Cancelado"]
    K -- "Ocorrência aberta agora" --> N["409; mostra a Ocorrência"]
    L & M & N --> Z
    K -- "Sim" --> O["Status Em Separação, Histórico e evento no outbox"]
    O --> P["Notificação ao Cliente: UC-SIS-04"]
    P --> Q{"Problema na separação?"}
    Q -- "Sim" --> R(["UC-LOG-02 Registrar Ocorrência"])
    Q -- "Não" --> S(["UC-LOG-03 Expedir Pedido"])
```

---

## UC-LOG-02 Registrar Ocorrência

- **Ator principal:** Operador Logístico.
- **Objetivo:** avisar o Administrador de um problema que impede o Pedido de seguir.
- **Pré-condições:** o Operador Logístico está logado, e o Pedido está Pago ou Em Separação (RN-LOG-02).
- **Garantia mínima:** registrar uma Ocorrência nunca muda o Status do Pedido.
- **Garantia de sucesso:** existe uma Ocorrência aberta no Pedido, com tipo, descrição, autor e data. O Pedido está travado até o Administrador resolver a Ocorrência, e os Administradores receberam uma Notificação.

**Fluxo principal**

1. Num Pedido Pago ou Em Separação, o Operador Logístico escolhe "Registrar Ocorrência".
2. O sistema mostra o formulário com o tipo (estoque divergente, avaria ou endereço inválido) e a descrição.
3. O Operador Logístico escolhe o tipo, descreve o problema e confirma.
4. O sistema confere, na transação, que o Pedido ainda está Pago ou Em Separação. Então grava a Ocorrência aberta com o Operador Logístico como autor e grava o evento no outbox. O Status do Pedido não muda (RN-LOG-03).
5. O sistema mostra o Pedido com a Ocorrência aberta. A partir daí, o Pedido não pode entrar em separação (UC-LOG-01) nem ser expedido (UC-LOG-03) até o Administrador resolver a Ocorrência (UC-ADM-09).
6. Os Administradores recebem uma Notificação da Ocorrência aberta (RN-NOT-03, UC-SIS-04).

**Extensões**

- **1a.** O Pedido não está Pago nem Em Separação: o sistema não oferece "Registrar Ocorrência". Um problema depois de Enviado, como extravio, está fora do escopo (D-17).
- **1b.** O Pedido já tem uma Ocorrência aberta: o sistema mostra a Ocorrência existente em vez do formulário.
- **3a.** A descrição está vazia: o sistema não permite confirmar.
- **4a.** Enquanto o Operador Logístico preenchia, o Pedido foi cancelado: o sistema responde `409`, nada é gravado, e o sistema mostra o Pedido Cancelado.
- **\*a.** O Administrador resolve a Ocorrência liberando a separação: o Pedido volta a poder seguir pelo UC-LOG-01 ou pelo UC-LOG-03, conforme o Status. Se o Administrador cancelar o Pedido, ele sai da fila (UC-ADM-09).

> **Decisão pendente:** os documentos não dizem se um Pedido pode ter mais de uma Ocorrência aberta ao mesmo tempo. Este caso de uso adota o caminho mais simples: no máximo uma Ocorrência aberta por Pedido. Um novo problema no mesmo Pedido só é registrado depois que a Ocorrência aberta for resolvida.

> **Decisão pendente:** a ADR-0008 só fala em gravar no outbox as mudanças de Status, mas a Notificação de Ocorrência aberta (RN-NOT-03) não muda o Status. Este caso de uso grava também esse evento no outbox, na mesma transação, para que a Notificação saia pelo mesmo processo (UC-SIS-04).

**Regras:** RN-LOG-02 a RN-LOG-04, RN-CAN-04, RN-NOT-03, ADR-0008.

```mermaid
flowchart TD
    A(["Início"]) --> B{"Pedido Pago ou Em Separação?"}
    B -- "Não" --> C["Opção não aparece; extravio fora do escopo"]
    C --> Z(["Fim"])
    B -- "Sim" --> D{"Já tem Ocorrência aberta?"}
    D -- "Sim" --> E["Mostra a Ocorrência existente"]
    E --> Z
    D -- "Não" --> F["Formulário: tipo e descrição"]
    F --> G["Operador escolhe o tipo, descreve e confirma"]
    G --> H{"Descrição preenchida?"}
    H -- "Não" --> F
    H -- "Sim" --> I{"Na transação: ainda Pago ou Em Separação?"}
    I -- "Não: foi cancelado" --> J["409; nada gravado; mostra o Pedido Cancelado"]
    J --> Z
    I -- "Sim" --> K["Grava a Ocorrência aberta e o evento no outbox"]
    K --> L["Status não muda; Pedido travado"]
    L --> M["Notificação aos Administradores: UC-SIS-04"]
    M --> N(["UC-ADM-09 Resolver Ocorrência"])
```

---

## UC-LOG-03 Expedir Pedido

- **Ator principal:** Operador Logístico.
- **Objetivo:** registrar que o Pedido saiu para a Transportadora, com o Código de Rastreio.
- **Pré-condições:** o Operador Logístico está logado, e o Pedido está Em Separação, sem Ocorrência aberta.
- **Garantia mínima:** um Pedido Cancelado ou com Ocorrência aberta nunca passa a Enviado. Nenhum Pedido fica Enviado sem Transportadora e Código de Rastreio.
- **Garantia de sucesso:** o Pedido está Enviado, com a Transportadora e o Código de Rastreio gravados, e o Cliente recebeu uma Notificação com esses dados.

**Fluxo principal**

1. O Operador Logístico abre um Pedido Em Separação e escolhe "Expedir".
2. O sistema mostra a lista fixa de Transportadoras (Correios, Jadlog, Loggi ou Entrega própria) e o campo do Código de Rastreio (RN-LOG-01).
3. O Operador Logístico escolhe a Transportadora, informa o Código de Rastreio e confirma.
4. O sistema confere, na transação, que o Pedido ainda está Em Separação e sem Ocorrência aberta (RN-LOG-03). Então grava a Transportadora e o Código de Rastreio, muda o Status para Enviado, grava o Histórico do Pedido e o evento no outbox.
5. O sistema mostra o Pedido Enviado.
6. O Cliente recebe uma Notificação com a Transportadora e o Código de Rastreio (RN-NOT-01, UC-SIS-04) e passa a vê-los no Pedido (UC-COM-05).

**Extensões**

- **1a.** O Pedido ainda está Pago: o sistema não oferece "Expedir", porque só um Pedido Em Separação pode passar a Enviado (RN-PED-08). O Operador Logístico inicia a separação antes (UC-LOG-01).
- **1b.** O Pedido tem Ocorrência aberta: o sistema mostra a Ocorrência e não oferece "Expedir" até o Administrador resolvê-la (UC-ADM-09).
- **3a.** O Código de Rastreio está vazio ou a Transportadora não foi escolhida: o sistema não permite confirmar.
- **3b.** A Transportadora enviada não está na lista fixa: o sistema recusa e nada muda.
- **4a.** O Cliente ou o Administrador cancelou o Pedido no meio do processo (UC-COM-06, UC-ADM-08): o sistema responde `409`, nada muda, e o sistema mostra o Pedido Cancelado. O Operador Logístico não despacha o pacote e devolve os Produtos à prateleira, porque o cancelamento já devolveu o Estoque (RN-EST-04).
- **4b.** Uma Ocorrência foi aberta no Pedido depois que a tela foi carregada: o sistema responde `409`, nada muda, e mostra a Ocorrência.
- **4c.** Outro Operador Logístico expediu o Pedido um instante antes: o sistema responde `409`, nada muda, e mostra o Pedido Enviado com a Transportadora e o Código de Rastreio já gravados.

> **Decisão pendente:** os documentos não preveem corrigir a Transportadora ou o Código de Rastreio depois que o Pedido passou a Enviado. Este caso de uso adota o caminho mais simples: os dois ficam fixos depois da expedição, e o Operador Logístico confere os dados antes de confirmar.

**Regras:** RN-PED-08, RN-PED-09, RN-LOG-01, RN-LOG-03, RN-EST-04, RN-NOT-01, ADR-0008.

```mermaid
flowchart TD
    A(["Início"]) --> B{"Status do Pedido"}
    B -- "Pago" --> C["Sem 'Expedir'; iniciar separação: UC-LOG-01"]
    C --> Z(["Fim"])
    B -- "Em Separação" --> D{"Ocorrência aberta?"}
    D -- "Sim" --> E["Mostra a Ocorrência; sem 'Expedir'"]
    E --> Z
    D -- "Não" --> F["Operador escolhe 'Expedir'"]
    F --> G["Lista fixa de Transportadoras e campo do Código de Rastreio"]
    G --> H["Operador escolhe a Transportadora, informa o código e confirma"]
    H --> I{"Transportadora da lista e código preenchido?"}
    I -- "Não" --> G
    I -- "Sim" --> J{"Na transação: ainda Em Separação e sem Ocorrência?"}
    J -- "Pedido foi cancelado" --> K["409; nada muda; Produtos voltam à prateleira"]
    J -- "Ocorrência aberta agora" --> L["409; mostra a Ocorrência"]
    J -- "Outro Operador expediu antes" --> M["409; mostra os dados já gravados"]
    K & L & M --> Z
    J -- "Sim" --> N["Grava Transportadora e código, Status Enviado, Histórico e outbox"]
    N --> O["Notificação ao Cliente com o rastreio: UC-SIS-04"]
    O --> P(["UC-LOG-04 Confirmar entrega"])
```

---

## UC-LOG-04 Confirmar entrega

- **Ator principal:** Operador Logístico.
- **Objetivo:** registrar que o Cliente recebeu o Pedido.
- **Pré-condições:** o Operador Logístico está logado, e o Pedido está Enviado.
- **Garantia mínima:** só um Pedido Enviado passa a Entregue. Confirmar duas vezes não repete os efeitos.
- **Garantia de sucesso:** o Pedido está Entregue, que é um Status final. O Cliente recebeu uma Notificação e pode avaliar os Produtos do Pedido.

**Fluxo principal**

1. O Operador Logístico abre a lista de Pedidos Enviados, com a Transportadora, o Código de Rastreio e a data de expedição de cada um.
2. O Operador Logístico confere a entrega com a Transportadora. Não há consulta automática de rastreio (RN-LOG-05).
3. O Operador Logístico abre o Pedido e escolhe "Confirmar entrega".
4. O sistema pede confirmação e avisa que Entregue é um Status final.
5. O Operador Logístico confirma.
6. O sistema confere, na transação, que o Pedido ainda está Enviado. Então muda o Status para Entregue, grava o Histórico do Pedido e o evento no outbox.
7. O sistema mostra o Pedido Entregue.
8. O Cliente recebe uma Notificação da entrega (RN-NOT-01, UC-SIS-04). A partir daí ele pode avaliar cada Produto do Pedido (RN-AVA-01, UC-COM-07), e a tela do Pedido mostra a política de arrependimento de 7 dias (RN-CAN-05).

**Extensões**

- **4a.** O Operador Logístico desiste na confirmação: nada muda e o Pedido continua Enviado.
- **6a.** Outro Operador Logístico já confirmou a entrega: o sistema mostra o Pedido Entregue, sem repetir o Histórico nem a Notificação.
- **\*a.** A Transportadora informa extravio ou o Pedido não chega: o Operador Logístico não confirma a entrega, e o Pedido continua Enviado. O tratamento de extravio está fora do escopo (D-17).
- **\*b.** O Operador Logístico confirmou a entrega do Pedido errado: Entregue é final e não há como voltar atrás (RN-PED-08). Por isso o passo 4 pede confirmação.

**Regras:** RN-PED-08, RN-PED-09, RN-LOG-05, RN-AVA-01, RN-CAN-05, RN-NOT-01, ADR-0008.

```mermaid
flowchart TD
    A(["Início"]) --> B["Lista de Pedidos Enviados com rastreio"]
    B --> C["Operador confere a entrega com a Transportadora"]
    C --> D{"Pedido chegou?"}
    D -- "Não ou extravio" --> E["Não confirma; Pedido segue Enviado; extravio fora do escopo"]
    E --> Z(["Fim"])
    D -- "Sim" --> F["Operador escolhe 'Confirmar entrega'"]
    F --> G["Aviso: Entregue é Status final"]
    G --> H{"Operador confirma?"}
    H -- "Não" --> I["Nada muda; Pedido segue Enviado"]
    I --> Z
    H -- "Sim" --> J{"Na transação: ainda Enviado?"}
    J -- "Já Entregue" --> K["Mostra o Pedido Entregue, sem repetir efeitos"]
    K --> Z
    J -- "Sim" --> L["Status Entregue, Histórico e evento no outbox"]
    L --> M["Notificação ao Cliente: UC-SIS-04"]
    M --> N["Avaliação liberada: UC-COM-07"]
    N --> Z
```
