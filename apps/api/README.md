# `apps/api` — API REST da Loja de Eletrônicos

API REST em **NestJS + TypeORM + PostgreSQL 18**, consumida exclusivamente pelo BFF Next.js (`apps/web`) sem CORS (`ADR-0002`, `RNF-SEG-19`), com tipos compartilhados de `@loja/contrato` (`packages/contrato/openapi.yaml`).

## Pré-requisitos e execução local

1. Instale as dependências na raiz do monorepo:
   ```bash
   pnpm install
   ```
2. Copie o arquivo de exemplo e ajuste se necessário (nunca versione `.env`):
   ```bash
   cp apps/api/.env.example apps/api/.env
   ```
3. Suba PostgreSQL 18 (papéis `ecommerce_owner` e `ecommerce_app`) e Mailpit na raiz:
   ```bash
   docker compose up -d
   ```
4. Aplique as migrações manuais usando `DATABASE_URL_MIGRATIONS` (`ecommerce_owner`) e suba a API em modo desenvolvimento (`DATABASE_URL_API`, papel `ecommerce_app`):
   ```bash
   pnpm --filter api migration:run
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
| `test:e2e` | Executa os testes ponta a ponta da esteira HTTP (`jest-e2e.config.ts`). |
| `migration:run` / `db:migrate` | Executa migrações TypeORM pendentes como `ecommerce_owner` (`DATABASE_URL_MIGRATIONS`, `synchronize: false`). |
| `migration:revert` | Reverte a última migração aplicada como `ecommerce_owner`. |
| `migration:create` | Cria o esqueleto de uma nova migração manual em `src/database/migrations/`. |
| `seed` / `db:seed` | Executa o seed padrão idempotente (no Marco 0, stub que valida `SEED_ADMIN_EMAIL` e `SEED_ADMIN_TEMP_PASSWORD`). |
| `dev:simular-webhook` | CLI do Gateway Simulado (`ADR-0003`, `RNF-MAN-01`). Recusa rodar fora de `NODE_ENV=development\|test`; assina com HMAC-SHA256 e `X-Webhook-Timestamp` de 10 dígitos (segundos Unix). |

## Decisões técnicas do Marco 0

- **Framework de testes — Jest (`D-38`):** escolhido em alinhamento direto à decisão `D-38` e ao pipeline de CI (`.github/workflows/ci.yml`), além do suporte nativo a `reflect-metadata`, decorators do NestJS e `supertest`.
- **Rota de verificação de prontidão (`GET /saude`):** o contrato `packages/contrato/openapi.yaml` não declara rota de healthcheck e `RNF-MAN-01` exige zero rotas fora do contrato sob `/v1`. Por isso, `GET /saude` foi montada fora do prefixo `/v1` (`exclude` no `setGlobalPrefix`). Todas as rotas de negócio permanecem estritamente sob `/v1`.
- **Transversais ativos:** `X-Correlation-Id` (gera UUID v4 se ausente/inválido e devolve no response), logger JSON estruturado com Pino e mascaramento automático de segredos/cartão (`D-39`, `RNF-SEG-15`, `RNF-SEG-22`), `ValidationPipe` global (`whitelist`, `forbidNonWhitelisted`, `transform`, `RNF-SEG-03`), filtro global de exceções em Problem Details RFC 9457 (`application/problem+json`, `RNF-COM-02`, `RNF-SEG-24`), `rawBody: true` para validação HMAC-SHA256 (`ADR-0008`), `helmet` e ausência de CORS (`ADR-0002`).
- **Módulos registrados (`D-68`):** `auth`, `conta`, `catalogo`, `carrinho`, `pedidos`, `pagamentos`, `logistica`, `notificacoes`, `administracao` e `integracoes`.

## O que fica para o Marco 1 (e seguintes)

- **Migrações de tabelas de domínio e `REVOKE`s por tabela (`docs/guia-desenvolvimento.md` §3.3):** no Marco 0 a migração inicial `1764288000000-FundacaoBancoDeDados.ts` cria apenas os `DOMAIN`s compartilhados (`papel_usuario`, `status_pedido`, `forma_pagamento`, `uf`, `cep`), a configuração de busca `portugues_sem_acento` e as funções auxiliares (`f_unaccent`, `definir_atualizado_em`, `impedir_alteracao`). No Marco 1 entram as tabelas de Usuários, sessões, Endereços de Entrega, Categorias, Produtos, Especificações, imagens, Movimentações de Estoque, Promoções, Regiões/Faixas de Frete e os respectivos `REVOKE UPDATE, DELETE` / `REVOKE DELETE` para `ecommerce_app`.
- **Módulos do Marco 1 (23 operações OpenAPI):** `Auth` (Argon2id, JWT 15 min com `sessao_id`, renovação rotativa 7 dias com tolerância de 10 s), `Conta` (perfil, troca de senha, Endereços de Entrega com ViaCEP), `Catálogo` (Categorias, Produtos, busca full-text + `pg_trgm`, imagens WebP via `sharp`, cálculo de Frete), `Integrações` (SMTP/Mailpit e ViaCEP) e implementação completa do seed idempotente (`D-19`, `D-51`).
- **Marcos 2 a 4:** Carrinho, Checkout/Pedidos/Pagamentos/Webhook/Outbox+SSE (Marco 2); Pós-venda, Cancelamento/Estorno, Avaliações, Lista de Desejos, Notificações REST e Operador Logístico (Marco 3); Painel do Administrador, LGPD e seed de carga de 10.000 Produtos (Marco 4).
