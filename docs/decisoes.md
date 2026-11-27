# Registro de decisões do grilling

Decisões de produto tomadas nas rodadas de grilling. Na fase de escrita, cada uma vira regra de negócio (RN), requisito (RF/RNF) ou ADR, e este arquivo aponta para onde ela foi parar. As decisões de arquitetura ficam em `docs/adr/`.

## Rodada 1 (2026-11-26)

| # | Decisão | Destino |
|---|---|---|
| D-01 | Senha: 8 caracteres no mínimo para o Cliente e 12 para as contas internas, com lista de senhas vazadas, sem regra de composição e até 64 caracteres. TOTP fora do MVP. | ADR-0010 |
| D-02 | Sessão: JWT de acesso de 15 min e token de renovação rotativo de 7 dias. Logout, troca de senha e mudança de papel revogam a sessão (atualizada em D-41: troca de senha mantém a sessão atual e encerra as outras; recuperação encerra todas). | ADR-0010 |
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
| D-29 | O ambiente local roda com Docker Compose (PostgreSQL 18 conforme D-64, API, web e Mailpit). O GitHub Actions roda lint, testes e a validação do `openapi.yaml` em cada PR. O deploy de demonstração é opcional. | RNF |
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

## Rodada 4: pendências da documentação (2026-11-27)

Decisões sobre as pendências de [`pendencias.md`](pendencias.md). Cada uma fecha o `P-nn` correspondente.

| # | Pendência | Decisão | Destino |
|---|---|---|---|
| D-41 | P-01 | A troca de senha pelo próprio Usuário mantém a sessão atual e encerra as outras. A recuperação de senha encerra todas. | RN-CON-09, ADR-0010, D-02, RNF-SEG-10 |
| D-42 | P-02 | Depois do login a partir do Carrinho, o Cliente volta ao Carrinho se a união mudou alguma coisa (RN-CAR-05). Se não mudou nada, segue para o Endereço de Entrega. | UC-CAR-01, RNF-INT-10 |
| D-43 | P-03 | O MVP roda uma instância da API. Entregar SSE entre instâncias (`LISTEN/NOTIFY`) fica como evolução. O `SKIP LOCKED` da ADR-0009 continua, como proteção. | UC-SIS-04, RNF-FLX-05, ADR-0008 |
| D-44 | P-04 | Idempotência com `pg_try_advisory_xact_lock` sobre `(usuario_id, chave)` numa única transação, sem o estado `EM_ANDAMENTO`. | ADR-0007, modelo de dados |
| D-45 | P-05 | Os eventos publicados do outbox ficam guardados por 24 horas para o `Last-Event-ID`. | modelo de dados, UC-SIS-04 |
| D-46 | P-06 | A conclusão do Estorno chega sempre por webhook do gateway, para todos os meios. O Estorno fica Solicitado até o webhook. | UC-SIS-03, fluxos, contrato |
| D-47 | P-07 | Concluir uma recuperação de senha invalida todos os outros links de recuperação abertos do Usuário. | RN-CON-12 |
| D-48 | P-08 | Janela de tolerância de 10 s na renovação concorrente: o mesmo token de renovação apresentado de novo dentro dela recebe o mesmo par novo, sem revogar a sessão. | ADR-0010, RNF-SEG-10 |
| D-49 | P-09 | O JWT de acesso leva o `sessao_id`, e a API confere a sessão a cada requisição. A revogação vale na hora. | ADR-0010, RNF-SEG-09 |
| D-50 | P-10 | O Administrador só desativa contas internas. O Cliente sai da loja pela exclusão de conta (UC-CON-09). | RN-CON-06 |
| D-51 | P-11 | O primeiro Administrador, criado pelo seed, também precisa trocar a senha no primeiro acesso. | RN-CON-05 |
| D-52 | P-12 | Limites de taxa: 10 aplicações de Cupom por minuto, 10 criações de Pedido por minuto, 5 conexões SSE simultâneas por Usuário e 300 requisições por minuto por Usuário ou IP. | RNF-SEG-14 |
| D-53 | P-13 | Webhook com valor diferente do Pagamento: o evento é gravado como recebido, a resposta é `200`, o Pagamento não é aprovado e o erro vai para o log com `correlationId`. | UC-SIS-01 |
| D-54 | P-14 | Um segundo Pagamento aprovado num Pedido já Pago é estornado automaticamente, como na RN-PAG-08. | RN-PAG-08, UC-SIS-01 |
| D-55 | P-15 | O Pagamento confirmado depois do cancelamento passa de Expirado ou Cancelado para Aprovado e depois para Estornado. | fluxos, modelo de dados |
| D-56 | P-16 | O job de expiração marca o Pagamento pendente como Expirado na mesma transação que cancela o Pedido. | ADR-0009, UC-SIS-02 |
| D-57 | P-17 | Um Estorno pendente ou com falha é tentado de novo por um job a cada minuto, com `FOR UPDATE SKIP LOCKED` e sem limite de tentativas. O detalhe do Pedido no painel (UC-ADM-08) mostra os Estornos com falha. | UC-SIS-03, UC-ADM-08 |
| D-58 | P-18 | No simulador, o Estorno de boleto não pede dados bancários. A coleta fica documentada como necessária para um gateway real. | UC-SIS-03 |
| D-59 | P-19 | O Cliente recebe uma Notificação quando o Estorno é concluído. | RN-NOT-01 |
| D-60 | P-20 | O relay do outbox roda a cada 1 segundo, em lotes de até 50 eventos. | ADR-0008, UC-SIS-04 |
| D-61 | P-21 | Sem efeito: com a D-44 não existe estado `EM_ANDAMENTO`, e a queda da conexão libera o lock. | — |
| D-62 | P-22 | A Transportadora e o Código de Rastreio não podem ser corrigidos depois de Enviado. | RN-LOG-01 |
| D-63 | P-23 | O rodapé institucional e a página de contato não têm caso de uso próprio e ficam vinculados ao UC-CAT-01 e ao UC-CAT-02. | RF-LEG-01 |
| D-64 | P-24 | PostgreSQL 18 no Docker Compose, com `DEFAULT uuidv7()` nas migrações. | modelo de dados, D-29 |
| D-65 | P-25 | O nome de Categoria é único entre Categorias irmãs, sem diferenciar maiúsculas de minúsculas. | RN-CAT-03, modelo de dados |
| D-66 | P-26 | Fica guardada só a exportação de dados mais recente de cada Cliente, e a exclusão da conta apaga essa exportação. | RN-LEG-07 |
| D-67 | P-27 | O expurgo dos Pedidos depois de 5 anos fica fora do MVP. | regras de negócio, fora do escopo |
| D-68 | P-28 | Módulos do NestJS: Auth (sessão), Conta (dados, Endereços, LGPD e consentimento), Integrações (e-mail e ViaCEP), Notificações (inclui o SSE) e Administração (painel). | fluxos, arquitetura |
| D-69 | P-29 | Teste de carga com o k6: 20 usuários virtuais durante 2 minutos. | RNF-DES-02, RNF-DES-03 |
| D-70 | P-30 | Dois papéis no PostgreSQL desde o desenvolvimento: o dono do esquema, que roda as migrações, e o papel da API, só com DML. Um script de inicialização do Docker Compose cria os dois. | RNF-SEG-21, ADR-0011 |
| D-71 | P-31 | A guarda dos registros de acesso por 6 meses (Marco Civil art. 15) fica documentada como obrigação legal, e a implementação vai para a evolução. | RNF-SEG-18 |
