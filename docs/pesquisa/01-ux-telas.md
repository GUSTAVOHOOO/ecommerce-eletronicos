# UX, Telas e Fluxos para E-Commerce de Eletrônicos no Brasil

Projetar uma loja virtual própria de eletrônicos no Brasil exige conciliar evidências empíricas de usabilidade — Baymard Institute, Nielsen Norman Group (NN/g), web.dev e W3C — com práticas locais de compra de alto valor, como Frete por CEP, parcelamento em até 12x, PIX e boleto [1, 10, 19, 22, 23, 24]. Benchmarks de larga escala indicam 70,22% de abandono médio de Carrinho, 51% de páginas de Produto e 75% de sites mobile com desempenho medíocre ou inferior, enquanto ajustes focados apenas no checkout elevam a conversão em até 35,26% [1, 4, 7].

## Inventário de telas

A loja pública e a área do Cliente devem equilibrar descoberta rápida em catálogos técnicos, transparência de preço e Frete desde o início da jornada e conformidade mobile-first e WCAG 2.2 nível AA [4, 7, 19, 21]. Como o tráfego móvel responde por cerca de três quartos das visitas de varejo online, todas as telas adotam alvos de toque mínimos de **48×48 px** (~9 mm) com espaçamento de **8 px**, formulários em coluna única, HTML semântico nativo e contraste **WCAG 2.2 AA** [7, 19, 20, 21].

### 1. Home

- **Componentes obrigatórios:** cabeçalho com marca, busca proeminente com botão explícito de envio (27% dos sites mobile omitem o botão e frustram usuários) [7], menu de Categorias e Subcategorias (dois níveis) com opção *Ver Todos* em cada nível (ausente em 42% dos sites mobile) [7] e acesso direto ao Carrinho com contador e à conta do Usuário [18]. O corpo exibe vitrines de Produtos e Promoções vigentes (preço regular e promocional), acompanhadas de rodapé com políticas de Frete, cancelamento e suporte [8].
- **Componentes recomendados:** barra de benefícios (regra de frete grátis, até 12x no cartão e PIX instantâneo), atalhos visuais para Categorias de eletrônicos, blocos de mais vendidos/lançamentos e destaque do escopo ativo na navegação [7, 9].
- **Mobile-first e acessibilidade:** evitar carrosséis automáticos sem pausa, usar landmarks (`header`, `nav`, `main`, `footer`) e navegação integral por teclado [21]. Em Amazon, Mercado Livre e KaBuM!, a barra de busca domina o topo móvel enquanto Categorias ficam em gaveta com escopo destacado [7, 8].

### 2. Busca

- **Componentes obrigatórios:** `<form>` semântico com `enterkeyhint="search"` [19], autocomplete tolerante a erros de digitação e abreviações (28% dos sites mobile falham em erros simples e 54% em abreviações/símbolos técnicos) [7, 8], suporte a buscas exatas por modelo, tipo de Produto, Especificação, caso de uso, compatibilidade e conteúdo não-produto (como política de cancelamento) [8], contagem de resultados, filtros, ordenação e tela de zero resultados com sugestões de correção e Categorias populares [5, 8].
- **Componentes recomendados:** sugestões de escopo por Categoria no autocomplete, buscas recentes, redirecionamento automático quando a consulta equivale exatamente a uma Categoria e resultados de ajuda para consultas de suporte (usadas por 34% dos usuários) [8].
- **Mobile-first e acessibilidade:** anunciar resultados e sugestões com `aria-live`, manter botão explícito de limpar e enviar consulta e preservar o termo digitado para refinamento [7, 20, 21].

### 3. Listagem e Categoria com filtros e facetas

- **Componentes obrigatórios:** trilha de navegação (*breadcrumb*) de Categoria/Subcategoria [7], facetas técnicas de eletrônicos (marca, preço, média de Avaliações, estoque e Especificações da Categoria) com seleção múltipla via checkboxes (14% dos sites ainda bloqueiam combinação de valores) [6, 9, 13] e resumo visível de filtros aplicados com remoção individual e *Limpar todos* (omitido em 20% no desktop e 66% no mobile) [7, 9]. A listagem inclui ainda as quatro ordenações essenciais (preço, avaliação, mais vendidos e lançamentos — ausentes em conjunto em 69% dos sites) [9], cartões completos de Produto (imagem, título, nota/Avaliações, preço regular/Promoção, parcelamento e estoque) e paginação ou botão *Carregar Mais* com contador [9, 17].
- **Componentes recomendados:** acesso a pelo menos três miniaturas no cartão (80% dos sites falham) [9], checkbox *Comparar* para tabela comparativa dinâmica [12], barra lateral no desktop (superior a barras horizontais quando há mais de 8 facetas) [9] e gaveta (*drawer*) mobile com contagem prévia de resultados [7, 13].
- **Mobile-first e acessibilidade:** preferir paginação ou *Carregar Mais* ao scroll infinito contínuo para preservar posição no retorno (*pogo-sticking*), acesso ao rodapé, teclado e dados móveis [17]; manter filtros aplicados acima da lista sem saltos de layout [7, 9].

### 4. Página de Produto (PDP)

- **Componentes obrigatórios:** nome descritivo, galeria multiângulo com miniaturas visíveis e *zoom* funcional [4, 10], bloco de compra acima da dobra com preço, Promoção, parcelamento em até 12x, status de estoque antes da adição ao Carrinho [10], calculadora de Frete por CEP pela Região de Frete e peso (padrão de Mercado Livre, Magazine Luiza, KaBuM! e Fast Shop) e botão *Adicionar ao Carrinho* com feedback persistente [10]. Abaixo da dobra, apresentar descrição objetiva, tabela de **Especificações** padronizadas (nome/valor agrupados por tema) [4, 10] e seção de **Avaliações** com nota agregada junto ao título, distribuição por estrelas, filtros por nota e comentários positivos e negativos [10].
- **Componentes recomendados:** botão para **Lista de Desejos** [10, 15], comparação lado a lado de Produtos da mesma Categoria (até 5 itens no desktop e 2 no mobile, com cabeçalhos fixos e opção *Destacar diferenças*, como em Apple Store e Best Buy) [12], carrossel unificado com todas as fotos enviadas por Clientes em Avaliações (ausente em 57% dos sites mobile) [7], *tooltips* traduzindo jargões técnicos para uso real (prática da Amazon) [12] e bloco enxuto de acessórios compatíveis [10].
- **Mobile-first e acessibilidade:** substituir abas horizontais (evitadas por esconderem conteúdo em 29% das lojas) por seções verticais ou acordeões com `aria-expanded`, tabela de Especificações em coluna única com linhas alternadas e textos alternativos descritivos [4, 10, 21].

### 5. Carrinho

- **Componentes obrigatórios:** página dedicada de Carrinho completo — nunca apenas minicarrinho, pois o Carrinho funciona como provador e memória externa [11, 15] — com miniatura legível, link direto para a página do Produto, preço unitário e subtotal, ajuste de quantidade com atualização imediata sem botão *Atualizar* [18], botão explícito *Remover* além de aceitar quantidade zero [11, 18], checagem de estoque, calculadora de Frete por CEP com progresso para frete grátis, entrada de **Cupom** com reflexo imediato no total [16], resumo transparente de custos e CTA explícito *Ir para o Checkout* [3, 11].
- **Componentes recomendados:** ação *Mover para Lista de Desejos* por item [15], aviso ao Visitante de que o Carrinho será unido ao entrar na conta [18] e exibição clara da economia de Promoções [16].
- **Mobile-first e acessibilidade:** tocar no ícone do Carrinho mobile deve abrir diretamente a página do Carrinho sem minicarrinho intermediário [18]; anunciar mudanças de total via `aria-live="polite"` [21].

### 6. Checkout

- **Componentes obrigatórios:** layout encapsulado sem navegação global ou promoções [3, 19], indicador linear de progresso 1:1 (1. Identificação, 2. Endereço de Entrega e Frete, 3. Pagamento, 4. Revisão) com etapas anteriores clicáveis [3, 19], seleção/cadastro de **Endereço de Entrega** com autopreenchimento por CEP e validação (ausente em 54% dos sites mobile) [7, 18] e opções de **Frete** exibindo valor e data estimada [2, 3]. Inclui ainda aplicação de **Cupom** antes do pagamento [16], seletor de **Pagamento** (PIX, cartão em até 12x com tabela clara de parcelas e boleto) exibindo apenas campos do método ativo [3, 22, 24], resumo do Pedido no topo em telas móveis [18], validação inline com mensagens adaptativas (ausentes em 93%–98% dos sites) preservando dados em caso de erro [3, 7, 19] e CTA explícito *Finalizar Pedido* desativado somente após o clique [3, 19].
- **Componentes recomendados:** campo único de nome completo (`autocomplete="name"`), marcação explícita de campos obrigatórios e opcionais [3, 19], link *Editar* direto na revisão para corrigir etapas anteriores e selos discretos de segurança junto ao cartão [3].
- **Cadastro e número de etapas:** embora Baymard e web.dev registrem 18% de abandono evitável por cadastro obrigatório e indiquem compra sem login como padrão [1, 3, 19], em domínios onde apenas o Cliente pode finalizar Pedidos o impacto é mitigado com login/cadastro enxuto e retorno exato ao checkout [3, 18]. Quanto às etapas, reduzir a quantidade de campos pesa mais do que consolidar tudo em uma página: 12–14 elementos (7–8 campos) em fluxo linear ou acordeão com resumos recolhidos superam páginas únicas densas (média de mercado: 23,48 elementos) [1, 3].
- **Mobile-first e acessibilidade:** usar `<form>`, `<label for>`, `inputmode="numeric"` (em vez de `type="number"`), `autocomplete` estável (`postal-code`, `street-address`, `cc-number`, `cc-exp`), `enterkeyhint="next"`/`"done"`, campos abertos em vez de dropdowns longos para UF e validade, e rótulos independentes de contexto quando o teclado virtual cobre 50%–80% da tela [18, 19, 21].

### 7. Confirmação do Pedido

- **Componentes obrigatórios:** número do Pedido, Status do Pedido inicial (`Aguardando Pagamento` ou `Pago`), resumo congelado de itens, desconto de Cupom, Frete, Endereço de Entrega e prazo, instruções imediatas do Pagamento (QR code + *Pix Copia e Cola* com contador de 30 minutos no PIX; linha digitável copiável, download de PDF e vencimento de 3 dias no boleto) [22, 23, 24] e link direto para *Meus Pedidos* [3].
- **Componentes recomendados:** aviso sobre Notificações em tempo real na conta e resumo da política de cancelamento antes do envio [3].
- **Mobile-first e acessibilidade:** destacar o botão *Copiar código PIX* ou *Copiar linha digitável* acima do QR code em celulares, com feedback visual e `aria-live` [21, 22, 23].

### 8. Meus Pedidos (Histórico do Pedido e Código de Rastreio)

- **Componentes obrigatórios:** lista cronológica filtrável por Status do Pedido e página de detalhe com **Histórico do Pedido** em linha do tempo dos seis estados (`Aguardando Pagamento`, `Pago`, `Em Separação`, `Enviado`, `Entregue`, `Cancelado`) com data e observação [3, 22]. Exibe ainda Código de Rastreio copiável quando `Enviado`, detalhamento financeiro e ações contextuais (ver QR code/boleto ou tentar novo cartão em `Aguardando Pagamento`, cancelar antes do envio e avaliar Produto quando `Entregue`) [22, 24].
- **Componentes recomendados:** atualização em tempo real do Status do Pedido e Notificações sem recarregar a página, busca por número/Produto e indicador de **Estorno** em Pedidos pagos cancelados [22].
- **Mobile-first e acessibilidade:** linha do tempo vertical em telas estreitas e combinação de cor, ícone e texto para estados (WCAG 2.2) [21].

### 9. Endereços de Entrega

- **Componentes obrigatórios:** lista de Endereços de Entrega do Cliente com marcação de principal, ações de criar, editar, definir padrão e excluir com confirmação, e formulário guiado por CEP com autopreenchimento editável [7, 18, 19].
- **Componentes recomendados:** apelido do endereço (Casa, Trabalho), validação de Região de Frete e garantia explícita de que edições não alteram Pedidos anteriores.
- **Mobile-first e acessibilidade:** cartões empilhados com botões espaçados em 8 px, `inputmode="numeric"` para CEP e validação inline [19, 20].

### 10. Lista de Desejos

- **Componentes obrigatórios:** lista de Produtos salvos com imagem, link para PDP, preço vigente (incluindo Promoção), indicador de estoque (deixando claro que não há Reserva de Estoque), botão *Mover para o Carrinho* e botão explícito *Remover* [15].
- **Componentes recomendados:** alerta visual para queda de preço/Promoção, aviso claro para Produto Desativado com link à Categoria e filtro por disponibilidade [15].
- **Mobile-first e acessibilidade:** expor *Remover* e *Mover para o Carrinho* como botões visíveis, nunca ocultos em gesto lateral (*swipe*) [15, 20].

### 11. Avaliações

- **Componentes obrigatórios:** separação entre Produtos entregues pendentes de Avaliação e Avaliações enviadas; formulário com nota de 1 a 5 estrelas, comentário opcional e selo de compra verificada [10].
- **Componentes recomendados:** miniatura do Produto avaliado e opção de editar a Avaliação enviada [10].
- **Mobile-first e acessibilidade:** estrelas implementadas como `fieldset`/`legend` com `input type="radio"` navegáveis por teclado e leitores de tela [19, 21].

### 12. Login, Cadastro e Recuperação de Senha

- **Componentes obrigatórios:** alternância clara entre entrar e criar conta; login com e-mail, senha com botão *Mostrar senha* e link *Esqueci minha senha*; cadastro mínimo (nome único, e-mail e senha com regras visíveis previamente) [3, 19]; recuperação por link temporário com resposta neutra de segurança; e retorno automático à rota de origem (checkout/Carrinho) após autenticar [3].
- **Componentes recomendados:** aviso contextual garantindo preservação do Carrinho, suporte a gerenciadores via `autocomplete="username"`/`current-password`/`new-password` e preservação do e-mail em erros de login [3, 19].
- **Mobile-first e acessibilidade:** desativar autocorreção em e-mail, usar `type="email"`, rótulos acima dos campos e `aria-describedby` nos requisitos de senha [3, 19, 21].

## Fluxos principais

Os fluxos transacionais articulam estados de interface, regras de domínio e eventos em tempo real para eliminar incerteza em etapas financeiras e logísticas [3, 18, 22].

### 1. Compra completa do Visitante até o Pedido Pago

1. **Descoberta e validação:** o Visitante encontra o Produto via Home, Busca ou Listagem facetada, confere imagens, Especificações, Avaliações, estoque e Frete por CEP na PDP [4, 8, 9, 10].
2. **Carrinho:** adiciona o Produto (com feedback persistente), revisa quantidades, testa Cupom e avança para o checkout [10, 11, 16].
3. **Identificação e união:** autentica-se ou cria conta enxuta; o Carrinho de Visitante é unido ao do Cliente e o fluxo retorna diretamente ao checkout [3, 18].
4. **Endereço, Frete e Pagamento:** seleciona Endereço de Entrega (com autopreenchimento por CEP), confirma Frete, escolhe PIX, cartão em até 12x ou boleto, revisa o resumo sem custos surpresa e clica em *Finalizar Pedido* [3, 18, 19].
5. **Criação e confirmação:** o servidor cria o Pedido com Reserva de Estoque atômica (`Pago` no cartão aprovado ou `Aguardando Pagamento` no PIX/boleto) e acompanha a confirmação em tempo real até `Pago`, enviando Notificação [22, 23, 24].

### 2. União do Carrinho do Visitante com o do Cliente no login

1. **Sessão de Visitante:** itens escolhidos deslogado permanecem em Carrinho temporário [11, 18].
2. **União determinística no servidor:** no login, Produtos exclusivos de cada carrinho são preservados e itens repetidos têm quantidades somadas até o limite do estoque atual [18].
3. **Avisos explícitos e retorno:** se algum item sofreu ajuste de quantidade, mudança de Promoção ou virou Produto Desativado, um banner lista exatamente a alteração; em seguida, o Cliente retorna à página de origem [3, 11].

### 3. Pagamento PIX (QR code, expiração e espera em tempo real)

1. **Geração:** o Pedido inicia em `Aguardando Pagamento` com Reserva de Estoque ativa e Prazo de Pagamento de 30 minutos (patamar mínimo operacional documentado pelo Mercado Pago para evitar retenção excessiva de estoque) [23].
2. **Exibição responsiva:** desktop destaca QR code dinâmico; mobile prioriza *Pix Copia e Cola* com cópia em um toque, instruções curtas e cronômetro regressivo sincronizado com o servidor [22, 23].
3. **Espera em tempo real:** como o app bancário não redireciona de volta à loja [22], a página mantém conexão SSE escutando transições de Status do Pedido com reconexão automática [22, 23].
4. **Liquidação ou expiração:** na confirmação, a tela muda automaticamente para `Pago` [22]; ao esgotar os 30 minutos, o QR code é desativado, o Pedido passa a `Cancelado` liberando a Reserva de Estoque e a tela oferece *Refazer Pedido* revalidando o estoque [23].

### 4. Pagamento via boleto

1. **Emissão:** o Pedido nasce em `Aguardando Pagamento` com Reserva de Estoque e Prazo de Pagamento de 3 dias [24].
2. **Guia e segunda via:** exibe linha digitável copiável, download em PDF, vencimento destacado e aviso de compensação assíncrona até o dia útil seguinte; a guia permanece acessível em *Meus Pedidos* enquanto válida [24].
3. **Liquidação ou vencimento:** pago no prazo, avança para `Pago` com Notificação; vencido sem pagamento, é cancelado automaticamente com liberação da Reserva de Estoque [24].

### 5. Cartão de crédito recusado e nova tentativa

1. **Prevenção no formulário:** validação Luhn, formatação automática de espaços e checagem de validade/CVV corrigem erros antes do envio [3, 19].
2. **Tratamento da recusa:** diferenciando recusa do emissor, bloqueio e erro de dados [25], exibe mensagem específica e acionável junto ao bloco de pagamento, preservando Endereço de Entrega, Frete, Cupom e demais entradas [3, 19, 25].
3. **Nova tentativa segura:** permite corrigir o cartão, usar outro ou trocar para PIX/boleto na mesma tela ou via *Meus Pedidos* (enquanto `Aguardando Pagamento`), com chave de idempotência impedindo cobranças duplicadas [3, 23, 25].

### 6. Cancelamento de Pedido

1. **Janela clara:** disponível em *Meus Pedidos* apenas em `Aguardando Pagamento`, `Pago` ou `Em Separação`; após `Enviado`, o botão dá lugar a explicação objetiva.
2. **Confirmação e efeito:** diálogo confirma itens e consequência (sem cobrança se não pago, ou **Estorno** automático no mesmo meio se já pago — minutos no PIX) [22]; ao confirmar, muda o Status do Pedido para `Cancelado`, registra no Histórico do Pedido, desfaz a Reserva de Estoque e envia Notificação.

### 7. Avaliação depois da entrega

1. **Gatilho:** somente após o Operador Logístico registrar `Entregue`, o Cliente recebe Notificação convidando a avaliar os Produtos recebidos (elegibilidade validada no backend) [10].
2. **Envio e moderação:** o Cliente atribui 1 a 5 estrelas e comentário opcional em *Meus Pedidos* ou *Avaliações*; a Avaliação compõe a média e os filtros da PDP, podendo ser ocultada pelo Administrador se abusiva [10].

## Painel do Administrador e do Operador Logístico

Plataformas de e-commerce validadas no mercado — Shopify Admin, VTEX, WooCommerce, Medusa Admin, além de Nuvemshop e Saleor — convergem em separar as telas de **gestão comercial e catálogo** (Administrador) das telas de **operação diária de atendimento** (Operador Logístico) [26, 27, 28, 29, 30]. Essa separação apoia-se em controle de acesso por papel (RBAC) e em transições guiadas por máquina de estados [28, 30, 31, 32].

| Plataforma de referência | Produtos e Estoque | Pedidos e Status | Cupons e Promoções | Separação e Expedição (Logística) |
|---|---|---|---|---|
| **Shopify Admin** [26] | Listagem filtrável, edição em massa e controle por localização | Listagem com abas de status de pagamento e atendimento | Motor nativo de descontos automáticos e códigos | Separação (*picking*), embalagem (*packing*), envio individual, em massa ou em lotes (*batches*) e estado *on hold* |
| **VTEX** [30, 31, 32] | Modelo separado de catálogo e inventário por armazém com reservas explícitas | OMS orientado a estados, itens, pagamentos, pacotes e histórico completo | Motor granular com data início/fim, cumulatividade e desconto nominal/percentual por item, carrinho ou frete | Operação logística dedicada acoplada a reservas e pacotes |
| **Medusa Admin** [28, 29] | Domínio de Inventário dedicado com busca, filtros, saldo em estoque e reservas por localização | Página de detalhe com estados granulares de atendimento (*Not Fulfilled*, *Fulfilled*, *Shipped*, *Delivered*, *Canceled*) | Módulo de promoções com regras de campanha e orçamento | Fluxo explícito: criar atendimento, marcar como enviado com Código de Rastreio/URL (irreversível) e marcar como entregue com toggle de notificação |
| **WooCommerce** [27] | Gestão de produtos e estoque integrada ao painel principal | Listagem com filtros e ações em massa + tela de edição com itens, totais e notas ao cliente | Cupons nativos básicos com regras de validade e limite | Transição de status nativa simples; rotinas avançadas de expedição dependem de extensões |

### Telas do Administrador

1. **Produtos:** tabela filtrável por Categoria, Subcategoria, marca, status (ativo ou Produto Desativado) e estoque; formulário com preço, galeria ordenada, peso (para Frete), **Especificações** padronizadas por Categoria (evitando falhas na busca e comparação) [4, 12] e ação *Desativar Produto* sem exclusão destrutiva.
2. **Estoque:** visão tabular (padrão Medusa e VTEX) [29, 31] com saldo disponível, quantidade em Reserva de Estoque, alerta de **Estoque Mínimo**, registro de **Movimentação de Estoque** (entrada, saída ou ajuste com motivo obrigatório) e histórico auditável por autor e data.
3. **Pedidos:** listagem filtrável por Status do Pedido, período, meio de Pagamento e Cliente [27, 30], com tela de detalhe exibindo itens congelados, Cupom, Frete, Pagamentos/Estorno e Histórico do Pedido.
4. **Promoções e Cupons:** módulos separados seguindo a separação de domínio e o modelo da VTEX [32] — **Promoções** com preço reduzido por Produto entre data de início e fim sem sobreposição conflitante; **Cupons** com código, valor fixo ou percentual, validade, limite de usos, valor mínimo do Pedido e restrição opcional de um uso por Cliente.
5. **Usuários internos e Moderação:** cadastro de contas de Administrador e Operador Logístico, e fila de moderação para ocultar Avaliações abusivas mantendo auditoria.

### Telas do Operador Logístico

1. **Fila de Separação e Expedição:** abas por estado operacional — *Prontos para Separação* (`Pago`), *Em Separação*, *Enviados* e *Entregues* — ordenadas por antiguidade (padrão de filas/lotes de Shopify e Medusa) [26, 28].
2. **Detalhe Operacional:** checklist de Produtos e quantidades, Endereço de Entrega, Frete e ações sequenciais protegidas: *Iniciar Separação* (`Pago` → `Em Separação`); *Confirmar Envio* exigindo **Código de Rastreio** e modal de confirmação por ser irreversível (`Em Separação` → `Enviado`) [28]; e *Confirmar Entrega* com diálogo de confirmação (`Enviado` → `Entregue`) [28].

## Evidências e números

Os números empíricos coletados em estudos de usabilidade, benchmarks de mercado e padrões técnicos fundamentam diretamente a priorização de telas e componentes:

| Dimensão de UX | Métrica / Achado empírico | Fonte primária | Implicação para o projeto |
|---|---|---|---|
| Abandono de Carrinho | **70,22%** de taxa média (50 estudos, 2006–2025; intervalo de 55% a 84%); 42% apenas navegando | Baymard Institute [1] | Carrinho deve suportar comparação, persistência e decisão sem atrito |
| Motivos de abandono (excluindo navegação casual) | **40%** custos extras altos; **20%** entrega lenta; **19%** desconfiança com cartão; **18%** conta obrigatória; **17%** checkout complexo; **17%** erros/falhas do site; **13%** política de retorno; **12%** impossibilidade de ver total antecipado; **10%** cartão recusado; **9%** poucos meios de pagamento | Baymard Institute [1, 3] | Exibir Frete por CEP na PDP e Carrinho, simplificar cadastro/checkout e oferecer PIX, cartão 12x e boleto |
| Retorno de UX no checkout | **+35,26%** de ganho potencial na taxa de conversão (US$ 260 bilhões recuperáveis em US$ 738 bi de vendas EUA/UE); média de **39 pontos** de melhoria por loja líder | Baymard Institute [1, 2] | Investir em simplicidade e clareza do checkout gera maior impacto proporcional |
| Complexidade de formulários | Média de **23,48 elementos** (14,88 campos) vs. fluxo ideal de **12–14 elementos** (7–8 campos); redução possível de 20% a 60% | Baymard Institute [1, 2, 3] | Limitar formulários ao essencial, usar nome único e autopreenchimento via CEP |
| Destaque de compra sem cadastro | **62%** das lojas não destacam o checkout sem cadastro como opção principal | Baymard Institute [3] | Como nosso domínio exige Cliente autenticado, reduzir fricção do login/cadastro ao mínimo absoluto |
| Validação e erros | **93% a 98%** dos sites não usam mensagens de erro adaptativas; **31%** não têm validação inline e **4%** implementam de forma inadequada | Baymard Institute [3, 7] | Implementar validação inline ao sair do campo com 4–7 mensagens específicas por campo crítico e nunca apagar entradas |
| Página de Produto (PDP) | **51%** de 344 sites avaliados têm desempenho medíocre ou pior; **0%** atingem nível perfeito | Baymard Institute [4] | Padronizar Especificações, galeria e informações de entrega/estoque |
| Listagem e filtros | **58%** (desktop) e **78%** (mobile) com desempenho pobre/medíocre; abandono de **67–90%** em listagens medíocres vs. **17–33%** nas otimizadas (ganho de até 4x); **51%** omitem 5 filtros essenciais; **69%** omitem 4 ordenações essenciais; **66%** (mobile) e **20%** (desktop) omitem resumo de filtros aplicados | Baymard Institute [6, 7, 9] | Tratar filtros facetados, ordenação e resumo de filtros aplicados como requisitos centrais |
| Busca on-site | **56%** dos sites/apps falham na busca (46% desktop, 58% mobile, 64% app); **54%** falham em abreviações/símbolos; **44%** em compatibilidade; **39%** em atributos; **66%** em consultas não-produto (usadas por **34%** dos usuários) | Baymard Institute [8] | Indexar Especificações, marca, modelo, sinônimos/abreviações e páginas de política |
| UX Mobile | **~75%** do tráfego de varejo vem do mobile, mas **75%** dos sites móveis têm UX medíocre (apenas 1 classificado como Bom entre 150+); **57%** travam fotos de avaliações por item individual; **54%** não validam endereço; **27%** omitem botão de envio na busca | Baymard Institute [7] | Projetar primeiro para mobile com teclado adequado, validação de CEP e galeria unificada de Avaliações |
| Padrões enganosos (*dark patterns*) | Presentes em **mais de 10%** de 11.000 lojas analisadas (Princeton/UChicago, 2019) e em **95%** de 240 apps populares (Universidade de Zurique, 2020), com média de 7 padrões por app | NN/g [14] | Adotar transparência rigorosa de custos, cancelamento e consentimento |
| Alvos de toque e acessibilidade | Área mínima de **48×48 px** (~9 mm) com espaçamento de **8 px**; **WCAG 2.2** (ISO/IEC 40500:2025) em 4 princípios e 13 diretrizes | web.dev [20], W3C [21] | Garantir conformidade WCAG 2.2 AA e ergonomia tátil em todas as telas |

## Anti-padrões

1. **Custos ocultos revelados na revisão final (*drip pricing*):** esconder Frete até a última etapa causa 40% dos abandonos evitáveis e configura padrão enganoso [1, 14].
2. **Apagar dados após erro de validação:** limpar número de cartão ou Endereço de Entrega após erro é falha grave de checkout [3].
3. **Mensagens genéricas e validação agressiva:** avisos como *Campo inválido* ou alertas durante a digitação elevam atrito e abandono [3, 7].
4. **Botão de envio desabilitado antes do preenchimento:** manter *Finalizar Pedido* inativo sem explicar o que falta confunde o Usuário; desabilitar somente após o clique válido [19].
5. **Campo aberto de Cupom sem oferta visível:** caixas proeminentes levam quem não tem código a abandonar o checkout em busca de descontos; preferir link expansível quando não houver campanha aberta [16].
6. **Apenas minicarrinho sem página de Carrinho:** impede revisão de eletrônicos de alto valor, cálculo de Frete e comparação [11, 18].
7. **Botão *Atualizar* separado ou ausência de *Remover*:** exigir duas ações para quantidade ou zerar manualmente gera desistência imediata [11, 18].
8. **Scroll infinito contínuo em listagens:** prejudica retorno da PDP (*pogo-sticking*), bloqueia o rodapé, quebra acessibilidade por teclado e consome banda móvel [17].
9. **Abas horizontais na PDP e comparadores inconsistentes:** 29% das lojas ocultam seções em abas ignoradas, e Especificações incompletas inviabilizam comparações [4, 12].
10. **Dropdowns longos no mobile para UF ou validade:** roletas nativas aumentam erros; usar `inputmode="numeric"` e autopreenchimento por CEP [18, 19].
11. **Padrões enganosos (*sneaking*, obstrução e *confirmshaming*):** pré-selecionar extras, dificultar cancelamento (*sludge*), usar textos culpabilizadores ou esconder Avaliações negativas destrói confiança e gera risco legal [14].
12. **Redirecionar para a Home após login no checkout:** quebrar a linearidade e perder o contexto da compra desperdiça o esforço do Visitante [3, 15].

## Recomendações para o nosso projeto

1. **Mitigar o login obrigatório no checkout (ADR-0002):** como Visitantes não finalizam Pedidos, manter catálogo, Frete por CEP e Carrinho totalmente abertos; ao iniciar checkout, oferecer login/cadastro enxuto com garantia visual de preservação do Carrinho, união determinística via BFF Next.js (JWT em cookie `httpOnly`) e retorno direto à etapa de Endereço de Entrega [1, 3, 18, 19].
2. **Compensar Produto sem variações no catálogo:** como cada cor/capacidade é um Produto próprio, evitar listagens confusas (falha de 42% dos sites) [7, 9] usando títulos padronizados com a configuração diferenciadora, dicionário normalizado de **Especificações** por Categoria para facetas múltiplas e tabela comparativa (até 4 itens no desktop e 2 no mobile com *Destacar diferenças*) [9, 12], além de links para Produtos irmãos na PDP.
3. **Acoplar tela PIX e Status em tempo real ao SSE (ADR-0005 e ADR-0006):** conectar a tela de espera PIX e *Meus Pedidos* ao fluxo SSE repassado pelo Route Handler do Next.js, com QR code, *Pix Copia e Cola* em destaque no mobile e cronômetro de 30 minutos baseado no `expiresAt` da API [22, 23]; na aprovação, transitar automaticamente para `Pago` e, na expiração, para `Cancelado` com liberação da Reserva de Estoque e botão *Refazer Pedido*.
4. **Simular Pagamentos com ergonomia real (ADR-0003):** aplicar validação Luhn, espaços automáticos, `inputmode="numeric"`, tabela transparente de parcelas em até 12x, tratamento acionável de cartão recusado sem limpar campos nem persistir dados de cartão, e guia completa de boleto com Prazo de Pagamento de 3 dias [3, 19, 24, 25].
5. **Guiar o contrato OpenAPI-first pelas telas (ADR-0001 e ADR-0004):** definir previamente em `packages/contrato/openapi.yaml` o endpoint público de cálculo de Frete por CEP/peso, o endpoint idempotente de união de Carrinho retornando `warnings` de estoque/Promoção, erros padronizados por campo para validação adaptativa inline [3, 7] e rotas segregadas por papel (`Cliente`, `Administrador`, `Operador Logístico`) cobrindo máquina de estados do Pedido, Histórico do Pedido e Movimentação de Estoque [28, 30, 31].
6. **Segregar back-office administrativo e fila logística:** entregar ao Administrador telas de Produtos (com Especificações e desativação segura), Estoque (saldo, reservas, **Estoque Mínimo** e movimentações), Promoções/Cupons separados e moderação de Avaliações; e ao Operador Logístico uma fila direta `Pago` → `Em Separação` → `Enviado` (Código de Rastreio + confirmação irreversível) → `Entregue`, emitindo Notificações via SSE [26, 28, 32].
7. **Adotar critério de aceite mobile-first e WCAG 2.2 AA:** validar cada tela em 360 px e desktop exigindo alvos de 48×48 px (espaçamento de 8 px), navegação por teclado, `<label>` explícitos, `aria-live` para atualizações dinâmicas, paginação/*Carregar Mais* e ausência total de padrões enganosos [14, 17, 19, 20, 21].

## Sources

[1] Cart Abandonment Rate: 50 Statistics (2026) – Baymard. https://baymard.com/lists/cart-abandonment-rate
[2] Reasons for Cart Abandonment – Why 70% of Do So – Baymard. https://baymard.com/blog/ecommerce-checkout-usability-report-and-benchmark
[3] Ecommerce Checkout UX Guide - Optimize Your Order Flow - Baymard – Baymard. https://baymard.com/blog/checkout-flow-ux-optimization
[4] Product Details Page UX Research Studies – Baymard. https://baymard.com/research/product-page
[5] E-Commerce Search Usability Research Studies – Baymard. https://baymard.com/research/ecommerce-search
[6] E-Commerce Product Lists & Filtering UX – Baymard. https://baymard.com/research/ecommerce-product-lists
[7] Mobile UX Trends 2026: 10 Best Practices – Baymard. https://baymard.com/research-articles/mobile-ux-ecommerce
[8] Ecommerce Search UX Best Practices 2026 – Baymard. https://baymard.com/research-articles/ecommerce-search-query-types
[9] Product List UX Best Practices 2025 – Baymard Institute. https://baymard.com/research-articles/current-state-product-list-and-filtering
[10] UX Guidelines for Ecommerce Product Pages - NN/G. https://www.nngroup.com/articles/ecommerce-product-pages/
[11] Decision Making in the Ecommerce Shopping Cart: 4 Tips For Supporting Users - NN/G. https://www.nngroup.com/articles/shopping-cart/
[12] Comparison Tables for Products, Services, and Features - NN/G. https://www.nngroup.com/articles/comparison-tables/
[13] Filters vs. Facets: Definitions - NN/G. https://www.nngroup.com/articles/filters-vs-facets/
[14] Deceptive Patterns in UX: How to Recognize and Avoid Them - NN/G. https://www.nngroup.com/articles/deceptive-patterns/
[15] Wishlist or shopping cart? Saving products for later in ecommerce - NN/G. https://www.nngroup.com/articles/wishlist-or-cart/
[16] Applying Discounts and Promotions on Ecommerce Websites - NN/G. https://www.nngroup.com/articles/applying-discounts/
[17] Infinite Scrolling: When to Use It, When to Avoid It - NN/G. https://www.nngroup.com/articles/infinite-scrolling-tips/
[18] The Mobile Checkout Experience - NN/G. https://www.nngroup.com/articles/mobile-checkout-ux/
[19] Práticas recomendadas para o formulário de pagamento e endereço | web.dev. https://web.dev/articles/payment-and-address-form-best-practices
[20] Áreas de toque acessíveis | web.dev. https://web.dev/articles/accessible-tap-targets
[21] WCAG 2 Overview | Web Accessibility Initiative (WAI) | W3C. https://www.w3.org/WAI/standards-guidelines/wcag/
[22] Pagamentos com PIX | Documentação da Stripe. https://docs.stripe.com/payments/pix
[23] Pix - Mercado Pago Developers. https://www.mercadopago.com.br/developers/pt/docs/checkout-api/integration-configuration/integrate-with-pix
[24] Pagamentos por boleto | Documentação da Stripe. https://docs.stripe.com/payments/boleto
[25] Recusas | Documentação da Stripe. https://docs.stripe.com/declines
[26] Shopify Help Center | Fulfilling orders. https://help.shopify.com/en/manual/orders/fulfill-orders
[27] Managing orders Documentation - WooCommerce. https://woocommerce.com/document/managing-orders/
[28] Manage Order Fulfillments in Medusa Admin - Medusa Admin User Guide. https://docs.medusajs.com/user-guide/orders/fulfillments
[29] Inventory Overview in Medusa Admin - Medusa Admin User Guide. https://docs.medusajs.com/user-guide/inventory
[30] Orders Data Pipeline. https://help.vtex.com/tutorial/orders--tutorials_196
[31] Inventory Data Pipeline. https://help.vtex.com/tutorial/inventory--tutorials_137
[32] Promotions Data Pipeline. https://help.vtex.com/tutorial/promotions--tutorials_327
