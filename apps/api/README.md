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

## Marco 1 — em andamento

- **Estado e escopo:** o Marco 1 permanece em andamento. As migrações manuais `1764374400000-ContaESessoes.ts` e `1764374401000-CatalogoEFrete.ts` passaram por aplicação, reversão, reaplicação e verificação de constraints e privilégios no PostgreSQL 18, com `ecommerce_owner` e `synchronize: false`. A consulta pública de CEP está implementada; módulos HTTP restantes, envio SMTP, guards e seed idempotente continuam pendentes. O gate do Marco 1 ainda não foi concluído.
- **Migrações:** a migração de Conta cria `usuarios` (incluindo o estado atual de consentimento), `tokens_renovacao` (agrupados por `sessao_id`), tokens de verificação e recuperação, tentativas de login e Endereços de Entrega. A migração de Catálogo/Frete cria as tabelas de Catálogo, Estoque, Frete e Avaliações, além das 10 Regiões de Frete e da linha de `configuracoes_loja`. As tabelas `faixas_frete` existem, mas suas faixas ficam disponíveis após o seed, ainda pendente. `movimentacoes_estoque.pedido_id` tem `CHECK` temporário que impede referência prematura; no Marco 2, a migração que criar Pedidos deverá substituir esse `CHECK` pela FK para `pedidos(id)`.
- **Escopo funcional do Marco 1 (23 operações OpenAPI):** `Auth` (Argon2id, JWT 15 min com `sessao_id`, renovação rotativa 7 dias com tolerância de 10 s), `Conta` (perfil, troca de senha, Endereços de Entrega com ViaCEP), `Catálogo` (Categorias, Produtos, busca full-text + `pg_trgm`, imagens WebP via `sharp`, cálculo de Frete) e `Integrações` (SMTP/Mailpit e ViaCEP). As rotas e demais módulos continuam em implementação.

### Consulta pública de CEP

Após subir a API local em `http://localhost:3001`, consulte manualmente um CEP de oito dígitos:

```bash
curl -i http://localhost:3001/v1/cep/01001000
```

`GET /v1/cep/{cep}` é público (`security: []` no OpenAPI). A rota retorna `200` na consulta concluída, `400` para CEP inválido, `404` para CEP inexistente e `503 SERVICO_CEP_INDISPONIVEL` quando o ViaCEP falha ou excede o limite de 3 s. Os retornos `404` e `503` permitem que a interface libere o preenchimento manual.

## Marcos 2 a 4

Carrinho, Checkout/Pedidos/Pagamentos/Webhook/Outbox+SSE (Marco 2); Pós-venda, Cancelamento/Estorno, Avaliações, Lista de Desejos, Notificações REST e Operador Logístico (Marco 3); Painel do Administrador, LGPD e seed de carga de 10.000 Produtos (Marco 4).
