# Operação de Back-Office, Logística, Regras Legais e Documentação de Requisitos em E-Commerce de Eletrônicos

A operação de back-office de uma loja virtual própria de eletrônicos no Brasil exige alinhar o fluxo de pedidos e estoque validado em plataformas consolidadas (Shopify, VTEX, Nuvemshop e WooCommerce), a conformidade com a legislação brasileira de comércio eletrônico e a documentação rastreável de casos de uso, requisitos funcionais (RF), requisitos não funcionais (RNF) e regras de negócio (RN). Esta análise utiliza o vocabulário do `GLOSSARY.md` e as decisões arquiteturais dos ADRs 0001 a 0006 (Next.js BFF, NestJS, PostgreSQL, gateway simulado, `Reserva de Estoque` na criação do `Pedido` e tempo real via SSE).

## Operação de pedidos e logística

E-commerces validados separam o ciclo financeiro (`Pagamento`) do ciclo logístico (*fulfillment*). Um `Pedido` só entra na fila operacional do **Operador Logístico** após confirmação do pagamento, evitando separação e embalagem em transações pendentes ou recusadas [1, 18].

### Fluxo operacional de fulfillment

Em lojas que vendem e entregam diretamente (*Fluxo completo* na VTEX [1]), o fulfillment percorre cinco etapas:

1. **Fila de Pedidos pagos (`Pago`)**: confirmado o `Pagamento` (e encerrada eventual carência de cancelamento automático), o `Pedido` entra na fila de separação (*Pronto para manuseio* na VTEX [1], *Processing* no WooCommerce [18], *Unfulfilled* pago na Shopify [6, 9]).
2. **Separação (*picking*) (`Em Separação`)**: o **Operador Logístico** assume ativamente o `Pedido` (como `Start handling` na VTEX [1]) e retira as unidades físicas, conferindo modelo, quantidade e integridade — etapa crítica em eletrônicos pelo alto valor unitário.
3. **Embalagem (*packing*) e expedição**: os produtos são acondicionados, conferidos e etiquetados com o `Endereço de Entrega` da compra. No Brasil, operações reais exigem autorização da NF-e antes da saída física [1, 25].
4. **`Código de Rastreio` (`Enviado`)**: ao despachar o pacote, o **Operador Logístico** informa `Código de Rastreio`, transportadora e URL opcional [3, 6, 14], disparando atualização de `Status do Pedido` e `Notificação` ao **Cliente** [12, 17].
5. **Confirmação de entrega (`Entregue`)**: registrada por evento de rastreio ou confirmação do **Operador Logístico** [14, 18], encerra o ciclo logístico, libera `Avaliação` do `Produto` e inicia os prazos legais de arrependimento e garantia [21, 27].

### Comparativo: Shopify, VTEX, Nuvemshop e WooCommerce

| Dimensão | Shopify | VTEX (OMS) | Nuvemshop (Tiendanube) | WooCommerce |
|---|---|---|---|---|
| **Entidade de fulfillment** | `FulfillmentOrder` (por local/método) e `Fulfillment` (remessa) [6, 7] | Máquina de estados unificada no OMS vinculada à nota fiscal [1, 3] | `FulfillmentOrder` separada do `Order` (múltiplas remessas) [14, 15] | Status único no `Order` (extensões cobrem rastreio) [18] |
| **Estados logísticos** | `Unfulfilled`, `On Hold`, `Partially Fulfilled`, `Fulfilled` [6, 9] | `Pagamento aprovado` → `Janela para cancelamento` → `Pronto para manuseio` → `Preparando entrega` → `Faturado` [1] | `shipping_status`: `unpacked`, `partially_packed`, `unshipped`, `partially_fulfilled`, `shipped`, `delivered` [15] | `Pending payment`, `On hold`, `Processing`, `Completed` [18] |
| **`Código de Rastreio`** | No objeto `Fulfillment` [6] | Na Nota Fiscal (`Número`, `URL`, `Transportadora`) [3] | `tracking_info`, `tracking_info_history` e `tracking_events` [14] | Via notas do pedido ou extensões [18] |
| **Eventos / Webhooks** | `placed_on_hold`, `cancelled`, `fulfillment_service_failed_to_complete` [6] | APIs OMS/ERP (`start-handling`, faturamento) [1] | `order/paid`, `in_preparation`, `packed`, `fulfilled`, `tracking_event_created` [17] | E-mails automáticos por transição de status [18] |

Duas decisões destacam-se nesse comparativo: exigir confirmação ativa de início de separação (`Pago` → `Em Separação`) para impedir conflito entre operadores ou envio após cancelamento [1, 17], e manter um `Histórico do Pedido` imutável (como `status_history` na Nuvemshop e *Timeline* na Shopify) [10, 14].

### Tratamento de exceções operacionais

- **Estoque divergente na separação (ruptura física)**: quando o saldo sistêmico não corresponde à prateleira (avaria ou erro de inventário), a Shopify coloca a ordem em espera (`placed_on_hold` / `failed_to_complete`) para ação administrativa [6], e a VTEX permite alterar itens antes do faturamento [1]. Pelo CDC art. 35, diante de descumprimento da oferta, o consumidor escolhe entre cumprimento forçado, produto equivalente ou rescisão com restituição integral [21, 27]. O **Operador Logístico** deve reportar a divergência para que o **Administrador** ajuste o estoque e efetue o cancelamento com `Estorno` ou acordo documentado com o **Cliente**.
- **`Endereço de Entrega` errado ou incompleto**: antes do envio, a correção exige registro no `Histórico do Pedido` e recálculo de `Região de Frete` se houver mudança de CEP. Após `Enviado`, o fluxo envolve suspensão junto à transportadora ou retorno do pacote e novo envio após contato com o **Cliente** [14].
- **Extravio em trânsito**: confirmada perda ou roubo após `Enviado`, a responsabilidade perante o **Cliente** permanece solidária do fornecedor (CDC arts. 34 e 35; Decreto 7.962/2013 art. 6º) [21, 22]. O `Pedido` nunca deve avançar para `Entregue`; deve ser cancelado com `Estorno` integral ou reenviado com novo `Código de Rastreio` auditado no `Histórico do Pedido`.

## Catálogo e estoque

Em eletrônicos, dados completos de catálogo reduzem devoluções, garantem cálculo preciso de `Frete` e atendem ao dever legal de informação clara em língua portuguesa (CDC art. 31; Decreto 7.962/2013 art. 2º, III) [21, 22].

### Cadastro de Produto de eletrônicos

Plataformas validadas estruturam o cadastro em quatro pilares [11, 16, 20]: identificação e taxonomia (nome, marca, `Categoria`/Subcategoria, código de barras/GTIN, preço regular e `Promoção` com vigência) [11, 16]; pares estruturados de `Especificação` (voltagem, memória, armazenamento, conectividade, dimensões, garantia) [21, 22]; galeria de imagens com imagem principal e *placeholder* padrão (a Nuvemshop converte nativamente para WebP) [16, 20]; e peso/dimensões obrigatórios para itens físicos (`requires_shipping = true`) que alimentam o cálculo de `Frete` pela `Região de Frete` [16, 20].

Modelar cada combinação de cor ou capacidade como `Produto` independente (`GLOSSARY.md`) elimina falhas comuns de sincronização de variações — como na Nuvemshop, onde editar atributos recria variantes com novos IDs e pode redefinir estoques se não houver reconciliação [16].

### Desativação versus exclusão física

Excluir fisicamente (`DELETE`) um `Produto` vinculado a Pedidos anteriores quebra integridade referencial, relatórios e histórico de pós-venda. A Nuvemshop usa três estados de visibilidade (`visible`, `unlisted`, `hidden`) sem apagar registros [16], enquanto a Shopify arquiva produtos (*Archive product*) para preservar análises e restringe até a exclusão de pedidos [10, 11].

O `Produto Desativado` do glossário segue essa regra: retira o item da vitrine, busca e `Carrinho`, preservando-o para Pedidos históricos. Em complemento, o `Pedido` deve armazenar *snapshot* de nome, preço e peso vigentes no momento da compra — exatamente como a API `Order` da Nuvemshop [15].

### Ledger de Movimentação de Estoque versus saldo mutável

Um saldo mutável isolado (`produtos.estoque`) facilita o bloqueio atômico no checkout, mas destrói o histórico causal de divergências. Já um **ledger imutável (*append-only*)** de `Movimentação de Estoque` registra cada entrada, `Reserva de Estoque`, liberação por cancelamento ou ajuste com delta, motivo, `pedido_id`, `usuario_id` e timestamp.

Na prática, plataformas sem ledger ilimitado exibem gargalos: a VTEX guarda o *Registro de atualizações* por apenas **90 dias** e no máximo **50 movimentações por SKU**, com atraso de até 1 hora [5]. A Shopify modela estados mutuamente exclusivos (`on_hand`, `available`, `committed`, `reserved`, `damaged`, `safety_stock`, `quality_control`, `incoming`) e usa `referenceDocumentUri` nas mutações de ajuste para trilha completa de auditoria [8].

No PostgreSQL, o desenho ideal combina ambos na mesma transação ACID: `movimentacoes_estoque` é o ledger imutável auditável, enquanto `produtos.estoque` é atualizado atomicamente (`UPDATE produtos SET estoque = estoque - $qtd WHERE id = $id AND estoque >= $qtd`) na mesma transação, satisfazendo o `GLOSSARY.md` e o **ADR-0005** sem onerar o checkout.

### Reserva de Estoque, ajustes, Estoque Mínimo e auditoria

- **`Reserva de Estoque`**: VTEX, Shopify e WooCommerce reservam estoque na criação do `Pedido`, nunca no `Carrinho` [2, 8, 18]. A VTEX evolui de `Reserva autorizada` (sujeita a expiração) para `Reserva confirmada` (pago) e `Reserva reconhecida` (manuseio) [2]; o WooCommerce oferece *Hold Stock (minutes)* com cancelamento automático ao expirar [18, 20]. Isso valida o **ADR-0005**.
- **Ajustes de inventário**: contagens cíclicas, avarias e reposições devem gerar `Movimentação de Estoque` tipificada com motivo obrigatório e autor (`Administrador`) [5, 8].
- **Alerta de `Estoque Mínimo`**: seguindo *Low Stock Threshold* e *Out Of Stock Threshold* do WooCommerce [20], toda `Movimentação de Estoque` que leve o saldo a valor menor ou igual ao `Estoque Mínimo` deve disparar `Notificação` ao **Administrador**.
- **Auditoria**: alterações em preço, `Promoção`, ativação/desativação, `Cupom` e contas internas devem gravar trilha com entidade, registro, ação, antes/depois (JSONB), `usuario_id` e data/hora.

## Cancelamento e estorno

Cancelar um `Pedido` exige sincronizar estado, devolução de `Reserva de Estoque` e comando financeiro de `Estorno`.

### Janelas e permissões de cancelamento

- **Expiração do `Prazo de Pagamento`**: Pedidos em `Aguardando Pagamento` após **30 minutos para PIX** ou **3 dias para boleto** são cancelados automaticamente, devolvendo a `Reserva de Estoque` (análogo ao *Hold Stock* do WooCommerce e à expiração da *Reserva autorizada* da VTEX) [2, 18, 20].
- **Cancelamento pelo Cliente antes do envio**: a VTEX oferece carência automática (padrão de 30 minutos após aprovação) sem intervenção da loja; depois disso, o pedido entra em `Cancelamento solicitado` para aprovação do lojista [1, 4]. A Shopify permite cancelamento pelo operador ou fluxo *self-serve* antes do envio [10].
- **Bloqueio pós-expedição/faturamento**: tanto VTEX (após `Faturado`) quanto Shopify (após envio parcial ou total) impedem cancelamento direto, exigindo devolução (*returns*) [1, 10].

### Estorno por meio de pagamento e prazos

O WooCommerce adverte que alterar manualmente um status para `Cancelled` ou `Refunded` **não estorna o dinheiro no gateway** [19]. O cancelamento de `Pedido` `Pago` deve acionar atomicamente o `Estorno`, devolver a `Reserva de Estoque` e aplicar idempotência — evitando estornos duplicados como os alertados pela Shopify em cancelamentos em lote [10, 19].

| Meio de Pagamento | Mecanismo de `Estorno` | Prazo típico | Base legal / cuidados |
|---|---|---|---|
| **PIX** | Devolução nativa vinculada à transação original via API do PSP/gateway [26] | Segundos a poucos minutos (até 24h em intermediadores) | Pix opera 24/7 com liquidação em segundos [26]. O MED do Banco Central restringe-se a fraudes ou falhas do PSP, não substituindo o estorno comercial [26]. |
| **Cartão de crédito** | Cancelamento da autorização (*void*) se não capturado, ou *refund* à adquirente se capturado [10, 19] | Comunicação **imediata** pela loja [22]; reflexo na fatura atual ou em 1–2 faturas subsequentes | Decreto 7.962/2013 art. 5º § 3º impõe comunicação imediata à administradora [22]; CDC art. 54-G protege contra manutenção de cobrança contestada [21]. |
| **Boleto bancário** | Transferência bancária ou PIX para conta/chave do titular **Cliente** (sem reversão automática) | 3 a 10 dias úteis após envio dos dados bancários | Restituição integral incluindo `Frete`, sem retenção de tarifas (CDC art. 49) [21, 22]. Exige rastreamento manual análogo ao WooCommerce [19]. |

Sobre **devolução de produto** após `Entregue`: a desistência pós-entrega envolve logística reversa e devolução integral (inclusive frete de ida) [21, 22]. Embora fora do escopo de implementação (`GLOSSARY.md`), suas exigências legais devem constar formalmente na documentação.

## Obrigações legais no Brasil

Lojas virtuais B2C brasileiras respondem perante o Código de Defesa do Consumidor (Lei nº 8.078/1990) [21], o Decreto nº 7.962/2013 [22], a Lei nº 10.962/2004 [23], o Decreto nº 5.903/2006 [24] e o Ajuste SINIEF 07/05 [25].

### Direito de arrependimento (CDC art. 49)

O art. 49 do CDC garante desistência em até **7 dias corridos** a contar da assinatura ou do **recebimento do produto** em compras fora do estabelecimento comercial, com restituição imediata e atualizada de todos os valores pagos (incluindo `Frete`) [21]. O art. 5º do Decreto nº 7.962/2013 exige [22]: divulgar ostensivamente os meios de exercício (`caput`); permitir arrependimento **pela mesma ferramenta da contratação** (§ 1º); rescindir contratos acessórios sem ônus (§ 2º) e **comunicar imediatamente à administradora do cartão** (§ 3º, reforçado pelo CDC art. 54-F § 1º [21]); e enviar **confirmação imediata do recebimento** da solicitação (§ 4º). Mesmo sem implementar logística reversa no projeto acadêmico, a loja deve informar a política de 7 dias e a documentação deve justificar esse recorte de escopo.

### Decreto nº 7.962/2013 (transparência, contrato e atendimento)

- **Informações ostensivas na loja (art. 2º, I–VI)**: nome empresarial, CNPJ, endereço físico e eletrônico, características essenciais e riscos do produto, discriminação de despesas acessórias (`Frete`), condições integrais da oferta (pagamento, disponibilidade, prazo de entrega) e eventuais restrições [22].
- **Fechamento da compra (art. 4º, I–IV)**: apresentar **sumário do contrato antes da confirmação** destacando limitações de direitos; fornecer meio eficaz de **identificação e correção de erros** antes de finalizar; **confirmar imediatamente** a aceitação da oferta; e disponibilizar o contrato em meio conservável e reproduzível [22].
- **Atendimento e segurança (art. 4º, V–VII e parágrafo único)**: canal eletrônico eficaz para dúvidas, reclamações e cancelamento, com **confirmação imediata** de recebimento e **resposta em até cinco dias**, além de segurança no pagamento e dados [22]. Infrações sujeitam-se às sanções do art. 56 do CDC [21, 22].

### Exibição de preço, parcelamento, juros e CET

- **Lei nº 10.962/2004**: o art. 2º, III (Lei nº 13.543/2017) exige **preço à vista** junto à imagem do produto em **tamanho de fonte não inferior a doze**; o art. 5º garante o **menor preço** em caso de divergência entre sistemas; e o art. 5º-A (Lei nº 13.455/2017) obriga informar descontos por prazo ou meio de pagamento [23].
- **Decreto nº 5.903/2006 (arts. 2º, 3º e 9º, aplicáveis ao e-commerce pelo Decreto 7.962/2013 art. 8º)**: exige correção, clareza, precisão, ostensividade e legibilidade; proíbe exibir preço **apenas em parcelas** (art. 9º, IV); e obriga discriminar valor total com financiamento, número/valor das prestações, juros e encargos (art. 3º, parágrafo único) [22, 24].
- **CDC art. 52 e art. 54-B (Lei nº 14.181/2021)**: na venda a prazo ou oferta de crédito, impõe informar previamente o **Custo Efetivo Total (CET)** em taxa percentual anual e seus componentes, taxa efetiva mensal, juros/encargos de mora (multa limitada a 2% no art. 52 § 1º), agente financiador e **soma total com e sem financiamento** [21].

### Nota Fiscal Eletrônica (NF-e) e garantia de eletrônicos

- **NF-e (modelo 55) e DANFE**: instituída pelo **Ajuste SINIEF 07/05**, tem existência exclusivamente digital, validada por assinatura eletrônica qualificada e **autorização da SEFAZ antes do fato gerador** (saída da mercadoria) [25]. Acompanha o transporte via DANFE e serve de comprovante fiscal e de garantia [25, 27].
- **Garantia legal e contratual**: eletrônicos são bens **duráveis**. Pelo CDC arts. 24 e 26, II, a **garantia legal é de 90 dias** (independe de termo e não pode ser afastada), contados da entrega ou da evidência do **vício oculto** (§ 3º) [21, 27]. O fornecedor tem até **30 dias** para sanar o defeito (CDC art. 18 § 1º), após o que o consumidor escolhe substituição, restituição atualizada ou abatimento [21, 27]. A **garantia contratual** (art. 50) é **complementar** à legal mediante termo escrito e manual em português; a **garantia estendida** é seguro opcional regulado pela SUSEP [21, 27].

### Escopo recomendado para o trabalho acadêmico

| Obrigação legal | Tratamento no projeto | Implementação mínima ou justificativa |
|---|---|---|
| Identificação da loja (Decreto 7.962/2013 art. 2º I–II) | **Regra implementada (RN/RF)** | Rodapé/página institucional com razão social e CNPJ fictícios, endereço e contato. |
| Preço à vista (fonte ≥ 12), parcelamento até 12x, juros/CET e total (Lei 10.962/2004, Decreto 5.903/2006, CDC arts. 52/54-B) | **Regra implementada (RN/RF)** | Preço à vista destacado, discriminação de `Frete`, parcelas, juros (ou sem juros), CET anual quando houver juros e total final. |
| Resumo antes da compra, correção de erros e comprovante (Decreto 7.962/2013 art. 4º I–IV) | **Regra implementada (RN/RF)** | Tela de revisão no checkout, confirmação imediata e comprovante imprimível do `Pedido`. |
| Garantia legal de 90 dias e termo contratual (CDC arts. 26 II e 50) | **RN informativa** | Exibir garantia legal de 90 dias (e eventual prazo contratual) na ficha do `Produto` e no comprovante. |
| Cancelamento pré-envio com `Estorno` | **Regra implementada (RF/RN)** | Cancelamento pelo **Cliente** antes de `Enviado`, estorno no gateway simulado (ADR-0003) e retorno de `Reserva de Estoque`. |
| Devolução física / logística reversa (CDC art. 49 — 7 dias pós-entrega) | **Fora de escopo justificado** | Exibir política legal de 7 dias na loja e documentar formalmente a exclusão da coleta/logística reversa. |
| Emissão fiscal real de NF-e/DANFE (Ajuste SINIEF 07/05) | **Fora de escopo justificado** | Requer CNPJ real, IE, certificado ICP-Brasil e integração SEFAZ; documentar obrigatoriedade real. |
| Sistema completo de SAC (5 dias) e assistência técnica (30 dias) | **Fora de escopo justificado** | Documentar prazos legais e ofertar página de contato sem módulo completo de tickets. |

## Notificações e indicadores

A comunicação por eventos e o monitoramento de métricas fecham o ciclo operacional entre loja, estoque e logística.

### Matriz de eventos de Notificação por papel

Shopify, Nuvemshop e WooCommerce estruturam alertas por destinatário (cliente, equipe interna e webhooks) e por gatilhos de pedido e estoque [12, 17, 18, 20]. No nosso projeto, o canal em tempo real via SSE (**ADR-0006**) cobre os três papéis:

| Evento no domínio | Destinatário(s) | Objetivo operacional / legal |
|---|---|---|
| `Pedido` criado (`Aguardando Pagamento`) | **Cliente** | Confirmação imediata (Decreto 7.962/2013 art. 4º, III) e aviso do `Prazo de Pagamento` [22]. |
| `Pagamento` aprovado (`Pago`) | **Cliente** e **Operador Logístico** | Confirmação ao **Cliente** e entrada imediata na fila de separação [1, 17]. |
| `Pagamento` recusado ou `Prazo de Pagamento` expirado (`Cancelado`) | **Cliente** | Aviso de cancelamento e liberação da `Reserva de Estoque` [18]. |
| Início da separação (`Em Separação`) | **Cliente** | Transparência no `Histórico do Pedido` [1]. |
| Expedição com `Código de Rastreio` (`Enviado`) | **Cliente** | Entrega imediata do rastreio, reduzindo chamados [3, 14]. |
| Entrega confirmada (`Entregue`) | **Cliente** | Encerramento logístico e liberação de `Avaliação`. |
| Cancelamento de `Pedido` e `Estorno` | **Cliente**, **Operador Logístico** (se `Pago`/`Em Separação`) e **Administrador** | Interrompe separação em andamento e confirma o `Estorno` [10, 22]. |
| Saldo ≤ `Estoque Mínimo` ou zerado | **Administrador** | Alerta de reposição, espelhando *Low/Out Of Stock* do WooCommerce [20]. |
| Exceção na separação (ruptura ou endereço) | **Administrador** (e **Cliente** após triagem) | Aciona ajuste de inventário e decisão de `Estorno` [6]. |

### Indicadores (KPIs) do painel gerencial e operacional

Painéis como o *Analytics Overview Dashboard* da Shopify consolidam vendas, sessões e fulfillment quase em tempo real (atualização em ~1 minuto) com comparação entre períodos e metas [13]. Para evitar métricas de vaidade sem ação prática, o painel deve priorizar seis KPIs acionáveis:

- **Receita aprovada e volume de Pedidos**: distinguir faturamento de Pedidos criados versus receita efetivamente paga e não cancelada (prática da VTEX [1]), filtrável por período.
- **Ticket médio (AOV)**: receita aprovada dividida pela quantidade de Pedidos pagos — mede efeito de `Cupom`, `Promoção` e frete grátis.
- **Taxa de conversão e conversão de pagamento**: proporção de Carrinhos convertidos em `Pedido` e taxa de aprovação (`Pago` ÷ `Criado`) por meio de pagamento (PIX, cartão, boleto).
- **Produtos em `Estoque Mínimo` e ruptura**: fila priorizada de reposição [20].
- **Pedidos atrasados (*fulfillment* e entrega)**: Pedidos em `Pago`/`Em Separação` acima do SLA interno (ex.: 24h úteis) e `Enviado` além do prazo da `Região de Frete` (risco direto sob CDC art. 35 [21, 27]).
- **Taxa de cancelamento e `Estorno` por motivo**: separa expiração de pagamento, desistência do **Cliente** e divergência de estoque.

## Como documentar casos de uso, RF, RNF e RN

Uma especificação robusta combina casos de uso textuais (**Cockburn**), critérios de escrita e estrutura de SRS (**ISO/IEC/IEEE 29148:2018**, sucessora da **IEEE 830-1998** [32]), modelo de qualidade (**ISO/IEC 25010:2023** [28]) e gestão de regras de negócio e rastreabilidade (**IIBA BABOK** / **SEBoK** [31, 33]).

### Modelo de Caso de Uso (Alistair Cockburn)

Martin Fowler observa, ao recomendar *Writing Effective Use Cases* de Cockburn, que o valor dos casos de uso está no **texto estruturado e legível**, não em diagramas UML extensos [34]. O template *fully dressed* no nível de objetivo do usuário (sistema tratado como caixa-preta, sem prender-se a layout) contém:

1. **ID e Nome**: verbo ativo + objetivo (`UC-LOG-02: Expedir Pedido`).
2. **Escopo, Nível, Ator Principal e Partes Interessadas**: sistema sob projeto, objetivo do usuário, ator iniciador e interesses dos demais envolvidos.
3. **Pré-condições**: estado exigido antes da execução (assumido, não retestado no fluxo).
4. **Garantia Mínima e Garantia de Sucesso (Pós-condições)**: o que permanece íntegro em caso de falha e o estado garantido no sucesso.
5. **Gatilho (*Trigger*)**: evento disparador.
6. **Fluxo Principal (*Main Success Scenario*)**: 3 a 9 passos numerados alternando ator e sistema.
7. **Fluxos Alternativos e de Exceção (*Extensions*)**: ramificações vinculadas ao número do passo (`4a.`, `4b.`), indicando retorno ao fluxo principal ou encerramento sob a Garantia Mínima.

### Redação de RF, RNF (ISO/IEC 25010:2023) e RN

Pela **ISO/IEC/IEEE 29148:2018** e pelo **SEBoK**, requisitos individuais devem ser **necessários, singulares, não ambíguos, completos, consistentes, viáveis, verificáveis e rastreáveis**, portando ID imutável, prioridade, justificativa (*rationale*) e método de verificação (*Test, Demonstration, Inspection* ou *Analysis*) [30, 31, 32].

- **Requisitos Funcionais (RF)**: expressam comportamento observável e verificável em formato condicional (*Quando [evento], o sistema deve [ação mensurável]*), sem adjetivos vagos [32].
- **Requisitos Não Funcionais (RNF) — ISO/IEC 25010:2023**: a segunda edição (novembro de 2023, que substituiu a ISO/IEC 25010:2011) organiza a qualidade em **nove características** [28, 29]: (1) **Adequação Funcional** (completude, correção, pertinência); (2) **Eficiência de Desempenho** (tempo, recursos, capacidade); (3) **Compatibilidade** (coexistência, interoperabilidade); (4) **Capacidade de Interação** *(evolução de Usabilidade)* (reconhecibilidade, apreensibilidade, operabilidade, proteção contra erros, engajamento, inclusividade, assistência, autodescritividade); (5) **Confiabilidade** (ausência de falhas, disponibilidade, tolerância a falhas, recuperabilidade); (6) **Segurança** (confidencialidade, integridade, não repúdio, responsabilização, autenticidade, resistência); (7) **Manutenibilidade** (modularidade, reusabilidade, analisabilidade, modificabilidade, testabilidade); (8) **Flexibilidade** *(evolução de Portabilidade)* (adaptabilidade, escalabilidade, instalabilidade, intercambialidade); e (9) **Segurança Operacional / Proteção (*Safety*)** *(nova em 2023)* [28, 29]. Todo RNF exige métrica objetiva (ex.: latência p95 < 500 ms, SSE < 2 s, WCAG 2.1 AA) [31, 32].
- **Regras de Negócio (RN)**: políticas, cálculos e restrições legais (como prazos do CDC ou `Prazo de Pagamento`) documentadas separadamente (`RN-001`...) e referenciadas por casos de uso e RFs, evitando duplicação quando uma política muda.

### Matriz de rastreabilidade e exemplos públicos

A ISO/IEC/IEEE 29148, o SEBoK e o guia da ReqView recomendam **rastreabilidade bidirecional** — para trás (origem de negócio/legal) e para frente (casos de uso, endpoints e testes) — para análise de impacto e prova de cobertura [31, 33]. Exemplos públicos validam esse formato: o **`jam01/SRS-Template`** (Markdown alinhado à IEEE 830 / ISO 29148) inclui seções dedicadas a qualidade de serviço, conformidade regulatória e verificação [35]; o **Example SRS da ReqView** demonstra IDs imutáveis (`[SRS-159]`), métricas explícitas e links tipificados de satisfação e verificação [32, 33]; e projetos acadêmicos como **`Toffee-E-commerce-Application`** combinam SRS, casos de uso, diagramas de estados e sequência separados por papéis [36].

### Mini-exemplo aplicado ao projeto

**Caso de Uso `UC-LOG-02` — Expedir Pedido e Informar Código de Rastreio**

- **Ator Principal**: `Operador Logístico`. **Pré-condições**: autenticado como `Operador Logístico`; `Pedido` em `Em Separação`.
- **Garantia Mínima**: em falha ou conflito, `Status do Pedido` não muda e nenhuma `Notificação` é enviada.
- **Garantia de Sucesso**: `Status do Pedido` = `Enviado`, `Código de Rastreio` salvo, `Histórico do Pedido` atualizado e `Notificação` emitida ao `Cliente` via SSE.
- **Fluxo Principal**: (1) `Operador Logístico` abre `Pedido` em separação; (2) sistema exibe itens e `Endereço de Entrega`; (3) `Operador Logístico` informa `Código de Rastreio` e confirma; (4) sistema valida `RN-LOG-02` (código obrigatório e status atual `Em Separação`); (5) sistema atualiza status para `Enviado`, registra `Histórico do Pedido` e dispara SSE.
- **Extensões**: `4a.` `Pedido` já cancelado → rejeita (HTTP 409) sob Garantia Mínima; `4b.` código vazio/inválido → retorna ao passo 3.

| Origem / Norma | Regra de Negócio | Caso de Uso | RF / RNF | OpenAPI / Teste |
|---|---|---|---|---|
| Fluxo logístico + Decreto 7.962/2013 art. 6º | `RN-LOG-02`: `Enviado` exige `Código de Rastreio` e origem `Em Separação` | `UC-LOG-02` | `RF-LOG-03`; `RNF-DES-02` (SSE < 2 s — ISO 25010 Eficiência de Desempenho) | `PATCH /pedidos/{id}/enviar` / `TC-LOG-03` |
| ADR-0005 + VTEX/WooCommerce | `RN-EST-01`: `Reserva de Estoque` atômica na criação do `Pedido` | `UC-CLI-05` | `RF-PED-01`; `RNF-CON-01` (zero sobrevenda — ISO 25010 Confiabilidade) | `POST /pedidos` / `TC-EST-CONC-01` |

## Recomendações para o nosso projeto

Sete diretrizes traduzem essas evidências para a arquitetura Next.js BFF + NestJS + PostgreSQL (ADRs 0001–0006) e o `GLOSSARY.md`:

1. **Máquina de estados do `Pedido` e fila logística**: validar transições no domínio NestJS (`Aguardando Pagamento` → `Pago`/`Cancelado`; `Pago` → `Em Separação`/`Cancelado`; `Em Separação` → `Enviado`/`Cancelado`; `Enviado` → `Entregue`, ou cancelamento excepcional por extravio pelo `Administrador`). Persistir cada mudança em `historico_pedidos` na mesma transação e exigir ação explícita para assumir separação (`Pago` → `Em Separação`), com motivo obrigatório em exceções.
2. **Padrão híbrido Ledger + Saldo Materializado**: manter `movimentacoes_estoque` imutável (`tipo`, `quantidade_delta`, `motivo`, `pedido_id`, `usuario_id`, `criado_em`) atualizando `produtos.estoque` atomicamente (`UPDATE ... WHERE estoque >= $qtd`) na mesma transação do **ADR-0005**, garantindo zero sobrevenda e auditoria integral.
3. **`Produto Desativado` e *snapshot* no `Pedido`**: substituir exclusão física por `ativo = false` (`Produto Desativado`), ocultando da vitrine e bloqueando novas compras sem romper Pedidos antigos. Fotografar `nome`, `preco_unitario` e `peso_gramas` nos itens do `Pedido`.
4. **Cancelamento, `Estorno` e expiração idempotentes**: agendar *cron job* no NestJS para expirar Pedidos em `Aguardando Pagamento` após 30 minutos (PIX) ou 3 dias (boleto), liberando a `Reserva de Estoque`. Ao cancelar `Pedido` `Pago` (antes de `Enviado`), acionar `estornar(pagamentoId)` no gateway simulado (**ADR-0003**) com chave de idempotência e status explícito por meio de pagamento.
5. **Conformidade legal enxuta e recorte documentado**: implementar no Next.js rodapé com dados institucionais (Decreto 7.962/2013 art. 2º), preço à vista em fonte ≥ 12 com tabela de parcelamento até 12x exibindo juros/CET e total (Lei 10.962/2004, Decreto 5.903/2006, CDC arts. 52/54-B), revisão de checkout com comprovante imprimível (Decreto 7.962/2013 art. 4º) e indicação da garantia legal de 90 dias e arrependimento de 7 dias (CDC arts. 26 e 49). Registrar formalmente **Fora de Escopo Justificado** para logística reversa, NF-e na SEFAZ e SAC completo.
6. **SSE (ADR-0006) para os três papéis e seis KPIs operacionais**: notificar **Cliente** (transições e `Estorno`), **Operador Logístico** (novos `Pago` e cancelamentos em separação) e **Administrador** (`Estoque Mínimo` e exceções). Exibir no painel: receita aprovada, Pedidos por status, ticket médio, taxa de pagamento efetivado por meio, Produtos em `Estoque Mínimo`/zerados e Pedidos atrasados.
7. **Padrão documental integrado ao contrato OpenAPI**: versionar a especificação em Markdown ao lado de `packages/contrato/openapi.yaml` (**ADR-0001** e **ADR-0004**), usando `UC-CLI/ADM/LOG-xx` (Cockburn *fully dressed*), `RF-xxx` verificáveis (ISO 29148), `RNF-xxx` quantificados pelas 9 características da **ISO/IEC 25010:2023**, `RN-xxx` isoladas e **Matriz de Rastreabilidade** ligando origem legal/negócio → `RN` → `UC` → `RF`/`RNF` → endpoint OpenAPI → teste.

## Sources

[1] Fluxo e status de pedidos — VTEX Help Center. https://help.vtex.com/pt/tutorial/fluxo-e-status-de-pedidos--tutorials_196
[2] Como a reserva funciona — VTEX Help Center. https://help.vtex.com/pt/docs/tutorials/como-a-reserva-funciona
[3] Cadastrar rastreio na nota fiscal — VTEX Help Center. https://help.vtex.com/pt/docs/tutorials/cadastrar-rastreio-na-nota-fiscal
[4] Cancelamento de pedido solicitado pelo cliente — VTEX Help Center. https://help.vtex.com/pt/docs/tutorials/cancelamento-de-pedido-por-parte-do-cliente
[5] Histórico de movimentações do inventário — VTEX Help Center. https://help.vtex.com/pt/docs/tutorials/historico-de-movimentacoes-do-inventario
[6] Apps in order management — Shopify Dev. https://shopify.dev/docs/apps/build/orders-fulfillment/order-management-apps
[7] About fulfillment services — Shopify Dev. https://shopify.dev/docs/apps/build/orders-fulfillment/fulfillment-service-apps
[8] Apps in inventory management — Shopify Dev. https://shopify.dev/docs/apps/build/orders-fulfillment/inventory-management-apps
[9] Shopify Help Center | Fulfilling orders. https://help.shopify.com/en/manual/fulfillment/fulfilling-orders
[10] Shopify Help Center | Canceling orders. https://help.shopify.com/en/manual/orders/cancel-delete-order
[11] Shopify Help Center | Product details. https://help.shopify.com/en/manual/products/details/product-status
[12] Shopify Help Center | Store notifications. https://help.shopify.com/en/manual/orders/notifications
[13] Shopify Help Center | Analytics overview dashboard. https://help.shopify.com/en/manual/reports-and-analytics/shopify-reports/overview-dashboard
[14] Fulfillment Order — Admin API 2025-03 (Nuvemshop / Tiendanube). https://tiendanube.github.io/api-documentation/resources/fulfillment-order
[15] Order — Admin API 2025-03 (Nuvemshop / Tiendanube). https://tiendanube.github.io/api-documentation/resources/order
[16] Product — Admin API 2025-03 (Nuvemshop / Tiendanube). https://tiendanube.github.io/api-documentation/resources/product
[17] Webhook — Admin API 2025-03 (Nuvemshop / Tiendanube). https://tiendanube.github.io/api-documentation/resources/webhook
[18] Order Statuses Documentation - WooCommerce. https://woocommerce.com/document/managing-orders/order-statuses/
[19] Refunding Orders in WooCommerce Documentation - WooCommerce. https://woocommerce.com/document/woocommerce-refunds/
[20] Products Settings Documentation - WooCommerce. https://woocommerce.com/document/configuring-woocommerce-settings/products/
[21] L8078compilado — Lei nº 8.078, de 11 de setembro de 1990 (Código de Defesa do Consumidor). https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm
[22] Decreto nº 7962 — Decreto nº 7.962, de 15 de março de 2013 (Contratação no comércio eletrônico). https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2013/decreto/d7962.htm
[23] L10962 — Lei nº 10.962, de 11 de outubro de 2004 (Oferta e afixação de preços). https://www.planalto.gov.br/ccivil_03/_ato2004-2006/2004/lei/l10.962.htm
[24] Decreto nº 5903 — Decreto nº 5.903, de 20 de setembro de 2006 (Regulamentação de preços e infrações). https://www.planalto.gov.br/ccivil_03/_ato2004-2006/2006/decreto/d5903.htm
[25] AJUSTE SINIEF 7/05 — Conselho Nacional de Política Fazendária CONFAZ. https://www.confaz.fazenda.gov.br/legislacao/ajustes/2005/AJ007_05
[26] Pix — Banco Central do Brasil. https://www.bcb.gov.br/estabilidadefinanceira/pix
[27] Espaço Consumidor – PROCON.SP. https://www.procon.sp.gov.br/espaco-consumidor/
[28] ISO/IEC 25010:2023 - Systems and software engineering — Systems and software Quality Requirements and Evaluation (SQuaRE) — Product quality model. https://www.iso.org/standard/78176.html
[29] ISO 25010 — ISO25000 Quality Model Characteristics. https://iso25000.com/index.php/en/iso-25000-standards/iso-25010
[30] ISO/IEC/IEEE 29148:2018 - Systems and software engineering — Life cycle processes — Requirements engineering. https://www.iso.org/standard/72089.html
[31] System Requirements Definition - SEBoK. https://sebokwiki.org/wiki/System_Requirements
[32] ISO/IEC/IEEE 29148 Requirements Specification Templates | ReqView Documentation. https://www.reqview.com/doc/iso-iec-ieee-29148-templates/
[33] Requirements Traceability Links | ReqView Documentation. https://www.reqview.com/doc/requirements-traceability-links/
[34] Use Case — Martin Fowler. https://martinfowler.com/bliki/UseCase.html
[35] GitHub - jam01/SRS-Template: A markdown template for Software Requirements Specification based on IEEE 830 and ISO/IEC/IEEE 29148:2011. https://github.com/jam01/SRS-Template
[36] GitHub - Salma-Mamdoh/Toffee-E-commerce-Application: Software Engineering Course E-commerce SRS & SDS. https://github.com/Salma-Mamdoh/Toffee-E-commerce-Application
