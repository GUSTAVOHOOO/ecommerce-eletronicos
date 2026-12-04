# Contrato da API e Catálogo de DTOs

O arquivo [`packages/contrato/openapi.yaml`](../../packages/contrato/openapi.yaml) em OpenAPI 3.1.0 é a **fonte da verdade** da API REST da Loja de Eletrônicos (ADR-0001, ADR-0004, RNF-MAN-01). Este documento é o catálogo legível desse contrato: reúne todas as rotas sob o prefixo `/v1` (D-30), os DTOs de entrada e saída com seus equivalentes em `class-validator` no NestJS, o catálogo de códigos de erro em Problem Details (RFC 9457, RNF-COM-02) e três sequências exemplares com cabeçalhos reais. Os termos seguem o [`GLOSSARY.md`](../../GLOSSARY.md).

**Regras globais de contrato e validação**

- **Autenticação e papéis:** a API aceita apenas `Authorization: Bearer <jwt>` (sem cookies, ADR-0002, ADR-0010). Todas as rotas autenticadas exigem papel explícito via `x-papeis` (`cliente`, `administrador`, `operador_logistico`; RNF-SEG-02). Rotas públicas declaram `security: []`.
- **Proteção contra mass assignment:** no NestJS, o `ValidationPipe` global roda com `whitelist: true`, `forbidNonWhitelisted: true` e `transform: true`, espelhando `additionalProperties: false` de todos os DTOs de entrada (RNF-SEG-03). Nenhum DTO de entrada aceita campos calculados pelo servidor, como preço de item do Pedido, total ou Status do Pedido (RN-PRC-13).
- **Dinheiro, datas e IDs:** valores monetários são sempre `integer` (`int64`) em centavos de real com sufixo `Centavos` (RNF-ADQ-01); datas seguem ISO 8601 UTC (`format: date-time`, D-37, RNF-ADQ-06); identificadores são UUID (`format: uuid`).
- **Paginação:** todas as listagens paginadas usam `page` (padrão `1`, mínimo `1`) e `size` (padrão `20`, mínimo `1`, máximo `50`) e devolvem `{ itens, page, size, total }` (D-30, RNF-DES-06).
- **Rastreabilidade:** o Next (BFF) envia `X-Correlation-Id` (UUID v4) em toda chamada, refletido nos logs JSON e no campo `correlationId` do Problem Details (`openapi.yaml`, D-39, RNF-MAN-07).
- **Detecção de alteração de valores no checkout:** para cumprir RN-PED-06 sem aceitar campos calculados no corpo de `POST /v1/pedidos` (RNF-SEG-03, RN-PRC-13), `POST /v1/pedidos/revisao` retorna `revisaoHash` (SHA-256), reenviado em `POST /v1/pedidos`; se o recálculo no servidor divergir, a API responde `409 VALORES_ALTERADOS` com os novos totais (`openapi.yaml`).
- **Cabeçalhos de webhook:** `POST /v1/webhooks/pagamentos` recebe `X-Webhook-Signature` (HMAC-SHA256 hexadecimal de `<timestamp>.<rawBody>`) e `X-Webhook-Timestamp` (timestamp Unix em segundos), com janela de 5 minutos (`openapi.yaml`, ADR-0008, RNF-SEG-16).
- **Comparação de Produtos:** mantendo a seleção apenas no navegador (D-21), o contrato expõe `GET /v1/produtos/comparacao?ids=...` para carregar de 2 a 4 Produtos da mesma Categoria com suas Especificações e sinalizar Produtos Desativados (`openapi.yaml`, UC-CAT-03).

---

## 1. Catálogo de rotas (`/v1`)

As 98 rotas abaixo cobrem todos os casos de uso interativos e de webhook de `docs/casos-de-uso/`. Os processos internos sem rota própria estão mapeados logo após a tabela.

| Método | Rota | operationId | Papel | UC | Idempotente? |
|---|---|---|---|---|---|
| POST | `/v1/auth/cadastro` | `cadastrarCliente` | Público | UC-CON-01 | Não |
| POST | `/v1/auth/login` | `autenticarUsuario` | Público | UC-CON-03 | Não |
| POST | `/v1/auth/renovacao` | `renovarSessao` | Público (refresh token) | UC-CON-03 | Não |
| POST | `/v1/auth/logout` | `encerrarSessao` | Cliente, Administrador, Operador Logístico | UC-CON-05 | Sim (efeito único) |
| POST | `/v1/auth/verificacao-email` | `verificarEmail` | Público | UC-CON-02 | Sim (efeito único) |
| POST | `/v1/auth/verificacao-email/reenvio` | `reenviarVerificacaoEmail` | Cliente | UC-CON-02 | Não |
| POST | `/v1/auth/recuperacao-senha` | `solicitarRecuperacaoSenha` | Público | UC-CON-04 | Não |
| POST | `/v1/auth/recuperacao-senha/confirmacao` | `redefinirSenhaPorToken` | Público | UC-CON-04 | Não (uso único) |
| GET | `/v1/conta` | `obterMinhaConta` | Cliente, Administrador, Operador Logístico | UC-CON-07 | Sim (GET) |
| PATCH | `/v1/conta` | `atualizarMinhaConta` | Cliente, Administrador, Operador Logístico | UC-CON-07 | Sim (estado alvo) |
| PUT | `/v1/conta/senha` | `alterarMinhaSenha` | Cliente, Administrador, Operador Logístico | UC-CON-07 | Não (depende da senha atual) |
| GET | `/v1/conta/enderecos` | `listarEnderecosEntrega` | Cliente | UC-CON-06 | Sim (GET) |
| POST | `/v1/conta/enderecos` | `criarEnderecoEntrega` | Cliente | UC-CON-06 | Não |
| PATCH | `/v1/conta/enderecos/{enderecoId}` | `atualizarEnderecoEntrega` | Cliente | UC-CON-06 | Sim (estado alvo) |
| DELETE | `/v1/conta/enderecos/{enderecoId}` | `excluirEnderecoEntrega` | Cliente | UC-CON-06 | Sim (DELETE) |
| POST | `/v1/conta/exportacao` | `exportarDadosPessoais` | Cliente | UC-CON-08 | Sim (reutiliza por 24 h) |
| POST | `/v1/conta/exclusao` | `excluirMinhaConta` | Cliente | UC-CON-09 | Não (irreversível) |
| GET | `/v1/categorias` | `listarCategoriasPublicas` | Público | UC-CAT-01 | Sim (GET) |
| GET | `/v1/produtos` | `buscarProdutos` | Público | UC-CAT-01 | Sim (GET) |
| GET | `/v1/produtos/comparacao` | `compararProdutos` | Público | UC-CAT-03 | Sim (GET) |
| GET | `/v1/produtos/{slug}` | `detalharProduto` | Público | UC-CAT-02 | Sim (GET) |
| GET | `/v1/produtos/{produtoId}/avaliacoes` | `listarAvaliacoesProduto` | Público | UC-CAT-02 | Sim (GET) |
| GET | `/v1/imagens/{arquivo}` | `obterImagemProduto` | Público | UC-CAT-02, UC-ADM-02 | Sim (GET) |
| POST | `/v1/frete/calcular` | `calcularFrete` | Público | UC-CAT-02, UC-CAR-01 | Sim (leitura pura) |
| GET | `/v1/cep/{cep}` | `consultarCep` | Público | UC-CON-06 | Sim (GET) |
| GET | `/v1/carrinho` | `obterCarrinho` | Visitante (`X-Carrinho-Id`) ou Cliente | UC-CAR-01 | Sim (GET) |
| POST | `/v1/carrinho/itens` | `adicionarItemCarrinho` | Visitante (`X-Carrinho-Id`) ou Cliente | UC-CAR-01 | Não (soma quantidade) |
| PATCH | `/v1/carrinho/itens/{produtoId}` | `atualizarItemCarrinho` | Visitante (`X-Carrinho-Id`) ou Cliente | UC-CAR-01 | Sim (define quantidade) |
| DELETE | `/v1/carrinho/itens/{produtoId}` | `removerItemCarrinho` | Visitante (`X-Carrinho-Id`) ou Cliente | UC-CAR-01 | Sim (DELETE) |
| POST | `/v1/carrinho/uniao` | `unirCarrinhos` | Cliente (com `X-Carrinho-Id`) | UC-CAR-01, UC-CON-01, UC-CON-03 | Não (consome Carrinho Visitante) |
| GET | `/v1/lista-desejos` | `listarListaDesejos` | Cliente | UC-CAR-02 | Sim (GET) |
| POST | `/v1/lista-desejos/itens` | `adicionarItemListaDesejos` | Cliente | UC-CAR-02 | Não (`409` se repetido) |
| DELETE | `/v1/lista-desejos/itens/{produtoId}` | `removerItemListaDesejos` | Cliente | UC-CAR-02 | Sim (DELETE) |
| POST | `/v1/pedidos/revisao` | `revisarPedido` | Cliente | UC-COM-01 | Sim (leitura pura) |
| POST | `/v1/pedidos` | `criarPedido` | Cliente | UC-COM-01 | **Sim (`Idempotency-Key` obrigatória)** |
| GET | `/v1/pedidos` | `listarMeusPedidos` | Cliente | UC-COM-05 | Sim (GET) |
| GET | `/v1/pedidos/{pedidoId}` | `detalharMeuPedido` | Cliente | UC-COM-05 | Sim (GET) |
| POST | `/v1/pedidos/{pedidoId}/cancelamento` | `cancelarMeuPedido` | Cliente | UC-COM-06 | Sim (FOR UPDATE; já Cancelado → 200) |
| GET | `/v1/pedidos/{pedidoId}/comprovante` | `obterComprovantePedido` | Cliente | UC-COM-02, UC-COM-03, UC-COM-05 | Sim (GET) |
| POST | `/v1/pedidos/{pedidoId}/pagamentos` | `criarPagamento` | Cliente | UC-COM-02, UC-COM-03, UC-COM-04 | **Sim (`Idempotency-Key` obrigatória)** |
| GET | `/v1/pedidos/{pedidoId}/pagamentos` | `listarPagamentosPedido` | Cliente | UC-COM-02, UC-COM-04, UC-COM-05 | Sim (GET) |
| GET | `/v1/pedidos/{pedidoId}/pagamentos/{pagamentoId}` | `detalharPagamento` | Cliente | UC-COM-02, UC-COM-03, UC-COM-04, UC-COM-05 | Sim (GET) |
| GET | `/v1/avaliacoes/minhas` | `listarMinhasAvaliacoes` | Cliente | UC-COM-07 | Sim (GET) |
| POST | `/v1/produtos/{produtoId}/avaliacoes` | `criarAvaliacaoProduto` | Cliente | UC-COM-07 | Não (`409` se já existe) |
| PATCH | `/v1/avaliacoes/{avaliacaoId}` | `editarAvaliacaoProduto` | Cliente | UC-COM-07 | Sim (estado alvo) |
| GET | `/v1/notificacoes` | `listarNotificacoes` | Cliente, Administrador, Operador Logístico | UC-COM-08 | Sim (GET) |
| PATCH | `/v1/notificacoes/{notificacaoId}/leitura` | `marcarNotificacaoLida` | Cliente, Administrador, Operador Logístico | UC-COM-08 | Sim (estado alvo) |
| POST | `/v1/notificacoes/leitura-todas` | `marcarTodasNotificacoesLidas` | Cliente, Administrador, Operador Logístico | UC-COM-08 | Sim (estado alvo) |
| GET | `/v1/notificacoes/stream` | `assinarFluxoNotificacoes` | Cliente, Administrador, Operador Logístico | UC-COM-02, UC-COM-05, UC-COM-08, UC-SIS-04 | Sim (GET SSE) |
| GET | `/v1/admin/categorias` | `adminListarCategorias` | Administrador | UC-ADM-01 | Sim (GET) |
| POST | `/v1/admin/categorias` | `adminCriarCategoria` | Administrador | UC-ADM-01 | Não |
| PATCH | `/v1/admin/categorias/{categoriaId}` | `adminAtualizarCategoria` | Administrador | UC-ADM-01 | Sim (estado alvo) |
| DELETE | `/v1/admin/categorias/{categoriaId}` | `adminExcluirCategoria` | Administrador | UC-ADM-01 | Sim (DELETE) |
| GET | `/v1/admin/produtos` | `adminListarProdutos` | Administrador | UC-ADM-02, UC-ADM-11 | Sim (GET) |
| POST | `/v1/admin/produtos` | `adminCriarProduto` | Administrador | UC-ADM-02 | Não |
| GET | `/v1/admin/produtos/{produtoId}` | `adminDetalharProduto` | Administrador | UC-ADM-02 | Sim (GET) |
| PATCH | `/v1/admin/produtos/{produtoId}` | `adminAtualizarProduto` | Administrador | UC-ADM-02 | Sim (estado alvo) |
| POST | `/v1/admin/produtos/{produtoId}/ativacao` | `adminAtivarProduto` | Administrador | UC-ADM-02 | Sim (estado alvo) |
| POST | `/v1/admin/produtos/{produtoId}/desativacao` | `adminDesativarProduto` | Administrador | UC-ADM-02 | Sim (estado alvo) |
| POST | `/v1/admin/produtos/{produtoId}/imagens` | `adminEnviarImagemProduto` | Administrador | UC-ADM-02 | Não |
| PATCH | `/v1/admin/produtos/{produtoId}/imagens` | `adminReordenarImagensProduto` | Administrador | UC-ADM-02 | Sim (estado alvo) |
| DELETE | `/v1/admin/produtos/{produtoId}/imagens/{imagemId}` | `adminRemoverImagemProduto` | Administrador | UC-ADM-02 | Sim (DELETE) |
| GET | `/v1/admin/produtos/{produtoId}/movimentacoes-estoque` | `adminListarMovimentacoesEstoque` | Administrador | UC-ADM-03 | Sim (GET) |
| POST | `/v1/admin/produtos/{produtoId}/movimentacoes-estoque` | `adminRegistrarMovimentacaoEstoque` | Administrador | UC-ADM-03 | Não (ledger append-only) |
| GET | `/v1/admin/produtos/{produtoId}/promocoes` | `adminListarPromocoesProduto` | Administrador | UC-ADM-04 | Sim (GET) |
| POST | `/v1/admin/produtos/{produtoId}/promocoes` | `adminCriarPromocao` | Administrador | UC-ADM-04 | Não |
| POST | `/v1/admin/promocoes/{promocaoId}/encerramento` | `adminEncerrarPromocao` | Administrador | UC-ADM-04 | Não (`409` se não vigente) |
| DELETE | `/v1/admin/promocoes/{promocaoId}` | `adminExcluirPromocaoFutura` | Administrador | UC-ADM-04 | Sim (DELETE futura) |
| GET | `/v1/admin/cupons` | `adminListarCupons` | Administrador | UC-ADM-05 | Sim (GET) |
| POST | `/v1/admin/cupons` | `adminCriarCupom` | Administrador | UC-ADM-05 | Não |
| GET | `/v1/admin/cupons/{cupomId}` | `adminDetalharCupom` | Administrador | UC-ADM-05 | Sim (GET) |
| PATCH | `/v1/admin/cupons/{cupomId}` | `adminAtualizarCupom` | Administrador | UC-ADM-05 | Sim (estado alvo) |
| GET | `/v1/admin/cupons/{cupomId}/usos` | `adminListarUsosCupom` | Administrador | UC-ADM-05 | Sim (GET) |
| GET | `/v1/admin/frete/regioes` | `adminListarRegioesFrete` | Administrador | UC-ADM-06 | Sim (GET) |
| PUT | `/v1/admin/frete/regioes/{digitoCep}` | `adminAtualizarRegiaoFrete` | Administrador | UC-ADM-06 | Sim (PUT) |
| GET | `/v1/admin/configuracoes` | `adminObterConfiguracoes` | Administrador | UC-ADM-06 | Sim (GET) |
| PUT | `/v1/admin/configuracoes` | `adminAtualizarConfiguracoes` | Administrador | UC-ADM-06 | Sim (PUT) |
| GET | `/v1/admin/contas-internas` | `adminListarContasInternas` | Administrador | UC-ADM-07 | Sim (GET) |
| POST | `/v1/admin/contas-internas` | `adminCriarContaInterna` | Administrador | UC-ADM-07 | Não |
| PATCH | `/v1/admin/contas-internas/{usuarioId}` | `adminAtualizarContaInterna` | Administrador | UC-ADM-07 | Sim (salvo reativação) |
| POST | `/v1/admin/contas-internas/{usuarioId}/redefinicao-senha` | `adminRedefinirSenhaContaInterna` | Administrador | UC-ADM-07 | Não (gera nova senha) |
| GET | `/v1/admin/pedidos` | `adminListarPedidos` | Administrador | UC-ADM-08 | Sim (GET) |
| GET | `/v1/admin/pedidos/{pedidoId}` | `adminDetalharPedido` | Administrador | UC-ADM-08 | Sim (GET) |
| POST | `/v1/admin/pedidos/{pedidoId}/cancelamento` | `adminCancelarPedido` | Administrador | UC-ADM-08 | Sim (FOR UPDATE; já Cancelado → 200) |
| GET | `/v1/admin/ocorrencias` | `adminListarOcorrencias` | Administrador | UC-ADM-09 | Sim (GET) |
| GET | `/v1/admin/ocorrencias/{ocorrenciaId}` | `adminDetalharOcorrencia` | Administrador | UC-ADM-09 | Sim (GET) |
| POST | `/v1/admin/ocorrencias/{ocorrenciaId}/resolucao` | `adminResolverOcorrencia` | Administrador | UC-ADM-09 | Não (`409` se já resolvida) |
| GET | `/v1/admin/avaliacoes` | `adminListarAvaliacoes` | Administrador | UC-ADM-10 | Sim (GET) |
| POST | `/v1/admin/avaliacoes/{avaliacaoId}/ocultacao` | `adminOcultarAvaliacao` | Administrador | UC-ADM-10 | Sim (estado alvo) |
| POST | `/v1/admin/avaliacoes/{avaliacaoId}/exibicao` | `adminExibirAvaliacao` | Administrador | UC-ADM-10 | Sim (estado alvo) |
| GET | `/v1/admin/painel` | `adminObterPainel` | Administrador | UC-ADM-11 | Sim (GET) |
| GET | `/v1/operacao/pedidos` | `operacaoListarPedidos` | Operador Logístico | UC-LOG-01, UC-LOG-04 | Sim (GET) |
| GET | `/v1/operacao/pedidos/{pedidoId}` | `operacaoDetalharPedido` | Operador Logístico | UC-LOG-01 a UC-LOG-04 | Sim (GET) |
| POST | `/v1/operacao/pedidos/{pedidoId}/separacao` | `operacaoIniciarSeparacao` | Operador Logístico | UC-LOG-01 | Não (`409` se já mudou) |
| POST | `/v1/operacao/pedidos/{pedidoId}/ocorrencias` | `operacaoRegistrarOcorrencia` | Operador Logístico | UC-LOG-02 | Não (`409` se já aberta) |
| POST | `/v1/operacao/pedidos/{pedidoId}/expedicao` | `operacaoExpedirPedido` | Operador Logístico | UC-LOG-03 | Não (`409` se já mudou) |
| POST | `/v1/operacao/pedidos/{pedidoId}/entrega` | `operacaoConfirmarEntrega` | Operador Logístico | UC-LOG-04 | Sim (já Entregue → 200) |
| POST | `/v1/webhooks/pagamentos` | `receberWebhookPagamento` | Gateway (HMAC-SHA256) | UC-SIS-01, UC-SIS-03 | Sim (deduplicação `(provedor, eventoId)`) |

**Casos de uso de sistema sem rota HTTP própria**

- **UC-SIS-02 (Expirar Prazo de Pagamento):** job agendado (`@nestjs/schedule`) rodando a cada minuto com `FOR UPDATE SKIP LOCKED` (ADR-0009, RN-PAG-03).
- **UC-SIS-03 (Estornar Pagamento):** o Estorno não possui rota própria (ADR-0007). Nasce automaticamente no cancelamento (`cancelarMeuPedido`, `adminCancelarPedido`, `adminResolverOcorrencia` com cancelamento) ou na confirmação tardia/duplicada via `receberWebhookPagamento` (RN-PAG-08, D-54). A chamada ao gateway usa o `id` do Estorno como chave de idempotência, o Estorno permanece `SOLICITADO` até o webhook (`ESTORNO_CONCLUIDO` ou `ESTORNO_FALHOU`) para todos os meios de pagamento (D-46), e a conclusão grava evento `ESTORNO_CONCLUIDO` no outbox para notificar o Cliente (RN-NOT-01, D-59).
- **UC-SIS-04 (Publicar eventos e Notificações):** relay transacional que roda a cada 1 segundo em lotes de até 50 eventos (D-60), lê `outbox_eventos` (publicados retidos por 24 horas para `Last-Event-ID`, D-45), grava `notificacoes` (consultadas em `GET /v1/notificacoes`) e publica no fluxo SSE `GET /v1/notificacoes/stream` (ADR-0006, ADR-0008).

---

## 2. Catálogo de DTOs de entrada

Todos os DTOs de entrada usam `additionalProperties: false` no contrato OpenAPI e `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` no NestJS (RNF-SEG-03). Validações de texto aplicam `@Transform(({ value }) => typeof value === 'string' ? value.trim() : value)` exceto em senhas, que são normalizadas em Unicode NFC sem remover espaços (ADR-0010, RNF-SEG-08).

### 2.1 Autenticação e Conta

#### `CadastrarClienteEntrada` (`POST /v1/auth/cadastro`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `nome` | `string` | Sim | 2 a 120 caracteres não vazios (RN-CON-02) | `@IsString() @MinLength(2) @MaxLength(120)` |
| `cpf` | `string` | Sim | 11 dígitos numéricos + dígitos verificadores válidos (RN-CON-02) | `@IsString() @Matches(/^[0-9]{11}$/) @IsCpfValido()` |
| `email` | `string` | Sim | E-mail válido, máx. 254 caracteres, único case-insensitive (RN-CON-02) | `@IsEmail() @MaxLength(254)` |
| `telefone` | `string` | Sim | 10 ou 11 dígitos numéricos com DDD (RN-CON-02) | `@IsString() @Matches(/^[0-9]{10,11}$/)` |
| `senha` | `string` | Sim | 8 a 64 caracteres em NFC, fora da lista de vazadas (RN-CON-03, RNF-SEG-08) | `@IsString() @MinLength(8) @MaxLength(64)` |
| `consentimentoMarketing` | `boolean` | Não (padrão `false`) | Opcional, desmarcado por padrão (RN-LEG-06, RNF-INT-15) | `@IsOptional() @IsBoolean()` |

#### `LoginEntrada` (`POST /v1/auth/login`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `email` | `string` | Sim | E-mail válido, máx. 254 caracteres (UC-CON-03) | `@IsEmail() @MaxLength(254)` |
| `senha` | `string` | Sim | 1 a 64 caracteres em NFC (RN-CON-03, RNF-SEG-08) | `@IsString() @MinLength(1) @MaxLength(64)` |

#### `RenovarSessaoEntrada` (`POST /v1/auth/renovacao`) e `LogoutEntrada` (`POST /v1/auth/logout`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `refreshToken` | `string` | Sim | Token opaco rotativo de 16 a 256 caracteres (ADR-0010, RNF-SEG-10) | `@IsString() @MinLength(16) @MaxLength(256)` |

#### `VerificarEmailEntrada` (`POST /v1/auth/verificacao-email`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `token` | `string` | Sim | Token de uso único de 16 a 256 caracteres (RN-CON-11) | `@IsString() @MinLength(16) @MaxLength(256)` |

#### `SolicitarRecuperacaoSenhaEntrada` (`POST /v1/auth/recuperacao-senha`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `email` | `string` | Sim | E-mail válido, máx. 254 caracteres (RN-CON-12, RN-CON-13) | `@IsEmail() @MaxLength(254)` |

#### `RedefinirSenhaPorTokenEntrada` (`POST /v1/auth/recuperacao-senha/confirmacao`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `token` | `string` | Sim | Token de uso único válido por 30 min (RN-CON-12, RNF-SEG-13) | `@IsString() @MinLength(16) @MaxLength(256)` |
| `novaSenha` | `string` | Sim | 8 a 64 caracteres (12 a 64 para contas internas), NFC, fora da lista de vazadas (RN-CON-03) | `@IsString() @MinLength(8) @MaxLength(64)` |

#### `AtualizarContaEntrada` (`PATCH /v1/conta`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `nome` | `string` | Não | 2 a 120 caracteres; ao menos 1 campo no corpo (UC-CON-07) | `@IsOptional() @IsString() @MinLength(2) @MaxLength(120)` |
| `telefone` | `string` | Não | 10 ou 11 dígitos numéricos (UC-CON-07) | `@IsOptional() @IsString() @Matches(/^[0-9]{10,11}$/)` |
| `consentimentoMarketing` | `boolean` | Não | Aceite ou retirada de consentimento (RN-LEG-06) | `@IsOptional() @IsBoolean()` |

#### `AlterarSenhaEntrada` (`PUT /v1/conta/senha`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `senhaAtual` | `string` | Condicional | Obrigatória salvo primeiro acesso com senha temporária (UC-CON-07 4a; RN-CON-05) | `@IsOptional() @IsString() @MinLength(1) @MaxLength(64)` |
| `novaSenha` | `string` | Sim | 8 a 64 caracteres (12 a 64 para contas internas), NFC, fora da lista de vazadas (RN-CON-03) | `@IsString() @MinLength(8) @MaxLength(64)` |

#### `CriarEnderecoEntregaEntrada` (`POST /v1/conta/enderecos`) e `AtualizarEnderecoEntregaEntrada` (`PATCH /v1/conta/enderecos/{enderecoId}`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `apelido` | `string` | Sim no POST / Não no PATCH | 1 a 40 caracteres (UC-CON-06) | `@IsString() @MinLength(1) @MaxLength(40)` |
| `destinatario` | `string` | Sim no POST / Não no PATCH | 2 a 120 caracteres (UC-CON-06) | `@IsString() @MinLength(2) @MaxLength(120)` |
| `cep` | `string` | Sim no POST / Não no PATCH | 8 dígitos numéricos (RN-FRT-05, UC-CON-06) | `@IsString() @Matches(/^[0-9]{8}$/)` |
| `logradouro` | `string` | Sim no POST / Não no PATCH | 1 a 200 caracteres (UC-CON-06) | `@IsString() @MinLength(1) @MaxLength(200)` |
| `numero` | `string` | Sim no POST / Não no PATCH | 1 a 20 caracteres (UC-CON-06) | `@IsString() @MinLength(1) @MaxLength(20)` |
| `complemento` | `string \| null` | Não | Máx. 100 caracteres (UC-CON-06) | `@IsOptional() @IsString() @MaxLength(100)` |
| `bairro` | `string` | Sim no POST / Não no PATCH | 1 a 100 caracteres (UC-CON-06) | `@IsString() @MinLength(1) @MaxLength(100)` |
| `cidade` | `string` | Sim no POST / Não no PATCH | 1 a 100 caracteres (UC-CON-06) | `@IsString() @MinLength(1) @MaxLength(100)` |
| `uf` | `UfBrasil` | Sim no POST / Não no PATCH | Sigla válida das 27 UFs brasileiras (UC-CON-06 5a) | `@IsEnum(UfBrasil)` |
| `padrao` | `boolean` | Não (padrão `false`) | Define o Endereço padrão do Cliente (RN-FRT-06) | `@IsOptional() @IsBoolean()` |

#### `ExportarDadosEntrada` (`POST /v1/conta/exportacao`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `senhaAtual` | `string` | Sim | Reconfirmação de senha antes de exportar dados (UC-CON-08 passo 2) | `@IsString() @MinLength(1) @MaxLength(64)` |

#### `ExcluirContaEntrada` (`POST /v1/conta/exclusao`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `senhaAtual` | `string` | Sim | Reconfirmação de senha antes da anonimização (UC-CON-09 passo 2) | `@IsString() @MinLength(1) @MaxLength(64)` |
| `confirmacao` | `boolean` | Sim | Deve ser literalmente `true` (UC-CON-09 passo 2) | `@IsBoolean() @Equals(true)` |

---

### 2.2 Catálogo, Carrinho, Lista de Desejos, Pedidos, Pagamentos e Avaliações

#### `CalcularFreteEntrada` (`POST /v1/frete/calcular`) e `ItemCalculoFreteEntrada`
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `cep` | `string` | Sim | 8 dígitos numéricos (RN-FRT-01, RN-FRT-05) | `@IsString() @Matches(/^[0-9]{8}$/)` |
| `itens` | `ItemCalculoFreteEntrada[]` | Sim | 1 a 50 itens válidos (RN-FRT-03) | `@IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => ItemCalculoFreteEntrada)` |
| `itens[].produtoId` | `uuid` | Sim | UUID válido de Produto ativo | `@IsUUID()` |
| `itens[].quantidade` | `integer` | Sim | Inteiro de 1 a 50 (RNF-SEG-04) | `@IsInt() @Min(1) @Max(50)` |
| `cupomCodigo` | `string` | Não | 1 a 50 caracteres para simular Frete grátis pós-Cupom (RN-FRT-04, RN-PRC-10) | `@IsOptional() @IsString() @MinLength(1) @MaxLength(50)` |

#### `AdicionarItemCarrinhoEntrada` (`POST /v1/carrinho/itens`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `produtoId` | `uuid` | Sim | UUID válido de Produto ativo (RN-CAT-08) | `@IsUUID()` |
| `quantidade` | `integer` | Sim | Inteiro positivo; teto conferido no servidor contra Estoque e RN-PED-03 (RNF-SEG-04) | `@IsInt() @Min(1)` |

#### `AtualizarItemCarrinhoEntrada` (`PATCH /v1/carrinho/itens/{produtoId}`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `quantidade` | `integer` | Sim | Inteiro positivo; conferido contra Estoque e RN-PED-03 (RNF-SEG-04) | `@IsInt() @Min(1)` |

#### `AdicionarItemListaDesejosEntrada` (`POST /v1/lista-desejos/itens`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `produtoId` | `uuid` | Sim | UUID válido; máximo de 100 itens conferido no servidor (RN-CAR-06) | `@IsUUID()` |

#### `RevisarPedidoEntrada` (`POST /v1/pedidos/revisao`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `enderecoEntregaId` | `uuid` | Sim | UUID de Endereço pertencente ao Cliente (RN-CON-08, UC-COM-01) | `@IsUUID()` |
| `formaPagamento` | `FormaPagamento` | Sim | `PIX`, `CARTAO_CREDITO` ou `BOLETO` (RN-PAG-01) | `@IsEnum(FormaPagamento)` |
| `parcelas` | `integer` | Não (padrão `1`) | Inteiro de 1 a 12; sempre 1 para PIX/boleto e respeitando parcela mínima no cartão (RN-PAG-02) | `@IsOptional() @IsInt() @Min(1) @Max(12)` |
| `cupomCodigo` | `string` | Não | 1 a 50 caracteres (RN-PRC-04, RN-PRC-06) | `@IsOptional() @IsString() @MinLength(1) @MaxLength(50)` |

#### `CriarPedidoEntrada` (`POST /v1/pedidos`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `enderecoEntregaId` | `uuid` | Sim | UUID de Endereço do Cliente (RN-CON-08, UC-COM-01) | `@IsUUID()` |
| `formaPagamento` | `FormaPagamento` | Sim | `PIX`, `CARTAO_CREDITO` ou `BOLETO` (RN-PAG-01) | `@IsEnum(FormaPagamento)` |
| `parcelas` | `integer` | Não (padrão `1`) | Inteiro de 1 a 12 (RN-PAG-02) | `@IsOptional() @IsInt() @Min(1) @Max(12)` |
| `cupomCodigo` | `string` | Não | 1 a 50 caracteres (RN-PRC-04, RN-PRC-06) | `@IsOptional() @IsString() @MinLength(1) @MaxLength(50)` |
| `revisaoHash` | `string` | Sim | Hexadecimal SHA-256 de 64 caracteres emitido por `revisarPedido` (RN-PED-06, RN-PRC-13) | `@IsString() @Matches(/^[0-9a-fA-F]{64}$/)` |

#### `CriarPagamentoEntrada` (`POST /v1/pedidos/{pedidoId}/pagamentos`) e `DadosCartaoEntrada`
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `forma` | `FormaPagamento` | Sim | `PIX`, `CARTAO_CREDITO` ou `BOLETO`; troca para boleto proibida (RN-PAG-01, RN-PAG-04) | `@IsEnum(FormaPagamento)` |
| `parcelas` | `integer` | Não (padrão `1`) | 1 a 12 para cartão, 1 para PIX/boleto (RN-PAG-02) | `@IsOptional() @IsInt() @Min(1) @Max(12)` |
| `cartao` | `DadosCartaoEntrada` | Condicional | Obrigatório se `forma === CARTAO_CREDITO`; nunca persistido nem logado (RN-PAG-09, RNF-SEG-15) | `@ValidateIf(o => o.forma === FormaPagamento.CARTAO_CREDITO) @IsDefined() @ValidateNested() @Type(() => DadosCartaoEntrada)` |
| `cartao.numero` | `string` | Sim (em cartão) | 13 a 19 dígitos numéricos + Luhn no gateway simulado (UC-COM-03, RNF-INT-12) | `@IsString() @Matches(/^[0-9]{13,19}$/)` |
| `cartao.nomeTitular` | `string` | Sim (em cartão) | 2 a 100 caracteres (UC-COM-03) | `@IsString() @MinLength(2) @MaxLength(100)` |
| `cartao.validadeMes` | `integer` | Sim (em cartão) | Inteiro de 1 a 12 (UC-COM-03) | `@IsInt() @Min(1) @Max(12)` |
| `cartao.validadeAno` | `integer` | Sim (em cartão) | Inteiro de 2026 a 2099 (UC-COM-03) | `@IsInt() @Min(2026) @Max(2099)` |
| `cartao.cvv` | `string` | Sim (em cartão) | 3 ou 4 dígitos numéricos (UC-COM-03, RN-PAG-09) | `@IsString() @Matches(/^[0-9]{3,4}$/)` |

#### `SalvarAvaliacaoEntrada` (`POST /v1/produtos/{produtoId}/avaliacoes` e `PATCH /v1/avaliacoes/{avaliacaoId}`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `nota` | `integer` | Sim | Inteiro de 1 a 5 (RN-AVA-03) | `@IsInt() @Min(1) @Max(5)` |
| `comentario` | `string \| null` | Não | Opcional, até 2.000 caracteres (RN-AVA-03, UC-COM-07 4b) | `@IsOptional() @IsString() @MaxLength(2000)` |

---

### 2.3 Administração, Operação Logística e Webhooks

#### `CriarCategoriaEntrada` (`POST /v1/admin/categorias`) e `AtualizarCategoriaEntrada` (`PATCH /v1/admin/categorias/{categoriaId}`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `nome` | `string` | Sim no POST / Não no PATCH | 2 a 80 caracteres; único entre irmãs (RN-CAT-01, UC-ADM-01) | `@IsString() @MinLength(2) @MaxLength(80)` |
| `categoriaPaiId` | `uuid \| null` | Não (só POST) | Nulo para Categoria nível 1; UUID de nível 1 para Subcategoria (RN-CAT-01) | `@IsOptional() @IsUUID()` |
| `ordem` | `integer` | Não (padrão `0`) | Inteiro maior ou igual a 0 (RN-CAT-03) | `@IsOptional() @IsInt() @Min(0)` |

#### `CriarProdutoEntrada` (`POST /v1/admin/produtos`), `AtualizarProdutoEntrada` (`PATCH /v1/admin/produtos/{produtoId}`) e `EspecificacaoProdutoEntrada`
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `nome` | `string` | Sim no POST / Não no PATCH | 2 a 200 caracteres (RN-CAT-04) | `@IsString() @MinLength(2) @MaxLength(200)` |
| `marca` | `string` | Sim no POST / Não no PATCH | 1 a 80 caracteres (RN-CAT-04) | `@IsString() @MinLength(1) @MaxLength(80)` |
| `descricao` | `string` | Sim no POST / Não no PATCH | 1 a 10.000 caracteres (RN-CAT-04) | `@IsString() @MinLength(1) @MaxLength(10000)` |
| `precoCentavos` | `integer` | Sim no POST / Não no PATCH | Inteiro maior que 0 em centavos (RN-CAT-04, RNF-ADQ-01) | `@IsInt() @Min(1)` |
| `categoriaId` | `uuid` | Sim no POST / Não no PATCH | UUID de Subcategoria nível 2 (RN-CAT-02) | `@IsUUID()` |
| `pesoGramas` | `integer` | Sim no POST / Não no PATCH | Inteiro maior que 0 (RN-CAT-04) | `@IsInt() @Min(1)` |
| `estoqueMinimo` | `integer` | Não (padrão `5`) | Inteiro maior ou igual a 0 (RN-CAT-04) | `@IsOptional() @IsInt() @Min(0)` |
| `garantiaContratualMeses` | `integer \| null` | Não | Opcional, inteiro de 1 a 120 (RN-CAT-09) | `@IsOptional() @IsInt() @Min(1) @Max(120)` |
| `especificacoes` | `EspecificacaoProdutoEntrada[]` | Não | Até 50 pares nome/valor com nomes únicos no Produto (UC-ADM-02) | `@IsOptional() @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => EspecificacaoProdutoEntrada)` |
| `especificacoes[].nome` | `string` | Sim | 1 a 80 caracteres (UC-ADM-02) | `@IsString() @MinLength(1) @MaxLength(80)` |
| `especificacoes[].valor` | `string` | Sim | 1 a 255 caracteres (UC-ADM-02) | `@IsString() @MinLength(1) @MaxLength(255)` |
| `especificacoes[].ordem` | `integer` | Não (padrão `0`) | Inteiro maior ou igual a 0 | `@IsOptional() @IsInt() @Min(0)` |

#### `EnviarImagemProdutoEntrada` (`POST /v1/admin/produtos/{produtoId}/imagens`, `multipart/form-data`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `arquivo` | binário (`Express.Multer.File`) | Sim | JPEG, PNG ou WebP conferido por magic bytes, até 5 MB; recodificado em WebP sem EXIF (RN-CAT-05, RN-CAT-06, RNF-SEG-20) | `@UploadedFile(new ParseFilePipe({ validators: [new MaxFileSizeValidator({ maxSize: 5_242_880 })] }))` + verificação de magic bytes |
| `principal` | `boolean` | Não (padrão `false`) | Marca imagem como principal (UC-ADM-02 passo 4) | `@IsOptional() @Transform(({ value }) => value === 'true' \|\| value === true) @IsBoolean()` |

#### `ReordenarImagensEntrada` (`PATCH /v1/admin/produtos/{produtoId}/imagens`) e `ItemOrdemImagemEntrada`
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `imagens` | `ItemOrdemImagemEntrada[]` | Sim | 1 a 8 itens, exatamente 1 com `principal = true` (RN-CAT-05, UC-ADM-02) | `@IsArray() @ArrayMinSize(1) @ArrayMaxSize(8) @ValidateNested({ each: true }) @Type(() => ItemOrdemImagemEntrada)` |
| `imagens[].imagemId` | `uuid` | Sim | UUID da imagem pertencente ao Produto | `@IsUUID()` |
| `imagens[].ordem` | `integer` | Sim | Inteiro de 1 a 8 sem duplicação (RN-CAT-05) | `@IsInt() @Min(1) @Max(8)` |
| `imagens[].principal` | `boolean` | Sim | Indica imagem principal | `@IsBoolean()` |

#### `CriarMovimentacaoEstoqueEntrada` (`POST /v1/admin/produtos/{produtoId}/movimentacoes-estoque`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `tipo` | `TipoMovimentacaoManualEstoque` | Sim | `ENTRADA` ou `AJUSTE` (RN-EST-02, UC-ADM-03) | `@IsEnum(TipoMovimentacaoManualEstoque)` |
| `quantidade` | `integer` | Sim | Inteiro diferente de zero; positiva em `ENTRADA`, qualquer sinal em `AJUSTE` (RN-EST-02) | `@IsInt() @NotEquals(0)` (+ validação condicional `> 0` se `ENTRADA`) |
| `motivo` | `string` | Sim | 3 a 500 caracteres obrigatórios (RN-EST-02, RN-EST-05) | `@IsString() @MinLength(3) @MaxLength(500)` |

#### `CriarPromocaoEntrada` (`POST /v1/admin/produtos/{produtoId}/promocoes`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `precoPromocionalCentavos` | `integer` | Sim | Inteiro maior que 0 e menor que o preço do Produto (RN-PRC-01) | `@IsInt() @Min(1)` |
| `inicioEm` | `date-time` | Sim | ISO 8601 UTC (D-37, RN-PRC-01) | `@IsISO8601({ strict: true })` |
| `fimEm` | `date-time` | Sim | ISO 8601 UTC posterior a `inicioEm`, sem sobreposição (RN-PRC-01, RN-PRC-02) | `@IsISO8601({ strict: true })` |

#### `CriarCupomEntrada` (`POST /v1/admin/cupons`) e `AtualizarCupomEntrada` (`PATCH /v1/admin/cupons/{cupomId}`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `codigo` | `string` | Sim no POST / Não no PATCH | 2 a 50 chars (`A-Za-z0-9_-`), único case-insensitive; travado após 1º uso (RN-PRC-04, RN-PRC-15) | `@IsString() @MinLength(2) @MaxLength(50) @Matches(/^[A-Za-z0-9_-]+$/)` |
| `tipo` | `TipoCupom` | Sim no POST / Não no PATCH | `VALOR_FIXO` ou `PERCENTUAL`; travado após 1º uso (RN-PRC-04, RN-PRC-15) | `@IsEnum(TipoCupom)` |
| `valorCentavos` | `integer \| null` | Condicional | Obrigatório (`>= 1`) para `VALOR_FIXO`; nulo para `PERCENTUAL` (RN-PRC-04) | `@ValidateIf(o => o.tipo === TipoCupom.VALOR_FIXO) @IsInt() @Min(1)` |
| `percentual` | `integer \| null` | Condicional | Obrigatório (`1..100`) para `PERCENTUAL`; nulo para `VALOR_FIXO` (RN-PRC-05) | `@ValidateIf(o => o.tipo === TipoCupom.PERCENTUAL) @IsInt() @Min(1) @Max(100)` |
| `tetoDescontoCentavos` | `integer \| null` | Não | Opcional (`>= 1`) apenas para `PERCENTUAL` (RN-PRC-05) | `@IsOptional() @IsInt() @Min(1)` |
| `validoDe` | `date-time` | Sim no POST / Não no PATCH | ISO 8601 UTC (RN-PRC-04) | `@IsISO8601({ strict: true })` |
| `validoAte` | `date-time` | Sim no POST / Não no PATCH | ISO 8601 UTC posterior a `validoDe` (UC-ADM-05 3b) | `@IsISO8601({ strict: true })` |
| `limiteUsos` | `integer \| null` | Não | Opcional, inteiro `>= 1` (RN-PRC-04, RN-PRC-15) | `@IsOptional() @IsInt() @Min(1)` |
| `valorMinimoPedidoCentavos` | `integer \| null` | Não | Opcional, inteiro `>= 1` (RN-PRC-04, RN-PRC-11) | `@IsOptional() @IsInt() @Min(1)` |
| `umUsoPorCliente` | `boolean` | Sim no POST / Não no PATCH | Travado após 1º uso (RN-PRC-04, RN-PRC-15) | `@IsBoolean()` |
| `acumulaComPromocao` | `boolean` | Sim no POST / Não no PATCH | Travado após 1º uso (RN-PRC-04, RN-PRC-08, RN-PRC-15) | `@IsBoolean()` |
| `ativo` | `boolean` | Não (só PATCH) | Ativa ou desativa o Cupom (RN-PRC-15, UC-ADM-05 *a) | `@IsOptional() @IsBoolean()` |

#### `AtualizarRegiaoFreteEntrada` (`PUT /v1/admin/frete/regioes/{digitoCep}`) e `FaixaFreteEntrada`
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `prazoEntregaDiasUteis` | `integer` | Sim | Inteiro de 1 a 90 dias úteis (RN-FRT-02, UC-ADM-06) | `@IsInt() @Min(1) @Max(90)` |
| `faixas` | `FaixaFreteEntrada[]` | Sim | 1 a 50 faixas contínuas começando em `0`, sem buracos nem sobreposição, última com `pesoMaxGramas = null` (RN-FRT-02, RN-FRT-07) | `@IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => FaixaFreteEntrada)` |
| `faixas[].pesoMinGramas` | `integer` | Sim | Inteiro maior ou igual a 0 (RN-FRT-07) | `@IsInt() @Min(0)` |
| `faixas[].pesoMaxGramas` | `integer \| null` | Sim | Inteiro `> pesoMinGramas` ou `null` apenas na última faixa (RN-FRT-02, RN-FRT-07) | `@IsOptional() @IsInt() @Min(1)` |
| `faixas[].valorCentavos` | `integer` | Sim | Inteiro maior ou igual a 0 (RN-FRT-02, RNF-ADQ-01) | `@IsInt() @Min(0)` |

#### `AtualizarConfiguracoesLojaEntrada` (`PUT /v1/admin/configuracoes`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `freteGratisAcimaDeCentavos` | `integer` | Sim | Inteiro positivo (RN-FRT-04, UC-ADM-06 6a) | `@IsInt() @Min(1)` |
| `maxUnidadesPorProduto` | `integer` | Sim | Inteiro de 1 a 100 (RN-PED-03, UC-ADM-06 6a) | `@IsInt() @Min(1) @Max(100)` |
| `maxPedidosAguardando` | `integer` | Sim | Inteiro de 1 a 50 (RN-PED-04, UC-ADM-06 6a) | `@IsInt() @Min(1) @Max(50)` |
| `parcelaMinimaCentavos` | `integer` | Sim | Inteiro positivo (RN-PAG-02, UC-ADM-06 6a) | `@IsInt() @Min(1)` |

#### `CriarContaInternaEntrada` (`POST /v1/admin/contas-internas`) e `AtualizarContaInternaEntrada` (`PATCH /v1/admin/contas-internas/{usuarioId}`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `nome` | `string` | Sim (só POST) | 2 a 120 caracteres (UC-ADM-07) | `@IsString() @MinLength(2) @MaxLength(120)` |
| `email` | `string` | Sim (só POST) | E-mail válido único, máx. 254 caracteres (UC-ADM-07 2a) | `@IsEmail() @MaxLength(254)` |
| `papel` | `PapelInterno` | Sim no POST / Não no PATCH | `ADMINISTRADOR` ou `OPERADOR_LOGISTICO` (RN-CON-01, UC-ADM-07) | `@IsEnum(PapelInterno)` |
| `ativo` | `boolean` | Não (só PATCH) | Desativa ou reativa conta interna; bloqueia auto-desativação e último Administrador (RN-CON-06, RN-CON-07) | `@IsOptional() @IsBoolean()` |

#### `AdminCancelarPedidoEntrada` (`POST /v1/admin/pedidos/{pedidoId}/cancelamento`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `motivo` | `string` | Sim | 5 a 500 caracteres obrigatórios gravados no Histórico (RN-CAN-02, UC-ADM-08 4b) | `@IsString() @MinLength(5) @MaxLength(500)` |

#### `ResolverOcorrenciaEntrada` (`POST /v1/admin/ocorrencias/{ocorrenciaId}/resolucao`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `resolucao` | `ResolucaoOcorrencia` | Sim | `SEPARACAO_LIBERADA` ou `PEDIDO_CANCELADO` (RN-LOG-04) | `@IsEnum(ResolucaoOcorrencia)` |
| `observacao` | `string` | Sim | 5 a 500 caracteres (observação na liberação ou motivo no cancelamento; RN-LOG-04, RN-CAN-02) | `@IsString() @MinLength(5) @MaxLength(500)` |

#### `OcultarAvaliacaoEntrada` (`POST /v1/admin/avaliacoes/{avaliacaoId}/ocultacao`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `motivo` | `string` | Sim | 5 a 500 caracteres obrigatórios, visíveis ao autor (RN-AVA-04, RN-AVA-05, UC-ADM-10 2a) | `@IsString() @MinLength(5) @MaxLength(500)` |

#### `RegistrarOcorrenciaEntrada` (`POST /v1/operacao/pedidos/{pedidoId}/ocorrencias`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `tipo` | `TipoOcorrencia` | Sim | `ESTOQUE_DIVERGENTE`, `AVARIA` ou `ENDERECO_INVALIDO` (RN-LOG-02) | `@IsEnum(TipoOcorrencia)` |
| `descricao` | `string` | Sim | 5 a 1.000 caracteres obrigatórios (RN-LOG-02, UC-LOG-02 3a) | `@IsString() @MinLength(5) @MaxLength(1000)` |

#### `ExpedirPedidoEntrada` (`POST /v1/operacao/pedidos/{pedidoId}/expedicao`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `transportadora` | `Transportadora` | Sim | `CORREIOS`, `JADLOG`, `LOGGI` ou `ENTREGA_PROPRIA` (RN-LOG-01, D-18) | `@IsEnum(Transportadora)` |
| `codigoRastreio` | `string` | Sim | 3 a 50 caracteres obrigatórios (RN-LOG-01, UC-LOG-03 3a) | `@IsString() @MinLength(3) @MaxLength(50)` |

#### `WebhookPagamentoEntrada` (`POST /v1/webhooks/pagamentos`)
| Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `provedor` | `string` | Sim | 1 a 40 caracteres; chave única com `eventoId` (ADR-0008, RN-PAG-06) | `@IsString() @MinLength(1) @MaxLength(40)` |
| `eventoId` | `string` | Sim | 1 a 100 caracteres (ADR-0008, RN-PAG-06) | `@IsString() @MinLength(1) @MaxLength(100)` |
| `tipo` | `TipoEventoWebhook` | Sim | `PAGAMENTO_APROVADO`, `PAGAMENTO_RECUSADO`, `PAGAMENTO_EXPIRADO`, `ESTORNO_CONCLUIDO`, `ESTORNO_FALHOU` | `@IsEnum(TipoEventoWebhook)` |
| `referenciaExterna` | `string` | Sim | 1 a 100 caracteres; referencia o Pagamento ou Estorno (UC-SIS-01 passo 4) | `@IsString() @MinLength(1) @MaxLength(100)` |
| `valorCentavos` | `integer` | Sim | Inteiro `>= 1` conferido contra o valor gravado no Pagamento (UC-SIS-01 passo 4) | `@IsInt() @Min(1)` |
| `ocorridoEm` | `date-time` | Sim | ISO 8601 UTC (D-37) | `@IsISO8601({ strict: true })` |
| `motivoRecusa` | `string \| null` | Não | Opcional, máx. 200 caracteres (UC-SIS-01 5b) | `@IsOptional() @IsString() @MaxLength(200)` |

#### DTOs de Query String compartilhados (`PaginacaoQuery` e filtros)
| DTO / Campo | Tipo | Obrigatório | Validação (RN / origem) | Equivalente `class-validator` (NestJS) |
|---|---|---|---|---|
| `PaginacaoQuery.page` | `integer` | Não (padrão `1`) | Inteiro `>= 1` (D-30) | `@IsOptional() @Type(() => Number) @IsInt() @Min(1)` |
| `PaginacaoQuery.size` | `integer` | Não (padrão `20`) | Inteiro `1..50`; `51` responde `400` (D-30, RNF-DES-06) | `@IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50)` |
| `BuscarProdutosQuery.busca` | `string` | Não | Máx. 200 caracteres (RN-CAT-10) | `@IsOptional() @IsString() @MaxLength(200)` |
| `BuscarProdutosQuery.categoriaId` | `uuid` | Não | UUID de Categoria ou Subcategoria (RN-CAT-10) | `@IsOptional() @IsUUID()` |
| `BuscarProdutosQuery.marca` | `string` | Não | Máx. 80 caracteres (RN-CAT-10) | `@IsOptional() @IsString() @MaxLength(80)` |
| `BuscarProdutosQuery.precoMinCentavos` | `integer` | Não | Inteiro `>= 0` (RN-CAT-10) | `@IsOptional() @Type(() => Number) @IsInt() @Min(0)` |
| `BuscarProdutosQuery.precoMaxCentavos` | `integer` | Não | Inteiro `>= 0` (RN-CAT-10) | `@IsOptional() @Type(() => Number) @IsInt() @Min(0)` |
| `BuscarProdutosQuery.notaMinima` | `number` | Não | Número de `1` a `5` (RN-CAT-10) | `@IsOptional() @Type(() => Number) @IsNumber() @Min(1) @Max(5)` |
| `BuscarProdutosQuery.emEstoque` | `boolean` | Não | Booleano (RN-CAT-10) | `@IsOptional() @Transform(({ value }) => value === 'true') @IsBoolean()` |
| `BuscarProdutosQuery.ordenacao` | `OrdenacaoBuscaProdutos` | Não (padrão `RELEVANCIA`) | `RELEVANCIA`, `MENOR_PRECO`, `MAIOR_PRECO`, `MAIS_BEM_AVALIADOS`, `NOVIDADES` (RN-CAT-10) | `@IsOptional() @IsEnum(OrdenacaoBuscaProdutos)` |
| `CompararProdutosQuery.ids` | `uuid[]` | Sim | 2 a 4 UUIDs (RN-CAT-11, D-21) | `@Transform(({ value }) => String(value).split(',')) @IsArray() @ArrayMinSize(2) @ArrayMaxSize(4) @IsUUID('all', { each: true })` |

---

## 3. Catálogo de DTOs de saída

DTOs de saída representam o contrato exato serializado pela API e validado nos testes de contrato (RNF-MAN-02). No NestJS, campos de saída usam `class-transformer` (`@Expose()`) e `class-validator` apenas em testes de contrato/fixtures; nenhum DTO de saída expõe `senhaHash`, tokens internos, número completo de cartão ou CVV (RN-PAG-09, RNF-SEG-15, RNF-SEG-22).

### 3.1 Erros (RFC 9457) e Mensagens

| DTO | Campo | Tipo | Obrigatório | Regra / contrato | Equivalente NestJS (`class-validator` / `@Type`) |
|---|---|---|---|---|---|
| `ErroCampo` | `campo` | `string` | Sim | Nome do campo com problema (RNF-COM-02) | `@IsString()` |
| `ErroCampo` | `ponteiro` | `string` | Não | JSON Pointer RFC 6901 (pesquisa 02) | `@IsOptional() @IsString()` |
| `ErroCampo` | `mensagem` | `string` | Sim | Explica o problema e como corrigir (RNF-INT-04) | `@IsString()` |
| `Problema` | `type` | `string (uri)` | Sim | URI estável do tipo de erro (RFC 9457, RNF-COM-02) | `@IsUrl()` |
| `Problema` | `title` | `string` | Sim | Título curto em pt-BR (RNF-COM-02) | `@IsString()` |
| `Problema` | `status` | `integer` | Sim | Código HTTP `400..599` (RNF-COM-02) | `@IsInt() @Min(400) @Max(599)` |
| `Problema` | `detail` | `string` | Sim | Descrição específica sem stack trace/SQL (RNF-SEG-24) | `@IsString()` |
| `Problema` | `instance` | `string` | Sim | Caminho ou instância da requisição (RFC 9457) | `@IsString()` |
| `Problema` | `correlationId` | `uuid` | Sim | Mesmo `X-Correlation-Id` dos logs (D-39, RNF-MAN-07) | `@IsUUID()` |
| `Problema` | `codigo` | `CodigoErro` | Sim | Código fechado do catálogo da seção 4 | `@IsEnum(CodigoErro)` |
| `Problema` | `erros` | `ErroCampo[]` | Sim | Lista de erros por campo (vazia quando geral) | `@IsArray() @ValidateNested({ each: true })` |
| `ProblemaValoresAlterados` | `novosValores` | `object` | Sim | Estende `Problema` com `subtotalCentavos`, `descontoCupomCentavos`, `freteCentavos`, `totalCentavos` e `alteracoes[]` (RN-PED-06) | `@ValidateNested()` |
| `ProblemaEstoqueInsuficiente` | `itensSemEstoque` | `array` | Sim | Estende `Problema` com `{ produtoId, produtoNome, quantidadeSolicitada, estoqueDisponivel }` (RN-EST-03, UC-COM-01 8c) | `@IsArray() @ValidateNested({ each: true })` |
| `ProblemaLimitePedidosPendentes` | `limite`, `pedidosPendentes` | `integer`, `array` | Sim | Estende `Problema` listando Pedidos em Aguardando Pagamento (RN-PED-04, UC-COM-01 8a) | `@IsInt() @Min(1)` / `@IsArray()` |
| `ProblemaPedidosNaoFinalizados` | `pedidosPendentes` | `array` | Sim | Estende `Problema` listando `{ id, numero, status }` que impedem exclusão (RN-LEG-08, UC-CON-09 2a) | `@IsArray()` |
| `ProblemaCategoriaNaoVazia` | `totalSubcategorias`, `totalProdutos` | `integer` | Sim | Estende `Problema` com contagem incluindo Produtos Desativados (RN-CAT-03, UC-ADM-01 4a) | `@IsInt() @Min(0)` |
| `ProblemaPromocaoSobreposta` | `promocaoConflitante` | `object` | Sim | Estende `Problema` com `{ id, inicioEm, fimEm, precoPromocionalCentavos }` (RN-PRC-02, UC-ADM-04 3a) | `@ValidateNested()` |
| `ProblemaOcorrenciaJaResolvida` | `resolucao`, `resolvidaEm` | `ResolucaoOcorrencia`, `date-time` | Sim | Estende `Problema` informando a decisão já tomada (UC-ADM-09 4a) | `@IsEnum(ResolucaoOcorrencia)` / `@IsISO8601()` |
| `MensagemSaida` | `mensagem` | `string` | Sim | Retorno textual simples (verificação e recuperação) | `@IsString()` |

### 3.2 Autenticação e Conta

| DTO | Campo | Tipo | Obrigatório | Regra / contrato | Equivalente NestJS (`class-validator` / `@Type`) |
|---|---|---|---|---|---|
| `UsuarioContaSaida` | `id`, `papel`, `nome`, `email` | `uuid`, `PapelUsuario`, `string`, `email` | Sim | Identificação e papel único (RN-CON-01) | `@IsUUID()`, `@IsEnum(PapelUsuario)`, `@IsString()`, `@IsEmail()` |
| `UsuarioContaSaida` | `cpf`, `telefone` | `string \| null` | Sim (nulo em contas internas) | Obrigatórios para Cliente (RN-CON-02) | `@IsOptional() @IsString()` |
| `UsuarioContaSaida` | `emailVerificado`, `emailVerificadoEm` | `boolean`, `date-time \| null` | Sim | Controle de RN-CON-04 e RN-PED-01 | `@IsBoolean()`, `@IsOptional() @IsISO8601()` |
| `UsuarioContaSaida` | `consentimentoMarketing`, `trocaSenhaObrigatoria`, `criadoEm` | `boolean`, `boolean`, `date-time` | Sim | LGPD (RN-LEG-06) e primeiro acesso interno (RN-CON-05) | `@IsBoolean()`, `@IsBoolean()`, `@IsISO8601()` |
| `SessaoSaida` | `usuario`, `accessToken`, `accessTokenExpiraEm`, `refreshToken`, `refreshTokenExpiraEm` | `UsuarioContaSaida`, `string`, `date-time` | Sim | JWT 15 min + token rotativo 7 dias (ADR-0010, RNF-SEG-09, RNF-SEG-10) | `@ValidateNested()`, `@IsString()`, `@IsISO8601()` |
| `EnderecoEntregaSaida` | `id`, `apelido`, `destinatario`, `cep`, `logradouro`, `numero`, `complemento`, `bairro`, `cidade`, `uf`, `padrao`, `regiaoFreteDigito` | `uuid`, `string`, `UfBrasil`, `boolean` | Sim (`complemento` aceita `null`) | Até 5 por Cliente, 1 padrão, Região pelo 1º dígito (RN-FRT-05, RN-FRT-06) | `@IsUUID()`, `@IsString()`, `@IsEnum(UfBrasil)`, `@IsBoolean()` |
| `ListaEnderecosSaida` | `itens` | `EnderecoEntregaSaida[]` | Sim | Máximo de 5 itens (RN-FRT-06) | `@IsArray() @ArrayMaxSize(5)` |
| `ExportacaoDadosSaida` | `id`, `criadoEm`, `reutilizada`, `dados` | `uuid`, `date-time`, `boolean`, `object` | Sim | Contém `conta`, `enderecos`, `pedidos`, `avaliacoes`, `listaDesejos`; sem senha/tokens (UC-CON-08, RN-LEG-04, RN-LEG-07) | `@IsUUID()`, `@IsISO8601()`, `@IsBoolean()`, `@ValidateNested()` |

### 3.3 Catálogo Público, Frete, CEP, Carrinho e Lista de Desejos

| DTO | Campo | Tipo | Obrigatório | Regra / contrato | Equivalente NestJS (`class-validator` / `@Type`) |
|---|---|---|---|---|---|
| `CategoriaPublicaSaida` | `id`, `nome`, `slug`, `ordem`, `subcategorias` | `uuid`, `string`, `integer`, `SubcategoriaPublicaSaida[]` | Sim | Árvore de no máximo 2 níveis ordenada (RN-CAT-01, RN-CAT-03) | `@IsUUID()`, `@IsString()`, `@IsInt()`, `@ValidateNested({ each: true })` |
| `ListaCategoriasSaida` | `itens` | `CategoriaPublicaSaida[]` | Sim | Menu público de Categorias (UC-CAT-01) | `@IsArray()` |
| `EspecificacaoProdutoSaida` | `nome`, `valor`, `ordem` | `string`, `string`, `integer` | Sim | Par nome/valor técnico (GLOSSARY, UC-CAT-02) | `@IsString()`, `@IsString()`, `@IsInt()` |
| `ImagemProdutoSaida` | `id`, `url`, `arquivo`, `ordem`, `principal`, `larguraPx`, `alturaPx` | `uuid`, `string`, `integer`, `boolean` | Sim | WebP com dimensões para evitar salto de layout, ordem `1..8` (RN-CAT-05, D-22) | `@IsUUID()`, `@IsString()`, `@IsInt() @Min(1) @Max(8)`, `@IsBoolean()` |
| `OpcaoParcelamentoSaida` | `parcelas`, `valorParcelaCentavos`, `valorPrimeiraParcelaCentavos`, `totalCentavos` | `integer` | Sim | Até 12x sem juros com parcela mínima e resto na 1ª parcela (RN-PAG-02, RN-PAG-10, RN-PRC-12) | `@IsInt() @Min(1) @Max(12)`, `@IsInt() @Min(1)` |
| `PromocaoVigenteSaida` | `id`, `precoPromocionalCentavos`, `inicioEm`, `fimEm` | `uuid`, `integer`, `date-time` | Sim | Promoção vigente do Produto (RN-PRC-01, RN-PRC-03) | `@IsUUID()`, `@IsInt() @Min(1)`, `@IsISO8601()` |
| `ProdutoResumoSaida` | `id`, `nome`, `slug`, `marca`, `categoriaId`, `categoriaNome`, `subcategoriaId`, `subcategoriaNome`, `precoOriginalCentavos`, `precoAtualCentavos`, `emPromocao`, `emEstoque`, `notaMedia`, `totalAvaliacoes`, `imagemPrincipalUrl`, `maxParcelasSemJuros` | `uuid`, `string`, `integer`, `boolean`, `number \| null` | Sim (`notaMedia` e `imagemPrincipalUrl` aceitam `null`) | Card de busca/listagem apenas de Produtos ativos (RN-CAT-08, RN-PRC-03, RN-LEG-02) | `@IsUUID()`, `@IsInt() @Min(1)`, `@IsBoolean()`, `@IsOptional() @IsNumber() @Min(1) @Max(5)` |
| `BuscaProdutosSaida` | `itens`, `page`, `size`, `total`, `sugestoes` | `ProdutoResumoSaida[]`, `integer`, `string[]` | Sim | Paginação D-30 + sugestões quando lista vazia (UC-CAT-01 2a) | `@IsArray()`, `@IsInt() @Min(1)`, `@IsInt() @Max(50)` |
| `ProdutoDetalheSaida` | Campos de `ProdutoResumoSaida` + `descricao`, `promocaoVigente`, `opcoesParcelamento`, `pesoGramas`, `estoqueDisponivel`, `maxUnidadesPorPedido`, `garantiaLegalDias` (`90`), `garantiaContratualMeses`, `imagens`, `especificacoes` | compostos | Sim (`promocaoVigente`, `garantiaContratualMeses`, `notaMedia` aceitam `null`) | Página pública do Produto (UC-CAT-02, RN-CAT-09, RN-LEG-02, RN-LEG-03) | `@ValidateNested()`, `@IsInt() @Min(0)` |
| `ComparacaoProdutosSaida` | `categoriaId`, `categoriaNome`, `produtos`, `indisponiveis` | `uuid`, `string`, `ProdutoDetalheSaida[]`, `uuid[]` | Sim | 2 a 4 Produtos da mesma Categoria + aviso de Desativados (UC-CAT-03, RN-CAT-11) | `@IsUUID()`, `@IsArray()` |
| `CalculoFreteSaida` | `cep`, `regiaoFreteDigito`, `pesoTotalGramas`, `valorCentavos`, `freteGratis`, `prazoEntregaDiasUteis`, `faltaParaFreteGratisCentavos` | `string`, `integer`, `boolean` | Sim | Cálculo local de Frete por 1º dígito e peso (RN-FRT-01 a RN-FRT-05) | `@Matches(/^[0-9]{8}$/)`, `@IsInt() @Min(0)`, `@IsBoolean()` |
| `ConsultaCepSaida` | `cep`, `logradouro`, `bairro`, `cidade`, `uf`, `regiaoFreteDigito` | `string`, `UfBrasil` | Sim | Retorno do ViaCEP enriquecido com Região de Frete local (D-24, RN-FRT-05) | `@Matches(/^[0-9]{8}$/)`, `@IsEnum(UfBrasil)` |
| `ItemCarrinhoSaida` | `produtoId`, `produtoNome`, `produtoSlug`, `imagemPrincipalUrl`, `quantidade`, `precoAnteriorCentavos`, `precoAtualCentavos`, `precoAlterado`, `subtotalCentavos`, `produtoDesativado`, `estoqueDisponivel`, `estoqueInsuficiente` | `uuid`, `string`, `integer`, `boolean` | Sim | Preço vigente sempre usado no cálculo; `precoAnteriorCentavos` apenas para aviso (RN-CAR-01, RN-CAR-02) | `@IsUUID()`, `@IsInt() @Min(1)`, `@IsBoolean()` |
| `CarrinhoSaida` | `id`, `tokenVisitante`, `itens`, `subtotalCentavos`, `descontoCupomCentavos`, `cupomAplicado`, `freteSimulado`, `totalEstimadoCentavos`, `avisos` | compostos | Sim (`id`, `tokenVisitante`, `cupomAplicado`, `freteSimulado` aceitam `null`) | Estado calculado no servidor do Carrinho (UC-CAR-01, D-05) | `@ValidateNested()`, `@IsInt() @Min(0)` |
| `UniaoCarrinhoSaida` | `carrinho`, `avisos` | `CarrinhoSaida`, `AvisoCarrinhoSaida[]` | Sim | Resultado da união no login (RN-CAR-04, RN-CAR-05) | `@ValidateNested()`, `@IsArray()` |
| `ItemListaDesejosSaida` | `id`, `produtoId`, `produtoNome`, `produtoSlug`, `imagemPrincipalUrl`, `precoAtualCentavos`, `produtoDesativado`, `emEstoque`, `adicionadoEm` | `uuid`, `string`, `integer`, `boolean`, `date-time` | Sim | Produto Desativado permanece marcado como indisponível (RN-CAR-06, RN-CAR-07) | `@IsUUID()`, `@IsInt() @Min(1)`, `@IsBoolean()`, `@IsISO8601()` |
| `ListaDesejosPaginadaSaida` | `itens`, `page`, `size`, `total` | `ItemListaDesejosSaida[]`, `integer` | Sim | Paginação padrão D-30 | `@IsArray()`, `@IsInt() @Min(1)`, `@IsInt() @Max(50)` |

### 3.4 Pedidos, Pagamentos, Estornos, Avaliações e Notificações

| DTO | Campo | Tipo | Obrigatório | Regra / contrato | Equivalente NestJS (`class-validator` / `@Type`) |
|---|---|---|---|---|---|
| `RevisaoPedidoSaida` | `revisaoHash`, `formaPagamento`, `parcelas`, `opcoesParcelamento`, `subtotalCentavos`, `descontoCupomCentavos`, `cupomCodigo`, `freteCentavos`, `freteGratis`, `totalCentavos`, `pesoTotalGramas`, `regiaoFreteDigito`, `prazoEntregaDiasUteis`, `enderecoEntrega`, `itens` | compostos | Sim (`cupomCodigo` aceita `null`) | Tela de revisão calculada no servidor (RN-PED-05, RN-PRC-10, RN-PRC-13) | `@IsString()`, `@IsInt() @Min(0)`, `@ValidateNested()` |
| `ItemPedidoSaida` | `id`, `produtoId`, `produtoNome`, `produtoMarca`, `quantidade`, `precoUnitarioOriginalCentavos`, `precoUnitarioCentavos`, `promocaoId`, `descontoCupomCentavos`, `totalCentavos`, `pesoUnitarioGramas` | `uuid`, `string`, `integer` | Sim (`promocaoId` aceita `null`) | Cópia imutável dos valores no momento da criação (RN-PED-02) | `@IsUUID()`, `@IsInt() @Min(0)` |
| `EnderecoPedidoCopiaSaida` | `destinatario`, `cep`, `logradouro`, `numero`, `complemento`, `bairro`, `cidade`, `uf` | `string`, `UfBrasil` | Sim (`complemento` aceita `null`) | Cópia imutável do Endereço de Entrega (RN-PED-02, RN-FRT-06) | `@IsString()`, `@IsEnum(UfBrasil)` |
| `HistoricoPedidoSaida` | `id`, `statusAnterior`, `statusNovo`, `autorPapel`, `observacao`, `criadoEm` | `uuid`, `StatusPedido`, `AutorPapelHistorico`, `string \| null`, `date-time` | Sim | Linha do tempo imutável do Pedido (RN-PED-09) | `@IsUUID()`, `@IsEnum(StatusPedido)`, `@IsISO8601()` |
| `PagamentoSaida` | `id`, `pedidoId`, `forma`, `status`, `valorCentavos`, `parcelas`, `cartaoBandeira`, `cartaoUltimos4`, `pixCopiaECola`, `boletoLinhaDigitavel`, `expiraEm`, `motivoRecusa`, `aprovadoEm`, `criadoEm` | compostos | Sim (campos específicos da forma aceitam `null`) | Sem número completo de cartão nem CVV (RN-PAG-09, RNF-SEG-15) | `@IsUUID()`, `@IsEnum(StatusPagamento)`, `@IsInt() @Min(1)` |
| `EstornoSaida` | `id`, `pagamentoId`, `valorCentavos`, `status`, `motivo`, `concluidoEm`, `criadoEm` | `uuid`, `integer`, `StatusEstorno`, `string`, `date-time` | Sim (`concluidoEm` aceita `null`) | Valor igual ao Pagamento aprovado (RN-CAN-03) | `@IsUUID()`, `@IsEnum(StatusEstorno)`, `@IsInt() @Min(1)` |
| `PedidoResumoSaida` / `PedidosPaginadosSaida` | `id`, `numero`, `status`, `formaPagamento`, `totalCentavos`, `totalItens`, `prazoPagamentoEm`, `criadoEm` + `{ itens, page, size, total }` | compostos | Sim | Lista de Pedidos do Cliente (UC-COM-05, D-30) | `@IsUUID()`, `@IsEnum(StatusPedido)`, `@IsInt()` |
| `PedidoDetalheSaida` | Todos os campos de cópia do Pedido + `enderecoEntrega`, `itens`, `historico`, `pagamentos`, `estornos` | compostos | Sim (datas de marcos, motivo, transportadora e rastreio aceitam `null`) | Detalhe completo do Pedido do Cliente (UC-COM-05, RN-PED-02) | `@ValidateNested()`, `@IsArray()` |
| `ComprovantePedidoSaida` | `loja` (`IdentificacaoLojaSaida`), `pedidoId`, `numero`, `criadoEm`, `clienteNome`, `status`, `formaPagamento`, `parcelas`, totais, `enderecoEntrega`, `itens`, `avisoGarantiaLegal`, `avisoDireitoArrependimento` | compostos | Sim | Comprovante legal imprimível (RN-PED-10, RN-LEG-01, RN-LEG-03) | `@ValidateNested()`, `@IsString()` |
| `AvaliacaoPublicaSaida` / `AvaliacoesPublicasPaginadasSaida` | `id`, `autorNome`, `nota`, `comentario`, `criadoEm`, `atualizadoEm` + paginação | `uuid`, `string`, `integer`, `date-time` | Sim (`comentario` aceita `null`) | Apenas visíveis; autor anonimizado aparece como `"Cliente"` (RN-AVA-04, RN-LEG-08) | `@IsUUID()`, `@IsInt() @Min(1) @Max(5)` |
| `AvaliacaoClienteSaida` / `AvaliacoesClientePaginadasSaida` | `id`, `produtoId`, `produtoNome`, `produtoSlug`, `nota`, `comentario`, `oculta`, `motivoOcultacao`, `criadoEm`, `atualizadoEm` + paginação | compostos | Sim | Autor vê própria Avaliação mesmo oculta com motivo e link direto para PDP (RN-AVA-05, P-44) | `@IsUUID()`, `@IsBoolean()`, `@IsInt() @Min(1) @Max(5)` |
| `NotificacaoSaida` / `NotificacoesPaginadasSaida` | `id`, `tipo`, `titulo`, `texto`, `pedidoId`, `produtoId`, `ocorrenciaId`, `lidaEm`, `criadoEm` + `{ itens, page, size, total, totalNaoLidas }` | compostos | Sim | Notificações internas com contador do sino, incluindo `ESTORNO_CONCLUIDO` (UC-COM-08, RN-NOT-01 a RN-NOT-04, D-59) | `@IsUUID()`, `@IsEnum(TipoNotificacao)`, `@IsInt() @Min(0)` |
| `EventoSseSaida` | `sequencia`, `tipo`, `pedidoId`, `numeroPedido`, `statusNovo`, `produtoId`, `ocorrenciaId`, `notificacaoId`, `titulo`, `texto`, `criadoEm` | compostos | Sim (referências específicas aceitam `null`) | Payload JSON do campo `data:` no SSE com `id: <sequencia>`, incluindo `ESTORNO_CONCLUIDO` (ADR-0006, ADR-0008, D-59) | `@IsInt()`, `@IsEnum(TipoEventoOutbox)`, `@IsISO8601()` |

### 3.5 Administração, Operação Logística e Webhooks

| DTO | Campo | Tipo | Obrigatório | Regra / contrato | Equivalente NestJS (`class-validator` / `@Type`) |
|---|---|---|---|---|---|
| `CategoriaAdminSaida` / `SubcategoriaAdminSaida` / `ListaCategoriasAdminSaida` | `id`, `categoriaPaiId`, `nivel`, `nome`, `slug`, `ordem`, `totalProdutos`, `subcategorias` | compostos | Sim | Inclui contagem de Produtos ativos e Desativados (UC-ADM-01, RN-CAT-03) | `@IsUUID()`, `@IsInt() @Min(0)` |
| `ProdutoAdminSaida` / `ProdutosAdminPaginadosSaida` | Campos do Produto + `estoque`, `estoqueMinimo`, `abaixoEstoqueMinimo`, `ativo`, `criadoEm`, `atualizadoEm` + paginação | compostos | Sim | Visão administrativa isolada sob `/v1/admin` (UC-ADM-02, pesquisa 02) | `@IsUUID()`, `@IsInt() @Min(0)`, `@IsBoolean()` |
| `MovimentacaoEstoqueSaida` / `MovimentacoesEstoquePaginadasSaida` | `id`, `produtoId`, `tipo`, `quantidade`, `estoqueResultante`, `motivo`, `pedidoId`, `autorId`, `autorNome`, `criadoEm` + `estoqueAtual`, `estoqueMinimo` + paginação | compostos | Sim | Ledger append-only de Estoque (RN-EST-01, RN-EST-02, UC-ADM-03) | `@IsUUID()`, `@IsEnum(TipoMovimentacaoEstoque)`, `@IsInt()` |
| `PromocaoSaida` / `PromocoesPaginadasSaida` | `id`, `produtoId`, `precoPromocionalCentavos`, `inicioEm`, `fimEm`, `vigente`, `criadaEm` + paginação | compostos | Sim | Gestão de Promoções passadas, vigente e futuras (UC-ADM-04) | `@IsUUID()`, `@IsInt() @Min(1)`, `@IsBoolean()` |
| `CupomAdminSaida` / `CuponsAdminPaginadosSaida` | `id`, `codigo`, `tipo`, `valorCentavos`, `percentual`, `tetoDescontoCentavos`, `validoDe`, `validoAte`, `limiteUsos`, `usos`, `valorMinimoPedidoCentavos`, `umUsoPorCliente`, `acumulaComPromocao`, `ativo`, `jaUtilizado`, `criadoEm` + paginação | compostos | Sim | `jaUtilizado` sinaliza trava de RN-PRC-15 (UC-ADM-05) | `@IsUUID()`, `@IsEnum(TipoCupom)`, `@IsBoolean()` |
| `UsoCupomSaida` / `UsosCupomPaginadosSaida` | `id`, `pedidoId`, `numeroPedido`, `clienteId`, `clienteNome`, `descontoCentavos`, `criadoEm`, `devolvidoEm` + `totalUsosAtivos`, `totalDevolvidos` + paginação | compostos | Sim | Acompanhamento de usos e devoluções por cancelamento (RN-PRC-14, UC-ADM-05) | `@IsUUID()`, `@IsInt() @Min(0)` |
| `RegiaoFreteSaida` / `FaixaFreteSaida` / `ListaRegioesFreteSaida` | `id`, `digitoCep`, `prazoEntregaDiasUteis`, `faixas[]` (`id`, `pesoMinGramas`, `pesoMaxGramas`, `valorCentavos`) | compostos | Sim (`pesoMaxGramas` nulo na última faixa) | 10 Regiões de Frete (RN-FRT-01, RN-FRT-02, RN-FRT-07) | `@Matches(/^[0-9]$/)`, `@IsInt() @Min(0)` |
| `ConfiguracoesLojaSaida` | `freteGratisAcimaDeCentavos`, `maxUnidadesPorProduto`, `maxPedidosAguardando`, `parcelaMinimaCentavos`, `atualizadoEm` | `integer`, `date-time` | Sim | Limites configuráveis da loja (UC-ADM-06) | `@IsInt() @Min(1)`, `@IsISO8601()` |
| `ContaInternaSaida` / `ContaInternaComSenhaTemporariaSaida` / `ContaInternaAtualizadaSaida` / `SenhaTemporariaSaida` | `id`, `nome`, `email`, `papel`, `ativo`, `trocaSenhaObrigatoria`, `ultimoAcessoEm`, `desativadoEm`, `criadoEm`, `senhaTemporaria` (exibida uma única vez) | compostos | Sim | Gestão de Administradores e Operadores Logísticos (UC-ADM-07, RN-CON-05) | `@IsUUID()`, `@IsEnum(PapelInterno)`, `@IsBoolean()` |
| `PedidoAdminResumoSaida` / `PedidoAdminDetalheSaida` / `PedidosAdminPaginadosSaida` | Resumo com `atrasado`, `temOcorrenciaAberta`, `temEstornoComFalha` (D-57, P-45); detalhe estende `PedidoDetalheSaida` com `cliente` (`ClienteResumoAdminSaida`), `atrasado`, `ocorrencias` | compostos | Sim | Visão administrativa completa de Pedidos, Pagamentos, Estornos e Ocorrências (UC-ADM-08, D-57) | `@ValidateNested()`, `@IsBoolean()` |
| `OcorrenciaSaida` / `OcorrenciasPaginadasSaida` | `id`, `pedidoId`, `numeroPedido`, `tipo`, `descricao`, `status`, `abertaPorId`, `abertaPorNome`, `resolucao`, `observacaoResolucao`, `resolvidaPorId`, `resolvidaPorNome`, `resolvidaEm`, `criadoEm` + paginação | compostos | Sim | Abertura pelo Operador Logístico e resolução pelo Administrador (UC-LOG-02, UC-ADM-09) | `@IsUUID()`, `@IsEnum(TipoOcorrencia)`, `@IsEnum(StatusOcorrencia)` |
| `AvaliacaoAdminSaida` / `AvaliacoesAdminPaginadasSaida` | `id`, `produtoId`, `produtoNome`, `clienteId`, `autorNome`, `nota`, `comentario`, `oculta`, `motivoOcultacao`, `ocultadaPorNome`, `ocultadaEm`, `criadoEm`, `atualizadoEm` + paginação | compostos | Sim | Moderação de Avaliações sem exclusão física (UC-ADM-10, RN-AVA-04) | `@IsUUID()`, `@IsInt() @Min(1) @Max(5)`, `@IsBoolean()` |
| `PainelAdminSaida` | `receitaDiaCentavos`, `receitaMesCentavos`, `ticketMedioMesCentavos`, `pedidosPorStatus[]`, `produtosAbaixoEstoqueMinimo[]`, `totalPedidosAtrasados`, `totalOcorrenciasAbertas` | compostos | Sim | Indicadores operacionais sem divisão por zero (UC-ADM-11, D-28, RN-LOG-06) | `@IsInt()`, `@IsArray()`, `@ValidateNested({ each: true })` |
| `PedidoOperacaoResumoSaida` / `PedidoOperacaoDetalheSaida` / `PedidosOperacaoPaginadosSaida` | Resumo com `id`, `numero`, `status`, `totalItens`, `itens` (`nomeProduto`, `quantidade`), `cidade`, `uf`, `cep`, `atrasado`, `temOcorrenciaAberta`, `pagoEm`, `enviadoEm`, `transportadora`, `codigoRastreio` (P-46); detalhe acrescenta `entregueEm`, `prazoEntregaDiasUteis`, `enderecoEntrega`, `itens` completos, `historico`, `ocorrencias` | compostos | Sim | Visão operacional sem dados financeiros sensíveis do Cliente (UC-LOG-01 a UC-LOG-04) | `@IsUUID()`, `@IsEnum(StatusPedido)`, `@IsBoolean()` |
| `WebhookRecebidoSaida` | `recebido`, `duplicado` | `boolean` | Sim | Confirma recepção e indica deduplicação idempotente (UC-SIS-01, RN-PAG-06) | `@IsBoolean()` |

---

## 4. Catálogo de códigos de erro (`application/problem+json`)

Todas as respostas `4xx` e `5xx` utilizam `Content-Type: application/problem+json` (RFC 9457, RNF-COM-02, RNF-SEG-24) com o schema `Problema` e um dos códigos abaixo em `codigo`.

| codigo | status HTTP | quando acontece | RN / ADR / RNF |
|---|---|---|---|
| `VALIDACAO_ENTRADA` | `400` | Campo ausente, tipo/formato inválido, `size > 50` ou propriedade desconhecida (`additionalProperties: false`). | RNF-SEG-03, RNF-SEG-04, RNF-DES-06 |
| `IDEMPOTENCY_KEY_AUSENTE` | `400` | Cabeçalho `Idempotency-Key` ausente ou fora do formato UUID v4 em `criarPedido` ou `criarPagamento`. | ADR-0007, RNF-CON-05 |
| `ARQUIVO_IMAGEM_INVALIDO` | `400` | Arquivo ausente ou magic bytes não correspondem a JPEG, PNG ou WebP. | RN-CAT-06, RNF-SEG-20 |
| `WEBHOOK_TIMESTAMP_EXPIRADO` | `400` | Cabeçalho `X-Webhook-Timestamp` difere mais de 5 minutos do relógio da API. | ADR-0008, RNF-SEG-16, UC-SIS-01 2b |
| `NAO_AUTENTICADO` | `401` | Token JWT ausente, malformado, assinatura inválida ou expirado (15 min). | ADR-0010, RNF-SEG-09 |
| `CREDENCIAIS_INVALIDAS` | `401` | E-mail ou senha incorretos, conta desativada (resposta uniforme) ou senha atual incorreta em troca/exportação/exclusão. | RN-CON-06, RN-CON-13, UC-CON-03, UC-CON-07 |
| `TOKEN_RENOVACAO_INVALIDO` | `401` | Token de renovação inexistente ou expirado (mais de 7 dias). | ADR-0010, RNF-SEG-10 |
| `SESSAO_REVOGADA` | `401` | Sessão já revogada ou reuso detectado de token de renovação já rotacionado fora da janela de tolerância de 10 s (D-48). | RN-CON-09, ADR-0010, D-48, D-49, RNF-SEG-10 |
| `WEBHOOK_ASSINATURA_INVALIDA` | `401` | Assinatura HMAC-SHA256 em `X-Webhook-Signature` não confere com o corpo bruto. | ADR-0008, RNF-SEG-16, UC-SIS-01 2a |
| `ACESSO_NEGADO` | `403` | Usuário autenticado não tem o papel exigido em `x-papeis`. | RN-CON-01, RNF-SEG-02 |
| `EMAIL_NAO_VERIFICADO` | `403` | Cliente tenta revisar ou criar Pedido antes de verificar o e-mail. | RN-CON-04, RN-PED-01 |
| `TROCA_SENHA_OBRIGATORIA` | `403` | Conta interna com senha temporária tenta usar outra rota antes de trocar a senha. | RN-CON-05, UC-CON-03 3a |
| `AVALIACAO_NAO_PERMITIDA` | `403` | Cliente tenta avaliar Produto sem possuir Pedido Entregue contendo aquele Produto. | RN-AVA-01, UC-COM-07 4a |
| `RECURSO_NAO_ENCONTRADO` | `404` | Recurso inexistente ou pertencente a outro Cliente (não revela existência). | RN-CON-08, RNF-SEG-01, UC-COM-05 3a |
| `PRODUTO_INDISPONIVEL` | `404` / `409` | Produto inexistente ou Produto Desativado na consulta pública (`404`) ou na inclusão ao Carrinho (`409`). | RN-CAT-08, UC-CAT-02 1a |
| `TOKEN_EXPIRADO_OU_USADO` | `410` | Link de verificação de e-mail (> 24 h) ou recuperação de senha (> 30 min) expirado ou já consumido. | RN-CON-11, RN-CON-12, UC-CON-02 2a, UC-CON-04 4a |
| `ARQUIVO_MUITO_GRANDE` | `413` | Imagem enviada ultrapassa o limite de 5 MB. | RN-CAT-06, RNF-SEG-20 |
| `ESTOQUE_INSUFICIENTE` | `409` | Estoque insuficiente na inclusão ao Carrinho, na criação do Pedido (`UPDATE ... WHERE estoque >= qtd` afetou 0 linhas) ou ajuste negativo que zeraria abaixo de zero. | RN-EST-01, RN-EST-03, ADR-0005, UC-COM-01 8c |
| `VALORES_ALTERADOS` | `409` | Preço, Promoção, Cupom ou Frete mudaram entre a tela de revisão e `POST /v1/pedidos`; resposta traz `novosValores`. | RN-PED-06, D-25, UC-COM-01 8b |
| `LIMITE_PEDIDOS_PENDENTES` | `409` | Cliente já atingiu o teto configurável (padrão 3) de Pedidos em Aguardando Pagamento; resposta lista `pedidosPendentes`. | RN-PED-04, D-10, RNF-SEG-06, UC-COM-01 8a |
| `IDEMPOTENCIA_EM_ANDAMENTO` | `409` | Segunda requisição concorrente com a mesma `Idempotency-Key` enquanto a primeira ainda executa. | ADR-0007, RNF-CON-05, UC-COM-01 8e |
| `TRANSICAO_INVALIDA` | `409` | Tentativa de transição de Status do Pedido fora da tabela autorizada (ex.: cancelar Pedido Enviado, separar Pedido Cancelado). | RN-PED-08, RN-CAN-05, RNF-ADQ-04 |
| `PRAZO_PAGAMENTO_EXPIRADO` | `409` | Cliente tenta criar Pagamento após o fim do Prazo de Pagamento (30 min PIX/cartão, 3 dias boleto). | RN-PAG-03, UC-COM-02, UC-COM-03 |
| `PAGAMENTO_PENDENTE_EXISTENTE` | `409` | Tentativa de criar novo Pagamento enquanto já existe PIX ou boleto pendente para o Pedido. | RN-PAG-05 |
| `FORMA_PAGAMENTO_NAO_PERMITIDA` | `409` | Tentativa de trocar a forma de pagamento para boleto após a criação, ou trocar um Pedido de boleto para outra forma. | RN-PAG-04, UC-COM-04 *a |
| `PEDIDO_COM_OCORRENCIA_ABERTA` | `409` | Operador Logístico tenta iniciar separação ou expedir Pedido com Ocorrência aberta. | RN-LOG-03, UC-LOG-01 6c, UC-LOG-03 4b |
| `OCORRENCIA_JA_ABERTA` | `409` | Tentativa de abrir segunda Ocorrência simultânea num Pedido que já tem Ocorrência aberta. | RN-LOG-02, UC-LOG-02 1b |
| `OCORRENCIA_JA_RESOLVIDA` | `409` | Tentativa de resolver Ocorrência que outro Administrador já resolveu; resposta informa a decisão tomada. | RN-LOG-04, UC-ADM-09 4a |
| `CARRINHO_VAZIO` | `409` | Tentativa de revisar ou criar Pedido com Carrinho sem itens ativos. | UC-COM-01 |
| `LIMITE_QUANTIDADE_PRODUTO` | `409` | Quantidade solicitada excede o limite configurável de unidades por Produto por Pedido (padrão 5). | RN-PED-03, D-10 |
| `ITEM_JA_NA_LISTA_DESEJOS` | `409` | Produto já consta na Lista de Desejos do Cliente. | RN-CAR-06, UC-CAR-02 2a |
| `LIMITE_LISTA_DESEJOS_ATINGIDO` | `409` | Lista de Desejos já atingiu o teto de 100 Produtos. | RN-CAR-06, UC-CAR-02 2b |
| `LIMITE_ENDERECOS_ATINGIDO` | `409` | Cliente já possui 5 Endereços de Entrega cadastrados. | RN-FRT-06, UC-CON-06 1a |
| `PEDIDOS_NAO_FINALIZADOS` | `409` | Exclusão de conta recusada por existirem Pedidos fora de Entregue/Cancelado; resposta lista `pedidosPendentes`. | RN-LEG-08, UC-CON-09 2a |
| `EMAIL_JA_VERIFICADO` | `409` | Pedido de reenvio de verificação para Cliente cujo e-mail já foi verificado. | RN-CON-04, UC-CON-02 2b |
| `EMAIL_JA_CADASTRADO` | `409` | Criação de conta interna com e-mail já pertencente a outro Usuário. | UC-ADM-07 2a |
| `AUTO_DESATIVACAO_PROIBIDA` | `409` | Administrador tenta desativar a própria conta. | RN-CON-07, UC-ADM-07 *c |
| `ULTIMO_ADMINISTRADOR_ATIVO` | `409` | Tentativa de desativar ou rebaixar o último Administrador ativo do sistema. | RN-CON-07, UC-ADM-07 *c |
| `AVALIACAO_JA_EXISTE` | `409` | Cliente tenta criar segunda Avaliação para o mesmo Produto (deve usar edição). | RN-AVA-02, UC-COM-07 1a |
| `CATEGORIA_DUPLICADA` | `409` | Nome ou slug repetido entre Categorias ou Subcategorias irmãs. | RN-CAT-01, UC-ADM-01 3a |
| `CATEGORIA_NAO_VAZIA` | `409` | Tentativa de excluir Categoria ou Subcategoria que ainda tem Subcategorias ou Produtos (inclusive Desativados). | RN-CAT-03, UC-ADM-01 4a |
| `PRODUTO_SEM_IMAGEM` | `409` | Tentativa de ativar Produto sem pelo menos 1 imagem. | RN-CAT-05, UC-ADM-02 7a |
| `LIMITE_IMAGENS_ATINGIDO` | `409` | Tentativa de enviar 9ª imagem para um Produto. | RN-CAT-05, RNF-SEG-20, UC-ADM-02 5b |
| `ULTIMA_IMAGEM_PRODUTO_ATIVO` | `409` | Tentativa de remover a única imagem restante de um Produto ativo. | RN-CAT-05 |
| `PROMOCAO_SOBREPOSTA` | `409` | Período `[inicioEm, fimEm)` sobrepõe outra Promoção do mesmo Produto; resposta informa a Promoção conflitante. | RN-PRC-02, UC-ADM-04 3a |
| `PROMOCAO_NAO_VIGENTE` | `409` | Tentativa de encerrar antecipadamente Promoção que não está vigente. | UC-ADM-04 2a |
| `PROMOCAO_JA_INICIADA` | `409` | Tentativa de excluir Promoção que já começou ou terminou. | UC-ADM-04 2b |
| `CUPOM_DUPLICADO` | `409` | Código de Cupom já existente (sem diferenciar maiúsculas). | RN-PRC-04, UC-ADM-05 3a |
| `CUPOM_JA_UTILIZADO` | `409` | Tentativa de alterar tipo, valor, teto ou regras travadas de Cupom que já foi usado. | RN-PRC-15, UC-ADM-05 *b |
| `IDEMPOTENCIA_CORPO_DIFERENTE` | `422` | Reapresentação da mesma `Idempotency-Key` com hash SHA-256 de corpo diferente. | ADR-0007, RNF-CON-05 |
| `CUPOM_INVALIDO` | `422` | Cupom inexistente, desativado, fora da validade, esgotado, já usado pelo Cliente, abaixo do valor mínimo ou sem itens elegíveis. | RN-PRC-07, RN-PRC-08, RN-PRC-11, UC-CAR-01 7a |
| `PARCELAMENTO_INVALIDO` | `422` | Parcelas > 1 para PIX/boleto, parcelas > 12 ou valor da parcela abaixo da parcela mínima configurável (padrão R$ 50,00). | RN-PAG-02 |
| `SENHA_VAZADA` | `422` | Senha presente na lista de senhas vazadas ou abaixo do mínimo do papel (12 caracteres para contas internas). | RN-CON-03, ADR-0010, RNF-SEG-08 |
| `CADASTRO_NAO_CONCLUIDO` | `422` | Recusa genérica no cadastro quando e-mail ou CPF já pertence a outra conta, sem revelar qual campo colidiu. | RN-CON-02, RN-CON-13, UC-CON-01 5a |
| `CATEGORIAS_DIFERENTES` | `422` | Comparação solicitada com Produtos pertencentes a Categorias diferentes. | RN-CAT-11, UC-CAT-03 1a |
| `HIERARQUIA_CATEGORIA_INVALIDA` | `422` | Tentativa de criar Subcategoria de nível 3 ou vincular Produto a Categoria de nível 1. | RN-CAT-01, RN-CAT-02 |
| `PRECO_PROMOCIONAL_INVALIDO` | `422` | Preço promocional maior ou igual ao preço do Produto, ou `fimEm <= inicioEm`. | RN-PRC-01, UC-ADM-04 3b |
| `FAIXAS_FRETE_INVALIDAS` | `422` | Faixas de peso não começam em 0 g, têm buraco, sobreposição ou a última faixa possui limite superior. | RN-FRT-02, RN-FRT-07, UC-ADM-06 3a |
| `LOGIN_BLOQUEADO` | `429` | E-mail atingiu 5 falhas de login em 15 min e fica bloqueado por 15 min (sem confirmar existência da conta). | RN-CON-10, RN-CON-13, RNF-SEG-14 |
| `LIMITE_REQUISICOES_EXCEDIDO` | `429` | Taxa de requisições excedida (ex.: reenvio de verificação < 60 s, > 10 Pedidos/min ou > 300 req/min). | RN-CON-11, RN-CON-12, RNF-SEG-14 |
| `LIMITE_CONEXOES_SSE` | `429` | Usuário atingiu o limite de 5 conexões SSE simultâneas em `GET /v1/notificacoes/stream`. | RNF-SEG-14 |
| `ERRO_INTERNO` | `500` | Falha inesperada da API; resposta genérica sem stack trace nem SQL, acompanhada de `correlationId`. | RNF-COM-02, RNF-SEG-24 |
| `SERVICO_CEP_INDISPONIVEL` | `503` | ViaCEP não respondeu em 3 s ou retornou erro; interface libera preenchimento manual. | D-24, RNF-CON-10, UC-CON-06 3a |
| `GATEWAY_PAGAMENTO_INDISPONIVEL` | `503` | Gateway de pagamento não respondeu ao criar a tentativa; nada é gravado e a repetição com a mesma `Idempotency-Key` conclui sem duplicar o Pagamento. | RN-PAG-05, ADR-0007, TC-PAG-04 |

Todos os status HTTP e códigos de erro da tabela acima estão fixados no enum `CodigoErro` e nas respostas de [`packages/contrato/openapi.yaml`](../../packages/contrato/openapi.yaml) (ADR-0001).

---

## 5. Sequências exemplares com cabeçalhos reais

### 5.1 Criar Pedido com idempotência (`POST /v1/pedidos`)

Demonstra a geração da `Idempotency-Key` no Next (BFF) na abertura da tela de revisão (D-16, ADR-0007), o envio do `revisaoHash` para proteção de RN-PED-06 sem enviar preços calculados (RN-PRC-13), e os quatro ramos de resposta (`201`, `409 VALORES_ALTERADOS`, `409 IDEMPOTENCIA_EM_ANDAMENTO` e `422 IDEMPOTENCIA_CORPO_DIFERENTE`).

```mermaid
sequenceDiagram
    autonumber
    participant NAV as Navegador
    participant BFF as Next (BFF)
    participant API as API NestJS (/v1)
    participant PG as PostgreSQL

    NAV->>BFF: Abre revisão do checkout (cookie __Host-)
    BFF->>BFF: Gera Idempotency-Key K (UUID v4) e X-Correlation-Id C1
    BFF->>API: POST /v1/pedidos/revisao [Authorization: Bearer jwt, X-Correlation-Id: C1]
    API-->>BFF: 200 RevisaoPedidoSaida (revisaoHash: H1, totais calculados)
    BFF-->>NAV: Renderiza tela de revisão (RN-PED-05)

    NAV->>BFF: Confirma Pedido (Server Action, Origin conferido)
    BFF->>API: POST /v1/pedidos [Authorization: Bearer jwt, Idempotency-Key: K, X-Correlation-Id: C2, body: {enderecoEntregaId, formaPagamento, revisaoHash: H1}]
    API->>PG: BEGIN + pg_try_advisory_xact_lock(usuario_id, K)

    alt Chave K nova (primeira execução)
        API->>PG: Recalcula preços, Cupom, Frete e hash H2 no servidor (RN-PRC-13)
        alt H2 diferente de H1 (preço, Promoção ou Frete mudou)
            API->>PG: ROLLBACK
            API-->>BFF: 409 application/problem+json [codigo: VALORES_ALTERADOS, novosValores]
            BFF-->>NAV: Exibe novos valores e pede nova confirmação (RN-PED-06)
        else H2 igual a H1
            API->>PG: UPDATE produtos SET estoque = estoque - qtd (ordem produto_id) + INSERT movimentacoes_estoque, pedido, itens, historico, idempotency_keys + COMMIT
            API-->>BFF: 201 PedidoDetalheSaida [Idempotency-Key: K, X-Correlation-Id: C2]
            BFF-->>NAV: Segue para tela de Pagamento
        end
    else Repetição de K concluída com mesmo corpo
        API->>PG: ROLLBACK
        API-->>BFF: 201 mesma resposta gravada [Idempotency-Key: K]
        BFF-->>NAV: Mesmo Pedido, sem duplicar Reserva de Estoque
    else Segunda chamada concorrente enquanto K roda
        API->>PG: ROLLBACK
        API-->>BFF: 409 application/problem+json [codigo: IDEMPOTENCIA_EM_ANDAMENTO]
        BFF->>API: Retenta POST /v1/pedidos com mesma Idempotency-Key K
    else Mesma chave K enviada com corpo diferente
        API->>PG: ROLLBACK
        API-->>BFF: 422 application/problem+json [codigo: IDEMPOTENCIA_CORPO_DIFERENTE]
    end
```

### 5.2 Webhook de Pagamento (`POST /v1/webhooks/pagamentos`)

Demonstra a validação de assinatura HMAC-SHA256 sobre o corpo bruto (`rawBody`), verificação da janela de 5 minutos (ADR-0008, RNF-SEG-16), deduplicação transacional por `(provedor, eventoId)` (RN-PAG-06) e gravação do evento no outbox.

```mermaid
sequenceDiagram
    autonumber
    participant GW as Gateway simulado
    participant API as API NestJS (/v1)
    participant PG as PostgreSQL

    GW->>API: POST /v1/webhooks/pagamentos [Content-Type: application/json, X-Webhook-Signature: hex_hmac, X-Webhook-Timestamp: 1795674900]
    API->>API: Calcula HMAC-SHA256 sobre '<timestamp>.<rawBody>' e compara com timingSafeEqual
    alt Assinatura inválida
        API-->>GW: 401 application/problem+json [codigo: WEBHOOK_ASSINATURA_INVALIDA]
    else Assinatura válida
        API->>API: Confere |agora - X-Webhook-Timestamp| <= 300 s
        alt Timestamp com mais de 5 minutos
            API-->>GW: 400 application/problem+json [codigo: WEBHOOK_TIMESTAMP_EXPIRADO]
        else Dentro da janela de 5 minutos
            API->>PG: BEGIN + INSERT webhook_eventos_processados (provedor, eventoId) ON CONFLICT DO NOTHING
            alt Evento já recebido (duplicado)
                API->>PG: ROLLBACK
                API-->>GW: 200 {recebido: true, duplicado: true}
            else Evento novo
                API->>PG: SELECT pagamento e pedido FOR UPDATE + confere valorCentavos
                alt Pedido em AGUARDANDO_PAGAMENTO
                    API->>PG: UPDATE pagamento APROVADO + UPDATE pedido PAGO + INSERT historico_pedido + INSERT outbox_eventos + COMMIT
                    API-->>GW: 200 {recebido: true, duplicado: false}
                else Pedido já CANCELADO (confirmação tardia, RN-PAG-08)
                    API->>PG: UPDATE pagamento APROVADO + INSERT estornos (SOLICITADO) + COMMIT
                    API-->>GW: 200 {recebido: true, duplicado: false}
                end
            end
        end
    end
```

### 5.3 Fluxo SSE com reconexão (`GET /v1/notificacoes/stream`)

Demonstra o repasse do fluxo Server-Sent Events pelo Route Handler do Next (ADR-0002, ADR-0006), a entrega a partir do relay do outbox transacional (ADR-0008) e a recuperação de eventos perdidos via `Last-Event-ID` (UC-SIS-04).

```mermaid
sequenceDiagram
    autonumber
    participant NAV as Navegador (EventSource)
    participant BFF as Next (BFF Route Handler)
    participant API as API NestJS (/v1)
    participant PG as PostgreSQL

    NAV->>BFF: GET /api/eventos [Cookie: __Host-sessao, Accept: text/event-stream]
    BFF->>API: GET /v1/notificacoes/stream [Authorization: Bearer jwt, Accept: text/event-stream, X-Correlation-Id: C3]
    API->>API: Valida JWT e limite de 5 conexões SSE do Usuário (RNF-SEG-14)
    API-->>BFF: 200 [Content-Type: text/event-stream, Cache-Control: no-cache]
    BFF-->>NAV: 200 [Content-Type: text/event-stream]

    Note over API,PG: Relay do outbox publica evento 42 (Pedido Pago) e grava Notificações
    API-->>BFF: id: 42 / event: PEDIDO_STATUS_ALTERADO / data: {sequencia: 42, statusNovo: PAGO}
    BFF-->>NAV: Repassa evento id: 42
    NAV->>NAV: Atualiza tela do Pedido e contador do sino sem recarregar

    Note over NAV,BFF: Queda de rede, EventSource reconecta enviando Last-Event-ID
    NAV->>BFF: GET /api/eventos [Cookie: __Host-sessao, Last-Event-ID: 42]
    BFF->>API: GET /v1/notificacoes/stream [Authorization: Bearer jwt, Last-Event-ID: 42, X-Correlation-Id: C4]
    API->>PG: SELECT outbox_eventos do Usuário WHERE sequencia > 42 ORDER BY sequencia
    PG-->>API: Evento 43 (Em Separação)
    API-->>BFF: id: 43 / event: PEDIDO_STATUS_ALTERADO / data: {sequencia: 43, statusNovo: EM_SEPARACAO}
    BFF-->>NAV: Repassa evento id: 43
    NAV->>NAV: Descarta ids já vistos e aplica evento 43
```
