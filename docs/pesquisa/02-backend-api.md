# Arquitetura de Back-end e API REST para E-commerce de Eletrônicos em NestJS e PostgreSQL

Plataformas consolidadas de comércio eletrônico e pagamentos convergem para cinco pilares: contratos HTTP explícitos e idempotentes, máquinas de estados determinísticas com trilha auditável, concorrência ancorada em transações ACID no PostgreSQL, representação monetária exata e snapshots imutáveis após o fechamento do Pedido [1, 3, 9, 13, 15, 27]. Especificações da IETF e arquiteturas de referência (Stripe, Adyen, PayPal, Mercado Pago, Shopify, commercetools, Medusa, Saleor, Vendure e Adobe Commerce) embasam as decisões concretas a seguir para uma API REST NestJS + PostgreSQL consumida por BFF Next.js (App Router) sob contrato OpenAPI 3.1.

## Idempotência

Os métodos `GET`, `PUT` e `DELETE` são idempotentes por definição na RFC 9110, enquanto `POST` e `PATCH` não são [1, 2]. Diante de timeouts, quedas de rede ou cliques duplos, reenviar um `POST` sem proteção pode duplicar Pedidos, Reservas de Estoque ou Pagamentos [1, 2, 3].

### Padrão IETF e prática entre gateways

O rascunho em trilha de padronização do grupo HTTPAPI da IETF (`draft-ietf-httpapi-idempotency-key-header-09`, novembro de 2026) define o cabeçalho `Idempotency-Key` como string opaca gerada pelo cliente (UUID v4 recomendado), jamais reutilizada para payloads distintos [1].

| Referência | Cabeçalho | Formato / Limite | Retenção (TTL) | Conflito de payload | Requisição concorrente |
|---|---|---|---|---|---|
| IETF Draft [1] | `Idempotency-Key` | String (UUID v4) | Documentada pelo servidor | `422 Unprocessable Content` (`problem+json`) | `409 Conflict` |
| Stripe v1/v2 [2] | `Idempotency-Key` | Até 255 chars (UUID v4) | Mínimo 24h (poda após 24h) | Erro de parâmetros incompatíveis | Rejeita sem salvar resultado (permite retry) |
| Adyen [4] | `Idempotency-Key` | Máx. 64 chars (UUID v4) | 7 a 14 dias por conta | Rejeita divergência | `409` ou `422` (cód. `704`) + `transient-error: true` |
| PayPal [5] | `PayPal-Request-Id` | Até 38 chars (UUID) | Por API (única por operação) | Devolve estado atual do recurso | Processa a primeira; pode falhar a segunda |
| Mercado Pago [6] | `X-Idempotency-Key` | String / UUID v4 (obrigatório) | Janela do Pagamento | Rejeita reuso divergente | Conflito enquanto em processamento |

Na Stripe API v1, o servidor armazena status e corpo da primeira resposta — inclusive erros `500` — após o início da execução, sem gravar falhas prévias de validação ou concorrência [2]. Na Stripe API v2, retentativas podem concluir trabalho parcialmente falho [2], enquanto o PayPal retorna sempre o estado atual do recurso [5].

### Armazenamento, TTL e concorrência no PostgreSQL

Persistir chaves no próprio PostgreSQL (em vez de cache volátil isolado) permite vincular o estado da chave às mutações locais na mesma transação ACID [3]. Seguindo o padrão de Brandur Leach, a tabela `idempotency_keys` possui índice único `(usuario_id, idempotency_key)` — isolando chaves por Usuário —, além de `request_method`, `request_path`, `request_hash` (SHA-256 do payload canônico), `locked_at`, `recovery_point` (`started` a `finished`), `response_code` e `response_body` [1, 3].

O controle de concorrência opera em quatro ramos:

- **Primeira chegada**: insere o registro com `locked_at = now()` via `INSERT ... ON CONFLICT DO NOTHING` ou transação `SERIALIZABLE` antes dos efeitos colaterais [3].
- **Duas requisições simultâneas (em voo)**: a segunda encontra `locked_at` ativo dentro do timeout (ex.: 30s) e recebe `409 Conflict` em `application/problem+json`, permitindo retry seguro com a mesma chave [1, 3, 4].
- **Retentativa concluída com mesmo hash**: devolve `response_code` e `response_body` gravados e ecoa `Idempotency-Key` na resposta [1, 2, 4].
- **Mesma chave com payload diferente**: o hash diverge e o servidor retorna `422 Unprocessable Content`, conforme a seção 2.7 do rascunho da IETF [1]. Um job periódico remove chaves após TTL de 24 horas [2, 3].

### Endpoints protegidos na loja

Exige-se `Idempotency-Key` (retornando `400 Bad Request` se ausente [1]) apenas nos endpoints `POST` com mutação crítica de estoque ou valor financeiro:

1. `POST /v1/pedidos`: evita criação duplicada de Pedido, dupla Reserva de Estoque e consumo duplo de Cupom.
2. `POST /v1/pedidos/{id}/pagamentos`: evita Pagamento duplicado ou múltiplos QR Codes PIX/boletos ativos.
3. `POST /v1/admin/pedidos/{id}/estornos`: garante que o total estornado nunca exceda o valor pago [4].

## Máquina de estados do Pedido

Plataformas maduras separam o ciclo financeiro do logístico ou impõem uma máquina de estados finita (FSM) com guardas explícitas antes de cada transição [7, 8, 9, 13, 14].

| Plataforma | Arquitetura de estados | Estados do Pedido / Logística | Estados financeiros / Pagamento | Governança e auditoria |
|---|---|---|---|---|
| **Shopify** [7, 8] | Eixos ortogonais | `UNFULFILLED`, `IN_PROGRESS`, `ON_HOLD`, `SCHEDULED`, `PARTIALLY_FULFILLED`, `FULFILLED`, `REQUEST_DECLINED` | `PENDING`, `AUTHORIZED`, `PARTIALLY_PAID`, `PAID`, `PARTIALLY_REFUNDED`, `REFUNDED`, `VOIDED`, `EXPIRED` | Status financeiro independe da abertura do Pedido [7] |
| **commercetools** [9] | Três enums + FSM customizável | `orderState` (`Open`, `Confirmed`, `Complete`, `Cancelled`) + `shipmentState` (`Ready`, `Pending`, `Partial`, `Shipped`) | `paymentState` (`BalanceDue`, `Failed`, `Pending`, `CreditOwed`, `Paid`) | Recurso `State` com transições explícitas e concorrência otimista por `version` [9] |
| **Medusa v2** [10, 36] | Módulos + Workflows | Order (`draft`, `pending`, `completed`, `canceled`) + Fulfillment isolado | Payment Module (`PaymentCollection`, captura e estorno) | Linha do tempo versionada do Pedido [10] |
| **Saleor** [11, 12] | Checkout → Order + Transaction | `DRAFT`, `UNCONFIRMED`, `UNFULFILLED`, `PARTIALLY_FULFILLED`, `FULFILLED`, `CANCELED`, `EXPIRED` | Objeto `Transaction` desacoplado | Transições ligadas ao Checkout e Fulfillment [11, 12] |
| **Vendure** [13] | FSM tipada (`OrderProcess`) | `AddingItems` → `ArrangingPayment` → `PaymentAuthorized` → `PaymentSettled` → `Shipped` → `Delivered` / `Cancelled` | Integrado à FSM + entidade `Payment` | Hooks `onTransitionStart` (guardas) e `onTransitionEnd` (efeitos) [13] |
| **Adobe Commerce** [14] | *State* (interno) vs. *Status* (rótulo) | States (`new`, `pending_payment`, `processing`, `complete`, `closed`, `canceled`, `holded`) mapeados a rótulos visíveis | Invoice e Credit Memo (estorno leva a `closed`) | Apenas *State* governa regras; *Status* comunica progresso [14] |

Separar o estado do **Pagamento** (`PENDENTE`, `APROVADO`, `RECUSADO`, `EXPIRADO`, `ESTORNADO`) do **Status do Pedido** permite múltiplas tentativas de Pagamento (ex.: cartão recusado seguido de PIX aprovado) sem corromper o fluxo do Pedido [7, 9, 36]. Adotar uma tabela explícita de transições válidas inspirada no Vendure bloqueia saltos ilegais [13].

### Transições autorizadas e Histórico do Pedido

| Origem | Destino | Ator | Pré-condições e efeitos |
|---|---|---|---|
| *(criação)* | `Aguardando Pagamento` | **Cliente** | Reserva de Estoque atômica, snapshot de preços/Frete/Endereço de Entrega e Prazo de Pagamento (30 min PIX; 3 dias boleto) |
| `Aguardando Pagamento` | `Pago` | **Sistema** (webhook) | Pagamento confirmado; publica evento SSE e Notificação |
| `Aguardando Pagamento` | `Cancelado` | **Cliente**, **Administrador** ou **Sistema** (job) | Devolve Reserva de Estoque (Movimentação de Estoque positiva) e libera uso de Cupom |
| `Pago` | `Em Separação` | **Operador Logístico** | Inicia separação física; publica evento SSE |
| `Pago` ou `Em Separação` | `Cancelado` | **Cliente** ou **Administrador** | Permitido apenas antes do envio; dispara **Estorno** e devolve estoque |
| `Em Separação` | `Enviado` | **Operador Logístico** | Exige **Código de Rastreio**; bloqueia cancelamento posterior |
| `Enviado` | `Entregue` | **Operador Logístico** | Conclui entrega; habilita **Avaliação** dos Produtos pelo Cliente |

Cada mudança de Status do Pedido grava, na mesma transação SQL, uma linha imutável em `historico_pedidos` (`status_anterior`, `status_novo`, `autor_usuario_id`, `papel_autor`, `observacao`, `criado_em`), servindo simultaneamente de auditoria e **Histórico do Pedido** exibido ao Cliente.

## Estoque e reservas

A gestão concorrente de estoque contrapõe dois riscos: **oversell** (vender além do saldo físico) e **retenção improdutiva** (estoque travado por Pedidos não pagos).

### Reserva na criação do Pedido vs. na aprovação do Pagamento

Baixar estoque apenas na aprovação do Pagamento evita retenção por boletos abandonados, mas abre janela severa de oversell em meios assíncronos (boleto de 3 dias ou PIX pendente), obrigando cancelamentos e Estornos manuais. Por isso, plataformas como Medusa (*Inventory Module* com `ReservationItem`) reservam na criação do Pedido [17], escolha já fixada na ADR-0005. O custo do estoque temporariamente bloqueado é controlado pelo **Prazo de Pagamento** e pelo job automático de expiração.

### `UPDATE` atômico vs. lock explícito no PostgreSQL

No MVCC do PostgreSQL, `SELECT` comum nunca bloqueia escritas e não evita corridas *read-modify-write* [15, 16]. Duas técnicas garantem segurança contra oversell:

1. **`UPDATE` condicional atômico**:
   ```sql
   UPDATE produtos
   SET estoque_disponivel = estoque_disponivel - $1, atualizado_em = now()
   WHERE id = $2 AND ativo = true AND estoque_disponivel >= $1
   RETURNING id, estoque_disponivel;
   ```
   Em `READ COMMITTED`, o PostgreSQL adquire lock de linha `FOR NO KEY UPDATE` (sem bloquear chaves estrangeiras `FOR KEY SHARE`) e reavalia o `WHERE` sobre a tupla confirmada mais recente [15]. Se `rowCount === 0`, a transação sofre rollback e a API retorna `409 Conflict`.
2. **Ordenação determinística anti-deadlock**: quando um Pedido contém vários Produtos, adquirir locks de linha em ordem arbitrária entre duas transações concorrentes gera *deadlocks* (seção 13.3.4 do PostgreSQL) [15]. Ordenar sempre os itens por `produto_id ASC` antes dos `UPDATE` (ou `SELECT ... FOR UPDATE ORDER BY id ASC`) elimina deadlocks por construção [15].

### Coexistência entre saldo em coluna e ledger de Movimentação de Estoque

Saldo em coluna e ledger append-only **devem coexistir na mesma transação ACID**:

- **`movimentacoes_estoque` (ledger)**: grava cada entrada, Reserva de Estoque (delta negativo com `pedido_id`), devolução por cancelamento/expiração (delta positivo) e ajuste manual do Administrador, com `motivo` e `usuario_id`.
- **`produtos.estoque_disponivel` (`CHECK >= 0`)**: saldo materializado que permite leitura $O(1)$ no catálogo e ponto único de lock de linha no `UPDATE` atômico (sem precisar agregar todo o ledger ou travar a tabela) [15].

A invariante `estoque_disponivel = SUM(movimentacoes_estoque.quantidade_delta)` permanece auditável. Após cada reserva, verifica-se `estoque_disponivel <= estoque_minimo` para alertar o Administrador sobre **Estoque Mínimo**.

### Job de expiração com `SKIP LOCKED`

Um agendador (a cada 1 minuto no NestJS) seleciona Pedidos vencidos usando `FOR UPDATE SKIP LOCKED`, permitindo múltiplas instâncias da API em paralelo sem duplicidade nem contenção [15]:

```sql
SELECT id FROM pedidos
WHERE status = 'AGUARDANDO_PAGAMENTO' AND prazo_pagamento_em <= now()
ORDER BY prazo_pagamento_em ASC LIMIT 50
FOR UPDATE SKIP LOCKED;
```

Para cada Pedido expirado, a transação muda o status para `Cancelado`, grava o Histórico do Pedido, devolve o estoque (ordenado por `produto_id`), registra a Movimentação de Estoque e insere o evento no outbox para SSE.

## Pagamentos e webhooks

Mesmo usando gateway simulado atrás de interface (ADR-0003), adotar os contratos de Stripe e Mercado Pago prepara o domínio para provedores reais sem reescrita.

### Segurança, reentrega, ordenação e deduplicação de webhooks

Webhooks em Stripe e Mercado Pago operam com entrega *at-least-once* via `HTTP POST` e exigem quatro proteções [18, 19]:

1. **Assinatura HMAC sobre o corpo bruto**: Stripe usa `Stripe-Signature` (`whsec_...`) [18] e Mercado Pago usa `x-signature` (`ts=...,v1=<hmac_sha256>`) [19]. O endpoint NestJS deve habilitar `rawBody: true` para validar o HMAC antes do parsing JSON (qualquer reserialização invalida a assinatura) [18] e checar a janela do timestamp contra replay.
2. **Resposta rápida (`2xx`)**: timeouts ou `5xx` acionam retentativas com backoff exponencial [18]; o endpoint persiste o evento rapidamente e devolve `200 OK` [18].
3. **Deduplicação transacional**: gravar `(provedor, evento_externo_id)` com restrição `UNIQUE` em `webhook_eventos_processados` na mesma transação que atualiza o Pagamento neutraliza reentregas duplicadas.
4. **Eventos fora de ordem**: a máquina de estados do Pagamento aplica transições monotônicas (rejeita regressão de `APROVADO`/`ESTORNADO` para `PENDENTE`) ou consulta o estado autoritativo no gateway (padrão de eventos *thin* da Stripe) [18].

### PIX, boleto, cartão parcelado e gateway simulado

Na documentação do Mercado Pago para o Brasil [6, 20, 21]:

- **PIX (30 minutos)**: cria-se Pagamento instantâneo com `expiration_time` explícito (`now() + 30 min`), retornando QR Code, código *copia e cola* e `expira_em`; liquidação e expiração chegam de forma assíncrona [6].
- **Boleto (3 dias)**: requer CPF e endereço completo do pagador, retorna linha digitável e código de barras, com compensação assíncrona até o vencimento de 3 dias [20].
- **Cartão de crédito (até 12x)**: em produção exige tokenização client-side (`CardToken` / `PaymentMethod`) para conformidade PCI, com `installments` de 1 a 12 (PIX e boleto sempre usam `installments = 1`) [21, 23].

Seguindo o Payment Module da Medusa [36] e a ADR-0003, o back-end define `PaymentGatewayPort` (`criarPagamentoPix`, `criarPagamentoBoleto`, `cobrarCartao`, `estornarPagamento`) e implementa `SimulatedPaymentGateway`. Nenhum dado de cartão é salvo: números de cartão de teste (como a convenção da Stripe `4242...` para aprovação e números dedicados para recusa por saldo insuficiente ou expiração) definem o resultado imediato [23], enquanto um gatilho interno/dev dispara webhooks assinados em HMAC-SHA256 para simular liquidação ou expiração de PIX e boletos.

### Padrão Transactional Outbox e consistência com SSE

Atualizar o banco e emitir evento SSE fora da transação gera *dual-write*: uma falha intermediária deixa o Pedido `Pago` sem notificar o Cliente [22]. Com o padrão **Transactional Outbox** (Chris Richardson), o serviço insere uma linha em `outbox_eventos` dentro da mesma transação ACID que atualiza Pagamento, Status do Pedido e Histórico do Pedido [22].

Um relay assíncrono (polling com `FOR UPDATE SKIP LOCKED` ou `LISTEN/NOTIFY`) publica os eventos em ordem para os canais SSE e cria **Notificações** internas, marcando-os como publicados [15, 22]. Como a entrega é *at-least-once*, o cliente SSE reconecta com `Last-Event-ID` para deduplicação [22].

## Cupons, Promoções e cálculo do total

No domínio da loja, **Promoção** (preço reduzido de um Produto por período) e **Cupom** (código digitado pelo Cliente com valor fixo ou percentual, validade, limite de usos, pedido mínimo e regra opcional de um uso por Cliente) são distintos.

### Combinação e limite de usos sob concorrência

Plataformas como commercetools (`DiscountCode` com `maxApplications` e `maxApplicationsPerCustomer`) [24] e Medusa (*Promotion Module* com orçamentos de campanha) [25] adotam regras explícitas de empilhamento. Para a loja de eletrônicos:

- Cada Produto possui no máximo uma **Promoção** ativa por vez; o Cliente aplica no máximo **um Cupom por Pedido**, controlado pelo sinalizador `acumulavel_com_promocao` (definido pelo Administrador).
- O limite global de usos é garantido atomicamente no PostgreSQL (evitando corrida de resgate simultâneo):
  ```sql
  UPDATE cupons SET usos_atuais = usos_atuais + 1
  WHERE id = $1 AND ativo = true AND now() BETWEEN valido_de AND valido_ate
    AND (limite_usos IS NULL OR usos_atuais < limite_usos)
  RETURNING id;
  ```
- A regra de **um uso por Cliente** é imposta por restrição `UNIQUE (cupom_id, cliente_id) WHERE estornado_em IS NULL` na tabela `usos_cupom`, dispensando locks manuais na aplicação [15].

### Ordem de cálculo, arredondamento e dinheiro em centavos

Todo cálculo financeiro ocorre exclusivamente no servidor nesta sequência fixa:

1. **Subtotal bruto**: soma de `preco_unitario_original * quantidade`.
2. **Promoção por Produto**: aplica preço promocional vigente, gerando `desconto_promocoes` e o **subtotal pós-promoções**.
3. **Cupom sobre o Pedido**: valida `valor_minimo_pedido_centavos` sobre o subtotal pós-promoções; se fixo, limita a `MIN(valor_fixo, subtotal_pos_promocoes)` (nunca negativo); incide sobre Produtos, não sobre o Frete.
4. **Frete e total final**: aplica regra de frete grátis sobre o subtotal após descontos e soma `valor_frete_centavos`, resultando em `subtotal_pos_promocoes - desconto_cupom + valor_frete`.

Tipos de ponto flutuante (`REAL`, `DOUBLE PRECISION`, `float`) são proibidos para dinheiro [27, 28]. O tipo nativo `money` do PostgreSQL também deve ser evitado por depender do locale `lc_monetary` (quebrando restauração de dumps) e truncar divisões por inteiros [28]. Entre `NUMERIC(12, 2)` (exato, recomendado pelo PostgreSQL para multi-moeda ou frações de centavo, mas mais lento e serializado como string em JSON) [27] e **inteiros em centavos (`BIGINT`, padrão da Stripe e `centAmount` da commercetools)** [9, 26], a loja monomoeda em `BRL` (duas casas decimais) [26] beneficia-se de **centavos inteiros (`BIGINT` no banco, `integer` no OpenAPI)** encapsulados como Value Object imutável (padrão *Money* de Martin Fowler) [29]. Percentuais e parcelas usam arredondamento *half-even* (padrão da commercetools [9]) e alocação de centavos restantes (`allocate` de Fowler) na primeira parcela ou proporcionalmente aos itens, sem jamais perder centavos [29].

## Frete

A commercetools modela entrega associando métodos a zonas geográficas (`zoneRates`), faixas tarifárias (`tiers`) e limiar de frete grátis (`freeAbove`), congelando o resultado no Pedido [9, 30].

### Região de Frete por CEP, peso e frete grátis

No Brasil, o CEP dos Correios tem 8 dígitos em que o **primeiro dígito (`0` a `9`) identifica a macro-região postal**. Esse dígito mapeia diretamente a **Região de Frete** do glossário: `0` Grande São Paulo; `1` Interior de SP; `2` RJ/ES; `3` MG; `4` BA/SE; `5` PE/AL/PB/RN; `6` CE/PI/MA/PA/AM/AC/AP/RR; `7` DF/GO/TO/MT/MS/RO; `8` PR/SC; `9` RS.

O banco separa duas tabelas geridas pelo Administrador: `regioes_frete` (`digito_cep CHAR(1) UNIQUE`, `nome`, `prazo_dias_uteis`, `ativa`) e `faixas_peso_frete` (`regiao_frete_id`, `peso_min_gramas`, `peso_max_gramas`, `valor_centavos`, sem sobreposição de intervalos). O servidor soma `SUM(produto.peso_gramas * quantidade)`, localiza a Região de Frete pelo primeiro dígito do CEP e aplica `valor_frete_centavos = 0` se o subtotal atingir `configuracoes_loja.frete_gratis_minimo_centavos` (análogo ao `freeAbove` [30]).

No fechamento do Pedido, grava-se um **snapshot imutável** contendo endereço completo (CEP, logradouro, número, complemento, bairro, cidade, UF), Região de Frete, peso total em gramas, prazo em dias úteis e valor final do Frete em centavos [9]. Reajustes futuros nas tabelas ou exclusão do Endereço de Entrega salvo pelo Cliente jamais alteram Pedidos já criados.

## Desenho da API e DTOs

Plataformas como Medusa v2 (separação explícita entre `/store/*` e `/admin/*`) [34], commercetools (contratos REST com `expand` e `version`) [9] e Shopify (paginação por cursor) [32] convergem para fronteiras rígidas por papel e erros padronizados.

### Rotas, papéis e versionamento

Com Next.js como BFF exclusivo (ADR-0002) e `packages/contrato/openapi.yaml` em OpenAPI 3.1 escrito antes do código (ADRs 0001 e 0004) [35], adota-se **versionamento por prefixo de URI (`/v1/...`)** nativo no NestJS e separação por contexto:

- **Visitante e Cliente (`/v1/...`)**: catálogo (`GET /v1/produtos`, `GET /v1/produtos/{slug}`, `GET /v1/categorias`, `GET /v1/produtos/{id}/avaliacoes`), autenticação (`POST /v1/auth/registro`, `/login`, `/refresh`, `GET /v1/auth/eu`), Carrinho e Lista de Desejos (`GET/PUT/DELETE /v1/carrinho`, `POST /v1/carrinho/unir`, `/v1/lista-desejos`), Endereços e Frete (`/v1/enderecos`, `POST /v1/frete/calcular`), Pedidos e Pagamentos (`POST /v1/pedidos`, `GET /v1/pedidos`, `POST /v1/pedidos/{id}/cancelar`, `POST /v1/pedidos/{id}/pagamentos`, `POST /v1/pedidos/{id}/avaliacoes`) e SSE (`GET /v1/eventos/pedidos`, ADR-0006).
- **Administrador (`/v1/admin/...`)**: gestão de Produtos (`POST/PATCH /v1/admin/produtos`, `POST /v1/admin/produtos/{id}/desativar`), Movimentações de Estoque e alerta de Estoque Mínimo, Categorias, Promoções, Cupons, Regiões de Frete, criação de Usuários internos (`/v1/admin/usuarios`), moderação de Avaliações (`/v1/admin/avaliacoes/{id}/ocultar`) e Estornos (`POST /v1/admin/pedidos/{id}/estornos`).
- **Operador Logístico (`/v1/operacao/...`)**: fila de Pedidos (`GET /v1/operacao/pedidos?status=PAGO`) e transições explícitas (`.../iniciar-separacao`, `.../enviar` exigindo `codigoRastreio`, `.../confirmar-entrega`).
- **Webhooks (`/v1/webhooks/pagamentos`)**: autenticado apenas por HMAC, sem JWT.

Separar os prefixos impede vazamento de campos administrativos (como `estoque_minimo` ou registros internos) e simplifica guards RBAC no NestJS.

### Paginação (cursor vs. offset), filtros e RFC 9457

Markus Winand (*Use The Index, Luke!*) e a Shopify evidenciam dois defeitos da paginação por `OFFSET`: custo $O(N)$ crescente em páginas profundas e deriva (*drifting*) com duplicações ou omissões quando há inserções concorrentes [32, 33]. A **paginação por cursor (keyset)** resolve ambos via `WHERE (criado_em, id) < ($ts, $id) ORDER BY criado_em DESC, id DESC LIMIT $limit + 1`, devolvendo `nextCursor` opaco (Base64URL) e `hasNextPage` [32, 33]. Como cursor não permite salto arbitrário de página [32, 33], aplica-se uma estratégia híbrida: **cursor** em Pedidos, fila operacional, Movimentações de Estoque, Notificações e Avaliações; **offset limitado** (`limit <= 50`, `page <= 100`) apenas na vitrine `GET /v1/produtos`, combinada a filtros (`categoriaId`, `marca`, `precoMinCentavos`, `precoMaxCentavos`, `emEstoque`, `busca`, `ordenacao`).

Todas as respostas `4xx`/`5xx` seguem a **RFC 9457 (Problem Details)** com media type `application/problem+json` via `ExceptionFilter` global no NestJS [31]: `type` (URI identificadora do erro), `title`, `status`, `detail`, `instance` (`traceId`) e, em `422 Unprocessable Content` de validação, a extensão `errors` com `{ pointer, detail }` em JSON Pointer (`#/itens/0/quantidade`) [31].

### Convenções de DTO e snapshot nos itens do Pedido

Com `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`, DTOs de entrada nunca aceitam campos calculados (`precoCentavos`, `totalCentavos`, `status`, `clienteId`), bloqueando *mass assignment*. DTOs de saída explicitam unidades no nome (`precoCentavos`, `pesoGramas`, `prazoDiasUteis`) e datas em ISO-8601 UTC. Assim como os `LineItems` da commercetools [9], cada linha em `itens_pedido` grava um **snapshot imutável** (`nome_produto_snapshot`, `preco_unitario_original_centavos`, `preco_unitario_efetivo_centavos`, `desconto_promocao_centavos`, `peso_gramas_snapshot`, `quantidade`), preservando Pedidos antigos mesmo após reajustes ou **Produto Desativado**.

## Modelo de dados de referência

O esquema PostgreSQL abrange os nove domínios com chaves estrangeiras, `CHECK` constraints para invariantes de estoque e dinheiro e índices alinhados às consultas críticas [3, 9, 15, 27].

| Domínio | Tabelas | Colunas-chave e restrições | Relações principais |
|---|---|---|---|
| **Usuários** | `usuarios` | `id` (UUID), `nome`, `email` (`UNIQUE`), `senha_hash`, `cpf` (`UNIQUE`), `papel` (`CLIENTE`, `ADMINISTRADOR`, `OPERADOR_LOGISTICO`), `ativo`, `criado_por_id` | `criado_por_id -> usuarios(id)` (auditoria de Usuários internos) |
| **Catálogo** | `categorias`, `produtos`, `produto_especificacoes`, `produto_imagens`, `promocoes` | `categorias.categoria_pai_id` (máx. 2 níveis); `produtos`: `slug` (`UNIQUE`), `marca`, `preco_centavos` (`BIGINT >= 0`), `peso_gramas` (`> 0`), `estoque_disponivel` (`>= 0`), `estoque_minimo`, `ativo`; `promocoes`: `preco_promocional_centavos`, `inicio_em`, `fim_em` (`fim_em > inicio_em`) | `produtos -> categorias`; `promocoes`, `especificacoes`, `imagens -> produtos` |
| **Carrinho e Desejos** | `carrinhos`, `itens_carrinho`, `lista_desejos` | `carrinhos`: `cliente_id` (`UNIQUE`), `visitante_token` (`UNIQUE`); `itens_carrinho`: `UNIQUE(carrinho_id, produto_id)`, `quantidade > 0`; `lista_desejos`: `PK(cliente_id, produto_id)` | `carrinhos -> usuarios`; `itens_carrinho -> produtos` |
| **Endereço e Frete** | `enderecos_entrega`, `regioes_frete`, `faixas_peso_frete` | `enderecos_entrega`: `cep` (`CHAR(8)`), logradouro, número, bairro, cidade, `uf` (`CHAR(2)`); `regioes_frete`: `digito_cep` (`CHAR(1) UNIQUE`), `prazo_dias_uteis`; `faixas_peso_frete`: `peso_min_gramas`, `peso_max_gramas`, `valor_centavos` | `enderecos_entrega -> usuarios`; `faixas_peso_frete -> regioes_frete` |
| **Cupons** | `cupons`, `usos_cupom` | `cupons`: `codigo` (`CITEXT UNIQUE`), `tipo` (`FIXO`, `PERCENTUAL`), `valor`, `valor_minimo_pedido_centavos`, `limite_usos`, `usos_atuais` (`>= 0`), `um_uso_por_cliente`, `acumulavel_com_promocao`, `valido_de`, `valido_ate`; `usos_cupom`: `UNIQUE(cupom_id, cliente_id) WHERE estornado_em IS NULL` | `usos_cupom -> cupons`, `usuarios`, `pedidos` |
| **Pedidos** | `pedidos`, `itens_pedido`, `historico_pedidos` | `pedidos`: `numero` (`UNIQUE`), `status`, `subtotal_centavos`, `desconto_promocoes_centavos`, `desconto_cupom_centavos`, `valor_frete_centavos`, `total_centavos`, `prazo_pagamento_em`, `codigo_rastreio`, `endereco_snapshot`, `prazo_entrega_dias_uteis`; `itens_pedido`: snapshots; `historico_pedidos`: `status_anterior`, `status_novo`, `autor_usuario_id`, `observacao` | `pedidos -> usuarios`; `itens_pedido -> pedidos`, `produtos` (`ON DELETE RESTRICT`) |
| **Pagamentos** | `pagamentos`, `estornos`, `webhook_eventos_processados` | `pagamentos`: `metodo` (`PIX`, `BOLETO`, `CARTAO_CREDITO`), `status`, `valor_centavos`, `parcelas` (`1..12`), `referencia_externa` (`UNIQUE`), `expira_em`; `estornos`: `valor_centavos`, `status`, `motivo`; `webhook_eventos_processados`: `UNIQUE(provedor, evento_externo_id)` | `pagamentos -> pedidos`; `estornos -> pagamentos` |
| **Estoque (Ledger)** | `movimentacoes_estoque` | `produto_id`, `tipo` (`ENTRADA_REPOSICAO`, `RESERVA_PEDIDO`, `DEVOLUCAO_CANCELAMENTO`, `DEVOLUCAO_EXPIRACAO`, `AJUSTE_MANUAL`), `quantidade_delta` (`<> 0`), `saldo_resultante`, `pedido_id`, `usuario_id`, `motivo`, `criado_em` | `movimentacoes_estoque -> produtos`, `pedidos` |
| **Avaliação e Infra** | `avaliacoes`, `notificacoes`, `idempotency_keys`, `outbox_eventos` | `avaliacoes`: `UNIQUE(cliente_id, produto_id, pedido_id)`, `nota` (`1..5`), `oculta`; `notificacoes`: `usuario_id`, `tipo`, `payload`, `lida_em`; `idempotency_keys`: `UNIQUE(usuario_id, chave)`, `request_hash`, `response_code`, `response_body`, `expira_em`; `outbox_eventos`: `tipo_evento`, `payload`, `publicado_em` | `avaliacoes` exige Pedido `Entregue`; índice parcial `WHERE publicado_em IS NULL` no outbox |

Índices compostos essenciais para o PostgreSQL:

- **`pedidos`**: índice parcial `(status, prazo_pagamento_em) WHERE status = 'AGUARDANDO_PAGAMENTO'` para o job de expiração com `SKIP LOCKED` [15], e `(cliente_id, criado_em DESC, id DESC)` para paginação por cursor do Cliente [33].
- **`movimentacoes_estoque`**: `(produto_id, criado_em DESC)` para auditoria cronológica do ledger por Produto.
- **`produtos`**: `(categoria_id, ativo, preco_centavos)` para filtros combinados e ordenação de catálogo.

## Recomendações para o nosso projeto

Integrando as evidências primárias às seis ADRs do projeto (OpenAPI 3.1 + Prism, BFF Next.js com cookie `httpOnly`, gateway simulado atrás de interface, monorepo pnpm `packages/contrato`, Reserva de Estoque na criação do Pedido e SSE repassado pelo Next.js), adotam-se oito decisões vinculantes:

1. **Idempotência obrigatória em PostgreSQL (`Idempotency-Key`)**: exigir UUID v4 (máx. 64 chars) em `POST /v1/pedidos`, `POST /v1/pedidos/{id}/pagamentos` e `POST /v1/admin/pedidos/{id}/estornos`, com chave única `(usuario_id, chave)`, fingerprint SHA-256, `409 Conflict` em voo, `422 Unprocessable Content` para payload divergente e TTL de 24h [1, 2, 3, 4].
2. **FSM explícita para Pedido + máquina de Pagamento independente**: validar todas as transições do **Status do Pedido** (`Aguardando Pagamento` → `Pago` → `Em Separação` → `Enviado` → `Entregue`; `Cancelado` apenas antes de `Enviado`) por papel autorizado, gravando **Histórico do Pedido** na mesma transação [13, 14] e mantendo `pagamentos` com ciclo próprio [7, 9, 36].
3. **Estoque híbrido (saldo + ledger) com ordenação anti-deadlock**: atualizar `produtos.estoque_disponivel` via `UPDATE ... WHERE estoque_disponivel >= $qtd` ordenando os itens por `produto_id ASC` e inserindo a **Movimentação de Estoque** na mesma transação [15]; expirar **Prazo de Pagamento** (30 min PIX, 3 dias boleto) por job minuto a minuto com `FOR UPDATE SKIP LOCKED` [15].
4. **Gateway simulado sob interface + webhooks HMAC + Transactional Outbox**: isolar o simulador em `PaymentGatewayPort` com cartões de teste determinísticos [23] e disparo de webhooks assinados (`HMAC-SHA256` sobre `rawBody`), deduplicados por `(provedor, evento_externo_id)` [18, 19], gravando eventos em `outbox_eventos` na mesma transação para alimentar SSE e **Notificações** [22].
5. **Centavos inteiros (`BIGINT`) e cálculo server-side único**: proibir floats e `money` do PostgreSQL [9, 26, 28]; fixar `subtotal → Promoção → Cupom → Frete` com arredondamento *half-even* e alocação de resto [9, 29]; controlar limites de **Cupom** com `UPDATE` atômico e índice único condicional em `usos_cupom` [24].
6. **Frete por primeiro dígito do CEP com snapshot imutável**: manter `regioes_frete` (`'0'`–`'9'`) e `faixas_peso_frete`, aplicar frete grátis no servidor e congelar endereço completo, Região de Frete, prazo e valor no Pedido [9, 30].
7. **OpenAPI 3.1 + RFC 9457 + paginação híbrida**: padronizar erros em `application/problem+json` no `packages/contrato/openapi.yaml` [31, 35], segregar rotas em `/v1/...`, `/v1/admin/...` e `/v1/operacao/...` [34], adotar cursor pagination em Pedidos/Movimentações/Notificações/Avaliações [32, 33] e offset limitado somente na vitrine de Produtos.
8. **Imutabilidade histórica obrigatória**: nunca remover fisicamente Produtos (usar **Produto Desativado**), nunca recalcular Pedidos passados a partir do catálogo atual e exigir Pedido `Entregue` do Cliente contendo o Produto para autorizar **Avaliação**.

## Sources

[1] draft-ietf-httpapi-idempotency-key-header-09. https://datatracker.ietf.org/doc/html/draft-ietf-httpapi-idempotency-key-header
[2] Idempotent requests | Stripe API Reference. https://docs.stripe.com/api/idempotent_requests
[3] Implementing Stripe-like Idempotency Keys in Postgres — brandur.org. https://brandur.org/idempotency-keys
[4] API idempotency | Adyen Docs. https://docs.adyen.com/development-resources/api-idempotency/
[5] Idempotency | PayPal Developer. https://developer.paypal.com/api/rest/reference/idempotency/
[6] Pix - Mercado Pago Developers. https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-integration/websites/pix
[7] OrderDisplayFinancialStatus - GraphQL Admin. https://shopify.dev/docs/api/admin-graphql/latest/enums/OrderDisplayFinancialStatus
[8] OrderDisplayFulfillmentStatus - GraphQL Admin. https://shopify.dev/docs/api/admin-graphql/latest/enums/OrderDisplayFulfillmentStatus
[9] Orders | API. https://docs.commercetools.com/api/projects/orders
[10] Order Module - Medusa Documentation. https://docs.medusajs.com/resources/commerce-modules/order
[11] OrderStatus Enum | Saleor Commerce Documentation. https://docs.saleor.io/api-reference/orders/enums/order-status
[12] Checkout | Saleor Commerce Documentation. https://docs.saleor.io/developer/checkout/overview
[13] Order Lifecycle and State Machine in Vendure | Vendure Docs. https://docs.vendure.io/current/framework/core-concepts/orders
[14] Order status | Adobe Commerce. https://experienceleague.adobe.com/en/docs/commerce-admin/stores-sales/order-management/orders/order-status
[15] PostgreSQL: Documentation: 19: 13.3. Explicit Locking. https://www.postgresql.org/docs/current/explicit-locking.html
[16] PostgreSQL: Documentation: 19: 13.1. Introduction. https://www.postgresql.org/docs/current/mvcc-intro.html
[17] Inventory Module - Medusa Documentation. https://docs.medusajs.com/resources/commerce-modules/inventory
[18] Receba eventos da Stripe no seu endpoint de webhook | Documentação da Stripe. https://docs.stripe.com/webhooks
[19] Webhooks - Mercado Pago Developers. https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-orders/resources/notifications/webhooks
[20] Boleto - Mercado Pago Developers. https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-integration/websites/boleto
[21] Cartões - Mercado Pago Developers. https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-integration/websites/cards
[22] Pattern: Transactional outbox. https://microservices.io/patterns/data/transactional-outbox.html
[23] Test card numbers | Documentação da Stripe. https://docs.stripe.com/testing
[24] Discount Codes | API. https://docs.commercetools.com/api/projects/discountCodes
[25] Promotion Module - Medusa Documentation. https://docs.medusajs.com/resources/commerce-modules/promotion
[26] Moedas aceitas | Documentação da Stripe. https://docs.stripe.com/currencies
[27] PostgreSQL: Documentation: 19: 8.1. Numeric Types. https://www.postgresql.org/docs/current/datatype-numeric.html
[28] PostgreSQL: Documentation: 19: 8.2. Monetary Types. https://www.postgresql.org/docs/current/datatype-money.html
[29] Money. https://martinfowler.com/eaaCatalog/money.html
[30] Shipping Methods | API. https://docs.commercetools.com/api/projects/shippingMethods
[31] RFC 9457: Problem Details for HTTP APIs. https://www.rfc-editor.org/rfc/rfc9457.html
[32] Paginating results with GraphQL. https://shopify.dev/docs/api/usage/pagination-graphql
[33] We need tool support for keyset pagination. https://use-the-index-luke.com/no-offset
[34] 4.7. API Routes - Medusa Documentation. https://docs.medusajs.com/learn/fundamentals/api-routes
[35] OpenAPI Specification v3.1.0. https://spec.openapis.org/oas/v3.1.0.html
[36] Payment Module - Medusa Documentation. https://docs.medusajs.com/resources/commerce-modules/payment
