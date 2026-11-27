# Casos de uso: processos automáticos

Processos que acontecem sem um Usuário na tela. Os atores são o Gateway de pagamento, que confirma Pagamentos por webhook (ADR-0003, ADR-0008), e o Relógio, o agendador da API que expira Prazos de Pagamento (ADR-0009) e publica eventos (ADR-0008). O UC-SIS-03 não tem ator próprio: ele é incluído pelos casos de uso que cancelam um Pedido pago. O modelo está no [índice](README.md).

---

## UC-SIS-01 Confirmar Pagamento

- **Ator principal:** Gateway de pagamento.
- **Objetivo:** informar à API o resultado de um Pagamento por PIX ou boleto, para que o Pedido passe a Pago.
- **Pré-condições:** existe um Pagamento pendente criado pelo UC-COM-02 ou pelo UC-COM-04, e o gateway e a API compartilham o segredo do webhook.
- **Garantia mínima:** um aviso sem assinatura válida ou fora da janela de 5 minutos não muda nada. O mesmo evento tem efeito uma vez só (RN-PAG-06). Um Pagamento aprovado ou estornado nunca volta para pendente (RN-PAG-07). Um Pedido Cancelado nunca volta a Pago (RN-PAG-08).
- **Garantia de sucesso:** o Pagamento está aprovado, o Pedido está Pago com o Histórico gravado, e o evento está no outbox para avisar o Cliente e os Operadores Logísticos.

**Fluxo principal**

1. O gateway envia o webhook com o corpo do evento, o identificador do evento, o timestamp e a assinatura HMAC-SHA256.
2. A API recalcula a assinatura sobre o corpo bruto, antes de interpretar o JSON, e a compara em tempo constante. Depois confere que o timestamp tem no máximo 5 minutos (ADR-0008, RNF-SEG-16).
3. Numa transação, a API grava `(provedor, evento_id)` na tabela de eventos recebidos, que tem `UNIQUE` (ADR-0008).
4. A API localiza o Pagamento pela referência do gateway e confere que o valor do evento é igual ao valor gravado (pesquisa 03).
5. A API aplica a transição do Pagamento, que só avança: pendente para aprovado (RN-PAG-07).
6. Como o Pedido está em Aguardando Pagamento, a API muda o Status para Pago, grava o Histórico do Pedido com o Sistema como autor e grava o evento no outbox (RN-PED-08, RN-PED-09).
7. A API confirma a transação e responde `200` ao gateway.
8. O UC-SIS-04 publica o evento: o Cliente recebe uma Notificação (RN-NOT-01), os Operadores Logísticos recebem a Notificação do novo Pedido Pago (RN-NOT-02), e a tela de pagamento aberta mostra "Pagamento aprovado" em tempo real (UC-COM-02, UC-COM-04).

O cartão não passa por este caso de uso: o gateway responde na hora (UC-COM-03), e a aprovação aplica os mesmos efeitos dos passos 5 e 6.

**Extensões**

- **2a.** Assinatura inválida: a API responde `401` e não grava nada (RNF-SEG-16).
- **2b.** O timestamp tem mais de 5 minutos: a API trata o aviso como repetição maliciosa, responde `400` e não grava nada (ADR-0008, RNF-SEG-16).
- **3a.** O evento é repetido, porque o gateway entregou o mesmo aviso de novo: o `UNIQUE` recusa a gravação, a transação é desfeita e a API responde `200` sem repetir nenhum efeito (RN-PAG-06).
- **4a.** O valor do evento é diferente do valor do Pagamento: a API não aprova o Pagamento nem muda o Pedido.
- **5a.** O evento chega fora de ordem, por exemplo um aviso de "pendente" depois do aviso de aprovação: o Pagamento já está aprovado e não volta, então o evento é gravado como recebido, nada mais muda, e a API responde `200` (RN-PAG-07).
- **5b.** O evento é de recusa ou de expiração do PIX ou do boleto: o Pagamento passa a recusado, o Pedido continua em Aguardando Pagamento, e a API grava o evento no outbox. O Cliente recebe uma Notificação de Pagamento recusado (RN-NOT-01) e pode tentar de novo enquanto houver Prazo de Pagamento (RN-PAG-04). Se o prazo passar, o Pedido é cancelado pelo UC-SIS-02.
- **6a.** O Pagamento é aprovado depois de o Pedido ter sido cancelado, pela expiração (UC-SIS-02) ou pelo Cliente (UC-COM-06): o Pagamento fica aprovado, porque o dinheiro entrou, mas o Pedido continua Cancelado e a API pede o Estorno do valor total (RN-PAG-08, ADR-0009, UC-SIS-03).
- **6b.** O Pedido já está Pago por outro Pagamento: o Pedido não muda, e a API pede o Estorno deste segundo Pagamento (UC-SIS-03).

> **Decisão pendente:** a resposta da extensão 4a não está definida. Este caso de uso adota o caminho mais simples: a API grava o evento como recebido, para que o gateway não reenvie, responde `200` e registra o erro nos logs da API, com o `correlationId` (D-39). O Administrador confere o Pagamento pelo UC-ADM-08.

> **Decisão pendente:** a extensão 6b não está nas regras. A RN-PAG-05 impede dois Pagamentos pendentes, mas um provedor real pode confirmar um Pagamento que a loja já tinha cancelado. Este caso de uso aplica o mesmo tratamento da RN-PAG-08: o segundo Pagamento é estornado.

**Regras:** RN-PAG-04 a RN-PAG-08, RN-PED-08, RN-PED-09, RN-NOT-01, RN-NOT-02, ADR-0003, ADR-0008, ADR-0009.

```mermaid
flowchart TD
    A(["Gateway envia o webhook"]) --> B{"Assinatura HMAC válida?"}
    B -- "Não" --> C["401; nada gravado"]
    C --> Z(["Fim"])
    B -- "Sim" --> D{"Timestamp com até 5 minutos?"}
    D -- "Não" --> E["400; nada gravado"]
    E --> Z
    D -- "Sim" --> F["Transação: grava provedor e evento_id com UNIQUE"]
    F --> G{"Evento já recebido?"}
    G -- "Sim" --> H["Desfaz a transação; 200 sem efeito"]
    H --> Z
    G -- "Não" --> I["Localiza o Pagamento pela referência do gateway"]
    I --> J{"Valor igual ao do Pagamento?"}
    J -- "Não" --> K["Não aprova; registra o erro; 200"]
    K --> Z
    J -- "Sim" --> L{"Tipo do evento"}
    L -- "Recusa ou expiração" --> M["Pagamento recusado; Pedido segue Aguardando Pagamento"]
    M --> N["Notificação de recusa; nova tentativa dentro do prazo"]
    N --> Y
    L -- "Aprovação" --> O{"Pagamento já aprovado ou estornado?"}
    O -- "Sim: fora de ordem" --> P["Nada muda; 200"]
    P --> Z
    O -- "Não" --> Q["Pagamento pendente para aprovado"]
    Q --> R{"Status do Pedido"}
    R -- "Aguardando Pagamento" --> S["Pedido Pago, Histórico e evento no outbox"]
    R -- "Cancelado" --> T["Pedido segue Cancelado; pede Estorno: UC-SIS-03"]
    R -- "Já Pago por outro Pagamento" --> U["Pedido não muda; estorna este Pagamento: UC-SIS-03"]
    S & T & U --> Y["Confirma a transação; 200"]
    Y --> W(["UC-SIS-04 publica o evento"])
```

---

## UC-SIS-02 Expirar Prazo de Pagamento

- **Ator principal:** Relógio.
- **Objetivo:** cancelar os Pedidos cujo Prazo de Pagamento passou, para liberar o Estoque reservado.
- **Pré-condições:** a API está no ar com o job agendado (`@nestjs/schedule`).
- **Garantia mínima:** um Pedido nunca é cancelado duas vezes, mesmo com várias instâncias da API. Um Pedido que passou a Pago antes do cancelamento não é cancelado. Se a transação de um Pedido falhar, nada dele muda.
- **Garantia de sucesso:** todo Pedido em Aguardando Pagamento com o prazo vencido está Cancelado, com o Histórico gravado, o Estoque e o uso do Cupom devolvidos, e o evento no outbox para avisar o Cliente.

**Fluxo principal**

1. A cada minuto, o Relógio dispara o job de expiração (ADR-0009).
2. O job busca até 50 Pedidos em Aguardando Pagamento com o Prazo de Pagamento vencido, do prazo mais antigo para o mais recente, com `FOR UPDATE SKIP LOCKED`.
3. Para cada Pedido do lote, numa transação, o job confere que o Pedido ainda está em Aguardando Pagamento e:
   1. muda o Status para Cancelado e grava o Histórico do Pedido, com o Sistema como autor e a observação "Prazo de Pagamento esgotado";
   2. grava uma Movimentação de devolução para cada item, com a mesma quantidade reservada, na ordem do `produto_id` (RN-EST-04, ADR-0005);
   3. devolve o uso do Cupom, se houver (RN-PRC-14);
   4. marca como expirado o Pagamento pendente, se houver;
   5. grava o evento no outbox (ADR-0008).
4. O job confirma a transação de cada Pedido.
5. O UC-SIS-04 publica os eventos: cada Cliente recebe uma Notificação do cancelamento (RN-NOT-01), e a tela de pagamento aberta mostra "Prazo esgotado" (UC-COM-02, extensão 4a).

Não há Estorno neste caso de uso, porque um Pedido em Aguardando Pagamento não tem Pagamento aprovado. O Estorno só acontece se o Pagamento chegar depois do cancelamento (UC-SIS-01, extensão 6a).

**Extensões**

- **2a.** Nenhum Pedido está com o prazo vencido: o job termina sem fazer nada.
- **2b.** Duas instâncias da API rodam o job ao mesmo tempo: o `SKIP LOCKED` faz cada uma pular os Pedidos já travados pela outra, então cada Pedido é cancelado por uma instância só (ADR-0009).
- **2c.** Há mais de 50 Pedidos vencidos: o job cancela um lote e busca o próximo, até não sobrar nenhum.
- **3a.** O Pagamento foi aprovado um instante antes: o webhook (UC-SIS-01) mudou o Pedido para Pago. O job vê que o Pedido não está mais em Aguardando Pagamento e não faz nada com ele.
- **3b.** O webhook de aprovação chega enquanto o job cancela o Pedido: o webhook espera a transação do job terminar, encontra o Pedido Cancelado e pede o Estorno (UC-SIS-01, extensão 6a).
- **3c.** O Cliente cancela o Pedido ao mesmo tempo (UC-COM-06): quem confirmar primeiro cancela, e o outro encontra o Pedido Cancelado e não repete os efeitos (UC-COM-06, extensão 4b).
- **3d.** A transação de um Pedido falha: só aquele Pedido é desfeito, os outros do lote seguem, e ele volta a ser buscado no minuto seguinte.
- **\*a.** A API ficou fora do ar: na volta, o job cancela todos os Pedidos vencidos no intervalo. Um Pagamento aprovado nesse intervalo deixa o Pedido Pago, e um aprovado depois do cancelamento segue a extensão 6a do UC-SIS-01.

> **Decisão pendente:** a ADR-0009 fala em buscar até 50 Pedidos por execução, mas a RN-PAG-03 exige cancelar em até 1 minuto. Com mais de 50 Pedidos vencidos no mesmo minuto, as duas não cabem juntas. A extensão 2c adota o caminho mais simples: o job repete o lote de 50 na mesma execução até não sobrar Pedido vencido.

**Regras:** RN-PAG-03, RN-PAG-08, RN-CAN-06, RN-EST-04, RN-PRC-14, RN-PED-08, RN-PED-09, RN-NOT-01, ADR-0005, ADR-0008, ADR-0009.

```mermaid
flowchart TD
    A(["Relógio: a cada minuto"]) --> B["Busca até 50 Pedidos vencidos com FOR UPDATE SKIP LOCKED"]
    B --> C{"Encontrou algum?"}
    C -- "Não" --> Z(["Fim"])
    C -- "Sim" --> D["Pedidos travados por outra instância ficam de fora"]
    D --> E["Próximo Pedido do lote, numa transação"]
    E --> F{"Ainda em Aguardando Pagamento?"}
    F -- "Não: Pago ou já Cancelado" --> G["Não faz nada com ele"]
    F -- "Sim" --> H["Status Cancelado e Histórico"]
    H --> I["Movimentação de devolução por item, na ordem do produto_id"]
    I --> J["Devolve o uso do Cupom"]
    J --> K["Marca o Pagamento pendente como expirado"]
    K --> L["Grava o evento no outbox"]
    L --> M{"Transação confirmou?"}
    M -- "Não" --> N["Desfaz só este Pedido; volta no minuto seguinte"]
    M -- "Sim" --> O["Pedido Cancelado; UC-SIS-04 avisa o Cliente"]
    G & N & O --> P{"Ainda há Pedidos no lote?"}
    P -- "Sim" --> E
    P -- "Não" --> B
```

---

## UC-SIS-03 Estornar Pagamento

- **Ator principal:** o sistema, a pedido do UC-COM-06 (Cliente), do UC-ADM-08 (Administrador) ou do UC-SIS-01 (Gateway de pagamento). O Relógio dispara as novas tentativas.
- **Objetivo:** devolver ao Cliente o valor pago de um Pedido Cancelado, pelo mesmo meio do Pagamento.
- **Pré-condições:** o Pedido está Cancelado e tem um Pagamento aprovado que ainda não foi estornado.
- **Garantia mínima:** o total estornado nunca passa do valor pago. Pedir o mesmo Estorno mais de uma vez nunca gera dois Estornos (RN-CAN-03, ADR-0007). Uma falha do gateway não perde o Estorno.
- **Garantia de sucesso:** o Estorno está concluído pelo mesmo meio do Pagamento, o Pagamento está estornado, e o Cliente vê a situação do Estorno no Pedido (UC-COM-05, extensão 4a).

**Fluxo principal**

1. O caso de uso que cancelou o Pedido, ou o UC-SIS-01, pede o Estorno do Pagamento aprovado.
2. O sistema confere que a soma dos Estornos daquele Pagamento, mais o novo, não passa do valor pago, e grava o Estorno pendente com o valor total pago (RN-CAN-03).
3. O sistema pede o Estorno ao gateway pelo mesmo meio do Pagamento, usando o identificador do Estorno como chave de idempotência.
4. O gateway faz o Estorno conforme a forma de pagamento (pesquisa 04, "Cancelamento e estorno"):

   | Forma | Mecanismo | Prazo para o Cliente |
   |---|---|---|
   | PIX | Estorno ligado ao Pagamento PIX original. | Segundos a poucos minutos, até 24 horas em intermediadores. |
   | Cartão de crédito | Cancelamento da autorização, se ainda não foi capturada, ou estorno à adquirente, se já foi. Vale para todas as parcelas. | A loja comunica a administradora do cartão na hora (Decreto 7.962, art. 5º, § 3º). O crédito aparece na fatura atual ou numa das duas seguintes. |
   | Boleto | Não existe reversão automática. O valor vai por transferência ou PIX para a conta do Cliente titular. | 3 a 10 dias úteis depois que o Cliente informa os dados bancários. |

5. O gateway confirma o Estorno.
6. Numa transação, o sistema marca o Estorno como concluído e o Pagamento como estornado. O Pagamento estornado nunca volta para pendente (RN-PAG-07).
7. O Cliente vê o Estorno concluído no Pedido, com a forma e o prazo de crédito (UC-COM-05).

**Extensões**

- **1a.** O mesmo Estorno é pedido de novo, por clique duplo no cancelamento, nova tentativa do BFF ou reentrega do webhook: o sistema encontra o Estorno já gravado para aquele Pagamento e o devolve, sem criar outro (RN-CAN-03, ADR-0007).
- **1b.** O Pedido não tem Pagamento aprovado, porque foi cancelado em Aguardando Pagamento: não há Estorno a fazer (UC-COM-06, passo 5).
- **2a.** O valor pedido passaria do valor pago: o sistema recusa e não grava nada (RN-CAN-03).
- **3a.** O gateway falha ou não responde: o Estorno continua pendente, com a tentativa registrada. O Relógio tenta de novo, com a mesma chave de idempotência, até o gateway confirmar. O Administrador vê o Estorno pendente no Pedido (UC-ADM-08).
- **3b.** O gateway responde que já processou aquela chave, porque a resposta anterior se perdeu: o sistema trata como confirmado e segue do passo 6.
- **4a.** O Pagamento foi por boleto: o Estorno fica pendente até a transferência ao titular ser feita. Com um provedor real, ela depende dos dados bancários do Cliente (ver a decisão pendente abaixo).

> **Decisão pendente:** nenhuma ADR define como o Estorno pendente é tentado de novo. Este caso de uso adota o caminho mais simples, coerente com a ADR-0008 e a ADR-0009: o Estorno pendente é gravado na mesma transação do cancelamento, e um job do Relógio, a cada minuto, com `FOR UPDATE SKIP LOCKED`, pede ao gateway os Estornos pendentes, sem limite de tentativas.

> **Decisão pendente:** para o boleto, a pesquisa 04 mostra que não é possível estornar "pelo mesmo meio", como pede a RN-CAN-03, e que a transferência exige os dados bancários do Cliente. Os documentos não dizem como o Cliente informa esses dados. Como o gateway é simulado (ADR-0003), este caso de uso adota o caminho mais simples: o simulador registra a transferência para o titular sem pedir dados bancários, e confirma o Estorno pelo mesmo webhook do UC-SIS-01.

> **Decisão pendente:** a RN-NOT-01 não prevê Notificação quando o Estorno é concluído. Este caso de uso segue a regra como está: o Cliente acompanha o Estorno pela tela do Pedido.

**Regras:** RN-CAN-03, RN-PAG-07, RN-PAG-08, ADR-0003, ADR-0007, ADR-0008.

```mermaid
flowchart TD
    A(["Pedido Cancelado com Pagamento aprovado"]) --> B{"Já existe Estorno deste Pagamento?"}
    B -- "Sim" --> C["Devolve o Estorno existente, sem criar outro"]
    C --> Z(["Fim"])
    B -- "Não" --> D{"Total estornado passaria do valor pago?"}
    D -- "Sim" --> E["Recusa; nada gravado"]
    E --> Z
    D -- "Não" --> F["Grava o Estorno pendente com o valor total pago"]
    F --> G["Pede ao gateway pelo mesmo meio, com a chave do Estorno"]
    G --> H{"Gateway respondeu?"}
    H -- "Não ou erro" --> I["Estorno segue pendente; tentativa registrada"]
    I --> J["Relógio tenta de novo com a mesma chave"]
    J --> G
    H -- "Sim" --> K{"Forma de pagamento"}
    K -- "PIX" --> L["Estorno ligado ao PIX original; minutos"]
    K -- "Cartão" --> M["Cancela autorização ou estorna à adquirente; fatura atual ou seguintes"]
    K -- "Boleto" --> N["Transferência ao titular; 3 a 10 dias úteis"]
    L & M & N --> O["Gateway confirma, inclusive chave já processada"]
    O --> P["Estorno concluído e Pagamento estornado"]
    P --> Q["Cliente vê o Estorno no Pedido"]
    Q --> Z
```

---

## UC-SIS-04 Publicar eventos e Notificações

- **Ator principal:** Relógio.
- **Objetivo:** levar cada evento gravado no outbox até as Notificações e até o navegador de quem precisa saber dele.
- **Pré-condições:** existem eventos não publicados na tabela `outbox_eventos`, gravados na mesma transação que mudou o Pedido (ADR-0008).
- **Garantia mínima:** nenhum evento confirmado se perde, mesmo se a API cair entre o `COMMIT` e a entrega por SSE. Cada evento cria as suas Notificações uma vez só. O navegador pode receber um evento mais de uma vez, mas o ignora quando já o viu.
- **Garantia de sucesso:** o evento está marcado como publicado, as Notificações dos destinatários estão criadas, e os navegadores conectados receberam o evento por SSE.

**Fluxo principal**

1. O Relógio dispara o processo de publicação dentro da API.
2. Numa transação, o processo lê os eventos ainda não publicados, na ordem em que foram gravados, com `FOR UPDATE SKIP LOCKED`.
3. Para cada evento, o processo define os destinatários e cria uma Notificação não lida para cada um:
   - mudança de Status de um Pedido: o Cliente dono do Pedido (RN-NOT-01);
   - Pedido que passou a Pago: além do Cliente, todos os Operadores Logísticos ativos (RN-NOT-02);
   - Pagamento recusado: o Cliente dono do Pedido (RN-NOT-01);
   - Ocorrência aberta ou Produto no Estoque Mínimo: todos os Administradores ativos (RN-NOT-03, RN-EST-06).
4. O processo marca o evento como publicado e confirma a transação.
5. A API envia o evento pelo fluxo SSE às conexões abertas dos destinatários, com o identificador do evento no campo `id`. O Route Handler do Next repassa o fluxo ao navegador (ADR-0006, ADR-0002).
6. O navegador atualiza a tela do Pedido e o contador do sino sem recarregar a página (UC-COM-05, UC-COM-08).

**Extensões**

- **2a.** Não há eventos novos: o processo termina e espera o próximo disparo.
- **2b.** Duas instâncias da API rodam o processo ao mesmo tempo: o `SKIP LOCKED` faz cada evento ser lido por uma instância só, e as Notificações não se repetem.
- **3a.** A criação de uma Notificação falha: a transação é desfeita, o evento continua não publicado e é lido de novo no próximo disparo. Como a Notificação e a marcação de publicado estão na mesma transação, a nova leitura não duplica Notificações.
- **5a.** O destinatário não está com a loja aberta: a Notificação fica guardada, e ele a vê quando abrir o sino (UC-COM-08).
- **5b.** A API cai depois do `COMMIT` e antes da entrega por SSE: a Notificação já existe. Quando o navegador reconectar, ele recebe o evento pela extensão 5c.
- **5c.** A conexão SSE cai: o navegador reconecta sozinho e envia o cabeçalho `Last-Event-ID` com o último evento que recebeu. O Next repassa o cabeçalho à API, que reenvia os eventos daquele Usuário com identificador maior. O navegador ignora os que já viu (ADR-0008).
- **5d.** O destinatário está conectado a outra instância da API: aquela instância entrega o evento às conexões abertas nela.

> **Decisão pendente:** a ADR-0008 não define de quanto em quanto tempo o processo roda nem o tamanho do lote. Este caso de uso adota o caminho mais simples: o Relógio dispara o processo a cada segundo, com lotes de até 50 eventos, como o job da ADR-0009.

> **Decisão pendente:** a ADR-0008 não diz como uma instância entrega um evento publicado por outra (extensão 5d) nem por quanto tempo os eventos publicados ficam guardados para o reenvio da extensão 5c. Este caso de uso adota o caminho mais simples: cada instância lê da tabela `outbox_eventos` os eventos já publicados com identificador maior que o último que entregou e os envia às suas conexões, usando o mesmo mecanismo do `Last-Event-ID`. Os eventos publicados ficam guardados por 24 horas, como as chaves da ADR-0007. Se o `Last-Event-ID` for mais antigo que isso, o navegador recarrega o Pedido e o contador do sino.

> **Decisão pendente:** a ADR-0008 só menciona gravar no outbox as mudanças de Status do Pedido. O passo 3 assume que Pagamento recusado (RN-NOT-01), Ocorrência aberta e Estoque Mínimo (RN-NOT-03) também gravam um evento no outbox, na mesma transação, para que todas as Notificações saiam por este processo.

**Regras:** RN-NOT-01 a RN-NOT-04, RN-EST-06, ADR-0002, ADR-0006, ADR-0008.

```mermaid
flowchart TD
    A(["Relógio dispara a publicação"]) --> B["Transação: lê eventos não publicados com FOR UPDATE SKIP LOCKED"]
    B --> C{"Há eventos?"}
    C -- "Não" --> Z(["Fim"])
    C -- "Sim" --> D["Eventos travados por outra instância ficam de fora"]
    D --> E{"Tipo do evento"}
    E -- "Mudança de Status" --> F["Notificação ao Cliente do Pedido"]
    F --> G{"Passou a Pago?"}
    G -- "Sim" --> H["Notificação a todos os Operadores Logísticos ativos"]
    G -- "Não" --> K
    H --> K
    E -- "Pagamento recusado" --> I["Notificação ao Cliente do Pedido"]
    E -- "Ocorrência ou Estoque Mínimo" --> J["Notificação a todos os Administradores ativos"]
    I & J --> K["Marca o evento como publicado"]
    K --> L{"Transação confirmou?"}
    L -- "Não" --> M["Evento segue não publicado; lido no próximo disparo"]
    M --> Z
    L -- "Sim" --> N["Envia por SSE com o id do evento; Next repassa"]
    N --> O{"Destinatário conectado?"}
    O -- "Não" --> P["Notificação espera no sino: UC-COM-08"]
    O -- "Sim" --> Q["Navegador atualiza o Pedido e o sino"]
    P & Q --> Z
    R(["Conexão SSE cai"]) --> S["Navegador reconecta com Last-Event-ID"]
    S --> T["Next repassa; API reenvia os eventos com id maior"]
    T --> U["Navegador ignora os que já viu"]
    U --> Q
```
