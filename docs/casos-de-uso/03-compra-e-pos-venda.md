# Casos de uso: compra e pós-venda

Do fechamento da compra até a Avaliação. O ator é sempre o Cliente. O modelo está no [índice](README.md), e as sequências entre Next, API e gateway estão em [`../fluxos/`](../fluxos/README.md).

---

## UC-COM-01 Finalizar compra

- **Ator principal:** Cliente.
- **Objetivo:** transformar o Carrinho num Pedido com Estoque reservado.
- **Pré-condições:** o Cliente está logado e o Carrinho tem pelo menos um item ativo.
- **Garantia mínima:** não existe Pedido pela metade. Ou o Pedido é criado com todas as Reservas de Estoque e o uso do Cupom, ou nada é gravado. Repetir a confirmação nunca cria dois Pedidos.
- **Garantia de sucesso:** existe um Pedido em Aguardando Pagamento, com cópia de preços, desconto, Frete e Endereço de Entrega. O Estoque de cada item foi reservado e o Prazo de Pagamento começou a contar.

**Fluxo principal**

1. O Cliente sai do Carrinho para a compra.
2. O sistema pede o Endereço de Entrega, sugerindo o padrão.
3. O Cliente escolhe o Endereço e, se quiser, informa um Cupom.
4. O sistema calcula Frete e prazo para o Endereço.
5. O Cliente escolhe a forma de pagamento: PIX, cartão com o número de parcelas, ou boleto.
6. O sistema abre a tela de revisão (RN-PED-05) com itens, preços, desconto, Frete, prazo, Endereço, forma de pagamento, parcelas e total. Ao abrir a tela, o BFF gera a `Idempotency-Key` da compra.
7. O Cliente confirma.
8. O sistema confere, numa só transação, o e-mail verificado, os limites (RN-PED-03, RN-PED-04), o Cupom e se os valores ainda são os da revisão. Então reserva o Estoque de todos os itens, consome o uso do Cupom, grava o Pedido com a cópia dos valores e o Histórico, e define o Prazo de Pagamento.
9. O sistema esvazia o Carrinho e segue para o pagamento da forma escolhida: UC-COM-02, UC-COM-03 ou UC-COM-04.

**Extensões**

- **1a.** O e-mail não foi verificado: o sistema mostra o aviso e oferece reenviar o e-mail (UC-CON-02). O Cliente não passa do passo 1.
- **2a.** O Cliente não tem Endereço: o sistema abre o cadastro de Endereço (UC-CON-06) e volta.
- **3a.** O Cupom é inválido: o sistema mostra o motivo exato (UC-CAR-01, extensão 7a) e segue sem desconto.
- **5a.** O total não permite parcelar: o sistema oferece só as parcelas permitidas pela parcela mínima (RN-PAG-02), ou só à vista.
- **8a.** Já existem 3 Pedidos em Aguardando Pagamento: o sistema recusa e mostra os Pedidos pendentes, com as opções de pagar ou cancelar.
- **8b.** Preço, Promoção, Cupom, Frete ou Estoque mudaram desde a revisão: o sistema não cria o Pedido, devolve os novos valores, marca o que mudou e volta ao passo 6 (RN-PED-06).
- **8c.** Algum item não tem mais Estoque suficiente: igual a 8b, com o item marcado como esgotado ou com a quantidade disponível.
- **8d.** A confirmação chega de novo com a mesma chave, por clique duplo ou nova tentativa do BFF depois de um timeout: o sistema devolve o mesmo Pedido, sem criar outro.
- **8e.** A confirmação chega com a mesma chave enquanto a primeira ainda está sendo processada: o sistema responde que a compra está em andamento, e o BFF tenta de novo em seguida.

**Regras:** RN-PED-01 a RN-PED-07, RN-PRC-03 a RN-PRC-13, RN-FRT-03, RN-FRT-04, RN-EST-03, RN-PAG-01, RN-PAG-02, RN-PAG-10, ADR-0005, ADR-0007.

```mermaid
flowchart TD
    A(["Início"]) --> B{"E-mail verificado?"}
    B -- "Não" --> C["Aviso e opção de reenviar: UC-CON-02"]
    C --> Z(["Fim"])
    B -- "Sim" --> D{"Tem Endereço de Entrega?"}
    D -- "Não" --> E["Cadastra Endereço: UC-CON-06"]
    E --> F
    D -- "Sim" --> F["Cliente escolhe o Endereço e informa Cupom opcional"]
    F --> G{"Cupom válido?"}
    G -- "Não" --> H["Mostra o motivo e segue sem desconto"]
    H --> I
    G -- "Sim" --> I["Calcula Frete e prazo"]
    I --> J["Cliente escolhe PIX, cartão com parcelas ou boleto"]
    J --> K["Tela de revisão; BFF gera Idempotency-Key"]
    K --> L["Cliente confirma"]
    L --> M{"Chave já usada?"}
    M -- "Sim, concluída" --> N["Devolve o mesmo Pedido"]
    N --> S
    M -- "Sim, em andamento" --> O["Responde 'em andamento'; BFF tenta de novo"]
    O --> L
    M -- "Não" --> P{"3 Pedidos aguardando pagamento?"}
    P -- "Sim" --> Q["Recusa e lista os Pedidos pendentes"]
    Q --> Z
    P -- "Não" --> R{"Valores e Estoque iguais aos da revisão?"}
    R -- "Não" --> R2["Não cria o Pedido; mostra o que mudou"]
    R2 --> K
    R -- "Sim" --> T["Transação: reserva Estoque, consome Cupom, grava Pedido e Histórico, define prazo"]
    T --> S["Esvazia o Carrinho"]
    S --> U{"Forma de pagamento"}
    U -- "PIX" --> V(["UC-COM-02"])
    U -- "Cartão" --> W(["UC-COM-03"])
    U -- "Boleto" --> X(["UC-COM-04"])
```

---

## UC-COM-02 Pagar com PIX

- **Ator principal:** Cliente.
- **Objetivo:** pagar o Pedido por PIX.
- **Pré-condições:** o Pedido está em Aguardando Pagamento, dentro do Prazo de Pagamento, e não há outro Pagamento pendente.
- **Garantia mínima:** nunca existem dois PIX em aberto para o mesmo Pedido.
- **Garantia de sucesso:** o Pagamento foi aprovado e o Pedido está Pago, ou o prazo venceu e o Pedido foi cancelado pelo UC-SIS-02.

**Fluxo principal**

1. O sistema cria o Pagamento PIX no gateway, com a expiração igual ao fim do Prazo de Pagamento.
2. O sistema mostra o QR Code, o código "copia e cola" com botão de copiar, o valor e um contador regressivo até a expiração.
3. O Cliente paga no app do banco.
4. O gateway confirma o pagamento (UC-SIS-01).
5. A tela, que acompanha o Pedido em tempo real, mostra "Pagamento aprovado" sem o Cliente recarregar, e leva ao comprovante do Pedido (RN-PED-10).

**Extensões**

- **2a.** O Cliente sai da tela: ele pode voltar pelo Pedido em "Meus Pedidos", que mostra o mesmo QR Code enquanto o prazo não vencer.
- **4a.** O prazo vence sem pagamento: a tela mostra "Prazo esgotado". O Pedido é cancelado pelo UC-SIS-02, e o sistema oferece montar o Carrinho de novo com os mesmos itens.
- **4b.** A confirmação chega depois do cancelamento: o Pedido continua Cancelado e o valor é estornado (RN-PAG-08, UC-SIS-03).
- **5a.** A conexão em tempo real cai: o navegador reconecta sozinho e recebe os eventos que perdeu.

**Regras:** RN-PAG-03, RN-PAG-05, RN-PAG-06, RN-PAG-08, RN-PED-10, ADR-0006, ADR-0008.

```mermaid
flowchart TD
    A(["Pedido em Aguardando Pagamento"]) --> B{"Já existe PIX pendente?"}
    B -- "Sim" --> C["Reutiliza o PIX existente"]
    B -- "Não" --> D["Cria PIX no gateway com expiração no fim do prazo"]
    C & D --> E["Mostra QR Code, copia e cola, valor e contador"]
    E --> F{"O que acontece primeiro?"}
    F -- "Cliente paga" --> G["Gateway confirma: UC-SIS-01"]
    G --> H["Pedido Pago; tela atualiza em tempo real"]
    H --> I(["Comprovante do Pedido"])
    F -- "Prazo vence" --> J["UC-SIS-02 cancela o Pedido"]
    J --> K["Tela mostra 'Prazo esgotado' e oferece refazer o Carrinho"]
    K --> L{"Confirmação chega depois?"}
    L -- "Sim" --> M["Pedido segue Cancelado; Estorno: UC-SIS-03"]
    L -- "Não" --> N(["Fim"])
    M --> N
    F -- "Cliente sai da tela" --> O["Volta por 'Meus Pedidos' e vê o mesmo QR Code"]
    O --> E
```

---

## UC-COM-03 Pagar com cartão

- **Ator principal:** Cliente.
- **Objetivo:** pagar o Pedido com cartão de crédito, à vista ou parcelado.
- **Pré-condições:** o Pedido está em Aguardando Pagamento, dentro do Prazo de Pagamento.
- **Garantia mínima:** o número completo do cartão e o CVV nunca são gravados. Repetir o envio nunca cobra duas vezes.
- **Garantia de sucesso:** o Pagamento foi aprovado e o Pedido está Pago.

**Fluxo principal**

1. O sistema mostra o formulário do cartão: número, nome, validade e CVV, além do número de parcelas escolhido.
2. O Cliente preenche. O formulário formata o número, confere os dígitos pelo algoritmo de Luhn, a validade e o tamanho do CVV antes do envio.
3. O Cliente envia. O BFF manda a tentativa com uma nova `Idempotency-Key`.
4. O gateway simulado decide pelo número de cartão de teste e responde na hora.
5. O sistema registra o Pagamento aprovado, guardando só a bandeira e os 4 últimos dígitos, e o Pedido passa a Pago.
6. O sistema mostra o comprovante do Pedido.

**Extensões**

- **2a.** Algum dado está inválido: o formulário marca o campo antes do envio.
- **4a.** O cartão é recusado: o sistema mostra o motivo de forma clara (saldo insuficiente, cartão vencido, recusado pelo emissor), mantém Endereço, Cupom e parcelas, e permite tentar outro cartão ou trocar para PIX (UC-COM-02) enquanto houver prazo. Cada tentativa é um novo Pagamento (RN-PAG-04). O Cliente recebe uma Notificação de Pagamento recusado.
- **4b.** O gateway não responde: o BFF repete com a mesma chave. Se continuar sem resposta, o sistema mostra "não foi possível confirmar, tente de novo", e o Cliente tenta com a mesma tentativa, sem risco de cobrança dupla.
- **4c.** O Prazo de Pagamento vence durante as tentativas: o Pedido é cancelado pelo UC-SIS-02.

**Regras:** RN-PAG-02 a RN-PAG-05, RN-PAG-07, RN-PAG-09, RN-NOT-01, ADR-0003, ADR-0007.

```mermaid
flowchart TD
    A(["Pedido em Aguardando Pagamento"]) --> B["Formulário do cartão e parcelas"]
    B --> C{"Luhn, validade e CVV corretos?"}
    C -- "Não" --> D["Marca o campo com erro"]
    D --> B
    C -- "Sim" --> E["BFF envia a tentativa com nova Idempotency-Key"]
    E --> F{"Gateway respondeu?"}
    F -- "Não" --> G["BFF repete com a mesma chave"]
    G --> H{"Respondeu agora?"}
    H -- "Não" --> I["'Não foi possível confirmar, tente de novo'"]
    I --> E
    H -- "Sim" --> J
    F -- "Sim" --> J{"Resultado"}
    J -- "Aprovado" --> K["Grava só bandeira e 4 últimos dígitos"]
    K --> L["Pedido Pago"]
    L --> M(["Comprovante"])
    J -- "Recusado" --> N["Mostra motivo, mantém dados, envia Notificação"]
    N --> O{"Ainda há prazo?"}
    O -- "Sim" --> P{"Outro cartão ou PIX?"}
    P -- "Outro cartão" --> B
    P -- "PIX" --> Q(["UC-COM-02"])
    O -- "Não" --> R(["UC-SIS-02 cancela o Pedido"])
```

---

## UC-COM-04 Pagar com boleto

- **Ator principal:** Cliente.
- **Objetivo:** pagar o Pedido por boleto.
- **Pré-condições:** o Pedido foi criado com boleto e está em Aguardando Pagamento.
- **Garantia mínima:** existe no máximo um boleto em aberto por Pedido.
- **Garantia de sucesso:** o boleto foi compensado e o Pedido está Pago, ou o vencimento passou e o Pedido foi cancelado.

**Fluxo principal**

1. O sistema gera o boleto no gateway, com vencimento no fim do Prazo de Pagamento (3 dias corridos), usando o nome, o CPF e o Endereço do Cliente.
2. O sistema mostra a linha digitável com botão de copiar, o código de barras, o valor, o vencimento e a opção de baixar o PDF.
3. O Cliente paga o boleto.
4. O gateway confirma a compensação (UC-SIS-01), e o Pedido passa a Pago.
5. O Cliente vê a mudança em "Meus Pedidos" e recebe uma Notificação.

**Extensões**

- **2a.** O Cliente sai da tela: o boleto continua disponível no Pedido até o vencimento.
- **4a.** O vencimento passa sem compensação: o Pedido é cancelado pelo UC-SIS-02.
- **4b.** A compensação chega depois do cancelamento: o Pedido continua Cancelado e o valor é devolvido (RN-PAG-08, UC-SIS-03).
- **\*a.** O Cliente quer trocar para PIX ou cartão: não é possível, porque isso estenderia a reserva de Estoque (RN-PAG-04). Ele pode cancelar o Pedido (UC-COM-06) e comprar de novo.

**Regras:** RN-PAG-03, RN-PAG-04, RN-PAG-05, RN-PAG-08, RN-NOT-01.

```mermaid
flowchart TD
    A(["Pedido criado com boleto"]) --> B["Gera boleto com vencimento em 3 dias corridos"]
    B --> C["Mostra linha digitável, código de barras, vencimento e PDF"]
    C --> D{"O que acontece primeiro?"}
    D -- "Cliente paga" --> E["Gateway confirma a compensação: UC-SIS-01"]
    E --> F["Pedido Pago e Notificação ao Cliente"]
    F --> Z(["Fim"])
    D -- "Vencimento passa" --> G["UC-SIS-02 cancela o Pedido"]
    G --> H{"Compensação chega depois?"}
    H -- "Sim" --> I["Pedido segue Cancelado; devolução: UC-SIS-03"]
    H -- "Não" --> Z
    I --> Z
    D -- "Cliente quer outra forma" --> J["Não permitido; oferece cancelar: UC-COM-06"]
    J --> Z
```

---

## UC-COM-05 Acompanhar Pedido

- **Ator principal:** Cliente.
- **Objetivo:** saber em que pé está cada Pedido.
- **Pré-condições:** o Cliente está logado.
- **Garantia mínima:** o Cliente só vê os próprios Pedidos.
- **Garantia de sucesso:** o Cliente vê a lista de Pedidos e, em cada um, o Status atual, o Histórico, o rastreio e as ações permitidas naquele Status.

**Fluxo principal**

1. O Cliente abre "Meus Pedidos".
2. O sistema lista os Pedidos do mais novo para o mais antigo, com número, data, total e Status.
3. O Cliente abre um Pedido.
4. O sistema mostra itens, valores, Endereço de Entrega, forma de pagamento, a linha do tempo do Histórico do Pedido e, se o Pedido foi Enviado, a Transportadora e o Código de Rastreio.
5. Enquanto a página está aberta, as mudanças de Status aparecem em tempo real.
6. O sistema mostra só as ações permitidas no Status: pagar (com o PIX ou boleto em aberto, ou nova tentativa de cartão), cancelar, ver o comprovante, avaliar os Produtos.

**Extensões**

- **3a.** O Pedido não existe ou é de outro Cliente: o sistema responde "Pedido não encontrado", sem revelar se ele existe.
- **4a.** O Pedido está Cancelado: o sistema mostra o motivo e, se houve Estorno, a situação dele.
- **4b.** O Pedido está Enviado ou Entregue: o sistema mostra a política de arrependimento de 7 dias (RN-CAN-05).

**Regras:** RN-CON-08, RN-PED-09, RN-PED-10, RN-CAN-05, ADR-0006.

```mermaid
flowchart TD
    A(["Início"]) --> B["Cliente abre 'Meus Pedidos'"]
    B --> C["Lista do mais novo ao mais antigo"]
    C --> D["Cliente abre um Pedido"]
    D --> E{"Pedido é do Cliente?"}
    E -- "Não" --> F["'Pedido não encontrado'"]
    F --> Z(["Fim"])
    E -- "Sim" --> G["Itens, valores, Endereço, pagamento e linha do tempo"]
    G --> H{"Status atual"}
    H -- "Aguardando Pagamento" --> I["Ações: pagar, cancelar"]
    H -- "Pago ou Em Separação" --> J["Ações: cancelar, comprovante"]
    H -- "Enviado" --> K["Transportadora, rastreio e política de 7 dias"]
    H -- "Entregue" --> L["Ações: avaliar Produtos; política de 7 dias"]
    H -- "Cancelado" --> M["Motivo e situação do Estorno"]
    I & J & K & L & M --> N["Mudanças de Status chegam em tempo real"]
    N --> H
```

---

## UC-COM-06 Cancelar Pedido

- **Ator principal:** Cliente.
- **Objetivo:** desistir de um Pedido antes do envio.
- **Pré-condições:** o Pedido é do Cliente e está em Aguardando Pagamento, Pago ou Em Separação.
- **Garantia mínima:** um Pedido Enviado nunca é cancelado. Cancelar duas vezes não gera dois Estornos.
- **Garantia de sucesso:** o Pedido está Cancelado, o Estoque e o uso do Cupom foram devolvidos e, se o Pedido estava pago, o Estorno foi pedido.

**Fluxo principal**

1. Em "Meus Pedidos", o Cliente escolhe "Cancelar Pedido".
2. O sistema mostra a confirmação, com os itens e a consequência: "nada será cobrado" se o Pedido não foi pago, ou "o valor será devolvido pelo mesmo meio" se foi.
3. O Cliente confirma.
4. O sistema confere que o Status ainda permite cancelar e, numa transação, muda o Status para Cancelado, grava o Histórico, devolve o Estoque e o uso do Cupom, e cancela o Pagamento pendente, se houver.
5. Se o Pedido estava Pago ou Em Separação, o sistema pede o Estorno (UC-SIS-03).
6. O sistema mostra o Pedido Cancelado e envia uma Notificação ao Cliente.

**Extensões**

- **1a.** O Pedido está Enviado ou Entregue: o botão não aparece. No lugar dele, o sistema mostra a política de arrependimento de 7 dias e informa que a devolução física está fora do escopo da loja.
- **4a.** Enquanto o Cliente confirmava, o Operador marcou o Pedido como Enviado: o sistema recusa, explica e mostra o Status atual.
- **4b.** O Pedido já estava Cancelado (por clique duplo ou pela expiração): o sistema mostra o Pedido Cancelado, sem repetir os efeitos.

**Regras:** RN-CAN-01, RN-CAN-03, RN-CAN-05, RN-CAN-06, RN-EST-04, RN-PRC-14, RN-NOT-01.

```mermaid
flowchart TD
    A(["Início"]) --> B{"Status permite cancelar?"}
    B -- "Não: Enviado ou Entregue" --> C["Mostra política de 7 dias"]
    C --> Z(["Fim"])
    B -- "Sim" --> D["Confirmação com itens e consequência"]
    D --> E["Cliente confirma"]
    E --> F{"Status ainda permite? Conferido na transação"}
    F -- "Já Cancelado" --> G["Mostra o Pedido Cancelado, sem repetir efeitos"]
    G --> Z
    F -- "Virou Enviado" --> H["Recusa e mostra o Status atual"]
    H --> Z
    F -- "Sim" --> I["Status Cancelado e Histórico"]
    I --> J["Devolve Estoque e uso do Cupom"]
    J --> K["Cancela Pagamento pendente, se houver"]
    K --> L{"Estava pago?"}
    L -- "Sim" --> M["Pede o Estorno: UC-SIS-03"]
    L -- "Não" --> N
    M --> N["Notificação ao Cliente"]
    N --> Z
```

---

## UC-COM-07 Avaliar Produto

- **Ator principal:** Cliente.
- **Objetivo:** dar nota e opinião sobre um Produto que recebeu.
- **Pré-condições:** o Cliente tem um Pedido Entregue com o Produto.
- **Garantia mínima:** um Cliente nunca tem duas Avaliações do mesmo Produto.
- **Garantia de sucesso:** a Avaliação está publicada e entra na nota média do Produto.

**Fluxo principal**

1. Num Pedido Entregue, ou na página do Produto, o Cliente escolhe "Avaliar".
2. O sistema mostra o formulário com nota de 1 a 5 e comentário opcional.
3. O Cliente preenche e envia.
4. O sistema confere que existe Pedido Entregue com o Produto e que o Cliente ainda não o avaliou, publica a Avaliação e recalcula a nota média.

**Extensões**

- **1a.** O Cliente já avaliou o Produto: o sistema abre a Avaliação existente para edição. Ao salvar, ela é atualizada e a nota média é recalculada.
- **4a.** Não há Pedido Entregue com o Produto: o sistema recusa e explica que só quem recebeu o Produto pode avaliá-lo.
- **4b.** O comentário passa de 2.000 caracteres: o sistema marca o campo.
- **\*a.** O Administrador oculta a Avaliação (UC-ADM-10): ela some da página do Produto e da nota média. O Cliente continua vendo a própria Avaliação, marcada como oculta, com o motivo.

**Regras:** RN-AVA-01 a RN-AVA-04.

```mermaid
flowchart TD
    A(["Início"]) --> B["Cliente escolhe 'Avaliar'"]
    B --> C{"Tem Pedido Entregue com o Produto?"}
    C -- "Não" --> D["Recusa: só quem recebeu pode avaliar"]
    D --> Z(["Fim"])
    C -- "Sim" --> E{"Já avaliou este Produto?"}
    E -- "Sim" --> F["Abre a Avaliação existente para edição"]
    E -- "Não" --> G["Formulário vazio"]
    F & G --> H["Cliente informa nota de 1 a 5 e comentário opcional"]
    H --> I{"Nota válida e comentário até 2.000 caracteres?"}
    I -- "Não" --> J["Marca o campo"]
    J --> H
    I -- "Sim" --> K["Publica ou atualiza a Avaliação"]
    K --> L["Recalcula a nota média do Produto"]
    L --> Z
```

---

## UC-COM-08 Ver Notificações

- **Ator principal:** qualquer Usuário logado.
- **Objetivo:** ver os avisos do sistema sobre o que importa para o seu papel.
- **Pré-condições:** o ator está logado.
- **Garantia mínima:** cada Usuário só vê as próprias Notificações.
- **Garantia de sucesso:** o ator viu as Notificações e as marcou como lidas.

**Fluxo principal**

1. Em qualquer página, o sino do cabeçalho mostra o número de Notificações não lidas e se atualiza em tempo real.
2. O ator abre o sino.
3. O sistema lista as Notificações da mais nova para a mais antiga, com as não lidas destacadas.
4. O ator abre uma Notificação.
5. O sistema a marca como lida e leva à tela relacionada: o Pedido, para Cliente e Operador, ou o Produto e a Ocorrência, para o Administrador.

**Extensões**

- **4a.** O ator escolhe "marcar todas como lidas": o sistema zera o contador.
- **5a.** O item relacionado não existe mais ou o ator perdeu acesso a ele: o sistema mostra a Notificação, mas não abre o link.

**Regras:** RN-NOT-01 a RN-NOT-04, ADR-0006, ADR-0008.

```mermaid
flowchart TD
    A(["Início"]) --> B["Sino mostra o contador de não lidas em tempo real"]
    B --> C["Ator abre o sino"]
    C --> D["Lista da mais nova à mais antiga"]
    D --> E{"Ação"}
    E -- "Marcar todas como lidas" --> F["Zera o contador"]
    F --> Z(["Fim"])
    E -- "Abrir uma" --> G["Marca como lida"]
    G --> H{"Item relacionado acessível?"}
    H -- "Sim" --> I["Abre o Pedido, Produto ou Ocorrência"]
    H -- "Não" --> J["Mostra só o texto"]
    I & J --> Z
```
