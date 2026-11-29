# Guia de Desenvolvimento Local, Seed e Gateway Simulado

Documento operacional único da **Fase 2** ([`pre-implementacao.md`](pre-implementacao.md#23-guia-de-setup-local-seed-e-gateway-simulado-docsguia-desenvolvimentomd)) para subir o ambiente local de forma reproduzível (`RNF-FLX-01`, `RNF-FLX-02`), inicializar os dois papéis do PostgreSQL 18 (`D-64`, `D-70`, `RNF-SEG-21`), carregar a massa de dados padrão e de carga (`D-19`, `D-36`, `D-51`, `D-69`), operar o **Gateway Simulado** de Pagamentos (`ADR-0003`, `ADR-0008`, `D-46`, `D-57`) e alinhar o fluxo de colaboração entre os 2 desenvolvedores (`ADR-0004`, `RNF-MAN-03`, `RNF-MAN-04`).

Todos os termos de domínio seguem rigorosamente o [`GLOSSARY.md`](../GLOSSARY.md).

**Estado atual do Marco 1:** a fatia de Auth para cadastro, verificação/reenvio de e-mail e solicitação/confirmação de recuperação implementa as cinco rotas correspondentes do OpenAPI e envia mensagens pelo SMTP existente. As cinco rotas passaram no Prism com PostgreSQL 18 e serviços locais de teste para SMTP e senhas vazadas. A fatia de Catálogo/Frete implementa seis operações: buscar, detalhar e comparar Produtos, listar Avaliações públicas, servir imagens WebP e calcular Frete. Com essa entrega, ficam implementadas as 23 operações HTTP previstas para o Marco 1 e Catálogo/Frete conclui sua parte do escopo. O seed padrão carrega a loja para desenvolvimento. A API aplica o limite global de 300 requisições por minuto. Seguem pendentes a integração com BFF e Front-end e o gate do Marco.

> **Escopo deste documento:** os arquivos de infraestrutura, configuração de ambiente, SQL e CI especificados abaixo (`infra/postgres/init/01-papeis.sql`, `docker-compose.yml`, `.env.example`, `.github/CODEOWNERS`, `.github/workflows/ci.yml`) são mantidos como especificação canônica dentro deste guia; sua criação física no repositório ocorre no **Marco 0** (Fase 3).

---

## Sumário

1. [Pré-requisitos e subida em até 3 comandos](#1-pré-requisitos-e-subida-em-até-3-comandos)
2. [Catálogo de variáveis de ambiente (`.env.example`) e validação na subida](#2-catálogo-de-variáveis-de-ambiente-envexample-e-validação-na-subida)
3. [PostgreSQL 18 com dois papéis (`01-papeis.sql`) e `docker-compose.yml`](#3-postgresql-18-com-dois-papéis-01-papeissql-e-docker-composeyml)
4. [Massa de dados do Seed padrão e Seed de carga (10.000 Produtos)](#4-massa-de-dados-do-seed-padrão-e-seed-de-carga-10000-produtos)
5. [Gateway Simulado de Pagamentos e webhooks assinados](#5-gateway-simulado-de-pagamentos-e-webhooks-assinados)
6. [Convenções de colaboração, PR, `CODEOWNERS` e pipeline de CI](#6-convenções-de-colaboração-pr-codeowners-e-pipeline-de-ci)
7. [Solução de problemas comuns](#7-solução-de-problemas-comuns)
8. [Alinhamentos e divergências registradas na documentação base](#8-alinhamentos-e-divergências-registradas-na-documentação-base)

---

## 1. Pré-requisitos e subida em até 3 comandos

### 1.1 Pré-requisitos da máquina local

| Ferramenta | Versão mínima recomendada | Finalidade | Verificação |
|---|---|---|---|
| **Node.js** | **24 LTS** (Jest da API exige `24.9+`) | Execução de `apps/web` (Next.js 16), `apps/api` (NestJS) e `openapi-typescript` | `node -v` |
| **pnpm** | **10.x** (via Corepack) | Monorepo com *workspaces*, sem Turborepo (`ADR-0004`) | `pnpm -v` |
| **Docker + Compose v2** | Docker Engine `24+` / Desktop atual | PostgreSQL 18 (`D-64`, `D-70`) e Mailpit (`D-04`, `D-29`) | `docker compose version` |
| **Git** | `2.40+` | Fluxo de branches, PRs e conferência de diff no CI | `git --version` |

> **Corepack:** para fixar a mesma versão do `pnpm` entre os dois desenvolvedores, ative `corepack enable` uma única vez na máquina; o campo `packageManager` na raiz do monorepo (Marco 0) garante a versão exata.

### 1.2 Subida completa em até 3 comandos (`RNF-FLX-01`)

A partir de um clone limpo, use os **3 comandos** previstos em `RNF-FLX-01`.

```bash
# 1. Instala dependências do monorepo, gera arquivos .env ausentes a partir dos .env.example e gera os tipos de @loja/contrato
pnpm install

# 2. Sobe PostgreSQL 18 (executando infra/postgres/init/01-papeis.sql no primeiro boot) e Mailpit
docker compose up -d

# 3. Roda migrações (como ecommerce_owner), aplica o seed padrão idempotente e inicia apps/api (3001) + apps/web (3000)
pnpm dev
```

#### O que cada comando faz

1. **`pnpm install`:**
   - Resolve e instala as dependências de `apps/web`, `apps/api` e `packages/contrato` conforme `pnpm-workspace.yaml` e `pnpm-lock.yaml` (`ADR-0004`).
   - Executa o script `postinstall` de preparação local que: (a) copia `apps/web/.env.example → apps/web/.env` e `apps/api/.env.example → apps/api/.env` apenas quando o arquivo `.env` ainda não existe (nunca sobrescrevendo ajustes locais); e (b) gera as declarações TypeScript de `@loja/contrato` a partir de `packages/contrato/openapi.yaml` via `openapi-typescript`.
2. **`docker compose up -d`:**
   - Sobe o serviço `postgres` (`postgres:18-alpine`) na porta `5432`, montando `./infra/postgres/init` em `/docker-entrypoint-initdb.d/`. Na primeira criação do volume, `01-papeis.sql` cria os papéis `ecommerce_owner` e `ecommerce_app`, as extensões exigidas e os privilégios padrão (`D-70`).
   - Sobe o serviço `mailpit` nas portas `1025` (SMTP) e `8025` (interface web em `http://localhost:8025`) para captura de e-mails de verificação de cadastro e recuperação de senha (`D-04`).
3. **`pnpm dev`:**
   - Aguarda até 30 segundos pela conexão definida em `DATABASE_URL_MIGRATIONS`. Erros de URL inválida ou de autenticação encerram o comando com uma mensagem de configuração.
   - Executa as migrações pendentes do TypeORM usando **exclusivamente** `DATABASE_URL_MIGRATIONS` (`ecommerce_owner`, `synchronize: false`, `ADR-0011`).
   - Executa o seed padrão de forma idempotente (cria o Administrador inicial via `SEED_ADMIN_EMAIL`/`SEED_ADMIN_TEMP_PASSWORD`, o Operador Logístico, os 2 Clientes verificados, parâmetros, 10 Regiões de Frete, Categorias, Produtos, Promoções e Cupons).
   - Inicia `apps/api` (`http://localhost:3001/v1`) usando `DATABASE_URL_API` (`ecommerce_app`) e `apps/web` (`http://localhost:3000`) em paralelo.

```mermaid
flowchart LR
    C1["1. pnpm install\n(deps + .env local + tipos @loja/contrato)"]
    C2["2. docker compose up -d\n(PostgreSQL 18 + 01-papeis.sql + Mailpit)"]
    C3["3. pnpm dev\n(migracoes owner -> seed -> api :3001 + web :3000)"]
    APP["Ambiente pronto\nWeb :3000 | API :3001/v1 | Mailpit :8025"]

    C1 --> C2 --> C3 --> APP
```

### 1.3 Modo paralelo do Front-end com Prism Mock (`ADR-0001`, `RNF-COM-04`)

Enquanto uma rota ainda não existir em `apps/api`, o desenvolvedor front-end trabalha sem bloqueio apontando `apps/web` para o mock gerado de `packages/contrato/openapi.yaml`:

```bash
# Terminal 1: mock do contrato na porta 4010
pnpm --filter @loja/contrato mock

# Terminal 2: apps/web apontando para o Prism e com emissor SSE simulado (ADR-0006)
API_BASE_URL=http://localhost:4010 SSE_MOCK_ENABLED=true pnpm --filter web dev
```

Para o gate semanal de integração com a API real (`RNF-MAN-02`):

```bash
pnpm --filter @loja/contrato proxy
# Equivalente a: prism proxy packages/contrato/openapi.yaml http://localhost:3001/v1 -p 4010 --errors
```

### 1.4 Portas locais reservadas

| Serviço | Porta | URL local | Observação |
|---|---|---|---|
| `apps/web` (Next.js 16 BFF) | `3000` | `http://localhost:3000` | Único ponto acessado pelo navegador (`ADR-0002`). |
| `apps/api` (NestJS REST) | `3001` | `http://localhost:3001/v1` | Sem CORS; recebe apenas chamadas do BFF e webhooks. |
| Stoplight Prism (mock/proxy) | `4010` | `http://localhost:4010` | Opcional em desenvolvimento paralelo e gate semanal. |
| PostgreSQL 18 | `5432` | `localhost:5432` | Banco `ecommerce` com papéis `ecommerce_owner` e `ecommerce_app`. |
| Mailpit SMTP | `1025` | `localhost:1025` | Servidor SMTP local da API (`D-04`). |
| Mailpit Web UI | `8025` | `http://localhost:8025` | Caixa de entrada local de e-mails de verificação e recuperação. |

---

## 2. Catálogo de variáveis de ambiente (`.env.example`) e validação na subida

Regras obrigatórias transversais (`PROD-01`, `API-08`, `RNF-FLX-02`, `RNF-SEG-23`):

- **Nenhum segredo no Git:** arquivos `.env` e `.env.local` permanecem no `.gitignore`; apenas os `.env.example` com valores fictícios de desenvolvimento são versionados.
- **Nenhum segredo em `NEXT_PUBLIC_*`:** toda variável `NEXT_PUBLIC_*` é embutida no pacote JavaScript do navegador (`RNF-SEG-23`). É **proibido** criar `NEXT_PUBLIC_API_URL` (`API-08`, `ADR-0002`).
- **Fail-fast na inicialização:** `apps/web` e `apps/api` validam 100% das variáveis antes de aceitar requisições e encerram com código diferente de zero (`process.exit(1)`) citando exatamente o nome da variável faltante ou malformada (`RNF-FLX-02`), sem jamais registrar o valor do segredo no log (`RNF-SEG-22`).
- **Segredos de desenvolvimento vs produção:** os valores abaixo servem **somente** para ambiente local. Em qualquer ambiente compartilhado/produção, gere novos valores com `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` (256 bits).

### 2.1 `apps/web/.env.example`

```dotenv
# ==============================================================================
# apps/web/.env.example — Next.js 16 App Router (BFF)
# Copie para apps/web/.env (ou .env.local). NUNCA versione segredos reais.
# PROIBIDO criar NEXT_PUBLIC_API_URL (API-08, ADR-0002).
# ==============================================================================

NODE_ENV=development

# URL base da API NestJS (uso EXCLUSIVO no servidor via lib/api.ts).
# - API real local: http://localhost:3001/v1
# - Prism mock/proxy: http://localhost:4010 (o Prism ignora o prefixo /v1)
API_BASE_URL=http://localhost:3001/v1

# URL pública do próprio BFF (validação de Origin em CSRF RNF-SEG-12 e regra de cookie __Host-)
APP_BASE_URL=http://localhost:3000

# Segredo >= 256 bits (mín. 32 bytes / 64 hex) para assinar estado efêmero do BFF
# (ex.: contexto de Idempotency-Key e revisaoHash na tela de revisão do checkout)
COOKIE_SECRET=dev_cookie_secret_nao_usar_em_producao_0123456789abcdef0123456789abcdef

# Segredo compartilhado >= 256 bits entre BFF e API para autenticar X-Forwarded-For (RNF-SEG-14).
# Deve ser idêntico ao BFF_PROXY_SHARED_SECRET de apps/api/.env.
BFF_PROXY_SHARED_SECRET=dev_bff_proxy_secret_nao_usar_em_producao_abcdef0123456789abcdef01234567

# Habilite quando um proxy de entrada controlado fornece X-Ingress-Client-IP.
BFF_TRUST_INGRESS_CLIENT_IP=false

# Ativa o emissor SSE simulado em /api/notificacoes/stream quando usando Prism mock (ADR-0006).
# PROIBIDO ativar (true) quando NODE_ENV=production.
SSE_MOCK_ENABLED=false

# Variável pública não sensível (única categoria permitida com prefixo NEXT_PUBLIC_)
NEXT_PUBLIC_APP_NAME="Loja de Eletrônicos"
```

| Variável | Obrigatória? | Exemplo | Regra / RNF / ADR |
|---|---|---|---|
| `NODE_ENV` | Não (padrão `development`) | `development` | Controla endurecimento de cookies `__Host-`, CSP e bloqueio de `SSE_MOCK_ENABLED=true` em produção. |
| `API_BASE_URL` | **Sim** | `http://localhost:3001/v1` | Uso exclusivo no servidor (`server-only`, `lib/api.ts`). **Proibido** `NEXT_PUBLIC_API_URL` (`API-08`, `ADR-0002`). |
| `APP_BASE_URL` | **Sim** | `http://localhost:3000` | Origem canônica do BFF para checagem de `Origin` em mutações (`RNF-SEG-12`) e seleção de cookie local no Safari (`docs/frontend.md` §5.1). |
| `COOKIE_SECRET` | **Sim** | `64 caracteres hex (≥ 256 bits)` | Assina estado efêmero de servidor do BFF (ex.: vínculo `revisaoHash` + `Idempotency-Key`, `D-16`). Nunca exposta ao cliente (`RNF-SEG-23`). |
| `BFF_PROXY_SHARED_SECRET` | **Sim** | `64 caracteres hex (≥ 256 bits)` | Autentica `X-Forwarded-For` encaminhado pelo BFF à API (`RNF-SEG-14`). Deve coincidir com `apps/api`. |
| `BFF_TRUST_INGRESS_CLIENT_IP` | Não (padrão `false`) | `false` | Habilita o limite do BFF e o encaminhamento do IP quando o proxy de entrada sobrescreve `X-Ingress-Client-IP` e o acesso externo ao Next passa por ele. |
| `SSE_MOCK_ENABLED` | Não (padrão `false`) | `false` (`true` só com Prism) | Ativa o emissor SSE falso em desenvolvimento (`ADR-0006`, `RNF-COM-04`). Recusado na subida se `true` em `production`. |
| `NEXT_PUBLIC_APP_NAME` | Não (padrão `"Loja de Eletrônicos"`) | `"Loja de Eletrônicos"` | Variável pública não sensível usada em títulos/metadados (`RNF-SEG-23`). |

> **Nota de alinhamento com [`frontend.md`](frontend.md):** os nomes canônicos fechados na Fase 2 (`pre-implementacao.md` §2.3) são `API_BASE_URL`, `APP_BASE_URL` e `SSE_MOCK_ENABLED` (substituindo os apelidos abreviados `API_URL`, `APP_URL` e `SSE_MOCK` usados nos rascunhos da Fase 1; ver [seção 8](#8-alinhamentos-e-divergências-registradas-na-documentação-base)).

### 2.2 `apps/api/.env.example`

```dotenv
# ==============================================================================
# apps/api/.env.example — API REST NestJS + TypeORM + PostgreSQL 18
# Copie para apps/api/.env. NUNCA versione segredos reais.
# ==============================================================================

NODE_ENV=development
PORT=3001
LOG_LEVEL=info

# --- PostgreSQL 18 (dois papéis obrigatórios desde o dev — D-64, D-70, RNF-SEG-21) ---
# Usada EXCLUSIVAMENTE pelo CLI de migrações TypeORM (DDL) e pelo script de seed:
DATABASE_URL_MIGRATIONS=postgresql://ecommerce_owner:ecommerce_owner_dev@localhost:5432/ecommerce
# Usada EXCLUSIVAMENTE pela API NestJS em runtime (somente DML; sem UPDATE/DELETE em movimentacoes_estoque):
DATABASE_URL_API=postgresql://ecommerce_app:ecommerce_app_dev@localhost:5432/ecommerce

# --- Autenticação e Sessão (ADR-0010, D-48, D-49, RNF-SEG-09, RNF-SEG-10) ---
# Segredo HS256 >= 256 bits (mínimo 32 bytes / 64 hex)
JWT_SECRET=dev_jwt_secret_nao_usar_em_producao_0123456789abcdef0123456789abcdef01
JWT_ISSUER=loja-eletronicos-api
JWT_AUDIENCE=loja-eletronicos-bff
JWT_ACCESS_TTL_SECONDS=900
REFRESH_TOKEN_TTL_DAYS=7
REFRESH_CONCURRENCY_WINDOW_SECONDS=10

# --- Webhooks e Gateway Simulado (ADR-0003, ADR-0008, RNF-SEG-16) ---
GATEWAY_PROVIDER=simulador
WEBHOOK_HMAC_SECRET=dev_webhook_hmac_secret_nao_usar_em_producao_9876543210fedcba9876543210
WEBHOOK_TOLERANCE_SECONDS=300

# --- Confiança no BFF e URL pública (RNF-SEG-13, RNF-SEG-14) ---
# Deve ser idêntico ao BFF_PROXY_SHARED_SECRET de apps/web/.env
BFF_PROXY_SHARED_SECRET=dev_bff_proxy_secret_nao_usar_em_producao_abcdef0123456789abcdef01234567
# Base fixa para montar links de verificação de e-mail e recuperação de senha (nunca confiar em Host)
APP_BASE_URL=http://localhost:3000

# --- E-mail local via Mailpit (D-04) ---
SMTP_HOST=localhost
SMTP_PORT=1025
SMTP_FROM="Loja de Eletrônicos <nao-responda@loja-eletronicos.local>"

# Verificação de senha contra a lista de senhas vazadas (HTTPS obrigatório em produção)
SENHAS_VAZADAS_BASE_URL=https://api.pwnedpasswords.com

# --- Armazenamento local de imagens WebP (D-22, RNF-SEG-20, RNF-FLX-04) ---
# Diretório fora de qualquer pasta pública estática; nunca servido diretamente pelo Express/Fastify
STORAGE_DIR=./var/storage/imagens

# --- Consulta de CEP externa com fallback manual (D-24, RNF-CON-10) ---
VIACEP_BASE_URL=https://viacep.com.br/ws
VIACEP_TIMEOUT_MS=3000

# --- Seed do primeiro Administrador (D-19, D-51, RN-CON-03, RN-CON-05) ---
# Mínimo de 12 caracteres (política de contas internas). Exige troca no primeiro acesso.
SEED_ADMIN_EMAIL=admin@loja-eletronicos.local
SEED_ADMIN_TEMP_PASSWORD=AdminTempDev2026!
```

| Variável | Obrigatória? | Exemplo | Regra / RNF / ADR |
|---|---|---|---|
| `NODE_ENV` | **Sim** | `development` | `development`, `test` ou `production`. Em `production`, oculta detalhes internos em Problem Details (`RNF-SEG-24`) e bloqueia gatilhos de dev do simulador. |
| `PORT` | Não (padrão `3001`) | `3001` | Porta HTTP local da API (`openapi.yaml` `servers[0]`). |
| `LOG_LEVEL` | Não (padrão `info`) | `info` | Nível do logger JSON estruturado com `correlationId` (`D-39`, `RNF-SEG-22`). |
| `DATABASE_URL_MIGRATIONS` | **Sim** | `postgresql://ecommerce_owner:...@localhost:5432/ecommerce` | Conexão DDL exclusiva para migrações TypeORM e seed (`D-70`, `ADR-0011`, `RNF-SEG-21`). Nunca usada nos módulos HTTP da API. |
| `DATABASE_URL_API` | **Sim** | `postgresql://ecommerce_app:...@localhost:5432/ecommerce` | Conexão DML exclusiva da API em runtime (`D-70`, `RNF-SEG-21`). A API recusa iniciar se `DATABASE_URL_API` e `DATABASE_URL_MIGRATIONS` usarem o mesmo usuário em `production`. |
| `JWT_SECRET` | **Sim** | `≥ 32 bytes (64 hex)` | Chave de assinatura do JWT de acesso (≥ 256 bits, `RNF-SEG-09`, `ADR-0010`). |
| `JWT_ISSUER` / `JWT_AUDIENCE` | Não (padrões fixos) | `loja-eletronicos-api` / `loja-eletronicos-bff` | Validação obrigatória de `iss` e `aud` em todo JWT (`RNF-SEG-09`, RFC 8725). |
| `JWT_ACCESS_TTL_SECONDS` | Não (padrão `900`) | `900` | Vida fixa de 15 minutos do JWT (`ADR-0010`, `RNF-SEG-09`). |
| `REFRESH_TOKEN_TTL_DAYS` | Não (padrão `7`) | `7` | Vida de 7 dias do token de renovação opaco (`ADR-0010`, `RNF-SEG-10`). |
| `REFRESH_CONCURRENCY_WINDOW_SECONDS` | Não (padrão `10`) | `10` | Janela de tolerância de 10 s na renovação concorrente (`D-48`, `RNF-SEG-10`). |
| `GATEWAY_PROVIDER` | Não (padrão `simulador`) | `simulador` | Seleciona a implementação atrás da interface de gateway (`ADR-0003`, `RNF-FLX-03`). |
| `WEBHOOK_HMAC_SECRET` | **Sim** | `≥ 32 bytes (64 hex)` | Segredo compartilhado da assinatura HMAC-SHA256 de `<timestamp>.<rawBody>` (`ADR-0008`, `RNF-SEG-16`). |
| `WEBHOOK_TOLERANCE_SECONDS` | Não (padrão `300`) | `300` | Janela máxima de 5 minutos em `X-Webhook-Timestamp` (`ADR-0008`, `RNF-SEG-16`). |
| `BFF_PROXY_SHARED_SECRET` | **Sim** | `≥ 32 bytes (64 hex)` | Valor de `X-BFF-Proxy-Secret` que autentica `X-Forwarded-For` no limite global da API (`RNF-SEG-14`). |
| `APP_BASE_URL` | **Sim** | `http://localhost:3000` | Monta links de verificação de e-mail e recuperação de senha sem confiar no cabeçalho `Host` (`RNF-SEG-13`). |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_FROM` | **Sim** | `localhost` / `1025` / `nao-responda@...` | Envio de e-mail via Mailpit em dev (`D-04`). Dentro de contêiner Docker, usar `SMTP_HOST=mailpit`. |
| `SENHAS_VAZADAS_BASE_URL` | Não (padrão `https://api.pwnedpasswords.com`) | `https://api.pwnedpasswords.com` | Base da consulta de senhas vazadas; URL HTTP(S) sem credenciais, query ou fragmento, e HTTPS obrigatório em produção. O padrão usa a API oficial do [Have I Been Pwned](https://haveibeenpwned.com/API/V3). |
| `STORAGE_DIR` | **Sim** | `./var/storage/imagens` | Diretório local fora de pasta pública para gravação de WebP UUID (`D-22`, `RNF-SEG-20`, `RNF-FLX-04`). |
| `VIACEP_BASE_URL` / `VIACEP_TIMEOUT_MS` | **Sim** / Não (`3000`) | `https://viacep.com.br/ws` / `3000` | Consulta pública `GET /v1/cep/{cep}` com timeout máximo de 3000 ms e fallback manual; variável de configuração não pode elevar o limite (`D-24`, `RNF-CON-10`). |
| `SEED_ADMIN_EMAIL` | **Sim** (no seed) | `admin@loja-eletronicos.local` | E-mail do primeiro Administrador criado pelo seed (`D-19`, `RN-CON-05`). |
| `SEED_ADMIN_TEMP_PASSWORD` | **Sim** (no seed) | `≥ 12 caracteres` | Senha temporária do primeiro Administrador (`RN-CON-03`: 12–64 caracteres), com troca obrigatória no primeiro acesso (`D-51`). |

### 2.3 Validação na subida com Zod (`PROD-01`, `RNF-FLX-02`, `RNF-SEG-23`)

Ambos os aplicativos validam o ambiente na inicialização antes de abrir portas HTTP. Se qualquer variável estiver ausente ou inválida, o processo escreve um log estruturado listando o **nome** de cada variável com falha (jamais o valor) e encerra com `process.exit(1)`.

A política de senha consulta a [API oficial do Have I Been Pwned](https://haveibeenpwned.com/API/V3) pelo endpoint de faixa (`/range/`): a API envia apenas os primeiros 5 caracteres do SHA-1 da senha normalizada, recebe os sufixos e compara o restante localmente, usando k-anonimato. A consulta é obrigatória para criar ou redefinir senha; se a URL estiver indisponível, exceder o timeout ou devolver resposta inválida, a operação falha fechada e não grava a nova senha até o serviço voltar. Em produção, `SENHAS_VAZADAS_BASE_URL` deve usar HTTPS.

#### Exemplo para `apps/web/lib/env.ts` (invocado por `apps/web/instrumentation.ts`)

```ts
// apps/web/lib/env.ts
import 'server-only';
import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

const webEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_BASE_URL: z.url({ error: 'API_BASE_URL deve ser uma URL válida (ex.: http://localhost:3001/v1)' }),
    APP_BASE_URL: z.url({ error: 'APP_BASE_URL deve ser uma URL válida (ex.: http://localhost:3000)' }),
    COOKIE_SECRET: z
      .string()
      .min(32, { error: 'COOKIE_SECRET deve ter pelo menos 32 caracteres (≥ 256 bits)' }),
    BFF_PROXY_SHARED_SECRET: z
      .string()
      .min(32, { error: 'BFF_PROXY_SHARED_SECRET deve ter pelo menos 32 caracteres (≥ 256 bits)' }),
    SSE_MOCK_ENABLED: booleanString,
    NEXT_PUBLIC_APP_NAME: z.string().min(1).default('Loja de Eletrônicos'),
  })
  .superRefine((data, ctx) => {
    if (process.env.NEXT_PUBLIC_API_URL !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['NEXT_PUBLIC_API_URL'],
        message: 'NEXT_PUBLIC_API_URL é proibida (API-08, ADR-0002). Use API_BASE_URL.',
      });
    }
    if (data.NODE_ENV === 'production' && data.SSE_MOCK_ENABLED) {
      ctx.addIssue({
        code: 'custom',
        path: ['SSE_MOCK_ENABLED'],
        message: 'SSE_MOCK_ENABLED não pode ser true em produção.',
      });
    }
  });

export type WebEnv = z.infer<typeof webEnvSchema>;

export function validarEnvWeb(raw: NodeJS.ProcessEnv = process.env): WebEnv {
  const resultado = webEnvSchema.safeParse(raw);
  if (!resultado.success) {
    const variaveis = resultado.error.issues.map((i) => ({
      variavel: i.path.join('.') || 'ENV',
      motivo: i.message,
    }));
    console.error(
      JSON.stringify({
        nivel: 'fatal',
        evento: 'ENV_INVALIDO',
        app: 'web',
        variaveis,
      }),
    );
    process.exit(1);
  }
  return resultado.data;
}

export const env = validarEnvWeb();
```

#### Exemplo para `apps/api/src/config/env.schema.ts` (invocado no `ConfigModule.forRoot`)

```ts
// apps/api/src/config/env.schema.ts
import { z } from 'zod';

const postgresUrl = z
  .string()
  .refine((v) => v.startsWith('postgresql://') || v.startsWith('postgres://'), {
    error: 'Deve ser uma URL PostgreSQL válida (postgresql://...)',
  });

export const apiEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug']).default('info'),

    DATABASE_URL_MIGRATIONS: postgresUrl,
    DATABASE_URL_API: postgresUrl,

    JWT_SECRET: z.string().min(32, { error: 'JWT_SECRET exige no mínimo 32 bytes (256 bits)' }),
    JWT_ISSUER: z.string().min(1).default('loja-eletronicos-api'),
    JWT_AUDIENCE: z.string().min(1).default('loja-eletronicos-bff'),
    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
    REFRESH_CONCURRENCY_WINDOW_SECONDS: z.coerce.number().int().positive().default(10),

    GATEWAY_PROVIDER: z.enum(['simulador']).default('simulador'),
    WEBHOOK_HMAC_SECRET: z
      .string()
      .min(32, { error: 'WEBHOOK_HMAC_SECRET exige no mínimo 32 bytes (256 bits)' }),
    WEBHOOK_TOLERANCE_SECONDS: z.coerce.number().int().min(1).max(600).default(300),

    BFF_PROXY_SHARED_SECRET: z
      .string()
      .min(32, { error: 'BFF_PROXY_SHARED_SECRET exige no mínimo 32 bytes (256 bits)' }),
    APP_BASE_URL: z.url({ error: 'APP_BASE_URL deve ser uma URL válida' }),

    SMTP_HOST: z.string().min(1),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535),
    SMTP_FROM: z.string().min(1),

    STORAGE_DIR: z.string().min(1),

    VIACEP_BASE_URL: z.url(),
    VIACEP_TIMEOUT_MS: z.coerce.number().int().min(500).max(10000).default(3000),

    SEED_ADMIN_EMAIL: z.email().optional(),
    SEED_ADMIN_TEMP_PASSWORD: z.string().min(12).max(64).optional(),
  })
  .superRefine((data, ctx) => {
    const userMigrations = new URL(data.DATABASE_URL_MIGRATIONS).username;
    const userApi = new URL(data.DATABASE_URL_API).username;
    if (userMigrations === userApi) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_URL_API'],
        message: 'DATABASE_URL_API e DATABASE_URL_MIGRATIONS devem usar papéis distintos (D-70).',
      });
    }
  });

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export function validarEnvApi(raw: Record<string, unknown>): ApiEnv {
  const resultado = apiEnvSchema.safeParse(raw);
  if (!resultado.success) {
    const variaveis = resultado.error.issues.map((i) => ({
      variavel: i.path.join('.') || 'ENV',
      motivo: i.message,
    }));
    console.error(
      JSON.stringify({
        nivel: 'fatal',
        evento: 'ENV_INVALIDO',
        app: 'api',
        variaveis,
      }),
    );
    process.exit(1);
  }
  return resultado.data;
}
```

> **Validação específica do script de seed:** o comando `db:seed` estende `apiEnvSchema` tornando `SEED_ADMIN_EMAIL` e `SEED_ADMIN_TEMP_PASSWORD` (12 a 64 caracteres, `RN-CON-03`) estritamente obrigatórias antes de iniciar a carga.

---

## 3. PostgreSQL 18 com dois papéis (`01-papeis.sql`) e `docker-compose.yml`

Desde o ambiente de desenvolvimento, o banco separa o papel dono do esquema (`ecommerce_owner`, que executa migrações DDL e seed) do papel da API (`ecommerce_app`, sem `SUPERUSER`, sem `CREATEDB`, sem DDL e apenas com DML restrito) (`D-64`, `D-70`, `ADR-0011`, `RNF-SEG-21`, `RNF-CON-03`).

### 3.1 Extensões e recursos do PostgreSQL 18

- **`uuidv7()` nativo:** o PostgreSQL 18 inclui `uuidv7()` no núcleo (`D-64`, [`modelo-de-dados.md`](modelo-de-dados.md#chave-primária-id-uuid-versão-7)), dispensando extensão externa para chaves primárias ordenáveis por tempo.
- **Extensões instaladas no init (exigem superusuário):** conforme [`modelo-de-dados.md`](modelo-de-dados.md#extensões-e-funções-de-apoio), o esquema utiliza 4 extensões:
  - `citext` — unicidade sem diferenciar maiúsculas em `usuarios.email`, `tentativas_login.email` e `cupons.codigo`;
  - `unaccent` — busca em português sem diferenciar acentos (`D-20`);
  - `pg_trgm` — tolerância a pequenos erros de digitação na busca de Produtos (`D-20`, `RNF-ADQ-07`);
  - `btree_gist` — restrições `EXCLUDE USING gist` em `promocoes` (`RN-PRC-02`) e `faixas_frete` (`RN-FRT-02`).

### 3.2 Script completo `infra/postgres/init/01-papeis.sql`

> **Como o contêiner oficial `postgres:18` executa este arquivo:** ao inicializar um volume vazio, o entrypoint cria o banco definido em `POSTGRES_DB` (`ecommerce`) usando o superusuário `POSTGRES_USER` (`postgres`) e executa todos os arquivos `*.sql` de `/docker-entrypoint-initdb.d/` conectados ao banco `ecommerce`.

```sql
-- ============================================================================
-- infra/postgres/init/01-papeis.sql
-- Executado automaticamente pelo PostgreSQL 18 em /docker-entrypoint-initdb.d/
-- quando o volume de dados ainda está vazio (D-64, D-70, RNF-SEG-21).
-- ============================================================================

\set ON_ERROR_STOP on

-- 1. Criação dos dois papéis sem privilégios administrativos
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ecommerce_owner') THEN
    CREATE ROLE ecommerce_owner
      LOGIN
      PASSWORD 'ecommerce_owner_dev'
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOREPLICATION;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ecommerce_app') THEN
    CREATE ROLE ecommerce_app
      LOGIN
      PASSWORD 'ecommerce_app_dev'
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOREPLICATION;
  END IF;
END
$$;

-- 2. Transferência de propriedade do banco e do esquema public para ecommerce_owner
ALTER DATABASE ecommerce OWNER TO ecommerce_owner;
ALTER SCHEMA public OWNER TO ecommerce_owner;

-- Garantir fuso UTC por padrão em ambos os papéis (D-37, RNF-ADQ-06)
ALTER ROLE ecommerce_owner SET timezone = 'UTC';
ALTER ROLE ecommerce_app   SET timezone = 'UTC';

-- 3. Princípio do menor privilégio no banco e no esquema public
REVOKE ALL ON DATABASE ecommerce FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

GRANT CONNECT, TEMPORARY ON DATABASE ecommerce TO ecommerce_owner;
GRANT CONNECT ON DATABASE ecommerce TO ecommerce_app;

-- ecommerce_owner pode executar DDL no esquema public; ecommerce_app apenas USAGE
GRANT USAGE, CREATE ON SCHEMA public TO ecommerce_owner;
GRANT USAGE ON SCHEMA public TO ecommerce_app;

-- 4. Extensões exigidas pelo modelo de dados (modelo-de-dados.md §1)
-- Instaladas aqui enquanto conectado como superusuário de inicialização.
CREATE EXTENSION IF NOT EXISTS citext     SCHEMA public;
CREATE EXTENSION IF NOT EXISTS unaccent   SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pg_trgm    SCHEMA public;
CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA public;

-- 5. Privilégios padrão para todos os objetos criados futuramente por ecommerce_owner
-- (migrações TypeORM com synchronize: false — ADR-0011)
ALTER DEFAULT PRIVILEGES FOR ROLE ecommerce_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ecommerce_app;

ALTER DEFAULT PRIVILEGES FOR ROLE ecommerce_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO ecommerce_app;

ALTER DEFAULT PRIVILEGES FOR ROLE ecommerce_owner IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO ecommerce_app;
```

### 3.3 Restrições de privilégio por tabela na migração inicial (`RNF-CON-03`, `modelo-de-dados.md`)

As migrações manuais do Marco 1 incluem `1764374400000-ContaESessoes.ts`, `1764374401000-CatalogoEFrete.ts` e `1764374402000-Cupons.ts`; a terceira cria a tabela `cupons` descrita em [`modelo-de-dados.md`](modelo-de-dados.md#33-preço-e-cupom). A API converte e serve arquivos WebP identificados por UUID usando `sharp`; a rota pública é de leitura e o upload HTTP continua no Marco 4.

Como as tabelas ainda não existem no instante em que `01-papeis.sql` roda, os `REVOKE` específicos por tabela entram **na mesma migração TypeORM** (executada como `ecommerce_owner`) logo após os `CREATE TABLE`. Isso cumpre simultaneamente `RNF-CON-03` (`movimentacoes_estoque`) e todas as regras de imutabilidade e não exclusão física de [`modelo-de-dados.md`](modelo-de-dados.md#exclusão-lógica-e-exclusão-física):

```sql
-- Trecho obrigatório ao final da migração inicial (executado como ecommerce_owner)

-- 1. Tabelas exclusivamente de inserção (append-only): sem UPDATE nem DELETE para a API
--    (além do gatilho BEFORE UPDATE OR DELETE impedir_alteracao() que protege até contra ecommerce_owner)
REVOKE UPDATE, DELETE ON TABLE
  movimentacoes_estoque,
  historico_pedido,
  itens_pedido,
  auditoria
FROM ecommerce_app;

-- 2. Tabelas com exclusão lógica ou guarda legal de 5 anos: sem DELETE para a API
REVOKE DELETE ON TABLE
  produtos,
  usuarios,
  cupons,
  avaliacoes,
  pedidos,
  pagamentos,
  estornos
FROM ecommerce_app;
```

### 3.4 Consulta de inspeção de papéis, extensões e `GRANT`s (`D-70`, `RNF-SEG-21`, `RNF-CON-03`)

Após subir o Compose e rodar as migrações iniciais, execute as consultas abaixo para comprovar o isolamento de papéis:

```sql
-- 1. Conferir atributos dos papéis (ambos sem superuser, createdb, createrole)
SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolcanlogin
  FROM pg_roles
 WHERE rolname IN ('ecommerce_owner', 'ecommerce_app')
 ORDER BY rolname;

-- 2. Conferir que o PostgreSQL é 18+ com uuidv7() nativo e as 4 extensões instaladas
SELECT version();
SELECT uuidv7();
SELECT extname, extversion
  FROM pg_extension
 WHERE extname IN ('citext', 'unaccent', 'pg_trgm', 'btree_gist')
 ORDER BY extname;

-- 3. Conferir que ecommerce_app NÃO tem CREATE no esquema public (esperado: f)
SELECT has_schema_privilege('ecommerce_app', 'public', 'USAGE')  AS pode_usage,
       has_schema_privilege('ecommerce_app', 'public', 'CREATE') AS pode_create;

-- 4. Conferir privilégios por tabela de ecommerce_app
--    Esperado:
--    - movimentacoes_estoque, historico_pedido, itens_pedido, auditoria -> apenas {INSERT, SELECT}
--    - produtos, usuarios, cupons, avaliacoes, pedidos, pagamentos, estornos -> {INSERT, SELECT, UPDATE}
SELECT table_name,
       array_agg(privilege_type ORDER BY privilege_type) AS privilegios
  FROM information_schema.role_table_grants
 WHERE grantee = 'ecommerce_app'
   AND table_schema = 'public'
 GROUP BY table_name
 ORDER BY table_name;
```

**Verificação negativa obrigatória conectado como `ecommerce_app`:**

```bash
docker compose exec postgres psql -U ecommerce_app -d ecommerce -c "CREATE TABLE teste_ddl (id int);"
# Esperado: ERROR:  permission denied for schema public

docker compose exec postgres psql -U ecommerce_app -d ecommerce -c "UPDATE movimentacoes_estoque SET quantidade = 1;"
# Esperado: ERROR:  permission denied for table movimentacoes_estoque

docker compose exec postgres psql -U ecommerce_app -d ecommerce -c "DELETE FROM movimentacoes_estoque;"
# Esperado: ERROR:  permission denied for table movimentacoes_estoque
```

### 3.5 Trecho canônico de `docker-compose.yml`

```yaml
services:
  postgres:
    image: postgres:18-alpine
    container_name: loja-postgres
    restart: unless-stopped
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres_super_dev
      POSTGRES_DB: ecommerce
      TZ: UTC
      PGTZ: UTC
    ports:
      - "${POSTGRES_PORTA_HOST:-5432}:5432"  # troque a porta do host em .env na raiz (guia 7.1)
    volumes:
      - pgdata_ecommerce:/var/lib/postgresql  # PostgreSQL 18+: PGDATA = /var/lib/postgresql/18/docker
      - ./infra/postgres/init:/docker-entrypoint-initdb.d:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ecommerce_app -d ecommerce"]
      interval: 5s
      timeout: 3s
      retries: 10

  mailpit:
    image: axllent/mailpit:latest
    container_name: loja-mailpit
    restart: unless-stopped
    ports:
      - "1025:1025" # SMTP
      - "8025:8025" # Web UI (http://localhost:8025)
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:8025/livez"]
      interval: 10s
      timeout: 3s
      retries: 5

volumes:
  pgdata_ecommerce:
```

> **Nota para contêineres da API/Web no Compose (`D-29`, `RNF-FLX-01`):** no Marco 0, caso o `docker-compose.yml` também ofereça serviços opcionais `api` e `web` (ou perfil `--profile full`), eles usam `postgres:5432` e `mailpit:1025` como hostnames internos da rede Docker e montam volume persistente para `STORAGE_DIR`.

---

## 4. Massa de dados do Seed padrão e Seed de carga (10.000 Produtos)

Execute `pnpm --filter api db:seed` depois das migrações, usando `DATABASE_URL_MIGRATIONS` (`ecommerce_owner`). A carga é idempotente. Em desenvolvimento e teste, ela carrega contas, Catálogo, Estoque, Frete e Cupons. Toda quantidade inicial de Estoque entra em `produtos.estoque` acompanhada de uma linha `ENTRADA` em `movimentacoes_estoque` na mesma transação (`RN-EST-01`, `RNF-CON-03`).

O seed valida senhas das contas que vai criar usando `SENHAS_VAZADAS_BASE_URL`. Em produção, ele provisiona somente o Administrador configurado em `SEED_ADMIN_EMAIL` e `SEED_ADMIN_TEMP_PASSWORD`.

### 4.1 Usuários iniciais e Endereços de Entrega (`D-19`, `D-51`, `RNF-SEG-01`)

| Papel | Nome | E-mail | Credencial / Senha inicial | CPF (válido `RN-CON-02`) | Observações obrigatórias |
|---|---|---|---|---|---|
| **Administrador** | Administrador Inicial | `${SEED_ADMIN_EMAIL}` (`admin@loja-eletronicos.local`) | `${SEED_ADMIN_TEMP_PASSWORD}` (≥ 12 chars, Argon2id `m=19456,t=2,p=1`) | `NULL` | `troca_senha_obrigatoria = true`, `criado_por_id = NULL` (`D-19`, `D-51`, `RN-CON-05`). Bloqueado até trocar senha no 1º acesso. |
| **Operador Logístico** | Carlos Operador | `operador@loja-eletronicos.local` | `OperadorDev2026!` (16 chars) | `NULL` | `troca_senha_obrigatoria = false` (pronto para testes de fila em `UC-LOG-01`..`04`); `criado_por_id = <admin>`. |
| **Cliente A** (verificado) | Ana Oliveira | `cliente.a@loja-eletronicos.local` | `ClienteADev2026!` | `52998224725` | `email_verificado_em = now()`, telefone `11987654321`, `consentimento_marketing = false`. Possui **2 Endereços de Entrega**. |
| **Cliente B** (verificado) | Bruno Santos | `cliente.b@loja-eletronicos.local` | `ClienteBDev2026!` | `39053344705` | `email_verificado_em = now()`, telefone `41991234567`, `consentimento_marketing = false`. Possui **1 Endereço de Entrega**. Base para testes de posse Cliente A × B (`RNF-SEG-01`, `TC-SEG-01`) e disputa de última unidade (`TC-PED-11`). |

> **Observação de segurança (`RN-CON-03`, `RNF-SEG-07`):** todas as senhas do seed passam pela normalização Unicode NFC, não constam em listas de senhas vazadas e são gravadas apenas como hash Argon2id (`$argon2id$v=19$m=19456,t=2,p=1$...`).

**Endereços de Entrega do seed (`enderecos_entrega`):**

| Cliente | Apelido | Destinatário | CEP | Região de Frete | Logradouro, Número, Bairro, Cidade/UF | Padrão? |
|---|---|---|---|---|---|---|
| Cliente A | Casa | Ana Oliveira | `01310100` | `0` | Av. Paulista, 1000 — Bela Vista — São Paulo/SP | **Sim** |
| Cliente A | Trabalho | Ana Oliveira | `20040020` | `2` | Rua da Assembleia, 50 — Centro — Rio de Janeiro/RJ | Não |
| Cliente B | Residência | Bruno Santos | `80010000` | `8` | Rua XV de Novembro, 200 — Centro — Curitiba/PR | **Sim** |

### 4.2 Parâmetros configuráveis da loja (`configuracoes_loja`, `D-07`, `D-10`, `D-11`)

| Coluna | Valor inicial | Regra / Decisão |
|---|---|---|
| `max_unidades_por_produto` | `5` | Máximo de 5 unidades de um mesmo Produto por Pedido (`D-10`, `RN-PED-03`). |
| `max_pedidos_aguardando` | `3` | Máximo de 3 Pedidos em `Aguardando Pagamento` por Cliente (`D-10`, `RN-PED-04`, `RNF-SEG-06`). |
| `frete_gratis_acima_de_centavos` | `29900` (`R$ 299,00`) | Frete grátis somente quando o subtotal após Promoções e Cupom **ultrapassa** R$ 299,00 (`> 29900`, `D-11`, `RN-FRT-04`); no limite exato ainda há cobrança. A gratuidade preserva o prazo da Região de Frete (`RN-FRT-02`). |
| `parcela_minima_centavos` | `5000` (`R$ 50,00`) | Parcelamento em até 12x sem juros com parcela mínima de R$ 50,00 (`D-07`, `RN-PAG-02`). |

### 4.3 As 10 Regiões de Frete (`regioes_frete` e `faixas_frete`, `D-11`, `RN-FRT-01`..`07`)

Todas as Regiões começam em `0 g` (incluído) e terminam numa faixa sem limite superior (`peso_max_gramas = NULL`), com intervalos contínuos `[peso_min_gramas, peso_max_gramas)` sem buracos nem sobreposição (`RN-FRT-02`, `RN-FRT-07`). Valores em **centavos**:

| Dígito CEP | Abrangência indicativa | Prazo (dias úteis) | Faixa 1 (`0` a `< 500 g`) | Faixa 2 (`500` a `< 2.000 g`) | Faixa 3 (`2.000` a `< 5.000 g`) | Faixa 4 (`≥ 5.000 g`, `NULL`) |
|---|---|---|---|---|---|---|
| `0` | Grande São Paulo | `2` | `1490` (R$ 14,90) | `1990` (R$ 19,90) | `2990` (R$ 29,90) | `4490` (R$ 44,90) |
| `1` | Interior de São Paulo | `3` | `1690` (R$ 16,90) | `2290` (R$ 22,90) | `3290` (R$ 32,90) | `4990` (R$ 49,90) |
| `2` | RJ e ES | `4` | `1890` (R$ 18,90) | `2490` (R$ 24,90) | `3590` (R$ 35,90) | `5490` (R$ 54,90) |
| `3` | Minas Gerais | `4` | `1890` (R$ 18,90) | `2490` (R$ 24,90) | `3690` (R$ 36,90) | `5590` (R$ 55,90) |
| `4` | BA e SE | `6` | `2490` (R$ 24,90) | `3290` (R$ 32,90) | `4690` (R$ 46,90) | `6990` (R$ 69,90) |
| `5` | PE, AL, PB e RN | `7` | `2690` (R$ 26,90) | `3490` (R$ 34,90) | `4990` (R$ 49,90) | `7490` (R$ 74,90) |
| `6` | CE, PI, MA, PA, AP, AM, RR e AC | `9` | `2990` (R$ 29,90) | `3990` (R$ 39,90) | `5690` (R$ 56,90) | `8490` (R$ 84,90) |
| `7` | DF, GO, TO, MT, MS e RO | `5` | `2190` (R$ 21,90) | `2890` (R$ 28,90) | `4190` (R$ 41,90) | `6290` (R$ 62,90) |
| `8` | PR e SC | `4` | `1890` (R$ 18,90) | `2490` (R$ 24,90) | `3590` (R$ 35,90) | `5490` (R$ 54,90) |
| `9` | Rio Grande do Sul | `5` | `2090` (R$ 20,90) | `2790` (R$ 27,90) | `3990` (R$ 39,90) | `5990` (R$ 59,90) |

### 4.4 Categorias, Subcategorias e Produtos de exemplo

**Categorias e Subcategorias (2 níveis, `RN-CAT-01`):**

| Categoria (nível 1) | Slug | Ordem | Subcategorias (nível 2) |
|---|---|---|---|
| **Informática** | `informatica` | `1` | `Notebooks` (`notebooks`), `Monitores` (`monitores`), `Periféricos` (`perifericos`) |
| **Celulares** | `celulares` | `2` | `Smartphones` (`smartphones`), `Carregadores` (`carregadores`) |
| **Áudio** | `audio` | `3` | `Fones de Ouvido` (`fones-de-ouvido`), `Caixas de Som` (`caixas-de-som`) |
| **Armazenamento** | `armazenamento` | `4` | `SSDs` (`ssds`), `HDs Externos` (`hds-externos`) |

**Produtos do seed padrão (`produtos` + `especificacoes_produto` + `imagens_produto` + `movimentacoes_estoque`):**

Todo Produto ativo recebe uma imagem WebP de exemplo gerada pelo seed em `STORAGE_DIR` (`RN-CAT-05`, `D-22`), Especificações técnicas (ex.: Memória RAM, Armazenamento, Tela, Conectividade) e uma `Movimentação de Estoque` de `ENTRADA` igual ao seu Estoque inicial (exceto Produtos com Estoque `0`).

| # | Nome do Produto | Categoria > Subcategoria | Marca | Preço (centavos) | Preço (BRL) | Peso (g) | Estoque | Estoque Mín. | Ativo? | Cenário principal coberto |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Notebook Eletrônico Pro 14" 16GB | Informática > Notebooks | TechLab | `449900` | R$ 4.499,00 | `1550` | `12` | `5` | Sim | Busca sem acento (`eletronico`/`ELETRÔNICO`), erro de digitação (`notbook`, `RNF-ADQ-07`), parcelamento 12x, Comparador (item 1/4). |
| 2 | Notebook Ultra Slim 15" 16GB | Informática > Notebooks | VoltCore | `389900` | R$ 3.899,00 | `1680` | `8` | `5` | Sim | Comparador na mesma Categoria (item 2/4), **Promoção vigente** (`349900` = R$ 3.499,00). |
| 3 | Monitor IPS 27" QHD 144Hz | Informática > Monitores | OpticPro | `189900` | R$ 1.899,00 | `4800` | `6` | `5` | Sim | Comparador (item 3/4) e **gatilho de Estoque Mínimo** (ao vender 1 unidade, cai de `6` para `5` e gera Notificação `RN-EST-06`). |
| 4 | Teclado Mecânico ABNT2 Switch Tátil | Informática > Periféricos | KeyForge | `35000` | R$ 350,00 | `920` | `15` | `5` | Sim | Comparador (item 4/4) e teste de Cupom com/sem perda de Frete grátis (`RNF-ADQ-03`). |
| 5 | Mouse Óptico Sem Fio Precision | Informática > Periféricos | KeyForge | `29900` | R$ 299,00 | `180` | `20` | `5` | Sim | **Limite exato de Frete grátis** (`R$ 299,00` ainda cobra Frete, `RNF-ADQ-03`). |
| 6 | Mouse Gamer Sensor 26K DPI | Informática > Periféricos | VoltCore | `29901` | R$ 299,01 | `190` | `18` | `5` | Sim | **1 centavo acima do limite** (`R$ 299,01` ativa Frete grátis, `RNF-ADQ-03`). |
| 7 | SSD NVMe 2TB PCIe 4.0 Edição Limitada | Armazenamento > SSDs | DataPulse | `89900` | R$ 899,00 | `120` | **`1`** | `5` | Sim | **Disputa pela última unidade** (`RNF-CON-01`, `TC-PED-05`, `TC-PED-11`). |
| 8 | Hub USB-C 7 em 1 Alumínio | Informática > Periféricos | TechLab | `20000` | R$ 200,00 | `320` | **`5`** | **`5`** | Sim | **No Estoque Mínimo** (já aparece no indicador do painel do Administrador, `D-28`, `UC-ADM-11`) e base para cenários de `RNF-ADQ-03`. |
| 9 | Fone Bluetooth ANC Studio | Áudio > Fones de Ouvido | SoundGrid | `120000` | R$ 1.200,00 | `420` | `10` | `5` | Sim | **Promoção vigente** (`100000` = R$ 1.000,00), garantia contratual 12 meses (`TC-CAT-03`) e teste de Categoria diferente no Comparador (`TC-CAT-06`). |
| 10 | Caixa de Som Portátil 40W | Áudio > Caixas de Som | SoundGrid | `18990` | R$ 189,90 | `850` | `9` | `5` | Sim | **Promoção vigente** (`15000` = R$ 150,00) para cenários de Cupom não acumulável (`TC-CAR-04`). |
| 11 | Smartphone Apex 5G 256GB | Celulares > Smartphones | NexaMob | `249900` | R$ 2.499,00 | `410` | `14` | `5` | Sim | **Promoção futura agendada** (`219900` daqui a 7 dias por 7 dias, testa exclusão de Promoção futura `UC-ADM-04`). |
| 12 | Carregador GaN 65W USB-C | Celulares > Carregadores | NexaMob | `99907` | R$ 999,07 | `210` | `7` | `5` | Sim | Kit/estação de carga com **valor sentinela `99907` centavos** (Frete grátis → total do Pedido = `99907`) para disparar `ESTORNO_FALHOU` na 1ª tentativa (`D-57`, `TC-PAG-07`). |
| 13 | HD Externo 4TB USB 3.2 | Armazenamento > HDs Externos | DataPulse | `54900` | R$ 549,00 | `380` | **`0`** | `5` | Sim | **Produto ativo esgotado** (`TC-CAT-04`, `TC-CAR-06`: exibe "Esgotado", permite Lista de Desejos). |
| 14 | Notebook Legado 2022 8GB | Informática > Notebooks | TechLab | `219900` | R$ 2.199,00 | `1800` | `0` | `5` | **Não** | **Produto Desativado** (`RN-CAT-07`, `RN-CAT-08`, `TC-CAT-01`, `TC-CAT-04`). |

### 4.5 Promoções e Cupons cobrindo todos os cenários de cálculo (`RNF-ADQ-03`)

Na cotação pública, o Cupom é validado e aplicado sobre o subtotal com preços vigentes, mas a cotação não consome uso nem reserva limite. A verificação de um uso por Cliente e a atualização do contador ocorrem junto à criação do Pedido no Marco 2. O Frete grátis só entra quando o subtotal depois dos descontos ultrapassa `frete_gratis_acima_de_centavos`; o prazo continua sendo o da Região de Frete.

**Promoções do seed (`promocoes`):**

| Produto | Preço normal (centavos) | Preço promocional (centavos) | Período | Estado |
|---|---|---|---|---|
| Notebook Ultra Slim 15" 16GB | `389900` | `349900` (R$ 3.499,00) | `now() - 2 days` até `now() + 15 days` | Vigente |
| Fone Bluetooth ANC Studio | `120000` | `100000` (R$ 1.000,00) | `now() - 1 day` até `now() + 10 days` | Vigente (`TC-CAT-03`) |
| Caixa de Som Portátil 40W | `18990` | `15000` (R$ 150,00) | `now() - 1 day` até `now() + 10 days` | Vigente (`TC-CAR-04`) |
| Smartphone Apex 5G 256GB | `249900` | `219900` (R$ 2.199,00) | `now() + 7 days` até `now() + 14 days` | Futura (`UC-ADM-04`) |

**Cupons do seed (`cupons`):**

| Código | Tipo | Valor / % | Teto (centavos) | Valor mínimo (centavos) | Limite usos | 1 uso / Cliente? | Acumula c/ Promoção? | Validade / Ativo | Cenário coberto |
|---|---|---|---|---|---|---|---|---|---|
| `FIXO50` | `VALOR_FIXO` | `5000` (R$ 50,00) | — | — | `NULL` | Não | Sim | Vigente / Sim | Desconto fixo comum e derrubada abaixo de R$ 299,00 (`RNF-ADQ-03`). |
| `FIXO500` | `VALOR_FIXO` | `50000` (R$ 500,00) | — | — | `NULL` | Não | Sim | Vigente / Sim | Desconto fixo maior que o subtotal: limitado aos itens, **nunca** abate Frete (`RN-PRC-09`, `TC-CAR-04`). |
| `PERC10` | `PERCENTUAL` | `10%` | — | — | `NULL` | Não | Sim | Vigente / Sim | Percentual sem teto e arredondamento *half-even* (`RN-PRC-12`, `RNF-ADQ-02`). |
| `PERC20TETO30` | `PERCENTUAL` | `20%` | `3000` (R$ 30,00) | — | `NULL` | Não | **Não** | Vigente / Sim | Percentual com teto + **não acumula** com Promoção + recusa se nenhum item for elegível (`RN-PRC-08`, `TC-CAR-04`). |
| `MIN500` | `VALOR_FIXO` | `4000` (R$ 40,00) | — | `50000` (R$ 500,00) | `NULL` | Não | Sim | Vigente / Sim | Valor mínimo comparado **antes** do desconto do Cupom (`RN-PRC-11`, `TC-CAR-04`). |
| `UNICO15` | `PERCENTUAL` | `15%` | `10000` (R$ 100,00) | — | `100` | **Sim** | Sim | Vigente / Sim | Um uso por Cliente (`uq_usos_cupom_um_por_cliente`) + devolução no cancelamento (`TC-PED-06`). |
| `LIMITADO1` | `VALOR_FIXO` | `2000` (R$ 20,00) | — | — | **`1`** | Não | Sim | Vigente / Sim | Concorrência de último uso disponível (`TC-PED-06`, `RNF-SEG-05`). |
| `VENCIDO` | `VALOR_FIXO` | `1000` (R$ 10,00) | — | — | `NULL` | Não | Sim | Passado / Sim | Recusa `422 CUPOM_INVALIDO` por expiração (`TC-CAR-04`). |
| `INATIVO` | `VALOR_FIXO` | `1000` (R$ 10,00) | — | — | `NULL` | Não | Sim | Vigente / **Não** | Recusa `422 CUPOM_INVALIDO` por Cupom desativado (`UC-ADM-05`). |

**Matriz de referência dos 12 cenários de cálculo (`RNF-ADQ-03`, `RN-PRC-10`..`12`, `RN-FRT-04`):**

| # | Entrada (itens vigentes em centavos + Cupom + Frete base) | Subtotal | Elegível | Desconto | Subtotal c/ desc. | Frete final | Total final |
|---|---|---|---|---|---|---|---|
| 1 | `18990` (sem Promoção), sem Cupom, Frete `1990` | `18990` | `18990` | `0` | `18990` | `1990` | **`20980`** |
| 2 | `29900` (limite exato R$ 299,00), sem Cupom, Frete `1990` | `29900` | `29900` | `0` | `29900` | `1990` | **`31890`** |
| 3 | `29901` (R$ 299,01 — passa do limite), sem Cupom, Frete `1990` | `29901` | `29901` | `0` | `29901` | **`0`** | **`29901`** |
| 4 | `100000` (Promoção vigente), sem Cupom, Frete `2490` | `100000` | `100000` | `0` | `100000` | **`0`** | **`100000`** |
| 5 | `32000` + `FIXO50` (`5000`), Frete `1990` (derruba abaixo de `29900`) | `32000` | `32000` | `5000` | `27000` | `1990` | **`28990`** |
| 6 | `35000` + `FIXO50` (`5000`), Frete `1990` (mantém `> 29900`) | `35000` | `35000` | `5000` | `30000` | **`0`** | **`30000`** |
| 7 | `20000` + `FIXO500` (`50000`), Frete `2500` (limitado ao subtotal) | `20000` | `20000` | `20000` | `0` | `2500` | **`2500`** |
| 8 | `25` (R$ 0,25) + `PERC10` (10%), Frete `1490` (*half-even* → par `2`) | `25` | `25` | **`2`** | `23` | `1490` | **`1513`** |
| 9 | `35` (R$ 0,35) + `PERC10` (10%), Frete `1490` (*half-even* → par `4`) | `35` | `35` | **`4`** | `31` | `1490` | **`1521`** |
| 10 | `20000` (normal) + `15000` (Promoção) + `PERC20TETO30`, Frete `2490` | `35000` | `20000` | **`3000`** | `32000` | **`0`** | **`32000`** |
| 11 | `15000` (só Promoção) + `PERC20TETO30`, Frete `1990` | `15000` | `0` | — | — | — | **Recusado (`422 CUPOM_INVALIDO`)** |
| 12 | `50000` + `MIN500` (`4000`, mínimo `50000`), Frete `2490` | `50000` | `50000` | `4000` | `46000` | **`0`** | **`46000`** |

### 4.6 Seed opcional de carga: 10.000 Produtos determinísticos (`D-36`, `D-69`)

O seed de carga fica em **script separado**, nunca executado no `pnpm dev` padrão, para não tornar o boot diário lento. Ele gera exatamente **10.000 Produtos** determinísticos para os testes de busca (`RNF-ADQ-07`) e de desempenho k6 (`20 usuários virtuais durante 2 minutos`, p95 `≤ 300 ms` nas leituras e `≤ 800 ms` em `POST /v1/pedidos`, `RNF-DES-02`, `RNF-DES-03`):

```bash
# Executa como ecommerce_owner (DATABASE_URL_MIGRATIONS)
pnpm --filter api db:seed:carga -- --seed=20261127 --quantidade=10000
```

**Regras obrigatórias do gerador de carga:**

1. **Determinismo por semente:** usar PRNG determinístico (`mulberry32` inicializado com `--seed=20261127`) para sortear Subcategoria, marca, adjetivos/modelos de eletrônicos (incluindo termos acentuados como `eletrônico`, `portátil`, `sem fio`, `notebook`, `áudio`), preço em centavos (`4990` a `1299900`), peso (`100 g` a `8.000 g`), Estoque (`0` a `200`, sendo ~95% positivos) e Especificações técnicas. Duas execuções com a mesma semente produzem exatamente os mesmos slugs e distribuições.
2. **Integridade de Estoque (`RNF-CON-03`):** inserir em lotes de `500` Produtos dentro de transações gravando `produtos` + `movimentacoes_estoque` (`tipo = 'ENTRADA'`, `motivo = 'Carga de desempenho'`, `autor_id = <admin>`) + `imagens_produto` (reutilizando arquivos WebP base presentes em `STORAGE_DIR`) + 3 a 5 `especificacoes_produto` por Produto.
3. **Atualização do planejador:** ao terminar a carga, executar `ANALYZE produtos, especificacoes_produto, imagens_produto, movimentacoes_estoque;` para que o PostgreSQL 18 use corretamente os índices `ix_produtos_busca` (GIN), `ix_produtos_nome_trgm` (GIN) e `ix_produtos_listagem`.

---

## 5. Gateway Simulado de Pagamentos e webhooks assinados

Conforme `ADR-0003` e `ADR-0008`, o gateway simulado fica atrás de uma interface (`GatewayPagamento`, `RNF-FLX-03`) dentro de `apps/api`:

- **Cartão de crédito:** avaliado de forma síncrona na criação da tentativa (`POST /v1/pedidos/{pedidoId}/pagamentos`) com validação do algoritmo de Luhn e resposta imediata `APROVADO` ou `RECUSADO` (ou erro simulado para testar retentativa idempotente `TC-PAG-04`).
- **PIX e Boleto:** criados em estado `PENDENTE` com `pixCopiaECola` / `boletoLinhaDigitavel` e `expiraEm`; a confirmação, recusa ou expiração assíncrona chega por **webhook assinado com HMAC-SHA256** em `POST /v1/webhooks/pagamentos`.
- **Estorno (todos os meios — `D-46`):** nasce em `SOLICITADO` e é finalizado **sempre** via webhook (`ESTORNO_CONCLUIDO` ou `ESTORNO_FALHOU`) em `POST /v1/webhooks/pagamentos`. No simulador, Estorno de boleto não solicita dados bancários (`D-58`).

### 5.1 Cartões de teste Luhn-válidos (com prova matemática do algoritmo de Luhn)

Regra do algoritmo de Luhn (16 dígitos): percorrendo da direita para a esquerda, dobra-se cada dígito em posição par (2º, 4º, ..., 16º a partir da direita; ou seja, índices pares `0, 2, 4, ..., 14` da esquerda para a direita em números de 16 dígitos). Se o dobro for `> 9`, subtrai-se `9`. O número é válido se e somente se `soma mod 10 = 0`.

| Número de teste | Bandeira | 4 últimos | Resultado determinístico | Motivo / comportamento | Prova do algoritmo de Luhn (dígitos transformados) |
|---|---|---|---|---|---|
| `4242424242424242` | `VISA` | `4242` | **`APROVADO`** | Aprovação imediata (alinhado ao exemplo de `openapi.yaml`). | `8+2+8+2+8+2+8+2+8+2+8+2+8+2+8+2 = 80` → `80 mod 10 = 0` (**válido**) |
| `5555555555554444` | `MASTERCARD` | `4444` | **`APROVADO`** | Aprovação imediata (bandeira Mastercard). | `1+5+1+5+1+5+1+5+1+5+1+5+8+4+8+4 = 60` → `60 mod 10 = 0` (**válido**) |
| `4000000000000002` | `VISA` | `0002` | **`RECUSADO`** | `motivoRecusa`: `"Saldo insuficiente"` (`TC-PAG-03`). | `8+0+0+0+0+0+0+0+0+0+0+0+0+0+0+2 = 10` → `10 mod 10 = 0` (**válido**) |
| `5100000000000008` | `MASTERCARD` | `0008` | **`RECUSADO`** | `motivoRecusa`: `"Cartão bloqueado pelo emissor"`. | `1+1+0+0+0+0+0+0+0+0+0+0+0+0+0+8 = 10` → `10 mod 10 = 0` (**válido**) |
| `4000000000009995` | `VISA` | `9995` | **`RECUSADO`** | `motivoRecusa`: `"Cartão vencido ou dados inválidos"`. | `8+0+0+0+0+0+0+0+0+0+0+0+9+9+9+5 = 40` → `40 mod 10 = 0` (**válido**) |
| `4000000000000069` | `VISA` | `0069` | **Timeout na 1ª tentativa → `APROVADO` na repetição** | Simula timeout na 1ª chamada de uma `Idempotency-Key` e aprova na repetição (`TC-PAG-04`). | `8+0+0+0+0+0+0+0+0+0+0+0+0+0+3+9 = 20` → `20 mod 10 = 0` (**válido**) |
| `4242424242424243` | — | — | **Inválido (Luhn)** | **Controle negativo:** recusado no navegador antes de chamar a API (`RNF-INT-12`, `TC-PAG-02`). | `8+2+8+2+8+2+8+2+8+2+8+2+8+2+8+3 = 81` → `81 mod 10 = 1 ≠ 0` (**inválido**) |

> **Comportamento para qualquer outro cartão Luhn-válido não listado acima:** o simulador recusa com `"Cartão não reconhecido no ambiente de testes"`, mantendo o conjunto de resultados 100% fechado e determinístico. Validade no passado (mês/ano anterior à data atual em UTC) também retorna `400 VALIDACAO_ENTRADA`.

### 5.2 Tabela determinística fechada do Gateway Simulado (`TipoEventoWebhook`)

Todos os 5 valores do enum `TipoEventoWebhook` de [`packages/contrato/openapi.yaml`](../packages/contrato/openapi.yaml) (`PAGAMENTO_APROVADO`, `PAGAMENTO_RECUSADO`, `PAGAMENTO_EXPIRADO`, `ESTORNO_CONCLUIDO`, `ESTORNO_FALHOU`):

| Evento (`TipoEventoWebhook`) | Meio de Pagamento | Entrada / gatilho determinístico | Efeito esperado no domínio |
|---|---|---|---|
| `PAGAMENTO_APROVADO` | Cartão de crédito | Cartão `4242424242424242` (Visa) ou `5555555555554444` (Mastercard) | Síncrono: Pagamento → `APROVADO`, Pedido → `PAGO`, grava `historico_pedido` (`SISTEMA`), grava `outbox_eventos` (`PEDIDO_STATUS_ALTERADO` → Notificação ao Cliente e aos Operadores Logísticos). |
| `PAGAMENTO_APROVADO` | PIX / Boleto | CLI de dev `dev:simular-webhook --tipo PAGAMENTO_APROVADO --referencia <referenciaExterna>` | Webhook assinado: Pagamento → `APROVADO`, Pedido → `PAGO` + Histórico + outbox (`UC-SIS-01`). Se Pedido já estiver `CANCELADO` ou `PAGO`, mantém Status do Pedido e cria Estorno automático (`RN-PAG-08`, `D-15`, `D-54`, `D-55`). |
| `PAGAMENTO_RECUSADO` | Cartão de crédito | Cartão `4000000000000002`, `5100000000000008` ou `4000000000009995` | Síncrono: Pagamento → `RECUSADO` com `motivoRecusa`; Pedido permanece `AGUARDANDO_PAGAMENTO` sem renovar Prazo de Pagamento (`D-08`); outbox grava `PAGAMENTO_RECUSADO` (Notificação ao Cliente, `D-27`). |
| `PAGAMENTO_RECUSADO` | PIX / Boleto | CLI de dev `dev:simular-webhook --tipo PAGAMENTO_RECUSADO --referencia <referenciaExterna> --motivo "..."` | Webhook assinado: Pagamento → `RECUSADO`; Pedido permanece `AGUARDANDO_PAGAMENTO` dentro do prazo restante; grava `PAGAMENTO_RECUSADO` no outbox (Notificação ao Cliente). |
| `PAGAMENTO_EXPIRADO` | PIX / Boleto | CLI de dev `--tipo PAGAMENTO_EXPIRADO` **ou** vencimento do Prazo de Pagamento tratado pelo job a cada 1 min (`ADR-0009`) | Via webhook: Pagamento → `EXPIRADO`. Via job de expiração (`UC-SIS-02`): na mesma transação marca Pagamento `EXPIRADO`, cancela o Pedido (`CANCELADO`), devolve Estoque (`DEVOLUCAO`) e Cupom (`devolvido_em`) e grava evento no outbox (`D-56`). |
| `ESTORNO_CONCLUIDO` | PIX / Cartão / Boleto | **Comportamento padrão** do simulador ao receber solicitação de Estorno (dispara webhook assinado automaticamente após ~200 ms, `D-46`), ou via CLI de dev `--tipo ESTORNO_CONCLUIDO` | Estorno passa de `SOLICITADO` → `CONCLUIDO` (`concluido_em = now()`), Pagamento → `ESTORNADO`, grava `ESTORNO_CONCLUIDO` no outbox e gera Notificação ao Cliente (`D-59`, `RN-NOT-01`, `TC-NOT-03`). |
| `ESTORNO_FALHOU` | PIX / Cartão / Boleto | **Valor sentinela exato `valorCentavos = 99907` (R$ 999,07)** na 1ª tentativa de Estorno (ex.: Pedido de 1 unidade do Produto #12 com Frete grátis), **ou** CLI de dev `--tipo ESTORNO_FALHOU` | Estorno vai a `FALHOU`, aparece em destaque no detalhe do Pedido no painel do Administrador (`UC-ADM-08`, `D-57`) e entra na fila do job de reintento a cada 1 min (`FOR UPDATE SKIP LOCKED`, usando o mesmo `estorno.id`). Na 2ª tentativa do valor sentinela, o simulador emite `ESTORNO_CONCLUIDO` (`TC-PAG-07`). |

### 5.3 Gatilhos de desenvolvimento para PIX, Boleto e Estorno (alinhamento com `openapi.yaml` e `RNF-MAN-01`)

A inspeção de [`packages/contrato/openapi.yaml`](../packages/contrato/openapi.yaml) confirma que **não existe nenhuma rota `/v1/dev/...`** no contrato, e `RNF-MAN-01` exige *"Zero rotas na API que não estão no contrato"*.

Por isso, o gatilho canônico de desenvolvimento é um **script CLI local** dentro de `apps/api`, que **recusa executar se `NODE_ENV` não for `development` ou `test`**, gera a assinatura HMAC-SHA256 real usando `WEBHOOK_HMAC_SECRET` e envia a requisição diretamente para a rota contratual `POST /v1/webhooks/pagamentos`:

```bash
# Exemplo: aprovar um Pagamento PIX ou Boleto pendente
pnpm --filter api dev:simular-webhook \
  --referencia pay_sim_019a0e21_pix \
  --tipo PAGAMENTO_APROVADO \
  --valor 314910

# Exemplo: simular falha de Estorno
pnpm --filter api dev:simular-webhook \
  --referencia ref_sim_019a0e39 \
  --tipo ESTORNO_FALHOU \
  --valor 99907 \
  --motivo "Falha temporária do provedor simulado"

# Exemplo: forçar reentrega do mesmo eventoId para testar idempotência (RN-PAG-06)
pnpm --filter api dev:simular-webhook \
  --referencia pay_sim_019a0e21_pix \
  --tipo PAGAMENTO_APROVADO \
  --valor 314910 \
  --evento-id evt_teste_duplicado_01
```

> **Caso a equipe deseje futuramente uma rota HTTP de conveniência em desenvolvimento** (ex.: `POST /v1/dev/simulador/eventos` habilitada **somente** quando `NODE_ENV === 'development'`), ela deverá ser adicionada primeiro ao `packages/contrato/openapi.yaml` via PR aprovado por ambos os desenvolvedores (`RNF-MAN-01`, `RNF-MAN-03`) ou mantida estritamente no CLI acima para preservar o contrato limpo.

### 5.4 Proteção de dados de cartão (`RNF-SEG-15`, `RN-PAG-09`)

1. **Zero persistência:** o esquema PostgreSQL (`pagamentos`) **não possui** coluna para número completo, validade nem CVV — grava exclusivamente `cartao_bandeira` e `cartao_ultimos4` (`char(4)`).
2. **Zero vazamento em logs:** o logger estruturado da API (Pino) e o cliente HTTP do BFF aplicam `redact` automático em `cartao.numero`, `cartao.cvv`, `req.headers.authorization`, `req.headers.cookie`, `senha`, `senhaAtual`, `novaSenha` e `refreshToken` (`RNF-SEG-15`, `RNF-SEG-22`).
3. **Validação na borda:** no navegador, o schema Zod valida Luhn antes de enviar (`RNF-INT-12`); na API, o simulador extrai `bandeira` e `numero.slice(-4)`, descarta `numero` e `cvv` da memória imediatamente após a decisão e nunca os retorna em respostas nem em `outbox_eventos` ou `auditoria`.

### 5.5 Assinatura HMAC-SHA256, janela de timestamp e idempotência (`ADR-0008`, `RNF-SEG-16`, `RNF-CON-07`)

#### Cabeçalhos e payload de `POST /v1/webhooks/pagamentos`

- **`X-Webhook-Timestamp`:** timestamp Unix em **segundos** (10 dígitos, ex.: `1764214500`). Recusado com `400 WEBHOOK_TIMESTAMP_EXPIRADO` se `Math.abs(agoraSegundos - timestampSegundos) > 300` (janela de ±5 minutos, `RNF-SEG-16`).
- **`X-Webhook-Signature`:** assinatura hexadecimal de 64 caracteres (`^[0-9a-fA-F]{64}$`) calculada como `HMAC-SHA256(WEBHOOK_HMAC_SECRET, "<timestamp>.<rawBody>")`. Recusada com `401 WEBHOOK_ASSINATURA_INVALIDA` se ausente ou divergente.
- **Corpo bruto (`rawBody`):** no NestJS, habilitar `NestFactory.create(AppModule, { rawBody: true })` para validar a assinatura **sobre os bytes brutos recebidos (`req.rawBody`)**, nunca sobre `JSON.stringify(req.body)` (que pode alterar espaços ou ordem de chaves).

#### Exemplo completo em Node.js (`node:crypto` + `timingSafeEqual`)

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';

const JANELA_TOLERANCIA_SEGUNDOS = 300; // 5 minutos (ADR-0008, RNF-SEG-16)

/** Gera X-Webhook-Timestamp e X-Webhook-Signature para o simulador/CLI de dev. */
export function assinarWebhook(
  rawBody: string | Buffer,
  secret: string,
  timestampSegundos: number = Math.floor(Date.now() / 1000),
): { timestamp: string; signature: string } {
  const timestamp = String(timestampSegundos);
  const payload = Buffer.concat([
    Buffer.from(`${timestamp}.`, 'utf8'),
    Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8'),
  ]);
  const signature = createHmac('sha256', secret).update(payload).digest('hex');
  return { timestamp, signature };
}

/** Valida janela de 5 min e assinatura HMAC-SHA256 em tempo constante na API. */
export function validarWebhook(params: {
  rawBody: Buffer;
  timestampHeader: string | undefined;
  signatureHeader: string | undefined;
  secret: string;
  agoraSegundos?: number;
}): { ok: true } | { ok: false; status: 400 | 401; codigo: string } {
  const { rawBody, timestampHeader, signatureHeader, secret } = params;
  const agora = params.agoraSegundos ?? Math.floor(Date.now() / 1000);

  if (!timestampHeader || !/^[0-9]{10}$/.test(timestampHeader)) {
    return { ok: false, status: 400, codigo: 'WEBHOOK_TIMESTAMP_EXPIRADO' };
  }

  const ts = Number(timestampHeader);
  if (Math.abs(agora - ts) > JANELA_TOLERANCIA_SEGUNDOS) {
    return { ok: false, status: 400, codigo: 'WEBHOOK_TIMESTAMP_EXPIRADO' };
  }

  if (!signatureHeader || !/^[0-9a-fA-F]{64}$/.test(signatureHeader)) {
    return { ok: false, status: 401, codigo: 'WEBHOOK_ASSINATURA_INVALIDA' };
  }

  const esperadaHex = assinarWebhook(rawBody, secret, ts).signature;
  const recebidaBuf = Buffer.from(signatureHeader.toLowerCase(), 'hex');
  const esperadaBuf = Buffer.from(esperadaHex, 'hex');

  if (recebidaBuf.length !== esperadaBuf.length || !timingSafeEqual(recebidaBuf, esperadaBuf)) {
    return { ok: false, status: 401, codigo: 'WEBHOOK_ASSINATURA_INVALIDA' };
  }

  return { ok: true };
}
```

#### Idempotência transacional por `(provedor, eventoId)` (`RN-PAG-06`, `RNF-CON-07`, `D-53`)

1. Na mesma transação SQL que atualiza o Pagamento/Pedido/Estorno, a API executa:
   ```sql
   INSERT INTO webhook_eventos_processados (provedor, evento_id, tipo, pagamento_id)
   VALUES ($1, $2, $3, $4)
   ON CONFLICT (provedor, evento_id) DO NOTHING
   RETURNING id;
   ```
2. Se `RETURNING id` vier vazio, trata-se de reentrega: a transação termina sem alterar nenhuma outra tabela e a API responde `200 OK` com `{ "recebido": true, "duplicado": true }`.
3. Se `valorCentavos` do webhook divergir de `pagamentos.valor_centavos`, o evento é gravado em `webhook_eventos_processados`, o Pagamento **não** é aprovado, um erro estruturado é gravado no log com `correlationId` e a resposta é `200 OK` (`D-53`, `TC-SIS-03`).
4. O gatilho `tg_pagamentos_transicao` impede qualquer retrocesso de estado (`RN-PAG-07`); eventos fora de ordem encerram com `200 OK` sem regredir um Pagamento `APROVADO` ou `ESTORNADO`.

---

## 6. Convenções de colaboração, PR, `CODEOWNERS` e pipeline de CI

### 6.1 Proteção da branch `main` e fluxo de branches (`ADR-0004`, `RNF-MAN-03`, `RNF-MAN-04`)

- **Branch `main` protegida:**
  - Push direto e *force-push* bloqueados para todos.
  - Exige *Pull Request* com todos os checks de CI verdes (`RNF-MAN-04`).
  - Exige **1 aprovação** do outro desenvolvedor para PRs comuns e **aprovação obrigatória de ambos os code owners** em qualquer PR que toque `packages/contrato/` (`RNF-MAN-03`).
  - Exige branch atualizada com `main` antes do merge (*squash merge* preferencial para manter histórico legível).
- **Padrão de nomes de branch (curta duração, por fatia vertical):**
  - `feat/<modulo>-<resumo>` — ex.: `feat/catalogo-busca-trgm`, `feat/checkout-revisao-idempotente`
  - `fix/<modulo>-<resumo>` — ex.: `fix/pagamentos-validacao-rawbody`
  - `chore/<resumo>` — ex.: `chore/marco0-monorepo-compose`
  - `docs/<resumo>` — ex.: `docs/contrato-endpoint-estorno`

### 6.2 Conventional Commits em português

Formato obrigatório: `<tipo>(<escopo>): <descrição curta no imperativo em pt-BR>`

| Tipo | Quando usar | Exemplo |
|---|---|---|
| `feat` | Nova funcionalidade ou rota | `feat(pedidos): criar reserva atômica de estoque em ordem de produto_id` |
| `fix` | Correção de bug | `fix(web): corrigir validação de Origin no upload multipart de imagens` |
| `refactor` | Refatoração sem alterar comportamento | `refactor(prc): extrair arredondamento half-even para módulo puro` |
| `test` | Adição ou ajuste de testes | `test(pagamentos): adicionar teste de concorrência para webhook duplicado` |
| `docs` | Documentação e especificações | `docs(guia): atualizar tabela de cartões de teste do gateway simulado` |
| `chore` | Tarefas de infraestrutura, dependências ou scripts | `chore(infra): configurar papéis ecommerce_owner e ecommerce_app no postgres 18` |
| `ci` | Alterações no GitHub Actions | `ci(contrato): verificar ausência de diff nos tipos gerados` |
| `perf` | Otimização de desempenho | `perf(catalogo): ajustar índice parcial de listagem por categoria` |

Escopos recomendados: `web`, `api`, `contrato`, `infra`, `seed`, `auth`, `catalogo`, `carrinho`, `pedidos`, `pagamentos`, `logistica`, `admin`.

### 6.3 `.github/CODEOWNERS` (`ADR-0004`, `RNF-MAN-03`)

Os donos são `@GUSTAVOHOOO` e `@maiocacedo` (Caio Macedo). Enquanto a divisão Front-end × Back-end não for fixada, os dois respondem por todas as áreas. Com *"Require review from Code Owners"* ativo na proteção da `main`, o autor do PR é um dos donos e o outro precisa aprovar, o que garante a aprovação dupla em `packages/contrato/` (o GitHub não conta a aprovação do próprio autor). O arquivo versionado está em [`.github/CODEOWNERS`](../.github/CODEOWNERS):

```text
# .github/CODEOWNERS
# Qualquer mudança no contrato OpenAPI ou tipos gerados exige ambos os desenvolvedores (ADR-0004, RNF-MAN-03)
/packages/contrato/    @GUSTAVOHOOO @maiocacedo
/docs/contrato/        @GUSTAVOHOOO @maiocacedo

# Donos padrão por aplicação
/apps/web/             @GUSTAVOHOOO @maiocacedo
/apps/api/             @GUSTAVOHOOO @maiocacedo
/infra/                @GUSTAVOHOOO @maiocacedo
/.github/              @GUSTAVOHOOO @maiocacedo
```

### 6.4 Template de Pull Request (`.github/pull_request_template.md`)

```markdown
## Resumo
<!-- Descreva o que foi feito e qual Marco / Caso de Uso (UC) ou RNF este PR atende. -->

## Tipo de mudança
- [ ] `feat` — Nova funcionalidade
- [ ] `fix` — Correção de bug
- [ ] `refactor` / `test` / `chore` / `docs`
- [ ] Alteração em `packages/contrato/` (exige aprovação do outro dono: `@GUSTAVOHOOO` ou `@maiocacedo`)

## Checklist obrigatório antes de pedir revisão
- [ ] Termos de domínio conferidos com `GLOSSARY.md` (sem termos da coluna _Evitar_).
- [ ] Variáveis de ambiente novas documentadas no `.env.example` e validadas no Zod (`RNF-FLX-02`).
- [ ] Nenhum segredo em código ou variável `NEXT_PUBLIC_*` (`RNF-SEG-23`).
- [ ] Se alterou `openapi.yaml`: `redocly lint` passou e tipos de `@loja/contrato` foram regenerados sem diff pendente (`RNF-MAN-01`).
- [ ] Se alterou esquema do banco: migração escrita à mão (`synchronize: false`, `ADR-0011`) + `REVOKE` de privilégios conferido se tabela imutável.
- [ ] Testes locais passando (`pnpm lint`, `pnpm typecheck`, testes unitários/e2e afetados).

## Evidências de verificação
<!-- Cole comandos executados e resultado resumido (ou prints de 360 px / 1280 px para telas). -->
```

### 6.5 Pipeline de CI obrigatória (`.github/workflows/ci.yml`)

O pipeline roda em todo `pull_request` e `push` na `main`, atendendo `RNF-COM-03`, `RNF-COM-04`, `RNF-MAN-01`, `RNF-MAN-04`, `RNF-MAN-05`, `RNF-MAN-06` e `RNF-SEG-23`:

```yaml
name: CI

on:
  pull_request:
  push:
    branches: [main]

jobs:
  qualidade-e-contrato:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:18-alpine
        env:
          POSTGRES_USER: postgres
          POSTGRES_PASSWORD: postgres_super_ci
          POSTGRES_DB: ecommerce
          TZ: UTC
        ports:
          - 5432:5432
        options: >-
          --health-cmd="pg_isready -U postgres -d ecommerce"
          --health-interval=5s
          --health-timeout=3s
          --health-retries=10

    steps:
      - uses: actions/checkout@v4

      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm

      # 1. Instalação estrita pelo lockfile e auditoria de segurança (RNF-SEG-23)
      - name: Instalar dependências (lockfile congelado)
        run: pnpm install --frozen-lockfile

      - name: Auditoria de vulnerabilidades (nível high+)
        run: pnpm audit --audit-level=high

      # 2. Validação OpenAPI 3.1 + verificação de tipos gerados sem diff (RNF-COM-03, RNF-MAN-01)
      - name: Validar contrato OpenAPI 3.1 com Redocly
        run: pnpm --filter @loja/contrato lint

      - name: Conferir tipos gerados de @loja/contrato sem divergência
        run: |
          pnpm --filter @loja/contrato generate
          git diff --exit-code packages/contrato/

      # 3. Lint e checagem de tipos em todo o monorepo (RNF-MAN-04)
      - name: Lint e Typecheck
        run: |
          pnpm lint
          pnpm typecheck

      # 4. Inicializar papéis do PostgreSQL 18 e rodar migrações como ecommerce_owner (D-70, RNF-MAN-06)
      - name: Inicializar papéis PostgreSQL 18 e migrar esquema
        env:
          PGPASSWORD: postgres_super_ci
          DATABASE_URL_MIGRATIONS: postgresql://ecommerce_owner:ecommerce_owner_dev@localhost:5432/ecommerce
          DATABASE_URL_API: postgresql://ecommerce_app:ecommerce_app_dev@localhost:5432/ecommerce
        run: |
          psql -h localhost -U postgres -d ecommerce -f infra/postgres/init/01-papeis.sql
          pnpm --filter api db:migrate

      # 5. Testes unitários (Vitest no front + Jest no back) e e2e da API contra PostgreSQL 18 real
      - name: Testes unitários (web + api)
        run: pnpm test

      - name: Testes ponta a ponta da API (PostgreSQL real + validação de contrato)
        env:
          NODE_ENV: test
          DATABASE_URL_MIGRATIONS: postgresql://ecommerce_owner:ecommerce_owner_dev@localhost:5432/ecommerce
          DATABASE_URL_API: postgresql://ecommerce_app:ecommerce_app_dev@localhost:5432/ecommerce
          JWT_SECRET: ci_jwt_secret_apenas_para_testes_automatizados_0123456789abcdef
          WEBHOOK_HMAC_SECRET: ci_webhook_secret_apenas_para_testes_automatizados_abcdef0123
          BFF_PROXY_SHARED_SECRET: ci_bff_proxy_secret_apenas_para_testes_automatizados_fedcba98
          APP_BASE_URL: http://localhost:3000
          SMTP_HOST: localhost
          SMTP_PORT: "1025"
          SMTP_FROM: nao-responda@loja-eletronicos.local
          STORAGE_DIR: /tmp/loja-ci-storage
          VIACEP_BASE_URL: http://localhost:19999/ws
        run: pnpm --filter api test:e2e
```

---

## 7. Solução de problemas comuns

### 7.1 Porta local já ocupada (`3000`, `3001`, `4010`, `5432`, `1025`, `8025`)

- **Sintoma:** `EADDRINUSE: address already in use` ao subir `pnpm dev` ou `Bind for 0.0.0.0:5432 failed: port is already allocated` no Docker Compose.
- **Diagnóstico:**
  ```powershell
  # Windows (PowerShell) — substitua 5432 pela porta em conflito
  Get-NetTCPConnection -LocalPort 5432 | Select-Object LocalAddress, LocalPort, OwningProcess
  Get-Process -Id <OwningProcess>
  ```
  ```bash
  # Linux / macOS
  lsof -i :5432
  ```
- **Sintoma silencioso no Windows:** com um PostgreSQL nativo instalado como serviço (ex.: `postgresql-x64-18`) escutando em `5432`, o Docker Compose sobe sem erro, mas `localhost:5432` chega ao banco nativo. A migração falha com `autenticação do tipo senha falhou para o usuário "ecommerce_owner"` (mensagem em português, vinda do servidor nativo; a imagem Alpine responde em inglês).
- **Solução:** escolha outra porta no host criando um `.env` na raiz do repositório (ignorado pelo git; o Docker Compose lê esse arquivo sozinho) e ajuste as duas URLs em `apps/api/.env`:
  ```dotenv
  # .env (raiz)
  POSTGRES_PORTA_HOST=5433
  ```
  ```dotenv
  # apps/api/.env
  DATABASE_URL_MIGRATIONS=postgresql://ecommerce_owner:ecommerce_owner_dev@localhost:5433/ecommerce
  DATABASE_URL_API=postgresql://ecommerce_app:ecommerce_app_dev@localhost:5433/ecommerce
  ```
  Depois rode `docker compose up -d` para recriar o contêiner com a nova porta. A alternativa é parar o serviço nativo, se ele não for usado por outro projeto. Um `docker-compose.override.yml` não resolve, porque o Compose soma a lista `ports` do override em vez de substituí-la.

### 7.2 Volume antigo do PostgreSQL impede `01-papeis.sql` de rodar novamente

- **Sintoma:** você alterou `infra/postgres/init/01-papeis.sql` ou subiu o contêiner antes do script existir, e a API falha com `FATAL: role "ecommerce_app" does not exist` ou `extension "pg_trgm" does not exist`.
- **Causa:** a imagem oficial `postgres:18` executa `/docker-entrypoint-initdb.d/*` **somente** quando o diretório de dados (`PGDATA`) está completamente vazio. Reiniciar o contêiner (`docker compose restart` ou `down && up`) mantém o volume antigo.
- **Solução (recria o volume local do zero — apaga dados locais):**
  ```bash
  docker compose down -v
  docker compose up -d
  # Depois reaplique migrações e seed:
  pnpm --filter api db:migrate && pnpm --filter api db:seed
  ```

### 7.3 Mailpit em `http://localhost:8025` não recebe e-mails

- **Sintoma:** cadastro de Cliente ou recuperação de senha conclui com sucesso, mas nenhum e-mail aparece em `http://localhost:8025`.
- **Causas e correções:**
  1. Confira se o contêiner `loja-mailpit` está de pé (`docker compose ps`).
  2. Confira `SMTP_HOST` e `SMTP_PORT` em `apps/api/.env`:
     - Rodando `apps/api` **na máquina host** (`pnpm dev`): use `SMTP_HOST=localhost` e `SMTP_PORT=1025`.
     - Rodando `apps/api` **dentro de contêiner Docker**: use `SMTP_HOST=mailpit` e `SMTP_PORT=1025`.
  3. Lembre-se de que **apenas** verificação de cadastro e recuperação de senha enviam e-mail (`D-04`); avisos de Pedido são exclusivamente Notificações no app via SSE (`RN-NOT-04`).

### 7.4 Erro `permission denied for table movimentacoes_estoque` ou `permission denied for schema public`

- **Sintoma:** ao rodar uma migração ou um comando de atualização de Estoque, o PostgreSQL recusa a operação.
- **Diagnóstico:**
  - Se ocorreu numa **migração ou seed**, o comando leu `DATABASE_URL_API` (`ecommerce_app`) por engano em vez de `DATABASE_URL_MIGRATIONS` (`ecommerce_owner`).
  - Se ocorreu em código da **API** tentando `UPDATE` ou `DELETE` em `movimentacoes_estoque`, `historico_pedido`, `itens_pedido` ou `auditoria`, **o banco protegeu corretamente uma invariante (`RNF-CON-03`)**: corrigir o código para registrar uma nova `Movimentação de Estoque` de `AJUSTE` ou `DEVOLUCAO` (`RN-EST-02`).

### 7.5 Falha imediata na subida por variável de ambiente (`ENV_INVALIDO`)

- **Sintoma:** `apps/web` ou `apps/api` encerra com código `1` exibindo JSON `{"nivel":"fatal","evento":"ENV_INVALIDO",...}`.
- **Solução:** compare o `.env` local com `apps/web/.env.example` ou `apps/api/.env.example`. Verifique também se `NEXT_PUBLIC_API_URL` não foi definida por engano (`API-08`) e se os segredos têm ao menos 32 caracteres (`RNF-SEG-09`).

### 7.6 CI falha com diff em `packages/contrato/`

- **Sintoma:** o passo `git diff --exit-code packages/contrato/` falha após alterar `openapi.yaml`.
- **Solução:** rode `pnpm --filter @loja/contrato lint && pnpm --filter @loja/contrato generate`, verifique se não há erros de tipo em `apps/web` e `apps/api` (`pnpm typecheck`) e inclua os arquivos gerados atualizados no mesmo PR (que precisará da aprovação do outro dono em `.github/CODEOWNERS`).

### 7.7 Cookie `__Host-` em `http://localhost` no Safari

- **Sintoma:** autenticação funciona em Chrome, Firefox e Edge em `http://localhost:3000`, mas perde sessão no Safari local.
- **Causa:** conforme [`frontend.md`](frontend.md#51-especificação-dos-cookies-do-bff-adr-0010-d-03-d-05-auth-02), o Safari não aplica a exceção de `Secure` (exigida pelo prefixo `__Host-`) para `http://localhost`.
- **Solução:** usar `lib/cookie.ts` em modo de desenvolvimento HTTP local (`NODE_ENV !== 'production'` e `APP_BASE_URL` iniciando com `http://`) com nomes sem prefixo (`dev_acesso`, `dev_renovacao`, `dev_carrinho`, `secure: false`), mantendo a validação de `TC-CON-05` (`__Host-`, `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, sem `Domain`) sobre HTTPS/produção.

---

## 8. Alinhamentos e divergências registradas na documentação base

Durante a consolidação deste guia frente a `docs/pre-implementacao.md`, `docs/frontend.md`, `docs/adr/*`, `docs/modelo-de-dados.md`, `docs/requisitos/*` e `packages/contrato/openapi.yaml`, foram identificadas as divergências abaixo e fixadas suas resoluções para o Marco 0:

| # | Origens em conflito / divergência | Descrição | Resolução adotada neste guia |
|---|---|---|---|
| 1 | `docs/frontend.md` × `docs/pre-implementacao.md` (§2.3) | `frontend.md` cita `API_URL`, `APP_URL` e `SSE_MOCK`; `pre-implementacao.md` §2.3 fixa `API_BASE_URL`, `APP_BASE_URL` e `SSE_MOCK_ENABLED`. | Adotados `API_BASE_URL`, `APP_BASE_URL` e `SSE_MOCK_ENABLED` como nomes canônicos no Marco 0. |
| 2 | `docs/frontend.md` × `docs/pre-implementacao.md` (§3.2) | `frontend.md` nomeia o pacote de contrato `@loja/contrato`; `pre-implementacao.md` §3.2 menciona `@contrato`. | Adotado `@loja/contrato` (escopo npm consistente com `pnpm --filter @loja/contrato`). |
| 3 | `docs/pre-implementacao.md` (§2.3) × `packages/contrato/openapi.yaml` × `RNF-MAN-01` | `pre-implementacao.md` e `ADR-0008` citam gatilho interno de dev (endpoint/CLI), mas `openapi.yaml` não declara rota `/v1/dev/...` e `RNF-MAN-01` proíbe rotas fora do contrato. | Fixado o **CLI de dev** (`pnpm --filter api dev:simular-webhook`, só em `development`/`test`) enviando webhook assinado para `POST /v1/webhooks/pagamentos`, cumprindo `RNF-MAN-01` sem criar rota fora do OpenAPI. |
| 4 | `docs/pre-implementacao.md` (§2.3) × `docs/modelo-de-dados.md` (§1) | `pre-implementacao.md` cita revogar `UPDATE`/`DELETE` em `movimentacoes_estoque` no init SQL; porém as tabelas só nascem nas migrações, e `modelo-de-dados.md` exige também revogar `UPDATE`/`DELETE` em `historico_pedido`, `itens_pedido`, `auditoria` e `DELETE` nas tabelas sem exclusão física. | `01-papeis.sql` cria papéis, extensões (`citext`, `unaccent`, `pg_trgm`, `btree_gist`) e `ALTER DEFAULT PRIVILEGES`; a migração inicial (como `ecommerce_owner`) aplica todos os `REVOKE` por tabela exigidos pelo `modelo-de-dados.md`. |
| 5 | `packages/contrato/openapi.yaml` (`PagamentoSaida`) × `docs/pre-implementacao.md` / `RNF-INT-11` | `openapi.yaml` define o campo `expiraEm` (pt-BR); `pre-implementacao.md` e `RNF-INT-11` citam `expiresAt`. | Vale **`expiraEm`** conforme `openapi.yaml` (fonte única da verdade, `ADR-0001`). |
| 6 | `packages/contrato/openapi.yaml` (`X-Webhook-Timestamp`) | A descrição fixa timestamp Unix em **segundos** (janela de 300 s), mas o `pattern` do schema permite `^[0-9]{10,13}$` (10 a 13 dígitos). | O simulador e a API adotam estritamente **10 dígitos (segundos Unix)**; recomenda-se estreitar o regex para `^[0-9]{10}$` em PR futuro no contrato. |
| 7 | `docs/modelo-de-dados.md` (§3.7, §3.9) × `docs/pre-implementacao.md` (§2.3) | O plano inicial atribuía `configuracoes_loja` e `regioes_frete` ao seed ou à migração de fundação. | A migração `1764374401000-CatalogoEFrete.ts` cria as 10 Regiões e a configuração da loja; o seed pendente popula as faixas de Frete e aplica os dados operacionais previstos nas seções 4.2 e 4.3. |
| 8 | `docs/requisitos/casos-de-teste.md` (`TC-SIS-05`) × `packages/contrato/openapi.yaml` (`TipoEventoWebhook`) | `TC-SIS-05` agrupa "recusa ou expiração" atribuindo status `recusado`, enquanto `openapi.yaml` e `modelo-de-dados.md` distinguem `PAGAMENTO_RECUSADO` → `RECUSADO` e `PAGAMENTO_EXPIRADO` → `EXPIRADO`. | Mantida a separação estrita do `openapi.yaml` e `modelo-de-dados.md` na tabela determinística (seção 5.2). |
