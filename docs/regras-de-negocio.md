# Regras de Negócio

Políticas, cálculos e restrições que o sistema precisa respeitar, qualquer que seja a tela ou o endpoint. Os casos de uso e os requisitos citam estas regras pelo ID, em vez de repetir o texto, para que mudar uma política exija mudar um lugar só. Os termos seguem o [`GLOSSARY.md`](../GLOSSARY.md).

**Convenções**

- Os IDs são permanentes. Uma regra removida é marcada como *revogada*, e o número não volta a ser usado.
- A coluna **Origem** aponta para a decisão do grilling (`D-xx`, em [`decisoes.md`](decisoes.md)), a ADR (`ADR-xxxx`, em [`adr/`](adr/)), a lei ou a pesquisa que deu origem à regra.
- Os valores marcados com **(configurável)** podem ser alterados pelo Administrador. O valor indicado é o inicial.
- Todo valor em dinheiro está em reais (BRL), com precisão de centavos. Nenhum cálculo usa ponto flutuante.

## RN-CAT: Catálogo

| ID | Regra | Origem |
|---|---|---|
| RN-CAT-01 | As Categorias têm no máximo dois níveis: Categoria e Subcategoria. | Glossário |
| RN-CAT-02 | Todo Produto pertence a exatamente uma Subcategoria. | D-31 |
| RN-CAT-03 | Uma Categoria ou Subcategoria só pode ser excluída se não tiver Subcategorias nem Produtos, nem mesmo Desativados. Ela pode ser renomeada e reordenada a qualquer momento. O nome é único entre Categorias irmãs, sem diferenciar maiúsculas de minúsculas. | D-31, D-65 |
| RN-CAT-04 | Um Produto precisa ter nome, marca, descrição, preço maior que zero, Subcategoria, peso em gramas maior que zero e Estoque Mínimo maior ou igual a zero, com 5 como padrão. | D-32 |
| RN-CAT-05 | Um Produto só pode ser ativado se tiver pelo menos 1 imagem. Ele pode ter no máximo 8 imagens. | D-22, D-32 |
| RN-CAT-06 | Uma imagem de Produto precisa ser JPEG, PNG ou WebP e ter até 5 MB. | D-22, RNF-SEG-20 |
| RN-CAT-07 | Um Produto nunca é excluído. "Remover" sempre significa desativar, e o Produto Desativado continua aparecendo nos Pedidos antigos. | Glossário |
| RN-CAT-08 | Um Produto Desativado não aparece na busca nem na listagem, e não pode ser adicionado ao Carrinho. | Glossário |
| RN-CAT-09 | A garantia contratual em meses é opcional. Quando informada, aparece na página do Produto junto com a garantia legal de 90 dias. | D-13, D-32, CDC art. 26 II e 50 |
| RN-CAT-10 | Os filtros da busca são Categoria, marca, faixa de preço, nota média e "em estoque". As ordenações são relevância, menor preço, maior preço, mais bem avaliados e novidades. As Especificações não servem de filtro. | D-20 |
| RN-CAT-11 | A comparação aceita de 2 a 4 Produtos da mesma Categoria. | D-21 |

## RN-PRC: Preço, Promoção e Cupom

| ID | Regra | Origem |
|---|---|---|
| RN-PRC-01 | A Promoção define o preço promocional final do Produto e tem data de início e de fim. O preço promocional precisa ser maior que zero e menor que o preço do Produto. | D-26, Glossário |
| RN-PRC-02 | Duas Promoções do mesmo Produto não podem ter períodos que se sobreponham. | D-26 |
| RN-PRC-03 | O preço de um Produto num momento é o preço promocional, se houver Promoção vigente, e o preço do Produto, se não houver. | D-26 |
| RN-PRC-04 | Um Cupom tem código único (sem diferenciar maiúsculas de minúsculas), tipo (valor fixo ou percentual), validade, limite total de usos (opcional), valor mínimo do Pedido (opcional), a opção "um uso por Cliente" e a opção "acumula com Promoção". | Glossário, D-06 |
| RN-PRC-05 | O Cupom percentual vai de 1% a 100% e pode ter um teto de desconto em reais. | D-26 |
| RN-PRC-06 | Um Pedido aceita no máximo um Cupom. | D-06 |
| RN-PRC-07 | Um Cupom só pode ser aplicado se estiver dentro da validade e não tiver chegado ao limite total de usos. Se for de "um uso por Cliente", o Cliente não pode ter outro uso dele que não tenha sido devolvido. | Glossário, D-06 |
| RN-PRC-08 | Se o Cupom não acumula com Promoção, o desconto vale só sobre os itens sem Promoção vigente. Se nenhum item for elegível, o Cupom é recusado. | D-06 |
| RN-PRC-09 | O Cupom nunca incide sobre o Frete. Um Cupom de valor fixo nunca dá desconto maior que a soma dos itens sobre os quais ele vale. | D-06 |
| RN-PRC-10 | O total do Pedido é calculado nesta ordem: (1) subtotal com o preço vigente de cada item (RN-PRC-03); (2) desconto do Cupom sobre os itens elegíveis; (3) Frete, que depende do subtotal com desconto (RN-FRT-04); (4) total = subtotal com desconto + Frete. | D-06, pesquisa 02 |
| RN-PRC-11 | O valor mínimo do Pedido exigido pelo Cupom é comparado com o subtotal antes do desconto do próprio Cupom. | D-06, pesquisa 02 |
| RN-PRC-12 | Os percentuais são arredondados para o centavo pelo método *half-even*. A diferença de centavos de uma divisão vai para a primeira parcela ou o primeiro item, e nenhum centavo se perde. | Pesquisa 02 |
| RN-PRC-13 | Todos os preços, descontos e totais são calculados pelo servidor. Qualquer valor enviado pelo navegador é ignorado. | RNF-SEG-04 |
| RN-PRC-14 | Ao cancelar um Pedido, o uso do Cupom é devolvido: ele volta a contar para o limite total e libera o "um uso por Cliente". | D-06 |
| RN-PRC-15 | Depois que um Cupom foi usado pela primeira vez, só a validade, o limite total de usos e a situação (ativo ou desativado) podem mudar. Tipo e valor ficam travados. | UC-ADM-05 |

## RN-FRT: Frete e endereço

| ID | Regra | Origem |
|---|---|---|
| RN-FRT-01 | Existem 10 Regiões de Frete, uma para cada primeiro dígito do CEP (0 a 9). | Glossário, D-11 |
| RN-FRT-02 | Cada Região de Frete tem uma tabela de faixas de peso, com o valor de cada faixa, e um prazo de entrega em dias úteis. O Administrador edita as tabelas. Toda faixa de peso precisa estar coberta, sem buracos nem sobreposição. | D-11 |
| RN-FRT-03 | O peso do Pedido é a soma do peso de cada Produto vezes a quantidade. O Frete é o valor da faixa em que esse peso cai, na Região de Frete do CEP do Endereço de Entrega. | Glossário, D-11 |
| RN-FRT-04 | O Frete é grátis quando o subtotal com o desconto do Cupom passa de R$ 299,00 **(configurável)**. O prazo de entrega não muda. | D-11 |
| RN-FRT-05 | A Região de Frete é calculada pelo próprio sistema a partir do CEP e não depende de consulta externa. | D-24 |
| RN-FRT-06 | Um Cliente pode ter até 5 Endereços de Entrega, e um deles é o padrão. Excluir um Endereço não altera os Pedidos que o usaram. | D-33, Glossário |
| RN-FRT-07 | As faixas de peso de cada Região de Frete começam em 0 g e terminam numa faixa sem limite superior. | UC-ADM-06 |

## RN-CAR: Carrinho e Lista de Desejos

| ID | Regra | Origem |
|---|---|---|
| RN-CAR-01 | O Carrinho guarda Produtos e quantidades e sempre cobra e mostra o preço vigente (RN-PRC-03). O preço do momento em que o item foi adicionado é guardado só para o aviso de RN-CAR-02 e nunca entra em cálculo. | D-25 |
| RN-CAR-02 | Se o preço de um item mudou desde que ele foi adicionado, o Carrinho avisa e mostra o preço anterior e o atual. | D-25 |
| RN-CAR-03 | O Visitante pode montar um Carrinho, mas não pode finalizar a compra. O Carrinho do Visitante expira depois de 30 dias sem uso. | Glossário, D-05 |
| RN-CAR-04 | Quando o Visitante entra na conta, o Carrinho dele se une ao do Cliente: os Produtos que só estão num deles são mantidos, e as quantidades repetidas são somadas até o limite do Estoque e de RN-PED-03. | D-05 |
| RN-CAR-05 | Depois da união, o sistema avisa o que mudou: quantidade reduzida, Produto Desativado retirado ou preço diferente. | D-05 |
| RN-CAR-06 | A Lista de Desejos de um Cliente tem até 100 Produtos, sem repetição. Ela não reserva Estoque. | D-34, Glossário |
| RN-CAR-07 | Um Produto Desativado continua na Lista de Desejos, marcado como "indisponível", e não pode ser movido para o Carrinho. | D-34 |

## RN-EST: Estoque

| ID | Regra | Origem |
|---|---|---|
| RN-EST-01 | O Estoque de um Produto é sempre igual à soma das suas Movimentações de Estoque e nunca fica negativo. | Glossário, ADR-0005 |
| RN-EST-02 | Uma Movimentação de Estoque tem tipo (entrada, Reserva, devolução ou ajuste), quantidade (diferente de zero), motivo e autor. Ela nunca é alterada nem excluída. Erros se corrigem com uma nova Movimentação. | Glossário, ADR-0005 |
| RN-EST-03 | A Reserva de Estoque acontece no momento em que o Pedido é criado, para todos os itens de uma só vez. Se algum item não tiver Estoque suficiente, o Pedido inteiro é recusado e nada é reservado. | ADR-0005 |
| RN-EST-04 | Quando um Pedido é cancelado, por qualquer motivo, cada item ganha uma Movimentação de devolução com a mesma quantidade reservada. | ADR-0005, D-09 |
| RN-EST-05 | Um ajuste manual de Estoque só pode ser feito pelo Administrador e exige motivo. | Pesquisa 04 |
| RN-EST-06 | Quando uma Movimentação deixa o Estoque menor ou igual ao Estoque Mínimo, e antes ele estava acima, os Administradores recebem uma Notificação. | Glossário, D-27 |

## RN-PED: Pedido

| ID | Regra | Origem |
|---|---|---|
| RN-PED-01 | Só um Cliente com e-mail verificado pode criar Pedido. | Glossário, D-04 |
| RN-PED-02 | O Pedido guarda uma cópia de tudo o que valia no momento da criação: nome, preço e quantidade de cada item, Promoção, Cupom, desconto, Frete, prazo de entrega e Endereço de Entrega. Mudanças posteriores no Produto, no Cupom ou no Endereço não alteram o Pedido. | Glossário |
| RN-PED-03 | Um Pedido tem no máximo 5 unidades de um mesmo Produto **(configurável)**. | D-10 |
| RN-PED-04 | Um Cliente pode ter no máximo 3 Pedidos em Aguardando Pagamento ao mesmo tempo **(configurável)**. | D-10, RNF-SEG-06 |
| RN-PED-05 | Antes de criar o Pedido, o Cliente vê uma tela de revisão com itens, preços, desconto, Frete, prazo, Endereço de Entrega, forma de pagamento e total, e pode corrigir qualquer dado. | D-13, Decreto 7.962 art. 4º |
| RN-PED-06 | Se preço, Promoção, Cupom ou Frete mudaram entre a tela de revisão e a confirmação, o Pedido não é criado. O sistema mostra os novos valores e pede nova confirmação. Uma mudança de Estoque só impede o Pedido quando o Estoque deixa de atender a quantidade (RN-EST-03); Estoque que mudou mas ainda atende não pede nova confirmação. | D-25, decisão de 01/12/2026 |
| RN-PED-07 | A criação do Pedido é idempotente: repetir a mesma confirmação nunca cria um segundo Pedido. | ADR-0007 |
| RN-PED-08 | Todo Pedido começa em Aguardando Pagamento. Os Status possíveis e quem pode mudá-los estão na tabela abaixo. Qualquer outra transição é recusada. | Glossário, D-09, pesquisa 02 |
| RN-PED-09 | Toda mudança de Status entra no Histórico do Pedido, com data, autor e observação. | Glossário |
| RN-PED-10 | Depois de criado, o Pedido tem um comprovante que o Cliente pode consultar e imprimir. | D-13, Decreto 7.962 art. 4º |

**Transições de Status (RN-PED-08)**

| De | Para | Quem | Condição |
|---|---|---|---|
| Aguardando Pagamento | Pago | Sistema | Um Pagamento do Pedido foi aprovado (RN-PAG-05). |
| Aguardando Pagamento | Cancelado | Cliente ou Administrador | A qualquer momento (RN-CAN-01). |
| Aguardando Pagamento | Cancelado | Sistema | O Prazo de Pagamento passou (RN-PAG-03). |
| Pago | Em Separação | Operador Logístico | Não há Ocorrência aberta no Pedido (RN-LOG-03). |
| Pago, Em Separação | Cancelado | Cliente ou Administrador | Gera Estorno (RN-CAN-01, RN-CAN-03). |
| Em Separação | Enviado | Operador Logístico | Transportadora e Código de Rastreio informados, e nenhuma Ocorrência aberta (RN-LOG-01, RN-LOG-03). |
| Enviado | Entregue | Operador Logístico | Nenhuma. |

Entregue e Cancelado são finais.

## RN-PAG: Pagamento

| ID | Regra | Origem |
|---|---|---|
| RN-PAG-01 | As formas de pagamento são PIX, cartão de crédito e boleto. A forma do Pedido é escolhida na criação. | Glossário, ADR-0003 |
| RN-PAG-02 | O cartão pode ser parcelado em até 12x sem juros, e cada parcela precisa ser de pelo menos R$ 50,00 **(configurável)**. O número máximo de parcelas oferecido é o maior número que respeita a parcela mínima, até 12. PIX e boleto são sempre à vista. | D-07 |
| RN-PAG-03 | O Prazo de Pagamento é de 30 minutos para PIX e cartão e de 3 dias corridos para boleto, contados a partir da criação do Pedido. O prazo não é renovado por nenhuma tentativa. Se ele passar sem Pagamento aprovado, o sistema cancela o Pedido em até 1 minuto. | Glossário, D-08, ADR-0009 |
| RN-PAG-04 | Um Pedido pode ter várias tentativas de Pagamento dentro do Prazo de Pagamento. Depois de uma recusa, o Cliente pode tentar outro cartão ou trocar para PIX. Não é possível trocar para boleto depois da criação. | D-08 |
| RN-PAG-05 | Um Pedido tem no máximo um Pagamento aprovado. Enquanto houver um Pagamento pendente (PIX ou boleto em aberto), não pode haver outro. | D-08, ADR-0007 |
| RN-PAG-06 | A confirmação de PIX e boleto chega de forma assíncrona. O mesmo aviso de confirmação, recebido mais de uma vez, tem efeito uma vez só. | ADR-0008 |
| RN-PAG-07 | Um Pagamento aprovado ou estornado nunca volta para pendente. | ADR-0008 |
| RN-PAG-08 | Se um Pagamento for aprovado depois de o Pedido ter sido cancelado, ou se um segundo Pagamento for aprovado num Pedido já Pago, o Status do Pedido não muda e o valor desse Pagamento é estornado automaticamente. | D-15, D-54, ADR-0009 |
| RN-PAG-09 | O sistema nunca guarda número completo de cartão nem CVV. Do cartão ficam só a bandeira e os 4 últimos dígitos. | ADR-0003, RNF-SEG-15 |
| RN-PAG-10 | Quando há parcelamento, a loja mostra o preço à vista em destaque, o número de parcelas, o valor de cada uma e o total. A loja nunca mostra o preço só em parcelas. | D-13, Lei 10.962, Decreto 5.903 art. 9º |

## RN-CAN: Cancelamento e Estorno

| ID | Regra | Origem |
|---|---|---|
| RN-CAN-01 | O Cliente pode cancelar o próprio Pedido em Aguardando Pagamento, Pago ou Em Separação. O Administrador pode cancelar qualquer Pedido antes de Enviado. | D-09 |
| RN-CAN-02 | O cancelamento pelo Administrador exige motivo, que vai para o Histórico do Pedido. | D-09 |
| RN-CAN-03 | Cancelar um Pedido Pago ou Em Separação gera um Estorno do valor total pago, pelo mesmo meio do Pagamento. O Estorno é idempotente: o total estornado nunca passa do valor pago. | D-09, ADR-0007 |
| RN-CAN-04 | O Operador Logístico não cancela Pedidos. Um problema na separação vira Ocorrência (RN-LOG-02). | D-09, D-17 |
| RN-CAN-05 | Ninguém cancela um Pedido Enviado ou Entregue. A tela do Pedido mostra a política legal de arrependimento de 7 dias, mas a devolução física está fora do escopo. | D-09, D-13, CDC art. 49 |
| RN-CAN-06 | Todo cancelamento devolve o Estoque (RN-EST-04) e o uso do Cupom (RN-PRC-14). | D-06, D-09 |

## RN-LOG: Logística

| ID | Regra | Origem |
|---|---|---|
| RN-LOG-01 | Para marcar um Pedido como Enviado, o Operador Logístico escolhe a Transportadora (Correios, Jadlog, Loggi ou Entrega própria) e informa o Código de Rastreio. Depois que o Pedido passa a Enviado, a Transportadora e o Código de Rastreio não podem ser corrigidos. | D-18, D-62 |
| RN-LOG-02 | O Operador Logístico pode abrir uma Ocorrência num Pedido Pago ou Em Separação. A Ocorrência tem tipo (estoque divergente, avaria ou endereço inválido) e descrição. | D-17 |
| RN-LOG-03 | Abrir uma Ocorrência não muda o Status, mas impede que o Pedido avance enquanto ela estiver aberta. | D-17 |
| RN-LOG-04 | Só o Administrador resolve uma Ocorrência, de uma de duas formas: liberando a separação, o que exige uma observação, ou cancelando o Pedido (RN-CAN-02). | D-17 |
| RN-LOG-05 | O Operador Logístico marca Entregue à mão. Não há consulta automática de rastreio. | D-18 |
| RN-LOG-06 | Um Pedido conta como atrasado quando está Pago ou Em Separação há mais de 2 dias úteis. | D-28 |

## RN-AVA: Avaliação

| ID | Regra | Origem |
|---|---|---|
| RN-AVA-01 | Um Cliente só pode avaliar um Produto se tiver um Pedido Entregue com aquele Produto. | Glossário, D-12 |
| RN-AVA-02 | Cada Cliente tem no máximo uma Avaliação por Produto, mesmo que compre o Produto mais de uma vez. | D-12 |
| RN-AVA-03 | A Avaliação tem nota inteira de 1 a 5 e um comentário opcional de até 2.000 caracteres. Ela é publicada na hora, e o autor pode editá-la. | D-12 |
| RN-AVA-04 | O Administrador pode ocultar uma Avaliação, informando o motivo. Uma Avaliação oculta não conta para a nota média. | D-12 |
| RN-AVA-05 | O autor continua vendo a própria Avaliação depois que ela é ocultada, com a indicação de oculta e o motivo. | UC-COM-07 |

## RN-CON: Contas e acesso

| ID | Regra | Origem |
|---|---|---|
| RN-CON-01 | Cada Usuário tem exatamente um papel: Cliente, Administrador ou Operador Logístico. | Glossário |
| RN-CON-02 | O cadastro de Cliente pede nome, CPF, e-mail, telefone e senha. O CPF precisa ter dígitos verificadores válidos e é único entre os Clientes. O e-mail é único entre todos os Usuários, de qualquer papel. | D-33 |
| RN-CON-03 | A senha tem de 8 a 64 caracteres para Cliente e de 12 a 64 para Administrador e Operador Logístico. Não há regra de composição, e a senha é recusada se estiver numa lista de senhas vazadas. | D-01, ADR-0010 |
| RN-CON-04 | O Cliente precisa verificar o e-mail antes do primeiro Pedido. | D-04 |
| RN-CON-05 | O primeiro Administrador é criado na instalação (seed) e, como as outras contas de Administrador e de Operador Logístico criadas por um Administrador, começa com senha temporária que precisa ser trocada no primeiro acesso. | D-19, D-51, Glossário |
| RN-CON-06 | Contas nunca são excluídas fisicamente. O Administrador só desativa contas internas (Administrador e Operador Logístico); o Cliente sai da loja pela exclusão de conta (RN-LEG-05). Uma conta desativada ou excluída não entra e perde as sessões abertas. | D-19, D-50, ADR-0010 |
| RN-CON-07 | Um Administrador não pode desativar a própria conta, e o sistema sempre mantém pelo menos um Administrador ativo. | D-19 |
| RN-CON-08 | Um Cliente só vê e altera os próprios Pedidos, Endereços, Carrinho, Lista de Desejos e Avaliações. | RNF-SEG-01 |
| RN-CON-09 | Logout encerra a sessão atual; a troca de senha pelo próprio Usuário mantém a sessão atual e encerra as outras; recuperação de senha, redefinição de senha pelo Administrador, mudança de papel, desativação e exclusão da conta encerram todas as sessões do Usuário. | D-02, D-41, ADR-0010 |
| RN-CON-10 | Depois de 5 tentativas de login erradas para o mesmo e-mail em 15 minutos, novas tentativas para esse e-mail ficam bloqueadas por 15 minutos. | UC-CON-03, RNF-SEG-14 |
| RN-CON-11 | O link de verificação de e-mail vale por 24 horas e uma vez só. Um novo envio invalida o anterior e só pode ser pedido uma vez a cada 60 segundos. | UC-CON-02 |
| RN-CON-12 | O link de recuperação de senha vale por 30 minutos e uma vez só. Para o mesmo e-mail, no máximo 3 links são enviados a cada 15 minutos. Concluir uma recuperação de senha invalida todos os outros links de recuperação abertos do Usuário. | UC-CON-04, D-47, RNF-SEG-13 |
| RN-CON-13 | As respostas de cadastro, login e recuperação de senha nunca revelam se um e-mail ou um CPF já tem conta na loja. | UC-CON-01, UC-CON-03, UC-CON-04 |

## RN-NOT: Notificação

| ID | Regra | Origem |
|---|---|---|
| RN-NOT-01 | O Cliente recebe uma Notificação a cada mudança de Status dos seus Pedidos, a cada Pagamento recusado e quando um Estorno é concluído (`ESTORNO_CONCLUIDO`). | D-27, D-59 |
| RN-NOT-02 | Os Operadores Logísticos recebem uma Notificação a cada Pedido que passa a Pago. | D-27 |
| RN-NOT-03 | Os Administradores recebem uma Notificação quando um Produto chega ao Estoque Mínimo (RN-EST-06) e quando uma Ocorrência é aberta. | D-27 |
| RN-NOT-04 | A Notificação existe só dentro do app e pode ser marcada como lida. O e-mail é usado só para verificação de cadastro e recuperação de senha. | D-04, D-27 |

## RN-LEG: Obrigações legais e dados pessoais

| ID | Regra | Origem |
|---|---|---|
| RN-LEG-01 | Toda página da loja dá acesso à identificação da loja: razão social, CNPJ (fictícios), endereço e contato. | D-13, D-40, Decreto 7.962 art. 2º |
| RN-LEG-02 | O preço à vista aparece em destaque junto ao Produto. | D-13, Lei 10.962 art. 2º |
| RN-LEG-03 | A loja exibe a política de arrependimento de 7 dias e a garantia legal de 90 dias. | D-13, CDC art. 26 e 49 |
| RN-LEG-04 | O Cliente pode exportar seus dados pessoais. | D-14, LGPD art. 18 |
| RN-LEG-05 | O Cliente pode pedir a exclusão da conta. Os dados pessoais da conta são anonimizados, e os Pedidos, com o Endereço de Entrega gravado em cada um, ficam guardados por 5 anos. | D-14, LGPD art. 16, CTN art. 173 |
| RN-LEG-06 | O consentimento é pedido só para comunicação de marketing, e o Cliente pode retirá-lo a qualquer momento. | D-14, LGPD art. 8º |
| RN-LEG-07 | O Cliente pode gerar uma nova exportação dos seus dados no máximo uma vez a cada 24 horas. Fica guardada só a exportação mais recente de cada Cliente (apagando a anterior ao gerar uma nova), e a exclusão da conta apaga essa exportação. | UC-CON-08, D-66 |
| RN-LEG-08 | A conta só pode ser excluída quando todos os Pedidos do Cliente estiverem Entregues ou Cancelados. Depois da exclusão, as Avaliações dele aparecem como de "Cliente". | UC-CON-09 |

## Fora do escopo

Estes itens foram excluídos de propósito. Cada um tem justificativa, para que a ausência não seja lida como esquecimento.

| Item | Justificativa | Origem |
|---|---|---|
| Devolução física e logística reversa | Exigiria um fluxo de coleta e conferência que não cabe no trabalho. A política de 7 dias é exibida (RN-CAN-05). | D-13 |
| Emissão real de NF-e | Exige CNPJ real, inscrição estadual, certificado ICP-Brasil e integração com a SEFAZ. | D-13 |
| SAC com chamados | Há só uma página de contato estática (RN-LEG-01). | D-13, D-40 |
| Extravio depois de Enviado | Exigiria integração com a Transportadora. | D-17 |
| Juros no parcelamento e cálculo de CET | Todo parcelamento é sem juros (RN-PAG-02). | D-07 |
| Desconto no PIX | Criaria mais uma regra de combinação com Cupom. | D-07 |
| Segundo fator (TOTP) | Fica como evolução, com a justificativa na ADR-0010. | D-01 |
| Filtro por Especificação | Pede um modelo de atributos por Categoria. | D-20 |
| Expurgo automático de Pedidos após 5 anos | Os Pedidos ficam guardados por 5 anos por obrigação fiscal (RN-LEG-05), mas o expurgo automático depois desse prazo fica fora do MVP. | D-67 |
