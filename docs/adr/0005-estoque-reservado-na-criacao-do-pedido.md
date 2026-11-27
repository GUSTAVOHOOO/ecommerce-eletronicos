# O estoque é reservado quando o Pedido é criado, e não quando o pagamento é aprovado

O estoque baixa no momento em que o Pedido é criado, com um `UPDATE ... WHERE estoque >= quantidade` atômico. Ele volta se o Pedido for cancelado ou se o Prazo de Pagamento passar. Baixar só na aprovação do pagamento deixaria vender a mesma unidade duas vezes enquanto um boleto de 3 dias está pendente. O custo desta escolha é ter estoque "preso" em pedidos não pagos, e por isso existe a expiração automática.
