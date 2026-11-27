# O estoque é reservado quando o Pedido é criado, e não quando o pagamento é aprovado

O estoque baixa no momento em que o Pedido é criado, com um `UPDATE ... WHERE estoque >= quantidade` atômico. Ele volta se o Pedido for cancelado ou se o Prazo de Pagamento passar. Baixar só na aprovação do pagamento deixaria vender a mesma unidade duas vezes enquanto um boleto de 3 dias está pendente. O custo desta escolha é ter estoque "preso" em pedidos não pagos, e por isso existe a expiração automática (ADR-0009).

## Coluna de Estoque e registro de movimentações, na mesma transação

O Estoque fica numa coluna do Produto, com `CHECK (estoque >= 0)`, e cada mudança também grava uma linha em `movimentacoes_estoque`, uma tabela só de inserções com tipo, quantidade (positiva ou negativa), motivo, Pedido, Usuário e data. As duas escritas acontecem na mesma transação, então a coluna é sempre igual à soma das movimentações, como diz o glossário.

Ficar só com a soma das movimentações obrigaria a somar a tabela inteira a cada leitura do catálogo, e o checkout não teria uma linha para travar no `UPDATE` atômico. Ficar só com a coluna perderia o histórico que explica divergências de inventário. Lojas reais combinam os dois: a Shopify grava a referência de cada ajuste e a VTEX mantém um registro de atualizações, com limite de tempo. Quando um Pedido tem vários Produtos, os `UPDATE` seguem a ordem do `produto_id` para evitar deadlock. Fontes em `docs/pesquisa/02-backend-api.md` e `docs/pesquisa/04-operacao-requisitos.md`.
