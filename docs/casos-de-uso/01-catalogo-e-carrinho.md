# Casos de uso: catálogo e carrinho

Casos de uso que o Visitante e o Cliente usam antes de comprar. O modelo está no [índice](README.md).

---

## UC-CAT-01 Buscar Produtos

- **Ator principal:** Visitante ou Cliente.
- **Objetivo:** encontrar Produtos por texto, por Categoria ou por filtros.
- **Pré-condições:** nenhuma.
- **Garantia mínima:** a busca não altera nada.
- **Garantia de sucesso:** o ator vê uma página de Produtos ativos que atendem à busca, com o total de resultados.

**Fluxo principal**

1. O ator digita um termo na busca ou escolhe uma Categoria ou Subcategoria no menu.
2. O sistema mostra a primeira página de Produtos ativos que correspondem ao termo, sem diferenciar acentos e tolerando erros de digitação, ordenados por relevância.
3. O ator aplica filtros (Categoria, marca, faixa de preço, nota média, "em estoque") e escolhe a ordenação.
4. O sistema atualiza a lista e mantém os filtros na URL, para que a busca possa ser compartilhada e para que o botão Voltar funcione.
5. O ator navega entre as páginas e abre um Produto (UC-CAT-02).

**Extensões**

- **1a.** O termo corresponde exatamente ao nome de uma Categoria: o sistema abre a listagem dessa Categoria.
- **2a.** Nenhum Produto corresponde: o sistema mostra a mensagem "nenhum resultado", sugere termos parecidos e mostra as Categorias principais.
- **3a.** Os filtros eliminam todos os resultados: o sistema mostra quais filtros estão ativos e oferece removê-los um a um.
- **5a.** A página pedida não existe (por exemplo, `page` além do total): o sistema mostra a última página válida.

**Regras:** RN-CAT-08, RN-CAT-10, RN-PRC-03.

```mermaid
flowchart TD
    A(["Início"]) --> B["Ator digita termo ou escolhe Categoria"]
    B --> C{"Termo é o nome exato de uma Categoria?"}
    C -- "Sim" --> D["Abre listagem da Categoria"]
    C -- "Não" --> E["Busca full-text sem acentos e com tolerância a erros"]
    D --> F{"Há resultados?"}
    E --> F
    F -- "Não" --> G["Mostra 'nenhum resultado', sugestões e Categorias"]
    G --> B
    F -- "Sim" --> H["Mostra página de Produtos ativos e total"]
    H --> I["Ator aplica filtros e ordenação"]
    I --> J["Lista atualizada, filtros na URL"]
    J --> K{"Filtros zeraram a lista?"}
    K -- "Sim" --> L["Mostra filtros ativos e oferece remover"]
    L --> I
    K -- "Não" --> M["Ator navega pelas páginas"]
    M --> N(["Abre um Produto: UC-CAT-02"])
```

---

## UC-CAT-02 Ver Produto

- **Ator principal:** Visitante ou Cliente.
- **Objetivo:** conhecer um Produto antes de decidir a compra.
- **Pré-condições:** o Produto existe.
- **Garantia mínima:** a consulta não altera nada.
- **Garantia de sucesso:** o ator vê todas as informações do Produto e pode agir sobre ele.

**Fluxo principal**

1. O ator abre a página de um Produto.
2. O sistema mostra: galeria de imagens, nome, marca, preço à vista em destaque, preço anterior e período quando há Promoção, as opções de parcelamento (RN-PAG-02), disponibilidade, Especificações, garantia legal e contratual, nota média e Avaliações visíveis.
3. O ator informa um CEP para calcular o Frete.
4. O sistema mostra o valor do Frete para uma unidade e o prazo de entrega, ou "Frete grátis" quando aplicável.
5. O ator escolhe a quantidade e adiciona o Produto ao Carrinho (UC-CAR-01).

**Extensões**

- **1a.** O Produto está Desativado ou não existe: o sistema mostra a página "Produto indisponível", com Produtos parecidos da mesma Subcategoria.
- **2a.** O Estoque é zero: o sistema mostra "Esgotado", esconde o botão de adicionar ao Carrinho e oferece adicionar à Lista de Desejos (exige estar logado).
- **3a.** O CEP é inválido: o sistema pede um CEP com 8 dígitos.
- **5a.** A quantidade passa do Estoque ou do limite de RN-PED-03: o sistema limita a quantidade ao máximo permitido e avisa.
- **5b.** O ator adiciona o Produto à Lista de Desejos (UC-CAR-02) ou à comparação (UC-CAT-03).

**Regras:** RN-CAT-08, RN-CAT-09, RN-PRC-03, RN-PAG-02, RN-PAG-10, RN-FRT-03, RN-FRT-04, RN-FRT-05, RN-PED-03, RN-LEG-02, RN-LEG-03, RN-AVA-04.

```mermaid
flowchart TD
    A(["Início"]) --> B["Ator abre a página do Produto"]
    B --> C{"Produto ativo?"}
    C -- "Não" --> D["Página 'Produto indisponível' com sugestões"]
    D --> Z(["Fim"])
    C -- "Sim" --> E["Mostra galeria, preço à vista, Promoção, parcelas, Especificações, garantias e Avaliações"]
    E --> F{"Estoque maior que zero?"}
    F -- "Não" --> G["Mostra 'Esgotado' e oferece Lista de Desejos"]
    G --> Z
    F -- "Sim" --> H{"Ator informa CEP?"}
    H -- "Sim" --> I{"CEP válido?"}
    I -- "Não" --> J["Pede CEP com 8 dígitos"]
    J --> H
    I -- "Sim" --> K["Mostra Frete e prazo, ou 'Frete grátis'"]
    K --> L
    H -- "Não" --> L["Ator escolhe a quantidade"]
    L --> M{"Quantidade acima do Estoque ou do limite por Pedido?"}
    M -- "Sim" --> N["Limita ao máximo e avisa"]
    N --> O
    M -- "Não" --> O["Adiciona ao Carrinho: UC-CAR-01"]
    O --> Z
```

---

## UC-CAT-03 Comparar Produtos

- **Ator principal:** Visitante ou Cliente.
- **Objetivo:** ver lado a lado as Especificações de Produtos parecidos.
- **Pré-condições:** nenhuma.
- **Garantia mínima:** a seleção não é salva no servidor.
- **Garantia de sucesso:** o ator vê uma tabela com 2 a 4 Produtos da mesma Categoria.

**Fluxo principal**

1. Na listagem ou na página de um Produto, o ator marca "Comparar".
2. O sistema guarda a seleção no navegador e mostra uma barra com os Produtos escolhidos.
3. O ator marca mais Produtos e abre a comparação.
4. O sistema mostra uma tabela com preço vigente, nota média e cada Especificação, uma linha por Especificação, e destaca as linhas em que os valores diferem.

**Extensões**

- **1a.** O Produto é de outra Categoria: o sistema pergunta se o ator quer começar uma nova comparação com ele.
- **1b.** Já há 4 Produtos: o sistema pede que o ator retire um antes.
- **3a.** Só há 1 Produto selecionado: o botão de abrir a comparação fica desabilitado.
- **4a.** Um Produto da seleção foi desativado: o sistema o retira da tabela e avisa.

**Regras:** RN-CAT-11, RN-PRC-03.

```mermaid
flowchart TD
    A(["Início"]) --> B["Ator marca 'Comparar' num Produto"]
    B --> C{"Mesma Categoria dos já selecionados?"}
    C -- "Não" --> D{"Começar nova comparação?"}
    D -- "Sim" --> E["Limpa a seleção e adiciona o Produto"]
    D -- "Não" --> B
    C -- "Sim" --> F{"Já há 4 Produtos?"}
    F -- "Sim" --> G["Pede para retirar um"]
    G --> B
    F -- "Não" --> H["Guarda no navegador e mostra a barra"]
    E --> H
    H --> I{"2 ou mais Produtos?"}
    I -- "Não" --> B
    I -- "Sim" --> J["Ator abre a comparação"]
    J --> K{"Algum Produto foi desativado?"}
    K -- "Sim" --> L["Retira da tabela e avisa"]
    L --> M
    K -- "Não" --> M["Tabela de Especificações com diferenças destacadas"]
    M --> Z(["Fim"])
```

---

## UC-CAR-01 Gerenciar Carrinho

- **Ator principal:** Visitante ou Cliente.
- **Objetivo:** juntar os Produtos que pretende comprar e ver quanto vai pagar.
- **Pré-condições:** nenhuma.
- **Garantia mínima:** o Carrinho nunca reserva Estoque, e nenhum preço guardado nele entra em cálculo (RN-CAR-01).
- **Garantia de sucesso:** o Carrinho tem os Produtos e quantidades desejados, com os preços vigentes e o subtotal.

**Fluxo principal**

1. O ator adiciona um Produto com uma quantidade (UC-CAT-02).
2. O sistema guarda o item no Carrinho. Se o ator for Visitante, o sistema cria o Carrinho e o identifica por um cookie.
3. O ator abre o Carrinho.
4. O sistema mostra cada item com o preço vigente, a quantidade e o total do item, e mostra o subtotal.
5. O ator altera quantidades ou remove itens.
6. O sistema recalcula e mostra os novos valores.
7. O ator informa um Cupom e um CEP para simular o total.
8. O sistema mostra o desconto, o Frete e o total estimado, avisando que os valores são confirmados na revisão do Pedido.
9. O ator segue para a compra (UC-COM-01).

**Extensões**

- **2a.** O Produto já está no Carrinho: o sistema soma a quantidade, respeitando o Estoque e o limite de RN-PED-03.
- **4a.** O preço de um item mudou desde que foi adicionado: o sistema destaca o item e mostra o preço anterior e o atual.
- **4b.** Um item foi desativado: o sistema o marca como indisponível e não o inclui no subtotal. O ator só pode removê-lo.
- **4c.** O Estoque de um item ficou menor que a quantidade: o sistema avisa e sugere a quantidade disponível.
- **7a.** O Cupom não existe, venceu, esgotou, já foi usado pelo Cliente, exige valor mínimo maior ou não tem item elegível: o sistema mostra o motivo exato e não aplica o desconto.
- **9a.** O ator é Visitante: o sistema pede que ele entre ou se cadastre (UC-CON-03, UC-CON-01). Depois de entrar, os Carrinhos são unidos (RN-CAR-04): se a união mudou alguma coisa (RN-CAR-05), o ator volta ao Carrinho para ver os avisos; se não mudou nada, segue direto para o Endereço de Entrega (UC-COM-01, D-42).
- **\*a.** O Carrinho do Visitante fica 30 dias sem uso: o sistema o descarta.

**Regras:** RN-CAR-01 a RN-CAR-05, RN-PED-03, RN-PRC-03 a RN-PRC-11, RN-FRT-03, RN-FRT-04, D-42.

```mermaid
flowchart TD
    A(["Início"]) --> B["Ator adiciona Produto e quantidade"]
    B --> C{"Ator é Visitante sem Carrinho?"}
    C -- "Sim" --> D["Cria Carrinho e identifica por cookie"]
    D --> E
    C -- "Não" --> E{"Produto já está no Carrinho?"}
    E -- "Sim" --> F["Soma a quantidade, limitada ao Estoque e ao máximo por Pedido"]
    E -- "Não" --> G["Adiciona o item"]
    F --> H
    G --> H["Ator abre o Carrinho"]
    H --> I["Mostra itens com preço vigente e subtotal"]
    I --> J{"Algum item mudou de preço, foi desativado ou passou do Estoque?"}
    J -- "Sim" --> K["Destaca o item e explica a mudança"]
    K --> L
    J -- "Não" --> L["Ator altera quantidades ou remove itens"]
    L --> M["Recalcula valores"]
    M --> N{"Ator informa Cupom e CEP?"}
    N -- "Sim" --> O{"Cupom válido para este Carrinho?"}
    O -- "Não" --> P["Mostra o motivo exato"]
    P --> N
    O -- "Sim" --> Q["Mostra desconto, Frete e total estimado"]
    Q --> R
    N -- "Não" --> R{"Ator está logado?"}
    R -- "Não" --> S["Pede para entrar ou cadastrar"]
    S --> T["Carrinhos unidos depois do login"]
    T --> T2{"União mudou alguma coisa?"}
    T2 -- "Sim" --> H
    T2 -- "Não" --> U
    R -- "Sim" --> U(["Segue para UC-COM-01"])
```

---

## UC-CAR-02 Gerenciar Lista de Desejos

- **Ator principal:** Cliente.
- **Objetivo:** guardar Produtos para ver ou comprar depois.
- **Pré-condições:** o Cliente está logado.
- **Garantia mínima:** a Lista de Desejos não reserva Estoque.
- **Garantia de sucesso:** a Lista de Desejos tem os Produtos que o Cliente marcou, sem repetição.

**Fluxo principal**

1. O Cliente marca "Adicionar à Lista de Desejos" num Produto.
2. O sistema adiciona o Produto e confirma.
3. O Cliente abre a Lista de Desejos.
4. O sistema mostra cada Produto com o preço vigente e a disponibilidade.
5. O Cliente move um Produto para o Carrinho (UC-CAR-01) ou o remove da lista.

**Extensões**

- **1a.** O ator é Visitante: o sistema pede que ele entre e, depois do login, adiciona o Produto.
- **2a.** O Produto já está na lista: o sistema avisa e não duplica.
- **2b.** A lista já tem 100 Produtos: o sistema recusa e pede que o Cliente remova algum.
- **4a.** O Produto foi desativado: o sistema mostra "indisponível" e desabilita o "mover para o Carrinho".
- **5a.** O Produto está esgotado: o sistema desabilita o "mover para o Carrinho" e mantém o item na lista.

**Regras:** RN-CAR-06, RN-CAR-07, RN-CON-08.

```mermaid
flowchart TD
    A(["Início"]) --> B["Ator marca 'Adicionar à Lista de Desejos'"]
    B --> C{"Está logado?"}
    C -- "Não" --> D["Pede login e volta ao Produto"]
    D --> B
    C -- "Sim" --> E{"Produto já está na lista?"}
    E -- "Sim" --> F["Avisa que já está"]
    E -- "Não" --> G{"Lista tem 100 Produtos?"}
    G -- "Sim" --> H["Recusa e pede para remover algum"]
    G -- "Não" --> I["Adiciona e confirma"]
    F & H & I --> J["Cliente abre a Lista de Desejos"]
    J --> K["Mostra preço vigente e disponibilidade"]
    K --> L{"Produto ativo e com Estoque?"}
    L -- "Não" --> M["Mostra 'indisponível' ou 'esgotado'; não move para o Carrinho"]
    L -- "Sim" --> N{"Mover ou remover?"}
    N -- "Mover" --> O["Adiciona ao Carrinho: UC-CAR-01"]
    N -- "Remover" --> P["Retira da lista"]
    M -. "Cliente pode remover" .-> P
    M --> Z(["Fim"])
    O & P --> Z
```
