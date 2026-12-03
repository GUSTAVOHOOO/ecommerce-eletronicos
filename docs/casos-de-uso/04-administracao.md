# Casos de uso: administração

Casos de uso do painel. O ator é sempre o Administrador, e toda alteração fica na trilha de auditoria com o autor, a data, o valor anterior e o novo. O modelo está no [índice](README.md).

---

## UC-ADM-01 Gerenciar Categorias

- **Ator principal:** Administrador.
- **Objetivo:** organizar o catálogo em Categorias e Subcategorias.
- **Pré-condições:** o Administrador está logado.
- **Garantia mínima:** nenhum Produto fica sem Subcategoria.
- **Garantia de sucesso:** a árvore de Categorias tem no máximo dois níveis e está na ordem definida.

**Fluxo principal**

1. O Administrador abre "Categorias" e vê a árvore com o número de Produtos de cada uma.
2. O Administrador cria uma Categoria ou uma Subcategoria dentro de uma Categoria, informando o nome.
3. O sistema valida que o nome não se repete entre Categorias irmãs, sem diferenciar maiúsculas de minúsculas (RN-CAT-03, D-65), e grava.
4. O Administrador renomeia ou reordena Categorias e Subcategorias, e o sistema grava a nova ordem, que vale no menu da loja.

**Extensões**

- **2a.** O Administrador tenta criar uma Subcategoria dentro de outra Subcategoria: o sistema não oferece essa opção.
- **3a.** O nome já existe entre Categorias irmãs (sem diferenciar maiúsculas de minúsculas): o sistema recusa.
- **4a.** O Administrador exclui uma Categoria ou Subcategoria: o sistema só permite se ela estiver vazia. Caso contrário, mostra quantas Subcategorias e Produtos ela tem, incluindo os Desativados.

**Regras:** RN-CAT-01 a RN-CAT-03.

```mermaid
flowchart TD
    A(["Início"]) --> B["Árvore de Categorias com contagem de Produtos"]
    B --> C{"Ação"}
    C -- "Criar" --> D{"Nível"}
    D -- "Categoria" --> E["Informa o nome"]
    D -- "Subcategoria" --> F["Escolhe a Categoria e informa o nome"]
    E & F --> G{"Nome repetido entre Categorias irmãs?"}
    G -- "Sim" --> H["Recusa"]
    G -- "Não" --> I["Grava"]
    C -- "Renomear ou reordenar" --> J["Grava; vale no menu da loja"]
    C -- "Excluir" --> K{"Está vazia, contando Desativados?"}
    K -- "Não" --> L["Mostra quantas Subcategorias e Produtos tem"]
    K -- "Sim" --> M["Exclui"]
    H & I & J & L & M --> Z(["Fim"])
```

---

## UC-ADM-02 Gerenciar Produtos

- **Ator principal:** Administrador.
- **Objetivo:** cadastrar, alterar, ativar e desativar Produtos.
- **Pré-condições:** o Administrador está logado e existe pelo menos uma Subcategoria.
- **Garantia mínima:** mudar um Produto nunca altera Pedidos existentes. Um Produto nunca é excluído.
- **Garantia de sucesso:** o Produto está gravado com todos os campos obrigatórios e, se ativo, aparece na loja.

**Fluxo principal**

1. O Administrador abre "Produtos" e vê a lista com busca, filtro por Subcategoria e por situação (ativo ou desativado), Estoque e preço.
2. O Administrador cria um Produto, informando nome, marca, descrição, preço, Subcategoria, peso, Estoque Mínimo, garantia contratual (opcional) e as Especificações como pares nome e valor.
3. O sistema valida e grava o Produto como desativado, com Estoque zero.
4. O Administrador envia as imagens e define a ordem e a imagem principal.
5. O sistema confere tipo, tamanho e conteúdo real de cada arquivo, converte para WebP e grava.
6. O Administrador ativa o Produto.
7. O sistema confere que há pelo menos uma imagem e ativa. O Produto passa a aparecer na loja. O Estoque entra pelo UC-ADM-03.

**Extensões**

- **2a.** O Administrador edita um Produto existente: o fluxo segue do passo 2 com os dados atuais. Uma mudança de preço vale a partir dela e não altera Pedidos já feitos.
- **3a.** Falta campo obrigatório, ou preço ou peso é menor ou igual a zero: o sistema marca o erro.
- **5a.** O arquivo não é JPEG, PNG ou WebP, passa de 5 MB ou o conteúdo não corresponde ao tipo declarado: o sistema recusa aquele arquivo e aceita os demais.
- **5b.** O Produto já tem 8 imagens: o sistema recusa novas até que alguma seja removida.
- **7a.** O Produto não tem imagem: o sistema não ativa e explica.
- **\*a.** O Administrador desativa o Produto: ele some da loja, do Carrinho e da comparação, e fica marcado como "indisponível" nas Listas de Desejos. Os Pedidos antigos continuam mostrando o Produto.

**Regras:** RN-CAT-02, RN-CAT-04 a RN-CAT-09, RN-PED-02, RN-CAR-07.

```mermaid
flowchart TD
    A(["Início"]) --> B["Lista de Produtos com busca e filtros"]
    B --> C{"Ação"}
    C -- "Criar ou editar" --> D["Nome, marca, descrição, preço, Subcategoria, peso, Estoque Mínimo, garantia e Especificações"]
    D --> E{"Campos válidos?"}
    E -- "Não" --> F["Marca os erros"]
    F --> D
    E -- "Sim" --> G["Grava; Produto novo começa desativado e com Estoque zero"]
    G --> H["Envia imagens"]
    H --> I{"Tipo, tamanho, conteúdo e limite de 8 ok?"}
    I -- "Não" --> J["Recusa o arquivo"]
    J --> H
    I -- "Sim" --> K["Converte para WebP e grava"]
    K --> L{"Ativar?"}
    L -- "Sim" --> M{"Tem pelo menos 1 imagem?"}
    M -- "Não" --> N["Não ativa e explica"]
    M -- "Sim" --> O["Ativa; Produto aparece na loja"]
    L -- "Não" --> Z(["Fim"])
    C -- "Desativar" --> P["Some da loja, Carrinho e comparação; 'indisponível' nas Listas de Desejos"]
    N & O & P --> Z
```

---

## UC-ADM-03 Movimentar Estoque

- **Ator principal:** Administrador.
- **Objetivo:** registrar entradas de Produtos e corrigir o Estoque.
- **Pré-condições:** o Administrador está logado e o Produto existe.
- **Garantia mínima:** o Estoque nunca fica negativo, e nenhuma Movimentação é alterada ou apagada.
- **Garantia de sucesso:** há uma nova Movimentação com autor e motivo, e o Estoque foi atualizado na mesma transação.

**Fluxo principal**

1. O Administrador abre o Estoque de um Produto e vê o Estoque atual, o Estoque Mínimo e o histórico de Movimentações.
2. O Administrador registra uma entrada, informando a quantidade e o motivo (por exemplo, "nota de compra 123").
3. O sistema grava a Movimentação e soma a quantidade ao Estoque, na mesma transação.
4. O sistema mostra o Estoque atualizado.

**Extensões**

- **2a.** O Administrador registra um ajuste (contagem, avaria, correção), positivo ou negativo, com motivo obrigatório.
- **3a.** O ajuste negativo deixaria o Estoque abaixo de zero: o sistema recusa e mostra o Estoque atual.
- **3b.** Enquanto o Administrador preenchia, um Pedido reservou unidades: o sistema aplica o ajuste sobre o valor atual, sem perder a Reserva, ou recusa como em 3a.
- **4a.** O Estoque ficou menor ou igual ao Estoque Mínimo: os Administradores recebem uma Notificação (RN-EST-06).
- **\*a.** O Administrador quer desfazer uma Movimentação errada: o sistema não permite alterá-la. Ele registra um ajuste contrário, com o motivo.

**Regras:** RN-EST-01, RN-EST-02, RN-EST-05, RN-EST-06, ADR-0005.

```mermaid
flowchart TD
    A(["Início"]) --> B["Estoque atual, Estoque Mínimo e histórico de Movimentações"]
    B --> C{"Tipo"}
    C -- "Entrada" --> D["Quantidade positiva e motivo"]
    C -- "Ajuste" --> E["Quantidade positiva ou negativa e motivo obrigatório"]
    D & E --> F{"Motivo informado e quantidade diferente de zero?"}
    F -- "Não" --> G["Marca o erro"]
    G --> C
    F -- "Sim" --> H{"Estoque atual mais a quantidade é maior ou igual a zero?"}
    H -- "Não" --> I["Recusa e mostra o Estoque atual"]
    I --> Z(["Fim"])
    H -- "Sim" --> J["Transação: grava Movimentação e atualiza o Estoque"]
    J --> K{"Estoque cruzou o Estoque Mínimo para baixo?"}
    K -- "Sim" --> L["Notificação aos Administradores"]
    K -- "Não" --> M
    L --> M["Mostra o Estoque atualizado"]
    M --> Z
```

---

## UC-ADM-04 Gerenciar Promoções

- **Ator principal:** Administrador.
- **Objetivo:** dar um preço promocional a um Produto por um período.
- **Pré-condições:** o Administrador está logado e o Produto existe.
- **Garantia mínima:** um Produto nunca tem duas Promoções vigentes ao mesmo tempo.
- **Garantia de sucesso:** a Promoção está gravada e passa a valer automaticamente no início do período.

**Fluxo principal**

1. O Administrador abre as Promoções de um Produto e vê as passadas, a vigente e as futuras.
2. O Administrador cria uma Promoção, informando o preço promocional, o início e o fim.
3. O sistema confere que o preço é maior que zero e menor que o preço do Produto, que o fim vem depois do início e que o período não se sobrepõe a outra Promoção do Produto.
4. O sistema grava. A loja passa a mostrar o preço promocional, com o preço anterior riscado, durante o período.

**Extensões**

- **2a.** O Administrador encerra antes do tempo uma Promoção vigente: o sistema muda o fim para agora. A mudança não afeta Pedidos já feitos.
- **2b.** O Administrador exclui uma Promoção que ainda não começou: o sistema a remove.
- **3a.** O período se sobrepõe a outra Promoção: o sistema recusa e mostra a Promoção em conflito.
- **3b.** O preço promocional é maior ou igual ao preço do Produto: o sistema recusa.

**Regras:** RN-PRC-01 a RN-PRC-03, RN-PED-02.

```mermaid
flowchart TD
    A(["Início"]) --> B["Promoções passadas, vigente e futuras do Produto"]
    B --> C{"Ação"}
    C -- "Criar" --> D["Preço promocional, início e fim"]
    D --> E{"Preço entre zero e o preço do Produto?"}
    E -- "Não" --> F["Recusa"]
    E -- "Sim" --> G{"Fim depois do início e sem sobreposição?"}
    G -- "Não" --> H["Recusa e mostra a Promoção em conflito"]
    G -- "Sim" --> I["Grava; vale automaticamente no período"]
    C -- "Encerrar vigente" --> J["Fim passa a ser agora"]
    C -- "Excluir futura" --> K["Remove"]
    F & H & I & J & K --> Z(["Fim"])
```

---

## UC-ADM-05 Gerenciar Cupons

- **Ator principal:** Administrador.
- **Objetivo:** criar e controlar Cupons de desconto.
- **Pré-condições:** o Administrador está logado.
- **Garantia mínima:** o código de um Cupom nunca se repete, e o número de usos nunca passa do limite.
- **Garantia de sucesso:** o Cupom está gravado com todas as regras e pode ser usado pelos Clientes no período de validade.

**Fluxo principal**

1. O Administrador abre "Cupons" e vê a lista com código, tipo, validade, usos e situação.
2. O Administrador cria um Cupom, informando: código, tipo (valor fixo ou percentual), valor, teto de desconto (só percentual, opcional), validade, limite total de usos (opcional), valor mínimo do Pedido (opcional), "um uso por Cliente" e "acumula com Promoção".
3. O sistema valida e grava.
4. O Administrador acompanha os usos de cada Cupom: quantos foram usados, quantos devolvidos por cancelamento e em quais Pedidos.

**Extensões**

- **3a.** O código já existe, sem diferenciar maiúsculas de minúsculas: o sistema recusa.
- **3b.** O percentual está fora de 1% a 100%, o valor fixo é menor ou igual a zero, ou o fim da validade vem antes do início: o sistema marca o erro.
- **\*a.** O Administrador desativa um Cupom: ele deixa de ser aceito em novos Pedidos e continua valendo nos Pedidos já feitos.
- **\*b.** O Administrador altera um Cupom que já foi usado: o sistema só permite alterar a validade, o limite de usos e a situação. Tipo e valor ficam travados, para que os Pedidos já feitos continuem coerentes.

**Regras:** RN-PRC-04 a RN-PRC-09, RN-PRC-14, RN-PRC-15.

```mermaid
flowchart TD
    A(["Início"]) --> B["Lista de Cupons com usos e situação"]
    B --> C{"Ação"}
    C -- "Criar" --> D["Código, tipo, valor, teto, validade, limites e opções"]
    D --> E{"Código único?"}
    E -- "Não" --> F["Recusa"]
    E -- "Sim" --> G{"Valores e datas válidos?"}
    G -- "Não" --> H["Marca o erro"]
    H --> D
    G -- "Sim" --> I["Grava"]
    C -- "Alterar" --> J{"Cupom já foi usado?"}
    J -- "Sim" --> K["Só validade, limite de usos e situação"]
    J -- "Não" --> D
    C -- "Desativar" --> L["Para de aceitar em novos Pedidos"]
    C -- "Ver usos" --> M["Usos, devoluções e Pedidos"]
    F & I & K & L & M --> Z(["Fim"])
```

---

## UC-ADM-06 Configurar Frete e limites

- **Ator principal:** Administrador.
- **Objetivo:** ajustar as tabelas de Frete e os valores configuráveis da loja.
- **Pré-condições:** o Administrador está logado.
- **Garantia mínima:** nenhuma Região de Frete fica com buraco ou sobreposição nas faixas de peso. Mudanças não afetam Pedidos já feitos.
- **Garantia de sucesso:** as novas tabelas e os novos valores valem para os próximos cálculos.

**Fluxo principal**

1. O Administrador abre "Frete" e vê as 10 Regiões de Frete, cada uma com o prazo em dias úteis e a tabela de faixas de peso e valores.
2. O Administrador edita o prazo e as faixas de uma Região.
3. O sistema confere que as faixas começam em 0 g, não têm buracos nem sobreposições, e que a última faixa não tem limite superior.
4. O sistema grava, e os próximos cálculos de Frete usam a nova tabela.
5. Em "Configurações", o Administrador altera os valores configuráveis: valor para Frete grátis, unidades por Produto por Pedido, Pedidos em Aguardando Pagamento por Cliente e parcela mínima.
6. O sistema valida que os valores são positivos e grava.

**Extensões**

- **3a.** As faixas têm buraco ou sobreposição: o sistema recusa e marca as faixas com problema.
- **6a.** Um valor é zero ou negativo: o sistema recusa.

**Regras:** RN-FRT-01 a RN-FRT-04, RN-FRT-07, RN-PED-03, RN-PED-04, RN-PAG-02.

```mermaid
flowchart TD
    A(["Início"]) --> B{"O que configurar?"}
    B -- "Frete" --> C["10 Regiões com prazo e faixas de peso"]
    C --> D["Edita prazo e faixas de uma Região"]
    D --> E{"Faixas começam em 0 g, sem buraco nem sobreposição?"}
    E -- "Não" --> F["Recusa e marca as faixas"]
    F --> D
    E -- "Sim" --> G["Grava; vale para os próximos cálculos"]
    B -- "Limites da loja" --> H["Frete grátis, unidades por Pedido, Pedidos pendentes e parcela mínima"]
    H --> I{"Valores positivos?"}
    I -- "Não" --> J["Recusa"]
    J --> H
    I -- "Sim" --> K["Grava"]
    G & K --> Z(["Fim"])
```

---

## UC-ADM-07 Gerenciar contas internas

- **Ator principal:** Administrador.
- **Objetivo:** criar e controlar as contas de Administrador e de Operador Logístico.
- **Pré-condições:** o Administrador está logado.
- **Garantia mínima:** sempre existe pelo menos um Administrador ativo. Nenhuma conta é excluída.
- **Garantia de sucesso:** a conta interna foi criada, alterada ou desativada, e as sessões afetadas foram encerradas.

**Fluxo principal**

1. O Administrador abre "Contas internas" e vê os Administradores e Operadores com situação e último acesso.
2. O Administrador cria uma conta, informando nome, e-mail e papel.
3. O sistema gera uma senha temporária, grava a conta marcando que a senha precisa ser trocada e mostra a senha uma única vez, para ser entregue à pessoa.
4. No primeiro acesso, a pessoa é obrigada a trocar a senha (UC-CON-03, extensão 3a).

**Extensões**

- **2a.** O e-mail já pertence a outra conta: o sistema recusa.
- **\*a.** O Administrador muda o papel de uma conta entre Administrador e Operador Logístico: o sistema grava e encerra as sessões daquela conta.
- **\*b.** O Administrador desativa uma conta: o sistema encerra as sessões dela e impede novos acessos.
- **\*c.** O Administrador tenta desativar a própria conta, ou desativar ou rebaixar o último Administrador ativo: o sistema recusa e explica.
- **\*d.** O Administrador reativa uma conta: o sistema gera uma nova senha temporária, como no passo 3.
- **\*e.** O Administrador redefine a senha de uma conta interna: o sistema gera uma senha temporária e encerra as sessões.

**Regras:** RN-CON-01, RN-CON-03, RN-CON-05 a RN-CON-07, RN-CON-09.

```mermaid
flowchart TD
    A(["Início"]) --> B["Contas internas com situação e último acesso"]
    B --> C{"Ação"}
    C -- "Criar" --> D["Nome, e-mail e papel"]
    D --> E{"E-mail já existe?"}
    E -- "Sim" --> F["Recusa"]
    E -- "Não" --> G["Gera senha temporária e marca troca obrigatória"]
    G --> H["Mostra a senha uma única vez"]
    C -- "Mudar papel ou desativar" --> I{"É a própria conta ou o último Administrador ativo?"}
    I -- "Sim" --> J["Recusa e explica"]
    I -- "Não" --> K["Grava e encerra as sessões da conta"]
    C -- "Reativar ou redefinir senha" --> G
    F & H & J & K --> Z(["Fim"])
```

---

## UC-ADM-08 Consultar e cancelar Pedidos

- **Ator principal:** Administrador.
- **Objetivo:** acompanhar todos os Pedidos e cancelar um quando for preciso.
- **Pré-condições:** o Administrador está logado.
- **Garantia mínima:** um Pedido Enviado ou Entregue nunca é cancelado. Cancelar duas vezes não gera dois Estornos.
- **Garantia de sucesso:** o Administrador encontrou o Pedido. Se cancelou, o Pedido está Cancelado com o motivo no Histórico, e os efeitos do cancelamento foram aplicados.

**Fluxo principal**

1. O Administrador abre "Pedidos" e filtra por Status, período, Cliente (nome, e-mail ou CPF), número do Pedido e "atrasado".
2. O sistema lista os Pedidos com número, data, Cliente, total, Status e indicação de Ocorrência aberta.
3. O Administrador abre um Pedido e vê itens, valores, Cliente, Endereço, Pagamentos (com as tentativas recusadas), Histórico, Ocorrências e Estornos (inclusive os com falha, D-57).
4. O Administrador escolhe cancelar e informa o motivo.
5. O sistema aplica o mesmo cancelamento do UC-COM-06, passos 4 a 6, registrando o Administrador como autor e o motivo no Histórico. Se o Pedido tiver uma Ocorrência aberta, ela é resolvida como `PEDIDO_CANCELADO` com o mesmo motivo na mesma transação (decisão P1).

**Extensões**

- **4a.** O Pedido está Enviado ou Entregue: a opção de cancelar não aparece.
- **4b.** O motivo está vazio: o sistema não permite confirmar.
- **5a.** O Status mudou enquanto o Administrador decidia: valem as extensões 4a e 4b do UC-COM-06.

**Regras:** RN-CAN-01 a RN-CAN-03, RN-CAN-06, RN-LOG-06, RN-PED-09.

```mermaid
flowchart TD
    A(["Início"]) --> B["Filtros: Status, período, Cliente, número, atrasado"]
    B --> C["Lista com indicação de Ocorrência aberta"]
    C --> D["Abre o Pedido: itens, Pagamentos, Histórico, Ocorrências, Estorno"]
    D --> E{"Cancelar?"}
    E -- "Não" --> Z(["Fim"])
    E -- "Sim" --> F{"Status antes de Enviado?"}
    F -- "Não" --> G["Opção não aparece"]
    G --> Z
    F -- "Sim" --> H["Informa o motivo"]
    H --> I{"Motivo preenchido?"}
    I -- "Não" --> H
    I -- "Sim" --> J["Mesmo cancelamento do UC-COM-06, autor Administrador"]
    J --> Z
```

---

## UC-ADM-09 Resolver Ocorrência

- **Ator principal:** Administrador.
- **Objetivo:** decidir o que fazer com um Pedido que o Operador Logístico travou.
- **Pré-condições:** existe uma Ocorrência aberta num Pedido Pago ou Em Separação.
- **Garantia mínima:** uma Ocorrência só é resolvida uma vez.
- **Garantia de sucesso:** a Ocorrência está resolvida, com a decisão e a observação, e o Pedido voltou a andar ou foi cancelado.

**Fluxo principal**

1. O Administrador recebe a Notificação ou filtra os Pedidos com Ocorrência aberta.
2. O Administrador abre a Ocorrência e vê o tipo, a descrição, quem abriu e quando, e o Pedido.
3. O Administrador escolhe "liberar a separação" e escreve uma observação, por exemplo "estoque conferido, separar normalmente".
4. O sistema marca a Ocorrência como resolvida, grava a observação no Histórico do Pedido e libera o Pedido para avançar.

**Extensões**

- **3a.** O Administrador escolhe "cancelar o Pedido": o sistema pede o motivo, marca a Ocorrência como resolvida e cancela o Pedido como no UC-ADM-08, passo 5. Se o Pedido já tiver sido cancelado antes pelo Cliente, o sistema apenas marca a Ocorrência como resolvida (`PEDIDO_CANCELADO`) sem cancelar o Pedido novamente (decisão P1).
- **3b.** A Ocorrência é de estoque divergente e o Administrador precisa corrigir o Estoque: ele registra o ajuste (UC-ADM-03) antes de decidir.
- **4a.** Outro Administrador resolveu a Ocorrência antes: o sistema recusa e mostra a decisão já tomada.

**Regras:** RN-LOG-02 a RN-LOG-04, RN-CAN-02.

```mermaid
flowchart TD
    A(["Notificação de Ocorrência"]) --> B["Abre a Ocorrência e o Pedido"]
    B --> C{"Estoque divergente?"}
    C -- "Sim" --> D["Corrige com ajuste: UC-ADM-03"]
    D --> E
    C -- "Não" --> E{"Decisão"}
    E -- "Liberar a separação" --> F["Escreve observação"]
    E -- "Cancelar o Pedido" --> G["Informa o motivo"]
    F & G --> H{"Ocorrência ainda aberta?"}
    H -- "Não" --> I["Recusa e mostra a decisão já tomada"]
    H -- "Sim" --> J["Marca como resolvida e grava no Histórico"]
    J --> K{"Decisão"}
    K -- "Liberar" --> L["Pedido pode avançar"]
    K -- "Cancelar" --> M["Cancelamento como no UC-ADM-08"]
    I & L & M --> Z(["Fim"])
```

---

## UC-ADM-10 Moderar Avaliações

- **Ator principal:** Administrador.
- **Objetivo:** ocultar Avaliações abusivas.
- **Pré-condições:** o Administrador está logado.
- **Garantia mínima:** uma Avaliação nunca é apagada nem alterada pelo Administrador.
- **Garantia de sucesso:** a Avaliação está oculta, com o motivo, e não conta mais na nota média.

**Fluxo principal**

1. O Administrador abre "Avaliações" e filtra por nota, Produto e período.
2. O Administrador escolhe uma Avaliação e "Ocultar", informando o motivo.
3. O sistema oculta a Avaliação, grava o motivo e recalcula a nota média do Produto.

**Extensões**

- **2a.** O motivo está vazio: o sistema não permite confirmar.
- **\*a.** O Administrador volta a mostrar uma Avaliação oculta: o sistema a publica de novo e recalcula a nota média.

**Regras:** RN-AVA-04.

```mermaid
flowchart TD
    A(["Início"]) --> B["Avaliações com filtros de nota, Produto e período"]
    B --> C{"Ação"}
    C -- "Ocultar" --> D["Informa o motivo"]
    D --> E{"Motivo preenchido?"}
    E -- "Não" --> D
    E -- "Sim" --> F["Oculta e grava o motivo"]
    C -- "Mostrar de novo" --> G["Publica de novo"]
    F & G --> H["Recalcula a nota média do Produto"]
    H --> Z(["Fim"])
```

---

## UC-ADM-11 Ver painel

- **Ator principal:** Administrador.
- **Objetivo:** ter uma visão rápida da operação da loja.
- **Pré-condições:** o Administrador está logado.
- **Garantia mínima:** o painel só lê dados.
- **Garantia de sucesso:** o Administrador vê os indicadores atualizados e chega aos detalhes com um clique.

**Fluxo principal**

1. O Administrador abre o painel, que é a primeira tela depois do login.
2. O sistema mostra:
   - receita do dia e do mês: a soma dos Pedidos que passaram a Pago no período, menos os Estornos;
   - número de Pedidos em cada Status;
   - ticket médio do mês: receita dividida pelo número de Pedidos pagos;
   - lista de Produtos com Estoque menor ou igual ao Estoque Mínimo;
   - número de Pedidos atrasados (RN-LOG-06) e de Ocorrências abertas.
3. O Administrador clica num indicador e vai à lista filtrada correspondente: Pedidos por Status, Pedidos atrasados, Estoque do Produto.

**Extensões**

- **2a.** Ainda não há Pedidos no período: o sistema mostra zero e não divide por zero no ticket médio.

**Regras:** RN-LOG-06, RN-EST-06.

```mermaid
flowchart TD
    A(["Login do Administrador"]) --> B["Painel"]
    B --> C["Receita do dia e do mês, menos Estornos"]
    B --> D["Pedidos por Status"]
    B --> E["Ticket médio do mês"]
    B --> F["Produtos no Estoque Mínimo"]
    B --> G["Pedidos atrasados e Ocorrências abertas"]
    C & D & E & F & G --> H{"Clica num indicador?"}
    H -- "Sim" --> I["Abre a lista filtrada"]
    H -- "Não" --> Z(["Fim"])
    I --> Z
```
