# Plano de Implementação Sincronizado Front × Back

Plano executivo da **Fase 3** ([`pre-implementacao.md`](pre-implementacao.md#31-plano-de-implementação-sincronizado-front--back-docsplano-de-implementacaomd)) que organiza a entrega completa da **Loja de Eletrônicos** por uma equipe de **2 desenvolvedores** — **Dev Front-end** (`apps/web`, Next.js 16 App Router como BFF) e **Dev Back-end** (`apps/api`, NestJS + TypeORM + PostgreSQL 18) — em **5 Marcos semanais** em fatias verticais.

Todos os termos de domínio seguem rigorosamente o [`GLOSSARY.md`](../GLOSSARY.md). As especificações operacionais de ambiente, variáveis, SQL de papéis, seed, Gateway Simulado, `CODEOWNERS` e CI têm como fonte da verdade [`guia-desenvolvimento.md`](guia-desenvolvimento.md). As regras arquiteturais do BFF estão em [`frontend.md`](frontend.md), a identidade visual e tokens em [`DESIGN.md`](../DESIGN.md), os protótipos navegáveis validados em [`prototipos/index.html`](prototipos/index.html), o esquema do banco em [`modelo-de-dados.md`](modelo-de-dados.md) e o contrato das **98 operações** em [`packages/contrato/openapi.yaml`](../packages/contrato/openapi.yaml).

---

## Sumário

1. [Decisões Técnicas Fixadas e Premissas de Execução](#1-decisões-técnicas-fixadas-e-premissas-de-execução)
2. [Visão Geral dos 5 Marcos, Diagrama e Distribuição Consolidada](#2-visão-geral-dos-5-marcos-diagrama-e-distribuição-consolidada)
3. [Calendário Semanal, Governança de Contrato e Critérios Globais (DoR / DoD)](#3-calendário-semanal-governança-de-contrato-e-critérios-globais-dor--dod)
4. [Mapa de Protótipos (`docs/prototipos/`) por Marco](#4-mapa-de-protótipos-docsprototipos-por-marco)
5. [Marco 0 — Fundação](#5-marco-0--fundação)
6. [Marco 1 — Auth BFF + Catálogo](#6-marco-1--auth-bff--catálogo)
7. [Marco 2 — Carrinho + Checkout + Pagamento/Webhook/SSE](#7-marco-2--carrinho--checkout--pagamentowebhooksse)
8. [Marco 3 — Pós-venda + Logística + Estorno](#8-marco-3--pós-venda--logística--estorno)
9. [Marco 4 — Painel do Administrador + LGPD + E2E Playwright + Carga k6](#9-marco-4--painel-do-administrador--lgpd--e2e-playwright--carga-k6)

---

## 1. Decisões Técnicas Fixadas e Premissas de Execução

As decisões abaixo estão fechadas desde as Fases 1 e 2 e **não devem ser reabertas** durante os Marcos:

- **Variáveis de ambiente canônicas (`guia-desenvolvimento.md` §2 e §8):** `API_BASE_URL` (uso exclusivo no servidor do BFF; proibido `NEXT_PUBLIC_API_URL`, `API-08`), `APP_BASE_URL` e `SSE_MOCK_ENABLED`.
- **Pacote do contrato (`ADR-0004`):** `@loja/contrato` em `packages/contrato/`, com monorepo `pnpm` sem Turborepo.
- **Campo de expiração do Pagamento (`openapi.yaml`, `RNF-INT-11`):** `expiraEm` (ISO 8601 UTC), nunca `expiresAt`.
- **Gatilho de desenvolvimento do Gateway Simulado (`ADR-0003`, `RNF-MAN-01`):** executado exclusivamente via CLI local `pnpm --filter api dev:simular-webhook` (somente `NODE_ENV=development` ou `test`), assinando com HMAC-SHA256 e chamando a rota contratual `POST /v1/webhooks/pagamentos`. Zero rotas HTTP fora do `openapi.yaml`.
- **Timestamp de webhook (`ADR-0008`, `RNF-SEG-16`):** `X-Webhook-Timestamp` estritamente com 10 dígitos (segundos Unix), janela de ±300 s e `X-Webhook-Signature` verificada sobre `rawBody` com `timingSafeEqual`.
- **Banco e persistência (`D-64`, `D-70`, `ADR-0011`):** PostgreSQL 18 com `DEFAULT uuidv7()` nativo, dois papéis desde o desenvolvimento (`ecommerce_owner` para DDL/migrações/seed e `ecommerce_app` somente DML), TypeORM com `synchronize: false` e migrações escritas à mão.
- **Front-end Next.js 16 App Router (`STACK-01` a `STACK-06`, `DEC-01` a `DEC-12`):** sem pasta `src/`, alias `@/*`, sem `cacheComponents`, `partialPrefetching`, `reactCompiler` ou flags `experimental.*` (`DEC-10`); `shadcn/ui` inicializado sobre Base UI (`shadcn init -b base -t next`, `STACK-02`); proibidos Axios, TanStack Query, SWR, Zustand, Redux e `createContext` para estado de servidor (`DEC-01`, `DEC-02`, `DEC-07`).

---

## 2. Visão Geral dos 5 Marcos, Diagrama e Distribuição Consolidada

### 2.1 Fluxo dos 5 Marcos e Paralelismo Front × Back

```mermaid
flowchart TD
    M0["Marco 0 - Fundacao: Monorepo pnpm, Compose PG18, @loja/contrato, esqueletos Web e API, CI"]
    M1["Marco 1 - Auth BFF e Catalogo: 23 operacoes, 18 TCs"]
    M2["Marco 2 - Carrinho, Checkout, Pagamento, Webhook e SSE: 14 operacoes, 27 TCs"]
    M3["Marco 3 - Pos-venda, Logistica e Estorno: 18 operacoes, 21 TCs"]
    M4["Marco 4 - Painel do Administrador, LGPD, E2E Playwright e Carga k6: 43 operacoes, 23 TCs"]

    FE["Dev Front-end (apps/web contra prism mock na semana)"]
    BE["Dev Back-end (apps/api + PostgreSQL 18 real)"]
    GATE["Gate de Sexta (prism proxy --errors + TCs do Marco + DoD)"]

    M0 --> M1
    M1 --> M2
    M2 --> M3
    M3 --> M4

    M0 -.-> FE
    M0 -.-> BE
    FE --> GATE
    BE --> GATE
```

### 2.2 Tabela-Resumo de Operações OpenAPI e Casos de Teste por Marco

Todas as **98 operações** declaradas em [`packages/contrato/openapi.yaml`](../packages/contrato/openapi.yaml) e todos os **89 casos de teste** de [`requisitos/casos-de-teste.md`](requisitos/casos-de-teste.md) estão distribuídos entre os 5 Marcos sem sobra nem duplicação:

| Marco | Semana | Foco da Entrega | Operações OpenAPI | Acumulado OpenAPI | Casos de Teste (`TC-*`) | Acumulado `TC-*` |
|---|---|---|---:|---:|---:|---:|
| **Marco 0** | Semana 1 | Fundação do monorepo, PostgreSQL 18 (2 papéis), `@loja/contrato`, esqueletos Web/API e CI | **0** *(infra + mock das 98)* | 0 / 98 | **0** *(checks de infra + contrato)* | 0 / 89 |
| **Marco 1** | Semana 2 | Auth BFF (`__Host-`), Conta base/Endereços, Catálogo público, Imagens WebP, Frete e CEP | **23** | 23 / 98 | **18** (`TC-CAT-01..06`, `TC-CON-01..12`) | 18 / 89 |
| **Marco 2** | Semana 3 | Carrinho + união, Checkout linear, Pedido atômico, Pagamentos, Webhook HMAC, Outbox + SSE, Expiração | **14** | 37 / 98 | **27** (`TC-CAR-01..05`, `TC-PED-01..08,10,11`, `TC-PAG-01..05`, `TC-SIS-01..05,07,08`) | 45 / 89 |
| **Marco 3** | Semana 4 | Pós-venda, Cancelamento + Estorno + Reintento, Lista de Desejos, Avaliações, Notificações REST e Operador Logístico | **18** | 55 / 98 | **21** (`TC-CAR-06`, `TC-PED-09`, `TC-PAG-06..07`, `TC-CAN-01..05`, `TC-AVA-01..02`, `TC-NOT-01..03`, `TC-LOG-01..05`, `TC-SIS-06`, `TC-LEG-02`) | 66 / 89 |
| **Marco 4** | Semana 5 | Painel do Administrador completo, LGPD (exportação/exclusão/consentimento), Institucional, CSP, Playwright + axe e Carga k6 | **43** | **98 / 98** | **23** (`TC-AVA-03`, `TC-ADM-01..14`, `TC-LEG-01,03..05`, `TC-SEG-01..04`) | **89 / 89** |
| **Total** | **5 semanas** | **MVP completo e auditado** | **98** | **100%** | **89** | **100%** |

> **Nota sobre verificações transversais incrementais:** embora `TC-SEG-01` (BOLA/IDOR), `TC-SEG-02` (Mass Assignment), `TC-SEG-03` (RBAC + matriz das 36 transições) e `TC-SEG-04` (validação OpenAPI 3.1 / RFC 9457 / paginação) tenham fechamento integral no **Marco 4** (quando 100% das 98 rotas existem), cada gate semanal dos Marcos 0 a 3 já executa a parcela correspondente às rotas entregues naquele Marco (por exemplo, posse Cliente A × B em Endereços no Marco 1, Mass Assignment em Pedido no Marco 2 e matriz das 36 transições de `RN-PED-08` no Marco 3).

---

## 3. Calendário Semanal, Governança de Contrato e Critérios Globais (DoR / DoD)

### 3.1 Rito Semanal (Segunda a Sexta)

| Dia | Rito | Dev Front-end (`apps/web`) | Dev Back-end (`apps/api`) | Artefato / Saída do Dia |
|---|---|---|---|---|
| **Segunda-feira** | **Dia do Contrato e Refinamento (60 min)** | Revisa operações do Marco no `openapi.yaml`, confere exemplos e códigos RFC 9457, sobe `pnpm --filter @loja/contrato mock`. | Revisa migrações manuais, constraints SQL e regras puras do Marco; valida exemplos/schemas do `openapi.yaml`. | Eventuais ajustes contratuais fechados via PR aprovado por ambos (`CODEOWNERS`), tipos `@loja/contrato` sincronizados. |
| **Terça-feira** | **Desenvolvimento Paralelo — Fatias Core** | Implementa schemas Zod 4, serviços `lib/<recurso>.ts`, rotas e Server Components consumindo `prism mock` (`API_BASE_URL=http://localhost:4010`). | Escreve migrações manuais (`ecommerce_owner`), entidades TypeORM (`synchronize: false`), módulo de domínio puro e testes unitários Jest. | Primeiras fatias verticais em PRs pequenos com CI verde. |
| **Quarta-feira** | **Desenvolvimento Paralelo — Mutações e Borda** | Implementa Server Actions / Route Handlers, estados de erro (`lib/erros-api.ts`), carregamento/vazio/erro e testes Vitest. | Implementa controllers, services transacionais, guards RBAC, testes ponta a ponta da API contra PostgreSQL 18 real. | Sincronização de meio de semana (15 min) verificando desvios de borda ou bloqueios. |
| **Quinta-feira** | **Integração Antecipada e Congelamento** | Aponta `apps/web` localmente para `apps/api` via `prism proxy --errors` nas rotas já prontas; ajusta detalhes visuais (`360 px` / `1280 px`). | Conclui testes de concorrência/idempotência/segurança da API e revisa PRs pendentes do Front-end. | Todos os PRs do Marco abertos até o fim do dia com CI verde. |
| **Sexta-feira** | **Gate de Integração Semanal e Aceite** | Executa jornada completa no navegador contra `prism proxy --errors`, roda testes Playwright/axe do Marco e valida checklist de aceite. | Mantém `apps/api` conectada ao PostgreSQL 18 real sob `prism proxy --errors`, acompanha logs JSON com `X-Correlation-Id` e executa TCs da API. | Gate verde (zero violações Prism), DoD do Marco assinado e base pronta na `main` para o próximo Marco. |

### 3.2 Regra de Mudança de Contrato (`ADR-0001`, `ADR-0004`, `RNF-MAN-01`, `RNF-MAN-03`)

1. **Contrato antes do código (`RNF-MAN-01`):** nenhuma rota HTTP, parâmetro, campo de DTO ou `codigo` de erro RFC 9457 pode ser implementado em `apps/api` ou consumido em `apps/web` sem antes estar especificado em `packages/contrato/openapi.yaml`.
2. **Aprovação dupla obrigatória (`CODEOWNERS`, `RNF-MAN-03`):** qualquer PR que modifique arquivos em `packages/contrato/` ou `docs/contrato/` exige aprovação explícita de **ambos os desenvolvedores** (`@GUSTAVOHOOO` e `@maiocacedo`: o autor é um dos donos e o outro aprova) na proteção da branch `main`.
3. **Passos obrigatórios em todo PR de contrato:**
   - Editar `packages/contrato/openapi.yaml` (e `docs/contrato/dtos.md` quando mudar DTO ou código de erro).
   - Executar `pnpm --filter @loja/contrato lint` (Redocly sem erros, `RNF-COM-03`).
   - Executar `pnpm --filter @loja/contrato generate` para atualizar os tipos TypeScript de `@loja/contrato`.
   - Verificar que `git diff --exit-code packages/contrato/` (no CI após geração) e `pnpm typecheck` em `apps/web` e `apps/api` passam sem erro.
   - Comunicar no PR o impacto nas fatias em andamento para que o outro desenvolvedor faça `git pull` antes de continuar.

### 3.3 Definition of Ready (DoR) Global

Uma fatia vertical (`Mx-FE-nn` ou `Mx-BE-nn`) só entra em execução quando:

- [ ] Todas as operações HTTP envolvidas existem em `packages/contrato/openapi.yaml` com exemplos válidos no `prism mock` (`RNF-COM-04`) e tipos gerados em `@loja/contrato`.
- [ ] Regras de negócio (`RN-*`), casos de uso (`UC-*`), requisitos (`RNF-*`) e protótipo de referência em `docs/prototipos/` (para telas) estão vinculados na tabela do Marco.
- [ ] As dependências do Marco anterior estão integradas na `main` com CI verde.
- [ ] Para fatias de banco/domínio: constraints, índices e papéis (`ecommerce_owner` vs `ecommerce_app`) conferidos em `docs/modelo-de-dados.md` e `docs/guia-desenvolvimento.md`.

### 3.4 Definition of Done (DoD) Global

Uma fatia vertical (e o Marco como um todo) só é considerada concluída quando:

- [ ] **Contrato validado:** zero divergências no `prism proxy --errors` (`RNF-MAN-02`), zero rotas fora do OpenAPI (`RNF-MAN-01`), erros 100% em `application/problem+json` RFC 9457 com `correlationId` (`RNF-COM-02`, `RNF-MAN-07`).
- [ ] **Qualidade e CI verde (`RNF-MAN-04`):** `pnpm lint`, `pnpm typecheck`, `pnpm test` (Vitest + Jest), `pnpm --filter api test:e2e` (PostgreSQL 18 real) e `pnpm audit --audit-level=high` verdes na `main`.
- [ ] **Segurança e dados:** entrada estrita (`additionalProperties: false` / `ValidationPipe` recusando campos extras, `RNF-SEG-03`), RBAC + posse conferidos no servidor (`RNF-SEG-01`, `RNF-SEG-02`), zero segredos no Git ou `NEXT_PUBLIC_*` (`RNF-SEG-23`), migrações manuais com `synchronize: false` (`ADR-0011`, `RNF-MAN-06`).
- [ ] **Front-end e acessibilidade (quando há UI):** fiel aos tokens de `DESIGN.md` (Claro e Escuro), quatro estados de tela (`loading.tsx`, vazio, dados, `error.tsx` com retry; `API-09`..`11`), zero rolagem horizontal em `360 px` e `1280 px` (`RNF-INT-02`), alvos ≥ `48 × 48 px` (`RNF-INT-03`), zero violações WCAG 2.2 AA no axe (`RNF-INT-01`) e vocabulário conforme `GLOSSARY.md`.
- [ ] **Casos de teste do Marco:** todos os `TC-*` atribuídos ao Marco executados e aprovados no gate de sexta-feira.

---

## 4. Mapa de Protótipos (`docs/prototipos/`) por Marco

Todos os **13 arquivos HTML** validados na Fase 2 (`docs/prototipos/index.html`) alimentam diretamente as fatias do Dev Front-end:

| Protótipo (`docs/prototipos/`) | Jornada | Marco de Implementação | Rotas correspondentes em `apps/web` |
|---|---|---|---|
| `index.html` (+ `assets/tokens.css`, `assets/tema.js`, `_base.html`) | Índice / Design System | **Marco 0** | `app/globals.css`, `app/layout.tsx`, vitrine interna do design system (`DEC-12`) |
| `home.html` | 1. Home e Busca | **Marco 1** *(rodapé/contato finalizados no M4)* | `/`, `/contato` |
| `listagem.html` | 2. Listagem facetada | **Marco 1** | `/busca`, `/categorias/[slug]` |
| `pdp.html` | 3. PDP e Comparador | **Marco 1** | `/produtos/[slug]` |
| `comparar.html` | 3. PDP e Comparador | **Marco 1** | `/comparar` |
| `carrinho.html` | 4. Carrinho e Cupom | **Marco 2** | `/carrinho` |
| `checkout.html` | 5. Checkout linear (4 etapas) | **Marco 2** | `/checkout` |
| `confirmacao.html` | 5. Checkout linear e Confirmação | **Marco 2** | `/checkout/[pedidoId]/pagamento`, `/pedidos/[id]/comprovante` |
| `pedidos.html` | 6. Meus Pedidos e Notificações SSE | **Marco 3** | `/pedidos`, `/lista-desejos`, `/avaliacoes` |
| `pedido-detalhe.html` | 6. Meus Pedidos e Notificações SSE | **Marco 3** | `/pedidos/[id]` |
| `notificacoes.html` | 6. Meus Pedidos e Notificações SSE | **Marco 3** *(canal SSE criado no M2)* | `/notificacoes`, `/operacao/notificacoes`, `/admin/notificacoes` |
| `operador.html` | 7. Fila do Operador Logístico | **Marco 3** | `/operacao/pedidos`, `/operacao/pedidos/[id]` |
| `admin.html` | 8. Painel do Administrador | **Marco 4** | `/admin`, `/admin/categorias`, `/admin/produtos/*`, `/admin/cupons/*`, `/admin/frete`, `/admin/contas-internas`, `/admin/pedidos/*`, `/admin/ocorrencias/*`, `/admin/avaliacoes` |

> **Telas sem protótipo HTML isolado (seguem `_base.html` + `DESIGN.md` + `docs/frontend.md`):** telas de autenticação (`/login`, `/cadastro`, `/verificar-email`, `/recuperar-senha`, `/trocar-senha-obrigatoria`), gestão de conta (`/conta`, `/enderecos`), páginas técnicas (`/acesso-negado`, `not-found.tsx`, `error.tsx`) e `/contato` herdam integralmente o layout, tokens, formulários e estados de `_base.html` e `DESIGN.md`.

---

## 5. Marco 0 — Fundação

### 5.1 Objetivo, Entradas e Dependências

- **Objetivo:** inaugurar o código do monorepo `pnpm` com infraestrutura reproduzível em até 3 comandos (`RNF-FLX-01`), PostgreSQL 18 com dois papéis (`ecommerce_owner` e `ecommerce_app`, `D-70`), Mailpit, pacote `@loja/contrato` gerando tipos e servindo `prism mock`, esqueletos funcionais de `apps/api` e `apps/web`, `CODEOWNERS` e pipeline inicial do GitHub Actions verde.
- **Entradas obrigatórias:** `docs/guia-desenvolvimento.md`, `DESIGN.md`, `docs/prototipos/assets/tokens.css`, `docs/frontend.md`, `docs/modelo-de-dados.md`, `packages/contrato/openapi.yaml`, `docs/adr/0001..0011`.
- **Dependências:** conclusão da Fase 2 (já commitada na `main`). Nenhum marco anterior de código.

### 5.2 Backlog do Dev Front-end (`apps/web`)

| ID | Fatia vertical / Entrega | Vínculos (UC / RN / RNF / D / ADR) | Protótipo / Referência |
|---|---|---|---|
| `M0-FE-01` | Inicializar `apps/web` com Next.js 16 App Router (TypeScript estrito, Tailwind v4, ESLint, alias `@/*`, sem `src/`), executar `npx shadcn@latest init -b base -t next` preservando `@base-ui/react` em `components/ui/`, e remover `cacheComponents`, `partialPrefetching` e quaisquer flags `experimental.*` de `next.config.ts`. | `STACK-01`, `STACK-02`, `DEC-10`, `DEC-11`, `ADR-0002`, `ADR-0004` | `DESIGN.md` §3 e §5 |
| `M0-FE-02` | Implementar `apps/web/.env.example`, `lib/env.ts` com validação Zod 4 (`API_BASE_URL`, `APP_BASE_URL`, `COOKIE_SECRET`, `BFF_PROXY_SHARED_SECRET`, `SSE_MOCK_ENABLED`, bloqueio explícito de `NEXT_PUBLIC_API_URL`) e `instrumentation.ts` falhando com código `1` na subida se faltar variável. | `PROD-01`, `API-08`, `RNF-FLX-02`, `RNF-SEG-23` | `docs/guia-desenvolvimento.md` §2.1 e §2.3 |
| `M0-FE-03` | Configurar `headers()` de segurança em `next.config.ts` (`X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, HSTS em produção HTTPS) e `proxy.ts` base gerando `nonce` CSP em modo `Content-Security-Policy-Report-Only`. | `PROD-02`, `PROD-03`, `RNF-SEG-19`, `ADR-0002` | `docs/frontend.md` §2 e §10.2 |
| `M0-FE-04` | Aplicar tokens claro/escuro OKLCH de `DESIGN.md` em `app/globals.css` (`.root { isolation: isolate; }`, `body { position: relative; }`), fontes `DM Sans` + `JetBrains Mono` via `next/font`, alternador de tema Claro/Escuro/Sistema sem FOUC, `lib/formatar.ts` (centavos BRL e datas `America/Sao_Paulo`) e páginas globais (`not-found.tsx`, `error.tsx`, `global-error.tsx`, `/acesso-negado`). | `RNF-ADQ-05`, `RNF-ADQ-06`, `RNF-INT-01`, `RNF-INT-02`, `RNF-INT-03`, `CSS-12`, `CSS-14`, `D-35`, `D-37` | `DESIGN.md` §2–§4; `docs/prototipos/index.html`, `_base.html`, `assets/tokens.css`, `assets/tema.js` |
| `M0-FE-05` | Criar rota interna de vitrine do design system (`DEC-12`, somente dev) validando primitivos `shadcn/ui` sobre Base UI em Claro/Escuro + base do cliente HTTP `lib/api.ts` (`server-only`) importando tipos de `@loja/contrato` com propagação de `X-Correlation-Id` e `lib/api-error.ts`. | `DEC-12`, `API-01`, `API-17`, `RNF-COM-02`, `RNF-MAN-01`, `RNF-MAN-07`, `D-39` | `DESIGN.md` §5; `docs/prototipos/index.html` |
| `M0-FE-06` | Configurar suítes base de Vitest + Testing Library (`__tests__/`) e Playwright + `@axe-core/playwright` (`e2e/`), com testes de fumaça de `lib/env.ts`, `lib/formatar.ts` e renderização sem erro em `360 px` e `1280 px`. | `DEC-06`, `PROD-08`, `PROD-11`, `D-35`, `D-38`, `RNF-MAN-05` | `docs/frontend.md` §10.4 |

### 5.3 Backlog do Dev Back-end (`apps/api`, `packages/contrato`, `infra/`)

| ID | Fatia vertical / Entrega | Vínculos (UC / RN / RNF / D / ADR) | Protótipo / Referência |
|---|---|---|---|
| `M0-BE-01` | Configurar raiz do monorepo `pnpm` (`package.json` com `packageManager`, `pnpm-workspace.yaml` sem Turborepo, scripts raiz `dev`, `lint`, `typecheck`, `test`, `postinstall` gerando `.env` ausentes e tipos de `@loja/contrato`), `.gitignore`, `.github/CODEOWNERS` protegendo `/packages/contrato/` e `.github/pull_request_template.md`. | `ADR-0004`, `RNF-FLX-01`, `RNF-MAN-03`, `RNF-SEG-23`, `D-29` | `docs/guia-desenvolvimento.md` §1 e §6 |
| `M0-BE-02` | Configurar `packages/contrato/package.json` (`@loja/contrato`) com scripts `lint` (`redocly lint`), `generate` (`openapi-typescript`), `mock` (`prism mock -p 4010`) e `proxy` (`prism proxy ... http://localhost:3001/v1 -p 4010 --errors`), garantindo geração reproduzível de tipos. | `ADR-0001`, `ADR-0004`, `RNF-COM-03`, `RNF-COM-04`, `RNF-MAN-01`, `RNF-MAN-02` | `packages/contrato/openapi.yaml` |
| `M0-BE-03` | Criar `docker-compose.yml` (`postgres:18-alpine` + `axllent/mailpit`) e `infra/postgres/init/01-papeis.sql` criando os papéis `ecommerce_owner` (dono do esquema) e `ecommerce_app` (somente DML), extensões (`citext`, `unaccent`, `pg_trgm`, `btree_gist`) e `ALTER DEFAULT PRIVILEGES`. | `D-04`, `D-29`, `D-64`, `D-70`, `ADR-0011`, `RNF-SEG-21`, `RNF-FLX-01` | `docs/guia-desenvolvimento.md` §3 |
| `M0-BE-04` | Inicializar esqueleto `apps/api` (NestJS + TypeORM com `synchronize: false`, `rawBody: true`, prefixo global `/v1`, sem CORS), `apps/api/.env.example`, validação estrita de `.env` na subida com Zod (`DATABASE_URL_MIGRATIONS` ≠ `DATABASE_URL_API`) e estrutura de 10 módulos alinhados a `D-68` (`auth`, `conta`, `catalogo`, `carrinho`, `pedidos`, `pagamentos`, `logistica`, `notificacoes`, `administracao`, `integracoes`). | `ADR-0002`, `ADR-0011`, `D-30`, `D-68`, `D-70`, `RNF-FLX-02`, `RNF-MAN-06`, `RNF-SEG-19`, `RNF-SEG-23` | `docs/guia-desenvolvimento.md` §2.2 e §2.3 |
| `M0-BE-05` | Implementar infraestrutura transversal da API: middleware de `X-Correlation-Id`, logger JSON Pino com `redact` automático (senhas, tokens, cookies, cartão), `ValidationPipe` global recusando campos extras (`forbidNonWhitelisted: true`), filtro global de exceções em Problem Details RFC 9457 (sem stack/SQL em produção) e estrutura inicial de migrações TypeORM (`db:migrate` usando `DATABASE_URL_MIGRATIONS`) criando `DOMAIN`s e funções (`portugues_sem_acento`, `f_unaccent`, `definir_atualizado_em`, `impedir_alteracao`). | `D-39`, `RNF-COM-02`, `RNF-MAN-06`, `RNF-MAN-07`, `RNF-SEG-03`, `RNF-SEG-15`, `RNF-SEG-22`, `RNF-SEG-24` | `docs/modelo-de-dados.md` §1 |
| `M0-BE-06` | Configurar `.github/workflows/ci.yml` executando `pnpm install --frozen-lockfile`, `pnpm audit --audit-level=high`, `redocly lint`, conferência de diff zero em `packages/contrato/`, `pnpm lint`, `pnpm typecheck`, inicialização dos 2 papéis no PostgreSQL 18 de serviço, `db:migrate`, `pnpm test` e `pnpm --filter api test:e2e`. | `D-29`, `RNF-COM-03`, `RNF-MAN-01`, `RNF-MAN-04`, `RNF-SEG-23` | `docs/guia-desenvolvimento.md` §6.5 |

### 5.4 Operações OpenAPI Entregues no Marco 0

- **Operações HTTP de domínio implementadas em `apps/api`: `0` de `98`.**
- Conforme `RNF-MAN-01` ("zero rotas na API que não estão no contrato"), `apps/api` não expõe rotas fora de `packages/contrato/openapi.yaml` (nem rotas `/dev` ou `/health` não declaradas). A prontidão no Marco 0 é verificada pelo `pg_isready` do PostgreSQL 18, `/livez` do Mailpit, inicialização limpa do processo NestJS na porta `3001` respondendo RFC 9457 com `X-Correlation-Id` para rota desconhecida e subida do `prism mock` na porta `4010` cobrindo todas as **98 operações** do contrato para desbloquear o Front-end no Marco 1.

### 5.5 Casos de Teste e Verificações de Aceite do Marco 0

- **Casos de Teste `TC-*` fechados neste Marco:** `0` de `89` *(execução parcial de `TC-SEG-04`: validação OpenAPI 3.1 + RFC 9457 base)*.
- **Verificações obrigatórias de fundação:**
  - Inspeção de `pg_roles`, `pg_extension`, `uuidv7()`, `has_schema_privilege('ecommerce_app', 'public', 'CREATE') = false` e teste negativo `CREATE TABLE` como `ecommerce_app` (`docs/guia-desenvolvimento.md` §3.4, `D-70`, `RNF-SEG-21`).
  - Teste de falha explícita (`exit code !== 0`) ao remover `JWT_SECRET` de `apps/api` ou `API_BASE_URL` de `apps/web` e ao definir `NEXT_PUBLIC_API_URL` (`RNF-FLX-02`, `API-08`).
  - Conferência de resposta `404` em `application/problem+json` com `correlationId` ecoando `X-Correlation-Id` enviado pelo BFF (`RNF-COM-02`, `RNF-MAN-07`).

### 5.6 Gate de Integração Semanal e Checklist de Aceite (DoD do Marco 0)

Comandos do gate:

```bash
pnpm install --frozen-lockfile
docker compose up -d
pnpm --filter @loja/contrato lint
pnpm --filter @loja/contrato generate && git diff --exit-code packages/contrato/
pnpm --filter api db:migrate
pnpm lint && pnpm typecheck && pnpm test
pnpm --filter @loja/contrato mock # valida subida sem erros (RNF-COM-04)
```

- [ ] Clone limpo sobe PostgreSQL 18 (2 papéis confirmados via SQL), Mailpit, `apps/api` (`:3001`) e `apps/web` (`:3000`) em até 3 comandos (`RNF-FLX-01`).
- [ ] `packages/contrato` passa no `redocly lint`, gera tipos sem diff e sobe `prism mock` respondendo exemplos válidos (`RNF-COM-03`, `RNF-COM-04`).
- [ ] `apps/web` inicializado sem `src/`, sem `cacheComponents`/`experimental.*` (`DEC-10`), com tokens de `DESIGN.md` e `headers()` de segurança (`PROD-02`).
- [ ] `apps/api` com `synchronize: false` (`ADR-0011`), sem CORS (`RNF-SEG-19`), validando `.env` na subida e logando JSON com `X-Correlation-Id` (`D-39`).
- [ ] `.github/CODEOWNERS` ativo em `packages/contrato/` (`RNF-MAN-03`) e GitHub Actions verde na `main` (`RNF-MAN-04`).

### 5.7 Riscos e Mitigação (Marco 0)

| Risco | Impacto | Mitigação |
|---|---|---|
| Volume antigo do PostgreSQL impede `01-papeis.sql` de executar na máquina de um dos devs. | Falha de permissão ou ausência de extensões (`pg_trgm`, `citext`, `btree_gist`). | Documentar e testar `docker compose down -v && docker compose up -d` + consulta SQL de verificação no gate (`guia-desenvolvimento.md` §3.4 e §7.2). |
| Template `create-next-app` do Next.js 16 ativar `cacheComponents: true` ou `src/`. | Quebra da política explícita de `fetch` cache/tags (`DEC-10`) e divergência da árvore `STACK-05`. | Revisar `next.config.ts` e `tsconfig.json` no PR `M0-FE-01` antes do merge. |
| Prism ignorar o prefixo `/v1` de `servers[0].url` e gerar URLs duplicadas (`/v1/v1/...`). | BFF quebra ao alternar entre `prism mock` (`:4010`) e API real (`:3001/v1`). | Padronizar `API_BASE_URL` com `/v1` na API real e sem `/v1` no Prism, concatenando caminhos relativos sem prefixo em `lib/api.ts` (`frontend.md` §11.2). |

---

## 6. Marco 1 — Auth BFF + Catálogo

### 6.1 Objetivo, Entradas e Dependências

- **Estado atual (em andamento):** as migrações manuais `1764374400000-ContaESessoes.ts`, `1764374401000-CatalogoEFrete.ts` e `1764374402000-Cupons.ts` estão no escopo do Marco 1. As consultas públicas de CEP e Categorias, as rotas de Auth e as sete operações de Conta e Endereços estão implementadas. Cadastro, verificação de e-mail e recuperação de senha usam SMTP; o guard global de autenticação/RBAC também está integrado. A nova fatia implementa as seis operações restantes de Catálogo/Frete: busca, detalhe e comparação de Produtos, Avaliações públicas, entrega de imagens WebP e cálculo de Frete. Com essa entrega, ficam implementadas as 23 operações HTTP previstas para o Marco 1 e Catálogo/Frete conclui sua parte do escopo. O seed padrão e o limite global de requisições completam o escopo do backend. O BFF está integrado a login, renovação, logout, troca obrigatória de senha e leitura da Conta. O gate completo segue em andamento.
- **Objetivo:** entregar o núcleo completo de autenticação segura via BFF (cookies `__Host-`, renovação rotativa com janela de 10 s `D-48`, verificação de `sessao_id` por requisição `D-49`, bloqueio de 15 min e troca obrigatória de senha no primeiro acesso `D-51`), gestão de Conta e Endereços de Entrega (ViaCEP + fallback manual `D-24`), e toda a vitrine pública de Catálogo (Home, busca full-text + `pg_trgm`, listagem facetada na URL, PDP, cálculo local de Frete por CEP, Comparador de até 4 Produtos e proxy de imagens WebP em `/imagens/[arquivo]`).
- **Entradas obrigatórias:** Marco 0 integrado na `main`; `docs/casos-de-uso/01-catalogo-e-carrinho.md` e `02-conta.md`; `docs/guia-desenvolvimento.md` §4 (seed padrão); protótipos `home.html`, `listagem.html`, `pdp.html` e `comparar.html`.
- **Dependências:** Marco 0 concluído (`@loja/contrato`, `01-papeis.sql`, `lib/api.ts`, `proxy.ts`, Mailpit e CI).

### 6.2 Backlog do Dev Front-end (`apps/web`)

| ID | Fatia vertical / Entrega | Vínculos (UC / RN / RNF / D / ADR) | Protótipo / Referência |
|---|---|---|---|
| `M1-FE-01` | Implementados `lib/api.ts`, o dicionário dos 63 códigos RFC 9457, `lib/tratar-erro.ts`, `lib/cookie.ts`, `lib/auth.ts` e `lib/dal.ts`. A DAL consulta `GET /conta` com `no-store` e memoiza a leitura por renderização com `cache()`. O BFF usa `__Host-` em HTTPS e a configuração local permite `dev_` em HTTP. | `API-01`..`19`, `AUTH-01`..`14`, `D-02`, `D-03`, `D-48`, `D-49`, `ADR-0002`, `ADR-0010`, `RNF-SEG-11`, `RNF-COM-02` | `docs/frontend.md` §5 e §9 |
| `M1-FE-02` | Implementados proxy com checagem otimista e renovação proativa, Route Handler `/sessao-expirada` com retorno interno validado, Server Action `sair()` e redirecionamentos para acesso negado e troca obrigatória. A DAL recebe o novo cookie na mesma renderização. | `UC-CON-03`, `UC-CON-05`, `RN-CON-05`, `RN-CON-09`, `AUTH-01`, `AUTH-06`, `AUTH-09`, `AUTH-13`, `D-48`, `D-51`, `RNF-SEG-11`, `RNF-SEG-12` | `docs/frontend.md` §5.2–§5.4 |
| `M1-FE-03` | Integrados login, troca obrigatória, cadastro com CPF e consentimento desmarcado por padrão, confirmação e reenvio de e-mail, solicitação de recuperação e redefinição. As ações usam validação Zod no servidor e o reenvio respeita o prazo informado pela API. | `UC-CON-01`..`04`, `RN-CON-01`..`13`, `RN-LEG-06`, `FORM-01`..`19`, `RNF-SEG-08`, `RNF-SEG-13`, `RNF-INT-04`..`06`, `RNF-INT-15` | `DESIGN.md` + `_base.html` |
| `M1-FE-04` | A Conta permite editar os dados e trocar a senha mantendo a sessão atual (`D-41`). Clientes podem cadastrar, editar, excluir e definir o padrão entre até 5 Endereços de Entrega. ViaCEP preenche os dados disponíveis e mantém o formulário editável em caso de `503 SERVICO_CEP_INDISPONIVEL`. | `UC-CON-06`, `UC-CON-07`, `RN-CON-08`, `RN-CON-09`, `RN-FRT-05`, `RN-FRT-06`, `D-24`, `D-33`, `D-41`, `RNF-CON-10`, `RNF-SEG-01` | `DESIGN.md` + `_base.html` |
| `M1-FE-05` | Construir layout `(loja)`, Home (`/`), busca (`/busca`) e listagem por Categoria (`/categorias/[slug]`): barra de busca com redirecionamento por nome exato de Categoria, filtros facetados refletidos na URL (Categoria, marca, preço, nota média, "em Estoque", sem Especificação), ordenação, paginação explícita (sem rolagem infinita), Card de Produto (`DESIGN.md` §6) e `loading.tsx`/`error.tsx`. | `UC-CAT-01`, `RN-CAT-01`, `RN-CAT-08`, `RN-CAT-10`, `RN-PRC-03`, `D-20`, `D-30`, `ROTA-14`, `RNF-DES-01`, `RNF-INT-14`, `RNF-ADQ-05` | `docs/prototipos/home.html`, `listagem.html` |
| `M1-FE-06` | Construir PDP (`/produtos/[slug]`), proxy de imagens WebP (`/imagens/[arquivo]/route.ts` com `Cache-Control: immutable`) e Comparador (`/comparar`): Galeria e Zoom (até 8 WebP), preço à vista em destaque + Promoção riscada + tabela de parcelas até 12x (`≥ R$ 50,00`), cálculo de Frete por CEP antes do login, Especificações expandidas no desktop / acordeões no mobile, garantias legal (90 dias) + contratual, Avaliações visíveis paginadas, estados "Produto indisponível" e "Esgotado", e Tabela Comparativa de 2 a 4 Produtos da mesma Categoria (seleção no navegador `D-21`). | `UC-CAT-02`, `UC-CAT-03`, `RN-CAT-08`, `RN-CAT-09`, `RN-CAT-11`, `RN-FRT-01`..`05`, `RN-PAG-02`, `RN-PAG-10`, `RN-AVA-04`, `RN-LEG-02`, `RN-LEG-03`, `D-07`, `D-13`, `D-21`, `D-22`, `RNF-INT-09`, `RNF-DES-07` | `docs/prototipos/pdp.html`, `comparar.html` |

### 6.3 Backlog do Dev Back-end (`apps/api`)

| ID | Fatia vertical / Entrega | Vínculos (UC / RN / RNF / D / ADR) | Protótipo / Referência |
|---|---|---|---|
| `M1-BE-01` | Migrações manuais no PostgreSQL 18, com `synchronize: false` e execução como `ecommerce_owner`: `1764374400000-ContaESessoes.ts` cria Usuários (com consentimento atual em `usuarios`), tokens de renovação agrupados por `sessao_id`, tokens de verificação e recuperação, tentativas de login e Endereços de Entrega; `1764374401000-CatalogoEFrete.ts` cria as tabelas de Catálogo, Estoque, Frete e Avaliações, além das 10 Regiões de Frete e da linha de `configuracoes_loja`; `1764374402000-Cupons.ts` cria `cupons` para a cotação pública. `faixas_frete` é criada sem faixas; os dados vêm do seed padrão. Em `movimentacoes_estoque.pedido_id`, um `CHECK` temporário impede referência prematura; a migração do Marco 2 que criar Pedidos deve substituí-lo pela FK para `pedidos(id)`. Manter `CHECK`, `EXCLUDE USING gist`, índices, gatilhos e `REVOKE`s do papel `ecommerce_app` previstos neste recorte. Histórico de alterações de consentimento fica para a futura `auditoria`. | `ADR-0011`, `D-64`, `D-65`, `D-70`, `RN-CAT-01`..`08`, `RN-EST-01`, `RN-EST-02`, `RN-FRT-01`, `RN-FRT-02`, `RNF-CON-03`, `RNF-MAN-06`, `RNF-SEG-21` | `docs/modelo-de-dados.md`; `docs/guia-desenvolvimento.md` §3.3 |
| `M1-BE-02` | Implementar o módulo `Auth` (`POST /v1/auth/*`): Argon2id (`m=19456,t=2,p=1`), normalização Unicode NFC + lista de senhas vazadas (8–64 Cliente, 12–64 interna), validação de CPF, não enumeração com tempo constante (`≤ 50 ms`), bloqueio de 15 min após 5 falhas (`RN-CON-10`), JWT 15 min (`typ: at+jwt`, `iss`, `aud`, `sessao_id` checado no banco a cada requisição `D-49`), refresh opaco 7 dias (SHA-256) com rotação e janela de tolerância de 10 s (`D-48`). A nova fatia de cadastro, verificação/reenvio de e-mail e solicitação/confirmação de recuperação implementa `POST /v1/auth/cadastro`, `/verificacao-email`, `/verificacao-email/reenvio`, `/recuperacao-senha` e `/recuperacao-senha/confirmacao`, integrados ao SMTP. A validação cobriu conflitos uniformes no cadastro, consumo exclusivo dos links, invalidação de outros links e revogação da sessão anterior ao redefinir a senha. | `UC-CON-01`..`05`, `RN-CON-01`..`13`, `D-01`, `D-02`, `D-04`, `D-33`, `D-41`, `D-47`, `D-48`, `D-49`, `D-51`, `ADR-0010`, `RNF-SEG-02`, `RNF-SEG-07`..`10`, `RNF-SEG-13`, `RNF-SEG-14` | `packages/contrato/openapi.yaml` (tag Autenticação) |
| `M1-BE-03` | Módulo `Integrações`: serviço SMTP configurado com `SMTP_HOST`, `SMTP_PORT` e `SMTP_FROM`, usando `APP_BASE_URL` validada para compor links de verificação (`/verificar-email?token=...`) e recuperação (`/recuperar-senha?token=...`) sem confiar em `Host`; mensagens em texto pt-BR e limites de timeout definidos. O serviço é usado pela fatia de cadastro e recuperação. A consulta ViaCEP com timeout efetivo de 3 s e `503 SERVICO_CEP_INDISPONIVEL` também está implementada. O guard global `AcessoGuard` está integrado: exige sessão válida, nega por padrão, respeita `@Publico()` e `@Papeis()` e bloqueia com `403 TROCA_SENHA_OBRIGATORIA`, salvo rotas explicitamente liberadas. A API aplica 300 requisições por minuto por Usuário autenticado ou IP, com janela móvel em memória por processo. A API aceita um único IP em `X-Forwarded-For` quando `X-BFF-Proxy-Secret` coincide com `BFF_PROXY_SHARED_SECRET`. Responde `429 LIMITE_REQUISICOES_EXCEDIDO` e `Retry-After` ao exceder o limite. | `D-04`, `D-24`, `D-52`, `D-68`, `RN-CON-01`, `RN-CON-05`, `RNF-CON-10`, `RNF-SEG-02`, `RNF-SEG-13`, `RNF-SEG-14` | `docs/guia-desenvolvimento.md` §2.2, `packages/contrato/openapi.yaml` (tags Autenticação e Catálogo) |
| `M1-BE-04` | Implementado: módulo `Conta` com sete operações — `GET /v1/conta`, `PATCH /v1/conta`, `PUT /v1/conta/senha`, `GET /v1/conta/enderecos`, `POST /v1/conta/enderecos`, `PATCH /v1/conta/enderecos/{enderecoId}` e `DELETE /v1/conta/enderecos/{enderecoId}`. Conta e troca de senha aceitam `CLIENTE`, `ADMINISTRADOR` e `OPERADOR_LOGISTICO`; durante troca obrigatória, `GET /v1/conta` e `PUT /v1/conta/senha` são permitidos. `POST /v1/auth/logout` também é permitido nessa condição para os três papéis. Endereços são exclusivos de `CLIENTE`, com limite de cinco por titular e promoção automática do endereço mais recente ao remover o padrão. A troca de senha mantém a sessão atual e encerra as outras. Os testes com PostgreSQL 18 cobriram posse e concorrência dos endereços, revogação das demais sessões e a troca obrigatória. | `UC-CON-06`, `UC-CON-07`, `RN-CON-03`, `RN-CON-05`, `RN-CON-08`, `RN-CON-09`, `RN-FRT-05`, `RN-FRT-06`, `RN-LEG-06`, `D-33`, `D-41`, `RNF-SEG-01` | `packages/contrato/openapi.yaml` (tag Conta) |
| `M1-BE-05` | Módulo `Catálogo/Frete` público: `GET /v1/categorias` entrega a árvore de Categorias e Subcategorias, ordenada por `ordem` e desempate estável por `id`; a nova fatia implementa as seis operações restantes: `GET /v1/produtos` com busca full-text `portugues_sem_acento` + `pg_trgm` + filtros + paginação `size ≤ 50`, `GET /v1/produtos/comparacao`, `GET /v1/produtos/{slug}`, `GET /v1/produtos/{produtoId}/avaliacoes`, `GET /v1/imagens/{arquivo}` para servir WebP identificado por UUID e `POST /v1/frete/calcular` por 1º dígito do CEP + faixas de peso. `sharp` faz a conversão para WebP; upload HTTP pertence ao Marco 4. A cotação aplica Cupom ao subtotal com preços vigentes sem consumir uso; o limite de um uso por Cliente depende do Pedido e fica para o Marco 2. Frete grátis somente quando o subtotal após descontos ultrapassa o limiar configurado; o prazo não muda. `GET /v1/cep/{cep}` já está implementado, conforme `security: []` no OpenAPI, com respostas contratuais `200`, `400`, `404` e `503 SERVICO_CEP_INDISPONIVEL`; o serviço limita o timeout efetivo a 3000 ms. As 23 operações HTTP previstas para o Marco 1 estão implementadas. O seed fornece as 40 faixas de peso para desenvolvimento. A integração BFF/Front-end e o gate continuam pendentes. | `UC-CAT-01`..`03`, `RN-CAT-01`, `RN-CAT-08`..`11`, `RN-PRC-03`, `RN-FRT-01`..`05`, `RN-PAG-02`, `RN-AVA-04`, `D-11`, `D-20`..`22`, `D-24`, `D-30`, `RNF-ADQ-07`, `RNF-DES-06`, `RNF-DES-07`, `RNF-FLX-04`, `RNF-MAN-08` | `packages/contrato/openapi.yaml` (tag Catálogo) |
| `M1-BE-06` | Implementado o script idempotente de seed padrão (`pnpm --filter api db:seed` rodando como `ecommerce_owner`): primeiro Administrador via `SEED_ADMIN_EMAIL`/`SEED_ADMIN_TEMP_PASSWORD` (`troca_senha_obrigatoria = true`), Operador Logístico, Clientes A e B verificados + 3 Endereços de Entrega, `configuracoes_loja`, 10 Regiões de Frete (40 faixas), 4 Categorias / 9 Subcategorias, 14 Produtos com imagens WebP em `STORAGE_DIR` e `movimentacoes_estoque` `ENTRADA`, 4 Promoções e 9 Cupons. Produção provisiona somente o Administrador inicial. | `D-10`, `D-11`, `D-19`, `D-51`, `RN-CON-05`, `RN-EST-01`, `RNF-CON-03`, `RNF-FLX-01` | `docs/guia-desenvolvimento.md` §4.1–§4.5 |

### 6.4 Operações OpenAPI Previstas no Marco 1 (23 operações)

| # | Método | Rota (`/v1`) | `operationId` | Quem consome (`apps/web` / ator) |
|---|---|---|---|---|
| 1 | `POST` | `/v1/auth/cadastro` | `cadastrarCliente` | `/cadastro` (Server Action — Visitante) |
| 2 | `POST` | `/v1/auth/login` | `autenticarUsuario` | `/login` (Server Action — Visitante) |
| 3 | `POST` | `/v1/auth/renovacao` | `renovarSessao` | `proxy.ts` / `lib/auth.ts` (BFF interno — Usuário) |
| 4 | `POST` | `/v1/auth/logout` | `encerrarSessao` | Cabeçalho `sair()` (Server Action — Usuário) |
| 5 | `POST` | `/v1/auth/verificacao-email` | `verificarEmail` | `/verificar-email` (Server Action/RSC — Visitante/Cliente) |
| 6 | `POST` | `/v1/auth/verificacao-email/reenvio` | `reenviarVerificacaoEmail` | `/verificar-email`, `/conta`, `/checkout` (Server Action — Cliente) |
| 7 | `POST` | `/v1/auth/recuperacao-senha` | `solicitarRecuperacaoSenha` | `/recuperar-senha` (Server Action — Visitante) |
| 8 | `POST` | `/v1/auth/recuperacao-senha/confirmacao` | `redefinirSenhaPorToken` | `/recuperar-senha` (Server Action — Visitante) |
| 9 | `GET` | `/v1/conta` | `obterMinhaConta` | DAL `verificarSessao()` e `/conta` (Server Component — Usuário) |
| 10 | `PATCH` | `/v1/conta` | `atualizarMinhaConta` | `/conta` (Server Action — Usuário) |
| 11 | `PUT` | `/v1/conta/senha` | `alterarMinhaSenha` | `/conta` e `/trocar-senha-obrigatoria` (Server Action — Usuário) |
| 12 | `GET` | `/v1/conta/enderecos` | `listarEnderecosEntrega` | `/enderecos` e `/checkout` (Server Component — Cliente) |
| 13 | `POST` | `/v1/conta/enderecos` | `criarEnderecoEntrega` | `/enderecos` e `/checkout` (Server Action — Cliente) |
| 14 | `PATCH` | `/v1/conta/enderecos/{enderecoId}` | `atualizarEnderecoEntrega` | `/enderecos` e `/checkout` (Server Action — Cliente) |
| 15 | `DELETE` | `/v1/conta/enderecos/{enderecoId}` | `excluirEnderecoEntrega` | `/enderecos` (Server Action — Cliente) |
| 16 | `GET` | `/v1/categorias` | `listarCategoriasPublicas` | Layout `(loja)`, `/`, `/busca`, `/categorias/[slug]` (Server Component — Público) |
| 17 | `GET` | `/v1/produtos` | `buscarProdutos` | `/`, `/busca`, `/categorias/[slug]` (Server Component — Público) |
| 18 | `GET` | `/v1/produtos/comparacao` | `compararProdutos` | `/comparar` (Server Component — Público) |
| 19 | `GET` | `/v1/produtos/{slug}` | `detalharProduto` | `/produtos/[slug]` (Server Component — Público) |
| 20 | `GET` | `/v1/produtos/{produtoId}/avaliacoes` | `listarAvaliacoesProduto` | `/produtos/[slug]` (Server Component — Público) |
| 21 | `GET` | `/v1/imagens/{arquivo}` | `obterImagemProduto` | `/imagens/[arquivo]` (Route Handler — Público) |
| 22 | `POST` | `/v1/frete/calcular` | `calcularFrete` | `/produtos/[slug]` e `/carrinho` (Server Action — Público) |
| 23 | `GET` | `/v1/cep/{cep}` | `consultarCep` | `/enderecos` e `/checkout` (Server Action — Público, sem autenticação) |

### 6.5 Casos de Teste de Aceitação (`TC-*`) do Marco 1 (18 casos)

| Caso de Teste | Nível | Critério de Aceite no Marco 1 |
|---|---|---|
| `TC-CAT-01` | Ponta a ponta da API | Busca sem acento (`eletronico`/`ELETRÔNICO`), erro de digitação (`notbook`), filtros combinados e exclusão de Produto Desativado. |
| `TC-CAT-02` | Playwright | Nome exato de Categoria, filtros na URL em nova aba, estado vazio com sugestões e `page=999` caindo na última página válida. |
| `TC-CAT-03` | Playwright | PDP com Promoção vigente, preço anterior riscado, parcelas até 12x (`≥ R$ 50,00`), Especificações, garantias e apenas Avaliações visíveis. |
| `TC-CAT-04` | Playwright | Produto Desativado/inexistente → tela "Produto indisponível" com sugestões; Estoque `0` → selo "Esgotado" sem botão de Carrinho. |
| `TC-CAT-05` | Ponta a ponta da API | Cálculo local de Frete por CEP sem ViaCEP (CEP inválido `400`, Região 0 normal e Frete grátis acima de R$ 299,00). |
| `TC-CAT-06` | Playwright | Comparador de 2 a 4 Produtos da mesma Categoria, destaque de diferenças, bloqueio de 5º Produto e aviso para Categoria diferente/Desativado. |
| `TC-CON-01` | Ponta a ponta da API | Validação de CPF, senha 8–64 NFC + lista vazadas, Argon2id (`m=19456,t=2,p=1`) e e-mail de verificação no Mailpit. |
| `TC-CON-02` | Ponta a ponta da API | Não enumeração em cadastro, login e recuperação de senha (diferença de mediana ≤ 50 ms). |
| `TC-CON-03` | Ponta a ponta da API | Verificação de e-mail por token único válido por 24 h (expirado, válido e já verificado). |
| `TC-CON-04` | Ponta a ponta da API | Reenvio de verificação invalida token anterior e limita a 1 envio a cada 60 s (`429`). |
| `TC-CON-05` | Playwright | Cookies `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, sem `Domain`, zero tokens no navegador e redirecionamento por papel. |
| `TC-CON-06` | Ponta a ponta da API | Bloqueio de 15 minutos (`429`) após 5 falhas de entrada em 15 minutos e liberação após o prazo. |
| `TC-CON-07` | Ponta a ponta da API | Renovação rotativa, tolerância de 10 s para abas concorrentes (`D-48`) e revogação imediata (`D-49`) em reuso fora dos 10 s. |
| `TC-CON-08` | Playwright | Primeiro acesso de conta interna (inclusive Administrador do seed `D-51`) bloqueado até trocar senha (`≥ 12` caracteres). |
| `TC-CON-09` | Ponta a ponta da API | Recuperação de senha: 3 links/15 min, validade 30 min, uso único, invalidação dos outros links (`D-47`) e revogação de todas as sessões (`D-41`). |
| `TC-CON-10` | Ponta a ponta da API | Logout revoga sessão no banco e BFF apaga cookies mesmo se a API falhar/der timeout. |
| `TC-CON-11` | Ponta a ponta da API | Endereços de Entrega: ViaCEP + fallback manual (> 3 s), limite de 5, promoção automática do padrão na exclusão. |
| `TC-CON-12` | Ponta a ponta da API | Alteração de nome/telefone (recusa e-mail/CPF) e troca de senha mantendo sessão atual S1 e revogando S2 na hora (`D-41`, `D-49`). |

### 6.6 Gate de Integração Semanal e Checklist de Aceite (DoD do Marco 1)

O gate completo do Marco permanece pendente.

Login, troca obrigatória e leitura da Conta passaram no Playwright com a API atrás do Prism e PostgreSQL 18 isolado. O teste também conferiu renovação em duas abas, revogação no logout e axe em 360 px e 1280 px nos temas claro e escuro dessas três telas.

Cadastro, verificação, reenvio e recuperação também passaram no Playwright com HTTPS local e um servidor SMTP de teste. A checagem de não enumeração registrou 1,58 ms de diferença de mediana em 50 solicitações de recuperação para cada cenário.

Conta e Endereços passaram no Playwright com edição de perfil, troca de senha mantendo a sessão atual, revogação de outra sessão, ViaCEP, fallback manual após o timeout e promoção do Endereço padrão após exclusão. O axe passou em Conta, lista e formulário nos tamanhos e temas do gate.

Home, Listagem, PDP e Comparador passaram no build de produção e no Playwright. A checagem cobriu filtros na URL, promoção, parcelas, Frete, Avaliações visíveis, limite e Categoria na comparação e bytes WebP preservados no BFF.

```bash
pnpm --filter api db:migrate && pnpm --filter api db:seed
pnpm --filter @loja/contrato proxy # Terminal 1 (porta 4010 -> API :3001/v1 com --errors)
API_BASE_URL=http://localhost:4010 pnpm --filter web dev # Terminal 2
```

- [x] As **23 operações** do Marco 1 responderam numa execução com PostgreSQL 18 e `prism proxy --errors`, sem violações de contrato (`RNF-MAN-02`). Em WebP, status e cabeçalhos passaram no Prism e os bytes foram validados diretamente na API.
- [ ] Todos os **18 Casos de Teste** (`TC-CAT-01..06`, `TC-CON-01..12`) executados e aprovados.
- [x] O primeiro login do Administrador do seed (`SEED_ADMIN_EMAIL`) confirmou pela API o bloqueio até a troca obrigatória de senha (`D-51`, `RNF-FLX-01`).
- [x] Checagem parcial de `TC-SEG-01`. A listagem é restrita ao titular e tentativas de editar ou excluir Endereço de Entrega de outro Cliente recebem `404` (`RNF-SEG-01`).
- [x] Telas Home, Listagem, PDP, Comparador, Login, Cadastro, Conta e Endereços validadas em `360 px` e `1280 px` nos temas Claro e Escuro com zero violações axe WCAG 2.2 AA (`RNF-INT-01`, `RNF-INT-02`, `RNF-INT-03`).

### 6.7 Riscos e Mitigação (Marco 1)

| Risco | Impacto | Mitigação |
|---|---|---|
| Duas requisições paralelas de Server Components renovarem o mesmo `refreshToken` simultaneamente e revogarem a sessão. | Queda aleatória de sessão ao abrir duas abas após 15 min. | Implementar a janela de tolerância de 10 s (`D-48`) agrupando os tokens por `sessao_id` em `tokens_renovacao` desde `M1-BE-02` e validar com `TC-CON-07` em requisições concorrentes. |
| Cookie `__Host-` rejeitado no Safari em `http://localhost:3000`. | Falha de login no teste manual em Safari local. | Aplicar a regra de `lib/cookie.ts` (`frontend.md` §5.1, `guia-desenvolvimento.md` §7.7) e validar `__Host-` + `Secure` em HTTPS/produção (`TC-CON-05`). |
| Busca `pg_trgm` com pontuação ruim ou sem uso de índice GIN. | Busca `notbook` fora do top 10 ou latência alta com 10 mil Produtos no Marco 4. | Criar `f_unaccent` imutável + `portugues_sem_acento` + índices GIN já na migração `M1-BE-01` e conferir `EXPLAIN ANALYZE`. |

---

## 7. Marco 2 — Carrinho + Checkout + Pagamento/Webhook/SSE

### 7.1 Objetivo, Entradas e Dependências

- **Objetivo:** entregar o fluxo transacional crítico ponta a ponta da loja: Carrinho persistente de Visitante e Cliente com união no login (`D-05`, `D-42`), motor de cálculo puro em centavos (*half-even* `RNF-ADQ-01`..`03`), Checkout linear em 4 etapas com revisão (`revisaoHash` / `409 VALORES_ALTERADOS`), criação de Pedido atômica com Reserva de Estoque em ordem crescente de `produto_id` (`ADR-0005`), `Idempotency-Key` com `pg_try_advisory_xact_lock` (`ADR-0007`, `D-44`), Gateway Simulado + CLI `dev:simular-webhook` (`ADR-0003`, `ADR-0008`), comprovante do Pedido, outbox transacional + relay 1 s + SSE via Route Handler com `Last-Event-ID` (`ADR-0006`, `D-45`, `D-60`) e job de expiração do Prazo de Pagamento com `FOR UPDATE SKIP LOCKED` (`ADR-0009`, `D-56`).
- **Entradas obrigatórias:** Marco 1 integrado na `main`; `docs/casos-de-uso/01-catalogo-e-carrinho.md` (`UC-CAR-01`), `03-compra-e-pos-venda.md` (`UC-COM-01`..`04`) e `06-sistema.md` (`UC-SIS-01`, `UC-SIS-02`, `UC-SIS-04`); `docs/guia-desenvolvimento.md` §4.5 e §5; protótipos `carrinho.html`, `checkout.html` e `confirmacao.html`.
- **Dependências:** Auth BFF, Endereços de Entrega, Catálogo, cálculo de Frete e seed (Marco 1).

### 7.2 Backlog do Dev Front-end (`apps/web`)

| ID | Fatia vertical / Entrega | Vínculos (UC / RN / RNF / D / ADR) | Protótipo / Referência |
|---|---|---|---|
| `M2-FE-01` | Construir `/carrinho` + Server Actions (`adicionarItemCarrinho`, `atualizarItemCarrinho`, `removerItemCarrinho`, `unirCarrinhos`): alteração de quantidade e remoção em 1 ação sem botão "Atualizar" (`RNF-INT-13`), simulação de Cupom e Frete por CEP, barra de progresso para Frete grátis (`> R$ 299,00`), faixa de avisos de alteração de preço/Estoque/Produto Desativado (`D-25`) e integração da união de Carrinhos no `/login` e `/cadastro` com redirecionamento condicional (`D-42`, `RNF-INT-10`). | `UC-CAR-01`, `RN-CAR-01`..`05`, `RN-PRC-03`..`13`, `RN-FRT-03`, `RN-FRT-04`, `RN-PED-03`, `D-05`, `D-06`, `D-11`, `D-25`, `D-42`, `RNF-INT-09`, `RNF-INT-10`, `RNF-INT-13` | `docs/prototipos/carrinho.html` |
| `M2-FE-02` | Construir Checkout linear encapsulado (`/checkout/layout.tsx`, `/checkout/page.tsx` e `actions.ts`) em 4 etapas: Identificação (e-mail verificado obrigatório com CTA de reenvio), Endereço de Entrega (seleção ou cadastro com ViaCEP), Forma de Pagamento (PIX, Cartão com formatação em grupos de 4 dígitos, validação Luhn no Zod e tabela de parcelas até 12x `RNF-INT-12`, ou Boleto) e Revisão obrigatória (`POST /v1/pedidos/revisao`). | `UC-COM-01`, `RN-PED-01`..`05`, `RN-PAG-01`, `RN-PAG-02`, `RN-PAG-10`, `D-07`, `D-13`, `D-24`, `RNF-INT-04`..`09`, `RNF-INT-12`, `RNF-SEG-15` | `docs/prototipos/checkout.html` |
| `M2-FE-03` | Implementar ciclo de `Idempotency-Key` no BFF (gerada no servidor ao abrir revisão, assinada com `COOKIE_SECRET`, reutilizada em retentativas e renovada se revisão mudar `D-16`) e tratamento completo de `409 VALORES_ALTERADOS` (exibindo diferenças e pedindo nova confirmação), `409 ESTOQUE_INSUFICIENTE`, `409 LIMITE_PEDIDOS_PENDENTES` e botão "Confirmar Pedido" nunca desabilitado antes do clique (`RNF-INT-08`). | `UC-COM-01`, `RN-PED-04`, `RN-PED-06`, `RN-PED-07`, `D-10`, `D-16`, `D-25`, `ADR-0007`, `RNF-CON-05`, `RNF-INT-04`, `RNF-INT-08` | `docs/prototipos/checkout.html`; `docs/frontend.md` §7.2 |
| `M2-FE-04` | Construir `/checkout/[pedidoId]/pagamento` e `/pedidos/[id]/comprovante`: Painel PIX com QR Code + copia-e-cola acessível e cronômetro regressivo calculado pelo `expiraEm` da API ajustado pelo relógio do servidor (`RNF-INT-11`, erro `≤ 1 s`), recusa de cartão com retentativa (outro cartão ou troca para PIX sem renovar Prazo de Pagamento `D-08` e com preservação de dados `RNF-INT-05`), painel de Boleto (linha digitável + vencimento 3 dias) e tela de comprovante imprimível (`RN-PED-10`). | `UC-COM-02`..`04`, `RN-PAG-01`..`05`, `RN-PAG-09`, `RN-PAG-10`, `RN-PED-10`, `D-08`, `D-13`, `RNF-INT-05`, `RNF-INT-07`, `RNF-INT-11`, `RNF-INT-12`, `RNF-SEG-15` | `docs/prototipos/confirmacao.html` |
| `M2-FE-05` | Implementar Route Handler SSE `/api/notificacoes/stream/route.ts` (allowlist fixa `${env.API_BASE_URL}/v1/notificacoes/stream`, `redirect: 'error'`, `Last-Event-ID`, `AbortSignal`, heartbeat 15 s, `no-cache, no-transform`, `X-Accel-Buffering: no`, emissor falso quando `SSE_MOCK_ENABLED=true` apenas em dev) e cliente único `EventSource` por aba deduplicando por `sequencia` e atualizando a tela PIX em `≤ 2 s` via `aria-live="polite"`. | `UC-COM-02`, `UC-SIS-04`, `ADR-0006`, `D-45`, `D-52`, `RNF-DES-04`, `RNF-CON-06`, `RNF-INT-07`, `RNF-COM-04` | `docs/prototipos/confirmacao.html`; `docs/frontend.md` §6 |

### 7.3 Backlog do Dev Back-end (`apps/api`)

| ID | Fatia vertical / Entrega | Vínculos (UC / RN / RNF / D / ADR) | Protótipo / Referência |
|---|---|---|---|
| `M2-BE-01` | Escrever migração manual criando as tabelas transacionais (`carrinhos`, `itens_carrinho`, `cupons`, `usos_cupom` com índice único parcial `uq_usos_cupom_um_por_cliente`, `pedidos`, `itens_pedido`, `historico_pedido`, `pagamentos` com gatilho `tg_pagamentos_transicao`, `estornos`, `idempotency_keys`, `webhook_eventos_processados`, `outbox_eventos`, `notificacoes`) e aplicando `REVOKE`s para `ecommerce_app` e gatilhos `impedir_alteracao()`. | `ADR-0005`, `ADR-0007`, `ADR-0008`, `ADR-0011`, `D-64`, `D-70`, `RNF-CON-03`, `RNF-MAN-06`, `RNF-SEG-05`, `RNF-SEG-21` | `docs/modelo-de-dados.md` §3.4–§3.8 |
| `M2-BE-02` | Implementar motor de cálculo de domínio puro (zero imports de TypeORM/NestJS, `RNF-MAN-08`): aritmética inteira em centavos, arredondamento *half-even*, divisão de parcelas sem perda de centavos, ordem subtotal → Promoções → Cupom (fixo/percentual/teto/não acumulável/nunca sobre Frete) → Frete grátis (`> 29900`) e suíte unitária Jest cobrindo os 12 casos de referência + 1.000 divisões aleatórias. | `RN-PRC-03`..`12`, `RN-FRT-04`, `RN-PAG-02`, `D-06`, `D-07`, `D-11`, `D-26`, `RNF-ADQ-01`..`03`, `RNF-MAN-08` | `docs/guia-desenvolvimento.md` §4.5 (matriz 12 cenários) |
| `M2-BE-03` | Implementar módulo `Carrinho` (`GET /v1/carrinho`, `POST/PATCH/DELETE /v1/carrinho/itens`, `POST /v1/carrinho/uniao`): suporte a `X-Carrinho-Id` de Visitante (expiração de 30 dias sem uso + job de limpeza), soma de quantidades limitada a Estoque e `max_unidades_por_produto`, sem Reserva de Estoque, relatório detalhado de avisos na união e na leitura (`D-05`, `D-25`, `D-42`). | `UC-CAR-01`, `RN-CAR-01`..`05`, `RN-PED-03`, `RN-CAT-08`, `RN-PRC-13`, `D-05`, `D-10`, `D-25`, `D-42`, `RNF-SEG-04` | `packages/contrato/openapi.yaml` (tag Carrinho) |
| `M2-BE-04` | Implementar criação e consulta inicial de `Pedidos` (`POST /v1/pedidos/revisao`, `POST /v1/pedidos`, `GET /v1/pedidos/{pedidoId}`, `GET /v1/pedidos/{pedidoId}/comprovante`): bloqueio de e-mail não verificado (`RN-PED-01`) e teto de 3 Pedidos pendentes (`RN-PED-04`), detecção de `409 VALORES_ALTERADOS` via `revisaoHash`, Reserva de Estoque atômica por `UPDATE ... WHERE estoque >= qtd` em ordem crescente de `produto_id` (`ADR-0005`), consumo atômico de Cupom (`RNF-SEG-05`), `Idempotency-Key` com `pg_try_advisory_xact_lock` (`ADR-0007`, `D-44`), snapshot imutável, Histórico e rollback completo em falha. | `UC-COM-01`, `RN-PED-01`..`10`, `RN-EST-01`, `RN-EST-03`, `RN-PRC-07`, `RN-PRC-13`, `D-10`, `D-16`, `D-25`, `D-44`, `ADR-0005`, `ADR-0007`, `RNF-CON-01`..`05`, `RNF-SEG-04`..`06` | `packages/contrato/openapi.yaml` (tag Pedidos) |
| `M2-BE-05` | Implementar módulo `Pagamentos`, interface `GatewayPagamento` (`RNF-FLX-03`), Gateway Simulado (tabela determinística de cartões Luhn-válidos, PIX com `expiraEm` 30 min e reutilização de pendente, Boleto 3 dias sem troca de meio, descarte imediato de número completo/CVV `RNF-SEG-15`), `POST/GET /v1/pedidos/{pedidoId}/pagamentos`, `GET /v1/pedidos/{pedidoId}/pagamentos/{pagamentoId}`, endpoint `POST /v1/webhooks/pagamentos` (HMAC-SHA256 sobre `rawBody`, janela ±300 s em `X-Webhook-Timestamp` de 10 dígitos, deduplicação `(provedor, evento_id)`, divergência de valor `D-53`, não regressão `RN-PAG-07`) e CLI `pnpm --filter api dev:simular-webhook`. | `UC-COM-02`..`04`, `UC-SIS-01`, `RN-PAG-01`..`09`, `D-08`, `D-53`, `ADR-0003`, `ADR-0007`, `ADR-0008`, `RNF-CON-05`, `RNF-CON-07`, `RNF-FLX-03`, `RNF-SEG-15`, `RNF-SEG-16`, `RNF-MAN-01` | `docs/guia-desenvolvimento.md` §5 |
| `M2-BE-06` | Implementar `outbox_eventos` + relay a cada 1 s em lotes de até 50 (`FOR UPDATE SKIP LOCKED`, retenção 24 h para `Last-Event-ID`, `D-45`, `D-60`), stream `GET /v1/notificacoes/stream` (limite de 5 conexões simultâneas por Usuário `D-52`) e job de expiração do Prazo de Pagamento a cada 1 min com `FOR UPDATE SKIP LOCKED` cancelando o Pedido, marcando Pagamento `EXPIRADO` e devolvendo Estoque e Cupom na mesma transação (`ADR-0009`, `D-56`). | `UC-SIS-02`, `UC-SIS-04`, `RN-PAG-03`, `RN-EST-04`, `RN-PRC-14`, `RN-NOT-01`..`03`, `D-43`, `D-45`, `D-52`, `D-56`, `D-60`, `ADR-0006`, `ADR-0008`, `ADR-0009`, `RNF-DES-04`, `RNF-DES-05`, `RNF-CON-06`, `RNF-CON-08`, `RNF-FLX-05` | `packages/contrato/openapi.yaml` (tag Notificações SSE) |

### 7.4 Operações OpenAPI Entregues no Marco 2 (14 operações)

| # | Método | Rota (`/v1`) | `operationId` | Quem consome (`apps/web` / ator) |
|---|---|---|---|---|
| 1 | `GET` | `/v1/carrinho` | `obterCarrinho` | Layout `(loja)`, `/carrinho`, `/checkout` (Server Component — Visitante/Cliente) |
| 2 | `POST` | `/v1/carrinho/itens` | `adicionarItemCarrinho` | `/produtos/[slug]`, `/checkout/[pedidoId]/pagamento` (Server Action — Visitante/Cliente) |
| 3 | `PATCH` | `/v1/carrinho/itens/{produtoId}` | `atualizarItemCarrinho` | `/carrinho` (Server Action — Visitante/Cliente) |
| 4 | `DELETE` | `/v1/carrinho/itens/{produtoId}` | `removerItemCarrinho` | `/carrinho` (Server Action — Visitante/Cliente) |
| 5 | `POST` | `/v1/carrinho/uniao` | `unirCarrinhos` | `/login`, `/cadastro` (Server Action pós-login — Cliente) |
| 6 | `POST` | `/v1/pedidos/revisao` | `revisarPedido` | `/checkout` (Server Action — Cliente) |
| 7 | `POST` | `/v1/pedidos` | `criarPedido` | `/checkout` (Server Action com `Idempotency-Key` — Cliente) |
| 8 | `GET` | `/v1/pedidos/{pedidoId}` | `detalharMeuPedido` | `/checkout/[pedidoId]/pagamento`, `/pedidos/[id]` (Server Component — Cliente) |
| 9 | `GET` | `/v1/pedidos/{pedidoId}/comprovante` | `obterComprovantePedido` | `/pedidos/[id]/comprovante` (Server Component — Cliente) |
| 10 | `POST` | `/v1/pedidos/{pedidoId}/pagamentos` | `criarPagamento` | `/checkout/[pedidoId]/pagamento` (Server Action com `Idempotency-Key` — Cliente) |
| 11 | `GET` | `/v1/pedidos/{pedidoId}/pagamentos` | `listarPagamentosPedido` | `/checkout/[pedidoId]/pagamento` (Server Component — Cliente) |
| 12 | `GET` | `/v1/pedidos/{pedidoId}/pagamentos/{pagamentoId}` | `detalharPagamento` | `/checkout/[pedidoId]/pagamento` (Server Component — Cliente) |
| 13 | `POST` | `/v1/webhooks/pagamentos` | `receberWebhookPagamento` | Gateway Simulado / CLI `dev:simular-webhook` (Back-end HMAC-SHA256) |
| 14 | `GET` | `/v1/notificacoes/stream` | `assinarFluxoNotificacoes` | `/api/notificacoes/stream` (Route Handler SSE — Usuário autenticado) |

### 7.5 Casos de Teste de Aceitação (`TC-*`) do Marco 2 (27 casos)

| Caso de Teste | Nível | Critério de Aceite no Marco 2 |
|---|---|---|
| `TC-CAR-01` | Ponta a ponta da API | Adição ao Carrinho sem Reserva de Estoque, soma repetida limitada ao Estoque/`RN-PED-03` e recusa de Produto Desativado. |
| `TC-CAR-02` | Ponta a ponta da API | Carrinho de Visitante persistido via cookie `HttpOnly` e descartado após 30 dias sem uso. |
| `TC-CAR-03` | Playwright | Atualização imediata no Carrinho sem botão "Atualizar" e avisos de preço alterado, Produto Desativado e Estoque reduzido. |
| `TC-CAR-04` | Ponta a ponta da API | Simulação de Cupom (fixo, percentual com teto, não acumulável, valor mínimo, vencido, usado) e Frete nunca abatido. |
| `TC-CAR-05` | Playwright | Login a partir do Carrinho, união dos Carrinhos e redirecionamento condicional (volta ao Carrinho se mudou, senão vai ao Endereço `D-42`). |
| `TC-PED-01` | Unitário | Domínio puro em centavos, *half-even* (`0,25→0,02`; `0,35→0,04`), 1.000 divisões de parcelas e os 12 cenários de `RNF-ADQ-03`. |
| `TC-PED-02` | Ponta a ponta da API | Bloqueio de compra sem e-mail verificado e recusa do 4º Pedido em `Aguardando Pagamento` sem reservar Estoque. |
| `TC-PED-03` | Ponta a ponta da API | Criação atômica do Pedido, snapshot imutável, esvaziamento do Carrinho e rollback integral sob falha injetada. |
| `TC-PED-04` | Ponta a ponta da API | Mudança de preço ou Estoque entre revisão e confirmação retorna `409 VALORES_ALTERADOS` / `ESTOQUE_INSUFICIENTE` sem reservar nada. |
| `TC-PED-05` | Ponta a ponta da API | Concorrência real no PostgreSQL: 10 requisições simultâneas pela última unidade (1 criado, 9 `409`, 100 rodadas) + 50 pares `[P2,P3]`/`[P3,P2]` sem *deadlock*. |
| `TC-PED-06` | Ponta a ponta da API | Concorrência de Cupom (`LIMITADO1` e `UNICO15`) com garantia do índice único parcial e devolução após cancelamento/expiração. |
| `TC-PED-07` | Ponta a ponta da API | Idempotência ADR-0007 (Situações 1 e 2): sem `Idempotency-Key` (`400`) e repetição com mesma chave/corpo sem duplicar Pedido/Pagamento. |
| `TC-PED-08` | Ponta a ponta da API | Idempotência ADR-0007 (Situações 3 e 4): mesma chave com corpo diferente (`422`) e chamada simultânea em andamento (`409`). |
| `TC-PED-10` | Playwright | **Fluxo crítico 1 (`D-38`):** compra completa com PIX, aprovação via webhook, confirmação SSE na tela em `≤ 2 s`, comprovante e zero violações axe. |
| `TC-PED-11` | Playwright | **Fluxo crítico 4 (`D-38`):** 2 contextos simultâneos disputando última unidade (1 avança para Pagamento, 1 recebe aviso de esgotado, Estoque final `0`). |
| `TC-PAG-01` | Playwright | Reutilização de PIX pendente, contador por `expiraEm` da API com relógio do navegador adiantado 10 min (erro `≤ 1 s`) e CTA "Refazer Pedido" após expiração. |
| `TC-PAG-02` | Ponta a ponta da API | Cartão aprovado (Luhn validado no front), Pedido `Pago` e zero ocorrências de número completo/CVV no banco e logs. |
| `TC-PAG-03` | Playwright | **Fluxo crítico 2 (`D-38`):** cartão recusado preservando dados e Prazo de Pagamento, seguido de nova tentativa aprovada (outro cartão ou PIX). |
| `TC-PAG-04` | Ponta a ponta da API | Timeout do gateway em cartão (`4000000000000069`) e retentativa com mesma `Idempotency-Key` sem Pagamento duplicado. |
| `TC-PAG-05` | Ponta a ponta da API | Boleto com vencimento de 3 dias corridos e proibição de troca de/para boleto (`409 FORMA_PAGAMENTO_NAO_PERMITIDA`). |
| `TC-SIS-01` | Ponta a ponta da API | Webhook com assinatura HMAC inválida (`401`) e timestamp > 5 min (`400`) sem nenhuma escrita no banco. |
| `TC-SIS-02` | Ponta a ponta da API | Webhook repetido 5 vezes em paralelo + 1 em sequência: `200` em todas e efeito único (1 transição, 1 Histórico, 1 outbox). |
| `TC-SIS-03` | Ponta a ponta da API | Webhook fora de ordem não regride `APROVADO`/`ESTORNADO`; valor divergente grava evento, responde `200`, loga com `correlationId` e não aprova (`D-53`). |
| `TC-SIS-04` | Ponta a ponta da API | Webhook de aprovação de PIX e boleto movendo Pedido para `Pago`, gravando Histórico `SISTEMA` e outbox. |
| `TC-SIS-05` | Ponta a ponta da API | Webhook de recusa/expiração de PIX ou boleto mantendo Pedido `Aguardando Pagamento` dentro do prazo e notificando Cliente. |
| `TC-SIS-07` | Ponta a ponta da API | Expiração do Prazo de Pagamento com 2 instâncias da API sobre 100 Pedidos vencidos (`FOR UPDATE SKIP LOCKED`) em `≤ 1 min`, devolvendo Estoque e Cupom. |
| `TC-SIS-08` | Ponta a ponta da API | Relay do outbox (`SKIP LOCKED`, lotes 50 / 1 s), tolerância a queda da API e entrega at-least-once via `Last-Event-ID` (retenção 24 h `D-45`). |

### 7.6 Gate de Integração Semanal e Checklist de Aceite (DoD do Marco 2)

```bash
pnpm --filter @loja/contrato proxy # valida as 37 operacoes acumuladas com --errors
pnpm --filter api test && pnpm --filter api test:e2e
pnpm --filter api dev:simular-webhook --referencia <ref> --tipo PAGAMENTO_APROVADO --valor <centavos>
pnpm --filter web e2e -- --grep "TC-PED-10|TC-PED-11|TC-PAG-03"
```

- [ ] Todas as **14 novas operações** (37 acumuladas) validadas sob `prism proxy --errors` sem erro de contrato (`RNF-MAN-02`).
- [ ] Todos os **27 Casos de Teste** do Marco 2 verdes, incluindo 3 dos 4 fluxos críticos Playwright (`TC-PED-10`, `TC-PED-11`, `TC-PAG-03`).
- [ ] Invariante de Estoque comprovado após testes de concorrência: `produtos.estoque = SUM(movimentacoes_estoque)` para 100% dos Produtos (`RNF-CON-03`).
- [ ] Varredura nos logs JSON e no PostgreSQL confirmando zero ocorrências de número completo de cartão ou CVV (`RNF-SEG-15`, `RNF-SEG-22`).
- [ ] Atualização em tempo real na tela de espera PIX em `≤ 2 s` após o `COMMIT` do webhook (`RNF-DES-04`) anunciada em `aria-live`.

### 7.7 Riscos e Mitigação (Marco 2)

| Risco | Impacto | Mitigação |
|---|---|---|
| Deadlock no PostgreSQL ao reservar múltiplos Produtos em ordens distintas. | Respostas `500` sob concorrência no checkout (`RNF-CON-02`). | Ordenar `itens` por `produto_id ASC` antes do `UPDATE ... WHERE estoque >= qtd` na mesma transação (`ADR-0005`) e provar com os 50 pares simultâneos de `TC-PED-05`. |
| Bufferização do stream SSE no Next.js ou limite HTTP/1.1 de 6 conexões por origem travando navegação. | Tela PIX não atualiza em `≤ 2 s` ou abas ficam pendentes. | Manter exatamente 1 `EventSource` por aba no layout autenticado, configurar `Cache-Control: no-cache, no-transform` + `X-Accel-Buffering: no`, `AbortSignal` e heartbeat de 15 s (`frontend.md` §6.1). |
| Divergência de `rawBody` na validação HMAC do webhook (JSON re-serializado). | Rejeição indevida de webhooks válidos do Gateway Simulado. | Habilitar `rawBody: true` em `NestFactory.create` e assinar/verificar exclusivamente sobre os bytes brutos (`guia-desenvolvimento.md` §5.5). |

---

## 8. Marco 3 — Pós-venda + Logística + Estorno

### 8.1 Objetivo, Entradas e Dependências

- **Objetivo:** completar todo o pós-venda do Cliente (Meus Pedidos, Linha do Tempo do Histórico do Pedido ao vivo, cancelamento em até 2 cliques `RNF-INT-15`, Lista de Desejos, Avaliações após entrega e Central de Notificações REST), o ciclo completo de **Estorno** assíncrono via webhook (`ESTORNO_CONCLUIDO` com Notificação ao Cliente `D-59`, e `ESTORNO_FALHOU` com job de reintento a cada 1 min `D-57`), o cancelamento administrativo na API (fechando a matriz completa das 36 transições de Status `RNF-ADQ-04`) e toda a área operacional do **Operador Logístico** (`UC-LOG-01` a `UC-LOG-04`).
- **Entradas obrigatórias:** Marco 2 integrado na `main`; `docs/casos-de-uso/01-catalogo-e-carrinho.md` (`UC-CAR-02`), `03-compra-e-pos-venda.md` (`UC-COM-05`..`08`), `05-logistica.md` (`UC-LOG-01`..`04`) e `06-sistema.md` (`UC-SIS-03`); protótipos `pedidos.html`, `pedido-detalhe.html`, `notificacoes.html` e `operador.html`.
- **Dependências:** Pedidos, Pagamentos, Webhook HMAC, Outbox + SSE e Gateway Simulado (Marco 2).

### 8.2 Backlog do Dev Front-end (`apps/web`)

| ID | Fatia vertical / Entrega | Vínculos (UC / RN / RNF / D / ADR) | Protótipo / Referência |
|---|---|---|---|
| `M3-FE-01` | Construir `/pedidos` (listagem por Status do Pedido, ordenação mais novo primeiro, paginação) e `/pedidos/[id]` (Linha do Tempo do Histórico do Pedido atualizada ao vivo via SSE, situação do Estorno, botão "Cancelar Pedido" permitido em no máximo 2 cliques `RNF-INT-15` com modal de confirmação, exibição de Transportadora + Código de Rastreio e política de arrependimento de 7 dias em `Enviado`/`Entregue`). | `UC-COM-05`, `UC-COM-06`, `RN-PED-08`..`10`, `RN-CAN-01`, `RN-CAN-05`, `RN-LEG-03`, `D-09`, `D-13`, `D-18`, `ADR-0006`, `RNF-INT-07`, `RNF-INT-15`, `RNF-DES-04` | `docs/prototipos/pedidos.html`, `pedido-detalhe.html` |
| `M3-FE-02` | Construir `/lista-desejos` (até 100 Produtos, exibição "indisponível" para Produto Desativado e "esgotado" para Estoque `0`, ação de mover para Carrinho quando ativo com Estoque) e integrar botão de Lista de Desejos na PDP e nos Cards de Produto. | `UC-CAR-02`, `RN-CAR-06`, `RN-CAR-07`, `RN-CAT-08`, `D-34`, `RNF-SEG-01` | `docs/prototipos/pedidos.html` + `pdp.html` |
| `M3-FE-03` | Construir `/avaliacoes` e ação de avaliar a partir de `/pedidos/[id]` (Pedido `Entregue`): estrelas acessíveis por teclado (`<fieldset>`/`<legend>` + `<input type="radio">`), criação e edição da Avaliação única por Produto, exibição de motivo quando ocultada pelo Administrador (`RN-AVA-05`) e revalidação imediata da nota média na PDP (`updateTag`). | `UC-COM-07`, `RN-AVA-01`..`05`, `D-12`, `RNF-INT-01`, `RNF-INT-15` | `docs/prototipos/pedidos.html`, `pedido-detalhe.html`, `pdp.html` |
| `M3-FE-04` | Construir componente global `SinoNotificacoes` (contador em `aria-live="polite"`, popover de últimas Notificações, reconexão limpa) e páginas `/notificacoes`, `/operacao/notificacoes` e `/admin/notificacoes` com marcação individual e "Marcar todas como lidas". | `UC-COM-08`, `RN-NOT-01`..`04`, `D-27`, `D-59`, `ADR-0006`, `RNF-DES-04`, `RNF-INT-07` | `docs/prototipos/notificacoes.html` |
| `M3-FE-05` | Construir grupo `(logistica)` (`exigirPapel('OPERADOR_LOGISTICO')`): `/operacao/pedidos` (fila FIFO de `Pago` e `Em Separação`, marcador visual + textual de atraso `> 2 dias úteis` `RN-LOG-06`, atualização ao vivo via SSE para `NOVO_PEDIDO_PAGO`, bloqueio visual de Pedido com Ocorrência aberta) e `/operacao/pedidos/[id]` (iniciar separação, registrar Ocorrência `estoque_divergente`/`avaria`/`endereco_invalido`, expedir escolhendo Transportadora da lista fixa + Código de Rastreio com aviso explícito de imutabilidade `D-62`, e confirmar entrega manual). | `UC-LOG-01`..`04`, `RN-LOG-01`..`06`, `RN-CAN-04`, `RN-PED-08`, `D-17`, `D-18`, `D-28`, `D-62`, `ADR-0006`, `RNF-INT-01`, `RNF-INT-03`, `RNF-DES-04` | `docs/prototipos/operador.html` |

### 8.3 Backlog do Dev Back-end (`apps/api`)

| ID | Fatia vertical / Entrega | Vínculos (UC / RN / RNF / D / ADR) | Protótipo / Referência |
|---|---|---|---|
| `M3-BE-01` | Implementar `GET /v1/pedidos` (paginação e filtro por Status do Cliente), `POST /v1/pedidos/{pedidoId}/cancelamento` (Cliente, idempotente sobre já Cancelado) e `POST /v1/admin/pedidos/{pedidoId}/cancelamento` (Administrador com motivo obrigatório `RN-CAN-02`), devolvendo Estoque (`DEVOLUCAO`) e uso de Cupom (`devolvido_em`) na mesma transação e disparando solicitação de Estorno quando houver Pagamento aprovado. | `UC-COM-05`, `UC-COM-06`, `UC-ADM-08`, `RN-CAN-01`..`06`, `RN-EST-04`, `RN-PRC-14`, `RN-PED-08`, `RN-PED-09`, `D-06`, `D-09`, `RNF-ADQ-04`, `RNF-CON-04`, `RNF-SEG-01`, `RNF-SEG-02` | `packages/contrato/openapi.yaml` (tags Pedidos e Administração) |
| `M3-BE-02` | Implementar ciclo completo de **Estorno** (`UC-SIS-03`): criação idempotente pelo próprio `estorno.id` (`ADR-0007`), teto `soma estornada ≤ valor pago` (`RNF-CON-09`), gatilho automático no webhook de aprovação tardia/duplicada (`D-15`, `D-54`, `D-55`), tratamento de `ESTORNO_CONCLUIDO` (Pagamentos → `ESTORNADO` + evento `ESTORNO_CONCLUIDO` no outbox gerando Notificação ao Cliente `D-59`) e `ESTORNO_FALHOU` (valor sentinela `99907` centavos no simulador) + job de reintento a cada 1 min com `FOR UPDATE SKIP LOCKED` (`D-57`). | `UC-SIS-01`, `UC-SIS-03`, `RN-CAN-03`, `RN-PAG-07`, `RN-PAG-08`, `RN-NOT-01`, `D-15`, `D-46`, `D-54`, `D-55`, `D-57`, `D-58`, `D-59`, `ADR-0003`, `ADR-0007`, `ADR-0008`, `ADR-0009`, `RNF-CON-05`, `RNF-CON-09` | `docs/guia-desenvolvimento.md` §5.2 |
| `M3-BE-03` | Implementar módulo `Lista de Desejos` (`GET /v1/lista-desejos`, `POST /v1/lista-desejos/itens`, `DELETE /v1/lista-desejos/itens/{produtoId}`): teto de 100 Produtos, sem duplicata, sem Reserva de Estoque e sinalização de Produto Desativado/esgotado. | `UC-CAR-02`, `RN-CAR-06`, `RN-CAR-07`, `RN-CAT-08`, `RN-CON-08`, `D-34`, `RNF-SEG-01` | `packages/contrato/openapi.yaml` (tag Lista de Desejos) |
| `M3-BE-04` | Implementar endpoints de `Avaliações` do Cliente (`POST /v1/produtos/{produtoId}/avaliacoes`, `GET /v1/avaliacoes/minhas`, `PATCH /v1/avaliacoes/{avaliacaoId}`): validação de Pedido `Entregue` contendo o Produto (`RN-AVA-01`), unicidade por `(produto_id, cliente_id)` (`RN-AVA-02`), nota 1–5 e comentário até 2.000 chars (`RN-AVA-03`) e recálculo transacional de `produtos.nota_media` apenas sobre Avaliações visíveis. | `UC-COM-07`, `RN-AVA-01`..`05`, `RN-CON-08`, `D-12`, `RNF-SEG-01` | `packages/contrato/openapi.yaml` (tag Avaliações) |
| `M3-BE-05` | Implementar endpoints REST de `Notificações` (`GET /v1/notificacoes`, `PATCH /v1/notificacoes/{notificacaoId}/leitura`, `POST /v1/notificacoes/leitura-todas`) isolados estritamente pelo `usuario_id` da sessão e ordenados cronologicamente do mais recente para o mais antigo. | `UC-COM-08`, `RN-NOT-01`..`04`, `D-27`, `D-59`, `RNF-SEG-01` | `packages/contrato/openapi.yaml` (tag Notificações) |
| `M3-BE-06` | Escrever migração de `ocorrencias` (se ainda não criada) e implementar módulo `Logística` completo (`/v1/operacao/pedidos*`): fila FIFO priorizada com flag `atrasado` (> 2 dias úteis em `America/Sao_Paulo`, `RN-LOG-06`), iniciar separação com lock/concorrência `409` e bloqueio por Ocorrência aberta, registrar Ocorrência (trava avanço sem mudar Status, máximo 1 aberta, notifica Administradores `RN-NOT-03`), expedir com lista fixa de Transportadoras + Código de Rastreio imutável (`D-18`, `D-62`) e confirmar entrega manual idempotente (`RN-LOG-05`), além da suíte e2e da matriz das **36 transições de Status** (`RNF-ADQ-04`). | `UC-LOG-01`..`04`, `RN-LOG-01`..`06`, `RN-PED-08`, `RN-PED-09`, `RN-CAN-04`, `RN-CAN-05`, `RN-AVA-01`, `RN-NOT-01`..`03`, `D-17`, `D-18`, `D-27`, `D-62`, `RNF-ADQ-04`, `RNF-SEG-02` | `packages/contrato/openapi.yaml` (tag Operação Logística) |

### 8.4 Operações OpenAPI Entregues no Marco 3 (18 operações)

| # | Método | Rota (`/v1`) | `operationId` | Quem consome (`apps/web` / ator) |
|---|---|---|---|---|
| 1 | `GET` | `/v1/pedidos` | `listarMeusPedidos` | `/pedidos` (Server Component — Cliente) |
| 2 | `POST` | `/v1/pedidos/{pedidoId}/cancelamento` | `cancelarMeuPedido` | `/pedidos/[id]` (Server Action — Cliente) |
| 3 | `POST` | `/v1/admin/pedidos/{pedidoId}/cancelamento` | `adminCancelarPedido` | API pronta no M3 para matriz 36 transições / `TC-CAN-04`; consumida em `/admin/pedidos/[id]` no M4 (Administrador) |
| 4 | `GET` | `/v1/lista-desejos` | `listarListaDesejos` | `/lista-desejos`, `/produtos/[slug]` (Server Component — Cliente) |
| 5 | `POST` | `/v1/lista-desejos/itens` | `adicionarItemListaDesejos` | `/produtos/[slug]`, `/carrinho` (Server Action — Cliente) |
| 6 | `DELETE` | `/v1/lista-desejos/itens/{produtoId}` | `removerItemListaDesejos` | `/lista-desejos`, `/produtos/[slug]` (Server Action — Cliente) |
| 7 | `POST` | `/v1/produtos/{produtoId}/avaliacoes` | `criarAvaliacaoProduto` | `/avaliacoes`, `/pedidos/[id]` (Server Action — Cliente) |
| 8 | `GET` | `/v1/avaliacoes/minhas` | `listarMinhasAvaliacoes` | `/avaliacoes` (Server Component — Cliente) |
| 9 | `PATCH` | `/v1/avaliacoes/{avaliacaoId}` | `editarAvaliacaoProduto` | `/avaliacoes` (Server Action — Cliente) |
| 10 | `GET` | `/v1/notificacoes` | `listarNotificacoes` | Sino global, `/notificacoes`, `/operacao/notificacoes`, `/admin/notificacoes` (Server Component — Usuário) |
| 11 | `PATCH` | `/v1/notificacoes/{notificacaoId}/leitura` | `marcarNotificacaoLida` | Sino e telas de Notificações (Server Action — Usuário) |
| 12 | `POST` | `/v1/notificacoes/leitura-todas` | `marcarTodasNotificacoesLidas` | Sino e telas de Notificações (Server Action — Usuário) |
| 13 | `GET` | `/v1/operacao/pedidos` | `operacaoListarPedidos` | `/operacao/pedidos` (Server Component — Operador Logístico) |
| 14 | `GET` | `/v1/operacao/pedidos/{pedidoId}` | `operacaoDetalharPedido` | `/operacao/pedidos/[id]` (Server Component — Operador Logístico) |
| 15 | `POST` | `/v1/operacao/pedidos/{pedidoId}/separacao` | `operacaoIniciarSeparacao` | `/operacao/pedidos`, `/operacao/pedidos/[id]` (Server Action — Operador Logístico) |
| 16 | `POST` | `/v1/operacao/pedidos/{pedidoId}/ocorrencias` | `operacaoRegistrarOcorrencia` | `/operacao/pedidos/[id]` (Server Action — Operador Logístico) |
| 17 | `POST` | `/v1/operacao/pedidos/{pedidoId}/expedicao` | `operacaoExpedirPedido` | `/operacao/pedidos/[id]` (Server Action — Operador Logístico) |
| 18 | `POST` | `/v1/operacao/pedidos/{pedidoId}/entrega` | `operacaoConfirmarEntrega` | `/operacao/pedidos`, `/operacao/pedidos/[id]` (Server Action — Operador Logístico) |

### 8.5 Casos de Teste de Aceitação (`TC-*`) do Marco 3 (21 casos)

| Caso de Teste | Nível | Critério de Aceite no Marco 3 |
|---|---|---|
| `TC-CAR-06` | Ponta a ponta da API | Lista de Desejos: teto de 100, sem duplicata, sem Reserva de Estoque e bloqueio de mover Produto Desativado/esgotado. |
| `TC-PED-09` | Playwright | Meus Pedidos, comprovante, ações por Status, reconexão SSE com `Last-Event-ID` sem duplicar Linha do Tempo e política de 7 dias. |
| `TC-PAG-06` | Ponta a ponta da API | Estorno idempotente do valor total, limite estornado `≤ valor pago` e conclusão assíncrona via webhook `ESTORNO_CONCLUIDO` (`D-46`). |
| `TC-PAG-07` | Ponta a ponta da API | Retentativa automática de Estorno após `ESTORNO_FALHOU` (valor sentinela `99907`) via job a cada 1 min com `FOR UPDATE SKIP LOCKED` (`D-57`). |
| `TC-CAN-01` | Playwright | **Fluxo crítico 3 (`D-38`):** cancelamento pelo Cliente em até 2 cliques com devolução de Estoque/Cupom, Estorno e Notificação. |
| `TC-CAN-02` | Ponta a ponta da API | Bloqueio de cancelamento após `Enviado`/`Entregue` (`409`) e corrida entre expedição e cancelamento preservando integridade. |
| `TC-CAN-03` | Ponta a ponta da API | Cancelamento idempotente sobre Pedido já `Cancelado` sem duplicar Movimentação de Estoque, Cupom, Histórico ou Estorno. |
| `TC-CAN-04` | Ponta a ponta da API | Cancelamento pelo Administrador recusado sem motivo (`400`) e executado com motivo obrigatório gravado no Histórico. |
| `TC-CAN-05` | Ponta a ponta da API | Proibição de cancelamento pelo Operador Logístico (`403`) em qualquer Status do Pedido. |
| `TC-AVA-01` | Ponta a ponta da API | Criação de Avaliação exigindo Pedido `Entregue`, validações de nota/tamanho e recálculo imediato da nota média. |
| `TC-AVA-02` | Ponta a ponta da API | Edição da Avaliação única pelo autor sem duplicata e recálculo da nota média. |
| `TC-NOT-01` | Playwright | Contador do sino em tempo real (`≤ 2 s`) em `aria-live` e isolamento estrito entre Cliente A e Cliente B. |
| `TC-NOT-02` | Ponta a ponta da API | Marcar Notificação individual como lida (inclusive com recurso inacessível) e marcar todas como lidas zerando contador. |
| `TC-NOT-03` | Ponta a ponta da API | Webhook `ESTORNO_CONCLUIDO` gera Notificação única ao Cliente via outbox + SSE sem duplicar na reentrega (`D-59`). |
| `TC-LOG-01` | Playwright | Fila FIFO do Operador Logístico, destaque de atrasados (> 2 dias úteis), bloqueio visual de Ocorrência e chegada ao vivo de `NOVO_PEDIDO_PAGO` via SSE. |
| `TC-LOG-02` | Ponta a ponta da API | Iniciar separação (`Pago` → `Em Separação`), bloqueio com Ocorrência aberta (`409`) e corrida entre dois Operadores (`409`). |
| `TC-LOG-03` | Ponta a ponta da API | Registrar Ocorrência sem alterar Status, limite de 1 aberta, trava de expedição e Notificação aos Administradores. |
| `TC-LOG-04` | Ponta a ponta da API | Expedir com Transportadora da lista fixa + Código de Rastreio imutável (`D-62`) e `409` em corrida com cancelamento. |
| `TC-LOG-05` | Ponta a ponta da API | Confirmar entrega manual (Status final), liberação de Avaliação e idempotência em confirmação dupla por dois Operadores. |
| `TC-SIS-06` | Ponta a ponta da API | Webhook de aprovação tardia (Pedido `Cancelado`) ou duplicada (Pedido já `Pago`) gera Estorno integral automático sem reabrir Pedido (`D-15`, `D-54`, `D-55`). |
| `TC-LEG-02` | Playwright | Exibição legal completa: preço à vista em destaque, parcelamento, garantia legal de 90 dias + contratual na PDP e arrependimento de 7 dias no Pedido `Entregue`. |

### 8.6 Gate de Integração Semanal e Checklist de Aceite (DoD do Marco 3)

```bash
pnpm --filter @loja/contrato proxy # valida as 55 operacoes acumuladas com --errors
pnpm --filter api test:e2e -- --testPathPattern="cancelamento|estorno|logistica|avaliacoes|notificacoes|transicoes"
pnpm --filter web e2e -- --grep "TC-CAN-01|TC-PED-09|TC-NOT-01|TC-LOG-01|TC-LEG-02"
```

- [ ] Todas as **18 novas operações** (55 acumuladas) validadas sob `prism proxy --errors` sem erro de contrato (`RNF-MAN-02`).
- [ ] Todos os **21 Casos de Teste** do Marco 3 aprovados, completando o 4º fluxo crítico Playwright (`TC-CAN-01`).
- [ ] Matriz completa das **36 transições de Status** por papel (`RNF-ADQ-04`) aprovada em teste automatizado contra PostgreSQL 18 real.
- [ ] Fluxo ponta a ponta de `ESTORNO_CONCLUIDO` (Notificação ao Cliente em `≤ 2 s`) e `ESTORNO_FALHOU` (valor sentinela `99907` → reintento automático → conclusão) comprovado.
- [ ] Telas de Meus Pedidos, Detalhe do Pedido, Notificações e Fila do Operador Logístico validadas em `360 px` e `1280 px` (Claro/Escuro) com zero violações axe (`RNF-INT-01`).

### 8.7 Riscos e Mitigação (Marco 3)

| Risco | Impacto | Mitigação |
|---|---|---|
| Corrida entre Cliente cancelando Pedido `Em Separação` e Operador Logístico expedindo simultaneamente. | Estoque devolvido para um Pedido que acabou saindo para entrega (`RN-CAN-05`). | Travar linha do Pedido com `SELECT ... FOR UPDATE` antes de conferir Status e gravar transição/devolução na mesma transação (`TC-CAN-02`, `TC-LOG-04`). |
| Cálculo de "2 dias úteis" para Pedidos atrasados (`RN-LOG-06`) divergindo por fuso horário UTC vs Brasília. | Falsos positivos/negativos no marcador de atraso da fila logística e do painel. | Centralizar função pura de contagem de dias úteis em `America/Sao_Paulo` (segunda a sexta) compartilhada entre `Logística` e `Administração`. |
| Reconexão SSE duplicar entradas na Linha do Tempo ou no sino. | Degradação visual e falha em `TC-PED-09` e `RNF-CON-06`. | Deduplicar eventos por `sequencia` no cliente `EventSource` e usar `router.refresh()` para hidratar a Linha do Tempo direto do servidor. |

---

## 9. Marco 4 — Painel do Administrador + LGPD + E2E Playwright + Carga k6

### 9.1 Objetivo, Entradas e Dependências

- **Objetivo:** entregar 100% do **Painel do Administrador** (`UC-ADM-01` a `UC-ADM-11`, incluindo trilha de auditoria `RF-ADM-14`, gestão de catálogo/upload multipart WebP, Movimentações de Estoque, Promoções, Cupons, Regiões de Frete/limites, Contas Internas, Pedidos com Estornos com falha `D-57`, Ocorrências, moderação de Avaliações e indicadores `D-28`), os direitos **LGPD** completos (`UC-CON-08`, `UC-CON-09`, `RN-LEG-04`..`08`), as páginas institucionais/contato (`D-40`, `D-63`), endurecimento final de segurança (CSP imposta `PROD-03`, auditoria `RNF-SEG-01`..`24`), validação de desempenho Front-end (Lighthouse LCP `≤ 2,5 s`, `RNF-DES-01`), suíte completa **Playwright + axe** nos 3 motores (`Chromium`, `Firefox`, `WebKit`) e teste de carga **k6** sobre 10.000 Produtos (`D-36`, `D-69`).
- **Entradas obrigatórias:** Marco 3 integrado na `main`; `docs/casos-de-uso/02-conta.md` (`UC-CON-08`, `UC-CON-09`) e `04-administracao.md` (`UC-ADM-01`..`11`); `docs/guia-desenvolvimento.md` §4.6 (seed de 10.000 Produtos); protótipo `admin.html`.
- **Dependências:** Marcos 0 a 3 concluídos (55 operações integradas e aprovadas no `prism proxy --errors`).

### 9.2 Backlog do Dev Front-end (`apps/web`)

| ID | Fatia vertical / Entrega | Vínculos (UC / RN / RNF / D / ADR) | Protótipo / Referência |
|---|---|---|---|
| `M4-FE-01` | Construir grupo `(admin)` (`exigirPapel('ADMINISTRADOR')`) — Dashboard (`/admin`, indicadores `D-28` sem divisão por zero), Categorias (`/admin/categorias` com 2 níveis e bloqueio de exclusão) e Produtos (`/admin/produtos`, `/novo`, `/[id]`, ativação/desativação, reordenação/remoção de imagens e Route Handler multipart `/api/admin/produtos/[id]/imagens/route.ts` com validação manual de `Origin` `RNF-SEG-12` e `z.file()` até 5 MB). | `UC-ADM-01`, `UC-ADM-02`, `UC-ADM-11`, `RN-CAT-01`..`09`, `D-22`, `D-28`, `D-31`, `D-32`, `D-65`, `RNF-SEG-12`, `RNF-SEG-20`, `RNF-DES-07` | `docs/prototipos/admin.html`; `docs/frontend.md` §7.3 |
| `M4-FE-02` | Construir subáreas administrativas comerciais: Movimentações de Estoque (`/admin/produtos/[id]/estoque`, ledger somente leitura + entrada/ajuste com motivo), Promoções (`/admin/produtos/[id]/promocoes`, criar, encerrar vigente, excluir futura), Cupons (`/admin/cupons`, `/[id]` com trava pós-uso `RN-PRC-15` e histórico de usos) e Frete/Limites (`/admin/frete`, edição das 10 Regiões de Frete e parâmetros `D-10`/`D-11`). | `UC-ADM-03`..`06`, `RN-EST-01`..`06`, `RN-PRC-01`..`15`, `RN-FRT-01`..`07`, `RN-PED-03`, `RN-PED-04`, `D-06`, `D-10`, `D-11`, `D-26` | `docs/prototipos/admin.html` |
| `M4-FE-03` | Construir subáreas administrativas operacionais e de governança: Contas Internas (`/admin/contas-internas` exibindo `senhaTemporaria` uma única vez, bloqueio de auto-desativação e último Administrador), Pedidos (`/admin/pedidos`, `/[id]` com filtros, atrasados, cancelamento com motivo obrigatório e destaque de **Estornos com falha** `D-57`), Ocorrências (`/admin/ocorrencias`, `/[id]` liberar ou cancelar) e Moderação de Avaliações (`/admin/avaliacoes`, ocultar com motivo e reexibir). | `UC-ADM-07`..`10`, `RN-CON-05`..`07`, `RN-LOG-02`..`04`, `RN-LOG-06`, `RN-CAN-02`, `RN-AVA-04`, `RN-AVA-05`, `D-17`, `D-19`, `D-50`, `D-57` | `docs/prototipos/admin.html` |
| `M4-FE-04` | Construir aba Privacidade/LGPD em `/conta` (exportação JSON imediata com senha + aviso de 24 h `D-66`, gestão/retirada de consentimento de marketing `RN-LEG-06`, exclusão de conta com senha e lista de Pedidos bloqueantes) + rodapé institucional em todas as telas e página `/contato` estática (identificação da loja, CNPJ fictício, horário e textos legais `D-40`, `D-63`) + `app/robots.ts` e `app/sitemap.ts` (`PROD-04`). | `UC-CON-08`, `UC-CON-09`, `RN-LEG-01`, `RN-LEG-04`..`08`, `D-13`, `D-14`, `D-40`, `D-63`, `D-66`, `PROD-04`, `RNF-SEG-17`, `RNF-SEG-18`, `RNF-INT-15` | `docs/prototipos/home.html` (rodapé); `DESIGN.md` |
| `M4-FE-05` | Promover CSP em `proxy.ts` de `Content-Security-Policy-Report-Only` para imposição estrita (`Content-Security-Policy` com nonce, `PROD-03`, `RNF-SEG-19`), executar auditoria Lighthouse mobile em build de produção (`pnpm build && pnpm start`) atingindo **LCP ≤ 2,5 s** em `/`, `/categorias/[slug]` e `/produtos/[slug]` (`RNF-DES-01`), e fechar a suíte Playwright + `@axe-core/playwright` em **Chromium, Firefox e WebKit** (`RNF-COM-01`, `RNF-INT-01`, `D-35`, `D-38`). | `D-35`, `D-36`, `D-37`, `D-38`, `PROD-03`, `PROD-08`, `PROD-09`, `PROD-11`, `RNF-DES-01`, `RNF-COM-01`, `RNF-INT-01`..`15`, `RNF-SEG-19`, `RNF-MAN-05` | `docs/frontend.md` §10 |

### 9.3 Backlog do Dev Back-end (`apps/api`)

| ID | Fatia vertical / Entrega | Vínculos (UC / RN / RNF / D / ADR) | Protótipo / Referência |
|---|---|---|---|
| `M4-BE-01` | Escrever migração final (`auditoria`, `exportacoes_dados`, quaisquer índices de ajuste) e implementar interceptor/serviço de trilha de **Auditoria** (`RF-ADM-14`, `auditoria` append-only sem `UPDATE`/`DELETE` para `ecommerce_app`) gravando autor, timestamp UTC, entidade, valor anterior e valor novo em todas as mutações `/v1/admin/*`. | `RF-ADM-14`, `RN-CON-01`, `ADR-0011`, `RNF-SEG-22`, `RNF-MAN-06` | `docs/modelo-de-dados.md` §3.9 |
| `M4-BE-02` | Implementar módulo `Administração` — Catálogo e Estoque: CRUD `/v1/admin/categorias` (2 níveis, unicidade entre irmãs case-insensitive `D-65`, bloqueio de exclusão não vazia), `/v1/admin/produtos*` (criação desativada com Estoque `0`, ativação exigindo ≥ 1 imagem, desativação lógica preservando histórico, upload `multipart/form-data` validando *magic bytes*, ≤ 5 MB, ≤ 8 imagens, `sharp` WebP sem EXIF com UUID em `STORAGE_DIR` `RNF-SEG-20`, reordenação e remoção protegendo última imagem de Produto ativo) e `/v1/admin/produtos/{produtoId}/movimentacoes-estoque` (entrada/ajuste com motivo, proteção Estoque `≥ 0`, Notificação de Estoque Mínimo ao cruzar o limiar uma única vez `RN-EST-06`). | `UC-ADM-01`..`03`, `RN-CAT-01`..`09`, `RN-EST-01`, `RN-EST-02`, `RN-EST-05`, `RN-EST-06`, `RN-NOT-03`, `D-22`, `D-31`, `D-32`, `D-65`, `RNF-CON-03`, `RNF-DES-07`, `RNF-SEG-20`, `RNF-FLX-04` | `packages/contrato/openapi.yaml` (tag Administração — Categorias, Produtos, Estoque) |
| `M4-BE-03` | Implementar módulo `Administração` — Comercial e Operação: Promoções (`/v1/admin/produtos/{produtoId}/promocoes`, encerramento vigente, exclusão futura, `EXCLUDE USING gist` impedindo sobreposição `RN-PRC-02`), Cupons (`/v1/admin/cupons*`, unicidade `citext`, trava após primeiro uso `RN-PRC-15`, listagem de usos/devoluções), Frete e Configurações (`/v1/admin/frete/regioes*` validando continuidade 0 g → aberto sem buracos `RN-FRT-07`, `/v1/admin/configuracoes`), Contas Internas (`/v1/admin/contas-internas*` gerando senha temporária de exibição única, revogando sessões na mudança de papel/desativação/redefinição, bloqueando auto-desativação e último Administrador `RN-CON-07`), Pedidos (`GET /v1/admin/pedidos*` com filtro `atrasado` e Estornos com falha `D-57`), Ocorrências (`/v1/admin/ocorrencias*` com lock contra resolução concorrente `409 OCORRENCIA_JA_RESOLVIDA`), Moderação de Avaliações (`/v1/admin/avaliacoes*` recalculando `nota_media`) e Painel (`/v1/admin/painel`, `D-28`). | `UC-ADM-04`..`11`, `RN-PRC-01`..`15`, `RN-FRT-01`..`07`, `RN-CON-05`..`09`, `RN-LOG-02`..`06`, `RN-AVA-04`, `RN-AVA-05`, `D-10`, `D-11`, `D-17`, `D-19`, `D-26`, `D-28`, `D-50`, `D-57` | `packages/contrato/openapi.yaml` (tag Administração — demais operações) |
| `M4-BE-04` | Implementar módulo `Conta` — LGPD (`POST /v1/conta/exportacao` e `POST /v1/conta/exclusao`): reconfirmação de senha, geração imediata do JSON completo do titular sem credenciais com trava de 24 h mantendo apenas a exportação mais recente (`D-66`), bloqueio de exclusão com Pedidos não finalizados (`409 PEDIDOS_NAO_FINALIZADOS`), anonimização completa de dados pessoais liberando e-mail/CPF, exclusão de exportações/Carrinho/Lista de Desejos/Notificações/consentimentos, revogação de todas as sessões e preservação dos Pedidos por 5 anos (`D-14`, `D-66`, `RNF-SEG-18`). | `UC-CON-08`, `UC-CON-09`, `RN-LEG-04`..`08`, `RN-CON-06`, `RN-CON-08`, `RN-CON-09`, `D-14`, `D-66`, `D-67`, `D-71`, `RNF-SEG-17`, `RNF-SEG-18` | `packages/contrato/openapi.yaml` (tag Conta LGPD) |
| `M4-BE-05` | Implementar suíte transversal de auditoria de segurança e contrato (`TC-SEG-01` BOLA/IDOR em todos os recursos de Cliente, `TC-SEG-02` Mass Assignment em todas as rotas de escrita, `TC-SEG-03` RBAC negação por padrão em 100% das rotas internas + 36 transições, `TC-SEG-04` validação integral das 98 rotas em `NODE_ENV=production` sem stack/SQL e `size=51 → 400`), além de conferir todos os 24 controles `RNF-SEG-01`..`24`. | `RNF-SEG-01`..`24`, `RNF-COM-02`, `RNF-DES-06`, `RNF-MAN-01`, `RNF-MAN-02`, `RNF-MAN-06` | `docs/requisitos/nao-funcionais.md` §RNF-SEG |
| `M4-BE-06` | Implementar seed de carga determinístico (`pnpm --filter api db:seed:carga -- --seed=20261127 --quantidade=10000`, `mulberry32`, lotes de 500 com `movimentacoes_estoque` e `ANALYZE`) e scripts de teste de carga **k6** (`20 usuários virtuais durante 2 minutos`, `D-36`, `D-69`) validando `p95 ≤ 300 ms` em leituras de catálogo (`RNF-DES-02`) e `p95 ≤ 800 ms` com zero `5xx` em `POST /v1/pedidos` (`RNF-DES-03`). | `D-36`, `D-69`, `RNF-ADQ-07`, `RNF-DES-02`, `RNF-DES-03`, `RNF-CON-03` | `docs/guia-desenvolvimento.md` §4.6 |

### 9.4 Operações OpenAPI Entregues no Marco 4 (43 operações)

| # | Método | Rota (`/v1`) | `operationId` | Quem consome (`apps/web` / ator) |
|---|---|---|---|---|
| 1 | `POST` | `/v1/conta/exportacao` | `exportarDadosPessoais` | `/conta` aba Privacidade (Server Action — Cliente) |
| 2 | `POST` | `/v1/conta/exclusao` | `excluirMinhaConta` | `/conta` aba Privacidade (Server Action — Cliente) |
| 3 | `GET` | `/v1/admin/categorias` | `adminListarCategorias` | `/admin/categorias`, `/admin/produtos/*` (Server Component — Administrador) |
| 4 | `POST` | `/v1/admin/categorias` | `adminCriarCategoria` | `/admin/categorias` (Server Action — Administrador) |
| 5 | `PATCH` | `/v1/admin/categorias/{categoriaId}` | `adminAtualizarCategoria` | `/admin/categorias` (Server Action — Administrador) |
| 6 | `DELETE` | `/v1/admin/categorias/{categoriaId}` | `adminExcluirCategoria` | `/admin/categorias` (Server Action — Administrador) |
| 7 | `GET` | `/v1/admin/produtos` | `adminListarProdutos` | `/admin/produtos` (Server Component — Administrador) |
| 8 | `POST` | `/v1/admin/produtos` | `adminCriarProduto` | `/admin/produtos/novo` (Server Action — Administrador) |
| 9 | `GET` | `/v1/admin/produtos/{produtoId}` | `adminDetalharProduto` | `/admin/produtos/[id]*` (Server Component — Administrador) |
| 10 | `PATCH` | `/v1/admin/produtos/{produtoId}` | `adminAtualizarProduto` | `/admin/produtos/[id]` (Server Action — Administrador) |
| 11 | `POST` | `/v1/admin/produtos/{produtoId}/ativacao` | `adminAtivarProduto` | `/admin/produtos`, `/admin/produtos/[id]` (Server Action — Administrador) |
| 12 | `POST` | `/v1/admin/produtos/{produtoId}/desativacao` | `adminDesativarProduto` | `/admin/produtos`, `/admin/produtos/[id]` (Server Action — Administrador) |
| 13 | `POST` | `/v1/admin/produtos/{produtoId}/imagens` | `adminEnviarImagemProduto` | `/api/admin/produtos/[id]/imagens` (Route Handler multipart — Administrador) |
| 14 | `PATCH` | `/v1/admin/produtos/{produtoId}/imagens` | `adminReordenarImagensProduto` | `/admin/produtos/[id]` (Server Action — Administrador) |
| 15 | `DELETE` | `/v1/admin/produtos/{produtoId}/imagens/{imagemId}` | `adminRemoverImagemProduto` | `/admin/produtos/[id]` (Server Action — Administrador) |
| 16 | `GET` | `/v1/admin/produtos/{produtoId}/movimentacoes-estoque` | `adminListarMovimentacoesEstoque` | `/admin/produtos/[id]/estoque` (Server Component — Administrador) |
| 17 | `POST` | `/v1/admin/produtos/{produtoId}/movimentacoes-estoque` | `adminRegistrarMovimentacaoEstoque` | `/admin/produtos/[id]/estoque` (Server Action — Administrador) |
| 18 | `GET` | `/v1/admin/produtos/{produtoId}/promocoes` | `adminListarPromocoesProduto` | `/admin/produtos/[id]/promocoes` (Server Component — Administrador) |
| 19 | `POST` | `/v1/admin/produtos/{produtoId}/promocoes` | `adminCriarPromocao` | `/admin/produtos/[id]/promocoes` (Server Action — Administrador) |
| 20 | `POST` | `/v1/admin/promocoes/{promocaoId}/encerramento` | `adminEncerrarPromocao` | `/admin/produtos/[id]/promocoes` (Server Action — Administrador) |
| 21 | `DELETE` | `/v1/admin/promocoes/{promocaoId}` | `adminExcluirPromocaoFutura` | `/admin/produtos/[id]/promocoes` (Server Action — Administrador) |
| 22 | `GET` | `/v1/admin/cupons` | `adminListarCupons` | `/admin/cupons` (Server Component — Administrador) |
| 23 | `POST` | `/v1/admin/cupons` | `adminCriarCupom` | `/admin/cupons` (Server Action — Administrador) |
| 24 | `GET` | `/v1/admin/cupons/{cupomId}` | `adminDetalharCupom` | `/admin/cupons/[id]` (Server Component — Administrador) |
| 25 | `PATCH` | `/v1/admin/cupons/{cupomId}` | `adminAtualizarCupom` | `/admin/cupons/[id]` (Server Action — Administrador) |
| 26 | `GET` | `/v1/admin/cupons/{cupomId}/usos` | `adminListarUsosCupom` | `/admin/cupons/[id]` (Server Component — Administrador) |
| 27 | `GET` | `/v1/admin/frete/regioes` | `adminListarRegioesFrete` | `/admin/frete` (Server Component — Administrador) |
| 28 | `PUT` | `/v1/admin/frete/regioes/{digitoCep}` | `adminAtualizarRegiaoFrete` | `/admin/frete` (Server Action — Administrador) |
| 29 | `GET` | `/v1/admin/configuracoes` | `adminObterConfiguracoes` | `/admin/frete` (Server Component — Administrador) |
| 30 | `PUT` | `/v1/admin/configuracoes` | `adminAtualizarConfiguracoes` | `/admin/frete` (Server Action — Administrador) |
| 31 | `GET` | `/v1/admin/contas-internas` | `adminListarContasInternas` | `/admin/contas-internas` (Server Component — Administrador) |
| 32 | `POST` | `/v1/admin/contas-internas` | `adminCriarContaInterna` | `/admin/contas-internas` (Server Action — Administrador) |
| 33 | `PATCH` | `/v1/admin/contas-internas/{usuarioId}` | `adminAtualizarContaInterna` | `/admin/contas-internas` (Server Action — Administrador) |
| 34 | `POST` | `/v1/admin/contas-internas/{usuarioId}/redefinicao-senha` | `adminRedefinirSenhaContaInterna` | `/admin/contas-internas` (Server Action — Administrador) |
| 35 | `GET` | `/v1/admin/pedidos` | `adminListarPedidos` | `/admin/pedidos` (Server Component — Administrador) |
| 36 | `GET` | `/v1/admin/pedidos/{pedidoId}` | `adminDetalharPedido` | `/admin/pedidos/[id]` (Server Component — Administrador) |
| 37 | `GET` | `/v1/admin/ocorrencias` | `adminListarOcorrencias` | `/admin/ocorrencias` (Server Component — Administrador) |
| 38 | `GET` | `/v1/admin/ocorrencias/{ocorrenciaId}` | `adminDetalharOcorrencia` | `/admin/ocorrencias/[id]` (Server Component — Administrador) |
| 39 | `POST` | `/v1/admin/ocorrencias/{ocorrenciaId}/resolucao` | `adminResolverOcorrencia` | `/admin/ocorrencias/[id]` (Server Action — Administrador) |
| 40 | `GET` | `/v1/admin/avaliacoes` | `adminListarAvaliacoes` | `/admin/avaliacoes` (Server Component — Administrador) |
| 41 | `POST` | `/v1/admin/avaliacoes/{avaliacaoId}/ocultacao` | `adminOcultarAvaliacao` | `/admin/avaliacoes` (Server Action — Administrador) |
| 42 | `POST` | `/v1/admin/avaliacoes/{avaliacaoId}/exibicao` | `adminExibirAvaliacao` | `/admin/avaliacoes` (Server Action — Administrador) |
| 43 | `GET` | `/v1/admin/painel` | `adminObterPainel` | `/admin` (Server Component — Administrador) |

### 9.5 Casos de Teste de Aceitação (`TC-*`) do Marco 4 (23 casos)

| Caso de Teste | Nível | Critério de Aceite no Marco 4 |
|---|---|---|
| `TC-AVA-03` | Ponta a ponta da API | Moderação de Avaliação: ocultar exigindo motivo, recálculo da nota média pública, visibilidade ao autor com motivo e reexibição. |
| `TC-ADM-01` | Ponta a ponta da API | Categorias: limite de 2 níveis, unicidade entre irmãs case-insensitive (`D-65`), reordenação e bloqueio de exclusão com filhos/Produtos Desativados. |
| `TC-ADM-02` | Ponta a ponta da API | Cadastro/edição de Produto (desativado, Estoque `0`, Estoque Mínimo padrão `5`) sem alterar Pedidos antigos. |
| `TC-ADM-03` | Ponta a ponta da API | Upload de imagem: `403` para não Administrador, recusa SVG (`400`) e > 5 MB (`413`), limite 8 imagens, WebP sem EXIF com nome UUID fora de pasta pública. |
| `TC-ADM-04` | Ponta a ponta da API | Ativação exigindo ≥ 1 imagem e desativação lógica preservando Pedidos e marcando indisponível no Carrinho/Lista de Desejos. |
| `TC-ADM-05` | Ponta a ponta da API | Movimentação de Estoque imutável, proteção contra Estoque negativo e Notificação única ao cruzar Estoque Mínimo. |
| `TC-ADM-06` | Ponta a ponta da API | Promoções: preço < normal, bloqueio de sobreposição, exclusão futura e encerramento antecipado sem afetar Pedidos antigos. |
| `TC-ADM-07` | Ponta a ponta da API | Cupons: unicidade case-insensitive, trava de tipo/valor após primeiro uso (`RN-PRC-15`), desativação e listagem de usos/devoluções. |
| `TC-ADM-08` | Ponta a ponta da API | Regiões de Frete (0 g até aberto sem buraco/sobreposição) e validação positiva dos limites configuráveis da loja. |
| `TC-ADM-09` | Ponta a ponta da API | Contas internas: unicidade de e-mail, senha temporária exibida 1 vez, troca obrigatória e revogação na redefinição/reativação. |
| `TC-ADM-10` | Ponta a ponta da API | Mudança de papel/desativação bloqueando auto-desativação e último Administrador ativo, sem exclusão física e com revogação imediata. |
| `TC-ADM-11` | Ponta a ponta da API | Consulta administrativa de Pedidos com todos os filtros, atrasados (> 2 dias úteis), Ocorrências e Estornos com falha (`D-57`). |
| `TC-ADM-12` | Ponta a ponta da API | Resolução de Ocorrência (liberar com observação ou cancelar com motivo) e bloqueio de resolução concorrente (`409`). |
| `TC-ADM-13` | Ponta a ponta da API | Indicadores do painel (com zero Pedidos sem divisão por zero e com receita líquida, ticket médio, Estoque Mínimo, atrasados e Ocorrências). |
| `TC-ADM-14` | Ponta a ponta da API | Trilha de auditoria gravando autor, timestamp UTC, entidade e valores anterior/novo em mutações administrativas. |
| `TC-LEG-01` | Playwright | Rodapé institucional com identificação da loja em todas as páginas e página `/contato` estática sem formulário (`D-40`, `D-63`). |
| `TC-LEG-03` | Ponta a ponta da API | Exportação LGPD: senha obrigatória, JSON sem credenciais, limite de 24 h e substituição mantendo apenas a mais recente (`D-66`). |
| `TC-LEG-04` | Ponta a ponta da API | Exclusão LGPD: bloqueio com Pedido ativo, anonimização completa, remoção de exportações (`D-66`), liberação de e-mail/CPF e guarda de Pedidos por 5 anos. |
| `TC-LEG-05` | Playwright | Consentimento de marketing desmarcado por padrão, registro auditável com versão/timestamp e retirada sem desativar conta. |
| `TC-SEG-01` | Ponta a ponta da API | Auditoria integral BOLA/IDOR (Cliente A × Cliente B) sobre Pedido, Endereço de Entrega, Carrinho, Lista de Desejos, Avaliação e exportação LGPD. |
| `TC-SEG-02` | Ponta a ponta da API | Auditoria integral de Mass Assignment (`400`) recusando `papel`, `precoCentavos`, `descontoCentavos`, `status`, `clienteId`, `estoque` extras. |
| `TC-SEG-03` | Ponta a ponta da API | Negação por padrão (RBAC em 100% das rotas de Administrador e Operador Logístico) + matriz completa das 36 transições de Status. |
| `TC-SEG-04` | Contrato | Validação integral das **98 rotas** contra OpenAPI 3.1, Problem Details RFC 9457 sem stack/SQL em `NODE_ENV=production` e limite `size=51 → 400`. |

### 9.6 Gate de Integração Final e Checklist de Aceite (DoD do Marco 4 e do MVP)

```bash
# 1. Validacao contratual completa sobre todas as 98 operacoes
pnpm --filter @loja/contrato lint
pnpm --filter @loja/contrato generate && git diff --exit-code packages/contrato/
pnpm --filter @loja/contrato proxy

# 2. Suites completas unitarias, API e2e e Playwright (3 motores + axe)
pnpm lint && pnpm typecheck && pnpm test
pnpm --filter api test:e2e
pnpm --filter web build && pnpm --filter web e2e

# 3. Carga deterministica (10.000 Produtos) e k6 (20 VUs por 2 minutos)
pnpm --filter api db:seed:carga -- --seed=20261127 --quantidade=10000
k6 run tests/carga/catalogo-e-pedidos.js
```

- [ ] **98 de 98 operações** do `packages/contrato/openapi.yaml` implementadas e aprovadas sob `prism proxy --errors` (`RNF-MAN-01`, `RNF-MAN-02`).
- [ ] **89 de 89 Casos de Teste** de `docs/requisitos/casos-de-teste.md` executados e aprovados.
- [ ] Suíte Playwright (incluindo os 4 fluxos críticos `TC-PED-10`, `TC-PAG-03`, `TC-CAN-01`, `TC-PED-11`) e auditoria `@axe-core/playwright` WCAG 2.2 AA verdes em **Chromium, Firefox e WebKit**, complementadas por execução manual em Safari e Edge (`RNF-COM-01`, `RNF-INT-01`).
- [ ] CSP imposta (`Content-Security-Policy` com nonce) ativa sem violações no console e cabeçalhos de segurança verificados com `curl -I` (`RNF-SEG-19`, `PROD-02`, `PROD-03`).
- [ ] Lighthouse mobile (5 execuções sobre `pnpm build && pnpm start`) atingindo **LCP ≤ 2,5 s** (p75) na home, listagem de Categoria e PDP (`RNF-DES-01`).
- [ ] Teste de carga k6 com **10.000 Produtos** (20 usuários virtuais durante 2 minutos, `D-69`) atingindo **p95 ≤ 300 ms** nas leituras de catálogo (`RNF-DES-02`) e **p95 ≤ 800 ms** com zero `5xx` em `POST /v1/pedidos` (`RNF-DES-03`).
- [ ] Demonstração de clone limpo subindo todo o ambiente em até **3 comandos** (`pnpm install`, `docker compose up -d`, `pnpm dev`, `RNF-FLX-01`), com `pnpm audit --audit-level=high` e scanner de segredos zerados (`RNF-SEG-23`).

### 9.7 Riscos e Mitigação (Marco 4)

| Risco | Impacto | Mitigação |
|---|---|---|
| Alto volume de 43 operações administrativas comprimir o tempo para Playwright, Lighthouse e k6 na Semana 5. | Atraso no fechamento do gate final de desempenho/acessibilidade. | Reaproveitar padrões de tabela paginada, filtros na URL e formulários RHF/Zod criados nos Marcos 1–3; priorizar `M4-FE-01..03` e `M4-BE-02..03` de segunda a quarta para reservar quinta e sexta ao endurecimento (LGPD, CSP, Playwright 3 motores e k6). |
| CSP imposta bloquear estilos inline do Tailwind, fontes ou script anti-FOUC de tema. | Quebra visual ou erro de console ao sair de `Report-Only`. | Testar o nonce no script anti-FOUC e validar em `Report-Only` desde o Marco 0 antes de ativar imposição no `M4-FE-05` (`PROD-03`). |
| Busca ou `POST /v1/pedidos` estourar `p95 ≤ 300 ms` / `≤ 800 ms` com 10.000 Produtos. | Reprovação de `RNF-DES-02` e `RNF-DES-03` no gate final. | Executar `ANALYZE` ao final do `db:seed:carga`, inspecionar planos de execução (`EXPLAIN ANALYZE`) nos índices `ix_produtos_busca`, `ix_produtos_nome_trgm` e `ix_produtos_listagem`, e evitar consultas N+1 nos services. |
