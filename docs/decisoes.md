# Registro de decisões do grilling

Decisões de produto tomadas nas rodadas de grilling. Na fase de escrita, cada uma vira regra de negócio (RN), requisito (RF/RNF) ou ADR, e este arquivo aponta para onde ela foi parar. As decisões de arquitetura ficam em `docs/adr/`.

## Rodada 1 (2026-11-26)

| # | Decisão | Destino |
|---|---|---|
| D-01 | Senha: 8 caracteres no mínimo para o Cliente e 12 para as contas internas, com lista de senhas vazadas, sem regra de composição e até 64 caracteres. TOTP fora do MVP. | ADR-0010 |
| D-02 | Sessão: JWT de acesso de 15 min e token de renovação rotativo de 7 dias. Logout, troca de senha e mudança de papel revogam a sessão. | ADR-0010 |
| D-03 | Cookie `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`, com checagem de `Origin` nas mutações. | ADR-0010 |
| D-04 | E-mail só para recuperação de senha e verificação de cadastro (Mailpit em desenvolvimento). O e-mail precisa estar verificado antes do primeiro Pedido. Os avisos de Pedido são só Notificação no app. | RN / RF |
| D-05 | O Carrinho do Visitante fica no banco, identificado por cookie httpOnly do BFF, e expira em 30 dias sem uso. No login, os carrinhos se unem: quantidades repetidas são somadas até o limite do Estoque, e um aviso mostra o que mudou. | RN / RF |
| D-06 | No máximo um Cupom por Pedido. Cada Cupom diz se acumula com Promoção; se não acumular, vale só sobre os itens sem Promoção. O Cupom nunca incide sobre o Frete. A ordem do cálculo é subtotal → Promoções → Cupom → Frete. O uso do Cupom é devolvido quando o Pedido é cancelado. | RN |
| D-07 | Até 12x sem juros, com parcela mínima de R$ 50,00. Desconto no PIX fora do MVP. | RN |
| D-08 | O Prazo de Pagamento conta a partir da criação do Pedido e não é renovado: 30 min para PIX e cartão, 3 dias para boleto. Depois de uma recusa, o Cliente pode tentar outro cartão ou PIX dentro do tempo que resta. Cada tentativa é um novo Pagamento. Não é possível trocar para boleto depois da criação. | RN |
| D-09 | Cancelamento: o Cliente cancela em Aguardando Pagamento, Pago e Em Separação, com Estorno automático se já estiver pago. O Administrador cancela em qualquer Status antes de Enviado, com motivo obrigatório. O Operador Logístico não cancela: ele sinaliza o problema ao Administrador. Ninguém cancela depois de Enviado. | RN |
| D-10 | Limites: no máximo 5 unidades de um mesmo Produto por Pedido e 3 Pedidos em Aguardando Pagamento por Cliente. O Administrador pode mudar os dois. | RN |
| D-11 | Frete grátis quando o subtotal, já com Promoções e Cupom, passa de R$ 299,00 (valor que o Administrador pode mudar). São 10 Regiões de Frete, cada uma com faixas de peso e prazo em dias úteis, editadas pelo Administrador. | RN |
| D-12 | Uma Avaliação por Produto por Cliente, só depois de um Pedido Entregue com aquele Produto. Nota de 1 a 5, comentário opcional, publicação imediata e edição pelo autor. O Administrador pode ocultá-la, informando o motivo. | RN |
| D-13 | Obrigações legais implementadas: identificação da loja, preço à vista em destaque, tela de revisão antes de fechar a compra e comprovante, e cancelamento com Estorno. A garantia legal de 90 dias é só informada. Ficam fora do escopo, com justificativa: devolução física (a política de 7 dias é exibida), NF-e real e SAC completo. | RN / escopo |
| D-14 | LGPD: o Cliente exporta os dados e pede a exclusão. A exclusão anonimiza os dados pessoais da conta, mas os Pedidos e o endereço gravado em cada um ficam guardados por 5 anos. O consentimento só é pedido para marketing. | RN / RNF |
| D-15 | Se um pagamento chegar depois de o Pedido ser cancelado por prazo, o Pedido não volta e o valor é estornado. | ADR-0009 |
| D-16 | O Next gera a `Idempotency-Key` quando a tela de revisão abre e a reaproveita nas novas tentativas. | ADR-0007 |

## Rodada 2 (2026-11-26)

| # | Decisão | Destino |
|---|---|---|
| D-17 | O Operador Logístico registra uma Ocorrência no Pedido (estoque divergente, avaria, endereço inválido). Ela notifica os Administradores e não muda o Status. O Administrador a resolve cancelando o Pedido ou liberando a separação. Extravio depois de Enviado fica fora do escopo. | RN / glossário |
| D-18 | Para marcar Enviado, o Operador escolhe a Transportadora numa lista fixa (Correios, Jadlog, Loggi, Entrega própria) e informa o Código de Rastreio. Entregue é marcado à mão, sem consulta automática de rastreio. | RN / glossário |
| D-19 | O primeiro Administrador vem de um seed (variáveis de ambiente). As outras contas internas são criadas por um Administrador, com senha temporária trocada no primeiro acesso. Contas são desativadas, nunca excluídas. Um Administrador não desativa a própria conta, e sempre existe pelo menos um Administrador ativo. | RN |
| D-20 | Busca com o full-text do PostgreSQL em português, sem diferenciar acentos, mais `pg_trgm`. Filtros: Categoria, marca, faixa de preço, nota média e "em estoque". Ordenação: relevância, menor preço, maior preço, mais bem avaliados e novidades. As Especificações não viram filtro no MVP. | RF / RNF |
| D-21 | Comparação de até 4 Produtos da mesma Categoria, pelas Especificações. A seleção fica só no navegador. | RF |
| D-22 | Até 8 imagens por Produto (JPEG, PNG ou WebP, até 5 MB), convertidas para WebP com o `sharp` e salvas com nome UUID em disco local, atrás de uma interface de armazenamento. O navegador as recebe pelo Next em `/imagens/...`. | RF / RNF |
| D-23 | O ORM é o TypeORM, com migrações escritas à mão e `synchronize` desligado. | ADR-0011 |
| D-24 | A API consulta o ViaCEP para preencher o endereço, com digitação manual se ele falhar. A Região de Frete sai do primeiro dígito do CEP, calculada localmente. | RN / RF |
| D-25 | O Carrinho não guarda preço e avisa quando o preço mudou. Se o preço, a Promoção ou o Estoque mudarem entre a revisão e o "Finalizar", a API responde `409` com os novos totais e o Cliente confirma de novo. | RN |
| D-26 | A Promoção define o preço promocional final, sem períodos sobrepostos para o mesmo Produto. O Cupom percentual pode ter um teto de desconto em reais. | RN |
| D-27 | Notificações: o Cliente recebe cada mudança de Status e o aviso de Pagamento recusado. O Operador recebe cada novo Pedido Pago. O Administrador recebe o aviso de Estoque Mínimo e de Ocorrência aberta. Todas têm marcação de lida e chegam por SSE. | RN / RF |
| D-28 | O painel do Administrador mostra receita do dia e do mês, Pedidos por Status, ticket médio, Produtos abaixo do Estoque Mínimo e Pedidos Pagos há mais de 2 dias úteis sem envio. A taxa de conversão fica de fora. | RF |
| D-29 | O ambiente local roda com Docker Compose (PostgreSQL, API, web e Mailpit). O GitHub Actions roda lint, testes e a validação do `openapi.yaml` em cada PR. O deploy de demonstração é opcional. | RNF |
| D-30 | Rotas com prefixo `/v1`. Paginação por `page` e `size` (no máximo 50), com o total de itens na resposta. | RNF / contrato |

## Rodada 3 (2026-11-26)

| # | Decisão | Destino |
|---|---|---|
| D-31 | Todo Produto pertence a exatamente uma Subcategoria. Uma Categoria ou Subcategoria só pode ser excluída se estiver vazia; pode ser renomeada e reordenada. | RN |
| D-32 | Campos obrigatórios do Produto: nome, marca, descrição, preço, Subcategoria, peso em gramas e Estoque Mínimo (padrão 5). Para ser ativado, o Produto precisa de pelo menos 1 imagem. A garantia contratual em meses é opcional, e não há dimensões. | RN |
| D-33 | Cadastro do Cliente: nome, CPF (com validação dos dígitos e um por conta), e-mail único, telefone e senha. Até 5 Endereços de Entrega, um deles padrão. | RN |
| D-34 | Lista de Desejos com até 100 Produtos. Um Produto Desativado aparece como "indisponível". Sem aviso de preço. | RN |
| D-35 | Acessibilidade WCAG 2.2 AA, testada com o axe nos testes de ponta a ponta. | RNF |
| D-36 | LCP ≤ 2,5 s (percentil 75) na home, na listagem e na página de Produto. Na API, p95 ≤ 300 ms nas leituras de catálogo e ≤ 800 ms na criação de Pedido, com 10 mil Produtos de exemplo. | RNF |
| D-37 | Só pt-BR e BRL. Datas guardadas em UTC e mostradas em `America/Sao_Paulo`. As 2 últimas versões de Chrome, Firefox, Safari e Edge, mobile-first a partir de 360 px. | RNF |
| D-38 | Testes: Vitest no front e Jest no NestJS, testes de ponta a ponta da API contra PostgreSQL real, validação de contrato contra o `openapi.yaml`, e Playwright nos fluxos críticos (compra com PIX, cartão recusado e nova tentativa, cancelamento com Estorno, disputa pela última unidade). Sem meta de cobertura. | RNF |
| D-39 | Logs em JSON com `correlationId` repassado do BFF para a API, ocultando senhas e tokens. Sem APM no MVP. | RNF |
| D-40 | Página de contato estática com e-mail, telefone e horário fictícios e os textos legais. Sem formulário nem chamados. | RF / escopo |
