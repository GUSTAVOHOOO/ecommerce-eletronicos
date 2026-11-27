# Loja de Eletrônicos

Loja virtual própria de uma empresa de eletrônicos, que vende direto ao consumidor sem depender de marketplaces.

## Pessoas e papéis

**Visitante**:
Pessoa que navega na loja sem estar autenticada. Pode ver o catálogo e montar um carrinho, mas não pode finalizar compra.
_Evitar_: anônimo, guest

**Cliente**:
Pessoa cadastrada que compra na loja. Só um Cliente faz Pedidos e Avaliações.
_Evitar_: comprador, consumidor, usuário (quando se quer dizer Cliente)

**Administrador**:
Funcionário que gerencia catálogo, estoque, cupons, promoções e as contas internas. A conta é criada por outro Administrador.
_Evitar_: admin (na documentação formal), gerente

**Operador Logístico**:
Funcionário que processa Pedidos pagos até a entrega: separa, envia, informa rastreio e confirma entrega. A conta é criada por um Administrador.
_Evitar_: entregador, logística, estoquista

**Usuário**:
Qualquer conta autenticável. Cada Usuário tem exatamente um papel: Cliente, Administrador ou Operador Logístico.
_Evitar_: conta, login

## Catálogo

**Produto**:
Item vendido na loja, com preço, estoque, marca, especificações e imagens. Não tem variações: cada combinação de cor/capacidade é um Produto diferente.
_Evitar_: item, SKU, mercadoria

**Produto Desativado**:
Produto retirado da loja que continua existindo para os Pedidos antigos. "Remover produto" sempre significa desativar.
_Evitar_: produto excluído, produto apagado

**Categoria**:
Agrupamento de Produtos em até dois níveis (Categoria e Subcategoria). Ex.: Informática > Notebooks.
_Evitar_: departamento, seção

**Especificação**:
Par nome/valor que descreve uma característica técnica do Produto (ex.: "Memória RAM: 16 GB").
_Evitar_: atributo, ficha técnica (para um item isolado)

**Promoção**:
Preço reduzido de um Produto, válido entre uma data de início e uma de fim.
_Evitar_: oferta, desconto (desconto é do Cupom)

## Compra

**Carrinho**:
Lista de Produtos e quantidades que a pessoa pretende comprar. O carrinho do Visitante é unido ao do Cliente quando ele entra na conta.
_Evitar_: cesta, sacola

**Lista de Desejos**:
Produtos que o Cliente marcou para ver ou comprar depois. Não reserva estoque.
_Evitar_: favoritos, wishlist

**Cupom**:
Código digitado pelo Cliente que dá desconto de valor fixo ou percentual sobre os Produtos do Pedido, nunca sobre o Frete. Tem validade, limite de usos, valor mínimo do pedido, regra opcional de um uso por Cliente e a indicação de se acumula com Promoção. Um Pedido aceita no máximo um Cupom.
_Evitar_: voucher, código promocional, desconto (sozinho)

**Endereço de Entrega**:
Endereço salvo do Cliente para onde um Pedido pode ser enviado. Um Cliente pode ter vários.
_Evitar_: endereço (sozinho, quando houver ambiguidade)

**Frete**:
Valor e prazo da entrega, calculados pela Região de Frete e pelo peso do Pedido. Pedidos acima do valor mínimo da loja têm frete grátis.
_Evitar_: envio, entrega (como valor)

**Região de Frete**:
Agrupamento de CEPs pelo primeiro dígito, cada um com sua tabela de preço por peso e seu prazo de entrega.
_Evitar_: zona, faixa de CEP

**Pedido**:
Compra finalizada por um Cliente, com os itens, preços, desconto, Frete e Endereço daquele momento. Um Pedido não muda se o Produto mudar depois.
_Evitar_: compra, venda, ordem

**Status do Pedido**:
Etapa em que o Pedido está: Aguardando Pagamento, Pago, Em Separação, Enviado, Entregue ou Cancelado.
_Evitar_: situação, fase, estado (sozinho)

**Histórico do Pedido**:
Sequência das mudanças de Status de um Pedido, com data, autor e observação. É o que o Cliente vê como linha do tempo.
_Evitar_: log, timeline

**Prazo de Pagamento**:
Tempo que o Cliente tem para pagar um Pedido: 30 minutos no PIX e no cartão, 3 dias no boleto. Conta a partir da criação do Pedido e não é renovado por uma nova tentativa. Se o prazo passar, o Pedido é cancelado automaticamente.
_Evitar_: validade, vencimento (exceto no boleto)

**Pagamento**:
Tentativa de pagar um Pedido por PIX, cartão de crédito (até 12x sem juros) ou boleto, processada pelo gateway simulado. Um Pedido pode ter várias tentativas, mas só uma é aprovada.
_Evitar_: transação, cobrança

## Pós-venda

**Estorno**:
Retorno ao Cliente do valor de um Pagamento aprovado, quando o Pedido é cancelado antes do envio ou quando o Pagamento é aprovado depois de o Pedido já ter sido cancelado.
_Evitar_: reembolso, devolução (devolução é de produto, e está fora do escopo)

**Código de Rastreio**:
Identificador da remessa, informado pelo Operador Logístico junto com a Transportadora quando o Pedido é enviado.
_Evitar_: tracking

**Transportadora**:
Empresa que leva o Pedido até o Cliente, escolhida pelo Operador Logístico numa lista fixa da loja.
_Evitar_: entregadora, frete (como empresa)

**Ocorrência**:
Problema que o Operador Logístico registra num Pedido (estoque divergente, avaria, endereço inválido) para o Administrador resolver. Uma Ocorrência não muda o Status do Pedido.
_Evitar_: incidente, chamado, problema (sozinho)

**Avaliação**:
Nota de 1 a 5, com comentário opcional, de um Cliente sobre um Produto que ele recebeu. Cada Cliente tem no máximo uma Avaliação por Produto. O Administrador pode ocultar uma Avaliação abusiva.
_Evitar_: review, comentário (sozinho)

**Notificação**:
Aviso dentro do app para um Usuário, por exemplo quando o status do Pedido dele muda.
_Evitar_: alerta, mensagem

## Estoque

**Estoque**:
Quantidade de um Produto disponível para venda. É sempre igual à soma das Movimentações de Estoque daquele Produto e nunca fica negativa.
_Evitar_: saldo, inventário, quantidade (sozinha)

**Movimentação de Estoque**:
Registro permanente de uma entrada, Reserva, devolução ou ajuste na quantidade de um Produto, com o motivo e quem fez. Uma Movimentação nunca é alterada nem apagada: um erro se corrige com outra Movimentação.
_Evitar_: lançamento, log de estoque

**Reserva de Estoque**:
Movimentação que baixa o Estoque no momento em que o Pedido é criado. É desfeita por uma Movimentação de devolução se o Pedido for cancelado ou se o Prazo de Pagamento passar.
_Evitar_: bloqueio, hold

**Estoque Mínimo**:
Quantidade de um Produto abaixo da qual o Administrador é alertado.
_Evitar_: estoque de segurança
