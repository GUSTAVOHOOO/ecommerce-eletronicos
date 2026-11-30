# `apps/api` — API REST da Loja de Eletrônicos

API REST em **NestJS + TypeORM + PostgreSQL 18**, consumida exclusivamente pelo BFF Next.js (`apps/web`) sem CORS (`ADR-0002`, `RNF-SEG-19`), com tipos compartilhados de `@loja/contrato` (`packages/contrato/openapi.yaml`).

## Pré-requisitos e execução local

1. Instale as dependências na raiz do monorepo:
   ```bash
   pnpm install
   ```
2. Revise `apps/api/.env`, criado pela instalação a partir de `apps/api/.env.example`.
3. Suba PostgreSQL 18 (papéis `ecommerce_owner` e `ecommerce_app`) e Mailpit na raiz:
   ```bash
   docker compose up -d
   ```
4. Aplique as migrações e o seed com `DATABASE_URL_MIGRATIONS` (`ecommerce_owner`). Depois suba a API com `DATABASE_URL_API` (`ecommerce_app`):
   ```bash
   pnpm --filter api migration:run
   pnpm --filter api db:seed
   pnpm --filter api dev
   ```

> **Fail-fast de ambiente (`PROD-01`, `RNF-FLX-02`):** se faltar qualquer variável obrigatória ou se `DATABASE_URL_API` e `DATABASE_URL_MIGRATIONS` usarem o mesmo papel do PostgreSQL (`D-70`), a API encerra imediatamente com código `1` registrando JSON estruturado (`ENV_INVALIDO`) com o nome das variáveis faltantes — sem jamais exibir valores de segredos.

## Scripts disponíveis (`pnpm --filter api <script>`)

| Script | Descrição |
|---|---|
| `dev` | Sobe a API em modo desenvolvimento com recarga automática (`tsx watch`) na porta `3001`. |
| `build` | Compila o TypeScript estrito para `dist/` (`tsconfig.build.json`). |
| `start` | Inicia a build compilada (`node dist/main.js`). |
| `lint` | Executa ESLint em `src/` e `test/`. |
| `typecheck` | Verifica tipos TypeScript sem emitir arquivos (`tsc --noEmit`). |
| `test` | Executa os testes unitários em **Jest**. |
| `test:rate-limit` | Verifica o limite global pela interface HTTP com um módulo de teste sem conexão ao banco. |
| `test:e2e` | Executa os testes ponta a ponta da esteira HTTP (`jest-e2e.config.ts`). |
| `migration:run` / `db:migrate` | Executa migrações TypeORM pendentes como `ecommerce_owner` (`DATABASE_URL_MIGRATIONS`, `synchronize: false`). |
| `migration:revert` | Reverte a última migração aplicada como `ecommerce_owner`. |
| `migration:create` | Cria o esqueleto de uma nova migração manual em `src/database/migrations/`. |
| `seed` / `db:seed` | Aplica, como `ecommerce_owner`, o seed padrão idempotente após as migrações. Usa `SEED_ADMIN_EMAIL`, `SEED_ADMIN_TEMP_PASSWORD` e `STORAGE_DIR`. |
| `dev:simular-webhook` | CLI do Gateway Simulado (`ADR-0003`, `RNF-MAN-01`). Recusa rodar fora de `NODE_ENV=development\|test`; assina com HMAC-SHA256 e `X-Webhook-Timestamp` de 10 dígitos (segundos Unix). |

Para incluir os testes HTTP de sessão localmente, use Node.js 24.9 ou superior, defina `AUTH_E2E_DATABASE=1` e aponte as duas URLs de banco para uma instância de teste já migrada. Execute `pnpm --filter api test:e2e`. O Jest usa essa versão do Node para carregar `@nestjs/throttler` (CommonJS) com NestJS (ESM). O CI ativa a suíte no PostgreSQL 18 do job.

## Decisões técnicas do Marco 0

- **Framework de testes — Jest (`D-38`):** escolhido em alinhamento direto à decisão `D-38` e ao pipeline de CI (`.github/workflows/ci.yml`), além do suporte nativo a `reflect-metadata`, decorators do NestJS e `supertest`.
- **Rota de verificação de prontidão (`GET /saude`):** o contrato `packages/contrato/openapi.yaml` não declara rota de healthcheck e `RNF-MAN-01` exige zero rotas fora do contrato sob `/v1`. Por isso, `GET /saude` foi montada fora do prefixo `/v1` (`exclude` no `setGlobalPrefix`). Todas as rotas de negócio permanecem estritamente sob `/v1`.
- **Transversais ativos:** `X-Correlation-Id` (gera UUID v4 se ausente/inválido e devolve no response), logger JSON estruturado com Pino e mascaramento automático de segredos/cartão (`D-39`, `RNF-SEG-15`, `RNF-SEG-22`), `ValidationPipe` global (`whitelist`, `forbidNonWhitelisted`, `transform`, `RNF-SEG-03`), filtro global de exceções em Problem Details RFC 9457 (`application/problem+json`, `RNF-COM-02`, `RNF-SEG-24`), `rawBody: true` para validação HMAC-SHA256 (`ADR-0008`), `helmet` e ausência de CORS (`ADR-0002`).
- **Módulos registrados (`D-68`):** `auth`, `conta`, `catalogo`, `carrinho`, `pedidos`, `pagamentos`, `logistica`, `notificacoes`, `administracao` e `integracoes`.

## Marco 1

- **Estado e escopo:** as migrações manuais `1764374400000-ContaESessoes.ts`, `1764374401000-CatalogoEFrete.ts` e `1764374402000-Cupons.ts` estão no escopo do banco PostgreSQL 18, com `ecommerce_owner` e `synchronize: false`. Auth implementa login, renovação, logout, cadastro, verificação/reenvio de e-mail e recuperação de senha; as cinco rotas de cadastro/verificação/recuperação foram validadas no Prism com PostgreSQL 18 e serviços de teste para SMTP e consulta de senhas vazadas. As sete operações de Conta e Endereços e o guard global de autenticação/RBAC com bloqueio por troca obrigatória também estão implementados. A nova fatia implementa seis operações de Catálogo/Frete: busca, detalhe e comparação de Produtos, Avaliações públicas, entrega de imagens WebP e cálculo de Frete. As 23 operações HTTP previstas para o Marco 1 estão implementadas. O seed padrão carrega os dados de desenvolvimento e as 40 faixas de peso. A API aplica o limite global de 300 requisições por minuto. Os resultados do gate técnico estão no plano de implementação.
- **Migrações:** a migração de Conta cria `usuarios` (incluindo o estado atual de consentimento), `tokens_renovacao` (agrupados por `sessao_id`), tokens de verificação e recuperação, tentativas de login e Endereços de Entrega. `1764374401000-CatalogoEFrete.ts` cria as tabelas de Catálogo, Estoque, Frete e Avaliações, além das 10 Regiões de Frete e da linha de `configuracoes_loja`. `1764374402000-Cupons.ts` cria `cupons` para uso na cotação pública. O seed preenche `faixas_frete` nas Regiões que ainda não têm faixas cadastradas.
- **Catálogo e imagem:** as seis operações públicas de Produto, Avaliação, imagem e Frete estão implementadas. `sharp` converte imagens ao formato WebP e `GET /v1/imagens/{arquivo}` serve arquivos identificados por UUID; upload HTTP de imagens pertence ao Marco 4. No cálculo de cotação, Cupom é aplicado ao subtotal com preços vigentes sem consumir uso; o limite de um uso por Cliente é verificado junto ao Pedido no Marco 2. Frete grátis só é aplicado quando o subtotal após descontos ultrapassa o limiar configurado, e o prazo informado permanece igual.
- **Escopo funcional do Marco 1 (23 operações OpenAPI):** `Auth` (Argon2id, JWT 15 min com `sessao_id`, renovação rotativa 7 dias com tolerância de 10 s, cadastro, verificação de e-mail e recuperação de senha), `Conta` (perfil, troca de senha, Endereços de Entrega com ViaCEP), `Catálogo` (Categorias, busca e detalhe de Produtos, comparação, Avaliações públicas, WebP e cálculo de Frete) e `Integrações` (SMTP/Mailpit e ViaCEP). O inventário contratual está em [`packages/contrato/openapi.yaml`](../../packages/contrato/openapi.yaml); as 23 operações HTTP previstas para o Marco 1 estão implementadas.

### Conta, Endereços e guard global

O módulo `Conta` implementa sete operações do OpenAPI: `GET /v1/conta`, `PATCH /v1/conta`, `PUT /v1/conta/senha`, `GET /v1/conta/enderecos`, `POST /v1/conta/enderecos`, `PATCH /v1/conta/enderecos/{enderecoId}` e `DELETE /v1/conta/enderecos/{enderecoId}`. Endereços de Entrega são exclusivos do papel `CLIENTE`, limitados a cinco por titular; ao remover o endereço padrão, o mais recente restante é promovido automaticamente (ordenação por `criado_em` e `id`).

O `AcessoGuard` é global e valida a sessão no banco em cada requisição. O acesso é negado por padrão, rotas públicas precisam de `@Publico()`, e `@Papeis()` restringe os papéis. Durante a troca obrigatória, ficam permitidos `GET /v1/conta`, `PUT /v1/conta/senha` e `POST /v1/auth/logout` para `CLIENTE`, `ADMINISTRADOR` e `OPERADOR_LOGISTICO`; os demais recursos exigem a troca. A alteração de senha mantém a sessão atual e revoga as outras sessões do usuário.

### Limite global de requisições

A API conta até 300 requisições por janela móvel de 60 segundos, em memória por processo, compartilhando o contador entre as rotas `/v1`. Rotas protegidas usam o ID do Usuário na sessão validada. Rotas públicas e credenciais rejeitadas usam o IP. `/saude` fica fora dessa janela.

A API usa o IP da conexão por padrão. Para encaminhar o IP real, o BFF envia um único endereço em `X-Forwarded-For` e o valor de `BFF_PROXY_SHARED_SECRET` em `X-BFF-Proxy-Secret`. Ao exceder a janela, a API retorna `429 LIMITE_REQUISICOES_EXCEDIDO` com `Retry-After` em segundos.

### Categorias, sessões e SMTP

- `GET /v1/categorias` entrega a árvore pública de Categorias e Subcategorias definida no contrato OpenAPI (`operationId: listarCategoriasPublicas`). A ordenação principal usa `ordem`; em valores iguais, o `id` desempata de forma estável. As Subcategorias seguem `ordem` e `id` dentro de cada Categoria.
- `POST /v1/auth/login`, `POST /v1/auth/renovacao` e `POST /v1/auth/logout` abrem, renovam e encerram sessões. Os testes com PostgreSQL 18 cobrem concorrência na renovação, bloqueio após cinco falhas, revogação por reuso e posse da sessão no logout.
- `POST /v1/auth/cadastro`, `POST /v1/auth/verificacao-email`, `POST /v1/auth/verificacao-email/reenvio`, `POST /v1/auth/recuperacao-senha` e `POST /v1/auth/recuperacao-senha/confirmacao` implementam o cadastro, verificação/reenvio de e-mail e solicitação/confirmação de recuperação previstos no OpenAPI. Os links são enviados pelo transporte SMTP existente usando `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` e `APP_BASE_URL`; esta última é validada na inicialização para não depender do cabeçalho `Host`.
- A política de senha consulta `SENHAS_VAZADAS_BASE_URL` (padrão `https://api.pwnedpasswords.com`) pelo prefixo de 5 caracteres do hash SHA-1; somente o sufixo é comparado localmente, conforme o k-anonimato da [API oficial do Have I Been Pwned](https://haveibeenpwned.com/API/V3). Se o serviço ficar indisponível, a criação e a redefinição de senha falham até a consulta voltar a funcionar.

Para consultar a árvore pública quando a API estiver em execução:

```bash
curl -i http://localhost:3001/v1/categorias
```

Consulte os schemas e `operationId`s em [`packages/contrato/openapi.yaml`](../../packages/contrato/openapi.yaml) (tags **Catálogo** e **Autenticação**); as variáveis SMTP e o Mailpit estão descritos em [`docs/guia-desenvolvimento.md`](../../docs/guia-desenvolvimento.md) §2.2.

### Consulta pública de CEP

Após subir a API local em `http://localhost:3001`, consulte manualmente um CEP de oito dígitos:

```bash
curl -i http://localhost:3001/v1/cep/01001000
```

`GET /v1/cep/{cep}` é público (`security: []` no OpenAPI). A rota retorna `200` na consulta concluída, `400` para CEP inválido, `404` para CEP inexistente e `503 SERVICO_CEP_INDISPONIVEL` quando o ViaCEP falha ou excede o limite de 3 s. Os retornos `404` e `503` permitem que a interface libere o preenchimento manual.

## Marco 2

- `1764374403000-CarrinhosEPedidos.ts` cria Carrinhos, Pedidos, seus itens, histórico e usos de Cupom. A migração substitui o `CHECK` temporário de `movimentacoes_estoque.pedido_id` pela chave estrangeira para Pedidos.
- `1764374404000-PagamentosEEventos.ts` cria Pagamentos, Estornos, Notificações, outbox, registros de webhook e chaves de idempotência. A referência de Notificações a Ocorrências fica bloqueada até a migração de Logística do Marco 3.

As duas migrações são aplicadas por `pnpm --filter api db:migrate` com `DATABASE_URL_MIGRATIONS`. O teste de reversão usa uma cópia descartável sem dados transacionais do Marco 2.

O motor de totais em `src/modules/totais/calculo.ts` usa centavos em `bigint`. Calcula o preço vigente, aplica o Cupom aos itens elegíveis, rateia o desconto e compara o subtotal descontado ao limite de Frete grátis. As opções de parcelamento carregam o resto da divisão na primeira parcela. Catálogo e cotação de Frete usam a mesma aritmética.

### Carrinho

`GET /v1/carrinho`, `POST /v1/carrinho/itens`, `PATCH /v1/carrinho/itens/{produtoId}` e `DELETE /v1/carrinho/itens/{produtoId}` aceitam o token de Visitante em `X-Carrinho-Id` ou a sessão de Cliente. A API entrega um novo token ao criar o Carrinho de Visitante e guarda seu hash SHA-256. O Carrinho expira após 30 dias sem uso e o job remove os expirados.

`POST /v1/carrinho/uniao` exige uma sessão de Cliente e o token do Carrinho de Visitante. A união soma quantidades até o limite de Estoque e da loja, remove Produtos desativados e retorna os avisos de alteração. As operações de Carrinho usam o preço vigente e não reservam Estoque. A leitura simula Cupom e Frete pelos parâmetros opcionais `cupomCodigo` e `cep`.

### Pedidos

`POST /v1/pedidos/revisao` exige Cliente com e-mail verificado e Endereço de Entrega próprio. A API verifica Estoque e limites, calcula Cupom, Frete e parcelas e retorna os valores revisados com `revisaoHash`. O hash combina os dados da revisão com o Estoque consultado para detectar alterações durante a confirmação. A revisão só consulta dados.

`GET /v1/pedidos/{pedidoId}` e `GET /v1/pedidos/{pedidoId}/comprovante` exigem a sessão do titular. Os dois endpoints usam os itens, valores e Endereço de Entrega copiados na criação do Pedido. O comprovante inclui o nome cadastrado do Cliente e a identificação fictícia da loja usada no protótipo.

`POST /v1/pedidos` exige `Idempotency-Key` UUID v4 e o `revisaoHash` devolvido na revisão. A confirmação recalcula os valores, reserva Estoque, registra o Cupom e o Histórico e esvazia os itens do Carrinho em uma transação. A mesma chave e os mesmos dados retornam o resultado gravado por até 24 horas. Se os dados da revisão mudarem, a API devolve os novos totais e pede nova confirmação.

## Marcos 3 e 4

O Marco 3 inclui Pós-venda, Cancelamento/Estorno, Avaliações, Lista de Desejos, Notificações REST e Operador Logístico. O Marco 4 inclui Painel do Administrador, LGPD e seed de carga de 10.000 Produtos.
