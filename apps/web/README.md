# `apps/web` — Front-end e BFF (Next.js 16 App Router)

Aplicação web da **Loja de Eletrônicos** construída com Next.js 16 (App Router, TypeScript estrito, Tailwind CSS v4, Turbopack) e `shadcn/ui` sobre **Base UI** (`@base-ui/react`). Atua como **Backend for Frontend (BFF)** da API REST NestJS (`/v1`), mantendo tokens e comunicação com a API exclusivamente no servidor (`ADR-0002`, `AUTH-12`).

## Pré-requisitos e execução local

1. Na raiz do monorepo, instale as dependências:
   ```bash
   pnpm install
   ```
2. Revise `apps/web/.env`, criado pela instalação a partir de `apps/web/.env.example`.
3. Inicie o servidor de desenvolvimento na porta `3000`:
   ```bash
   pnpm --filter web dev
   ```
4. Para desenvolver contra o mock do contrato OpenAPI (`@loja/contrato`) antes das rotas existirem na API:
   ```bash
   # Terminal 1
   pnpm --filter @loja/contrato mock

   # Terminal 2
   API_BASE_URL=http://localhost:4010 SSE_MOCK_ENABLED=true pnpm --filter web dev
   ```

> **Validação de ambiente na subida (`PROD-01`, `API-08`):** `instrumentation.ts` valida `lib/env.ts` com Zod 4 antes de aceitar requisições. Variáveis ausentes ou `NEXT_PUBLIC_API_URL` encerram o processo com código diferente de zero listando os nomes faltantes.

## Autenticação no Marco 1

`/login`, `/trocar-senha-obrigatoria` e `/conta` usam a API configurada em `API_BASE_URL`. O proxy renova a sessão em rotas privadas. A DAL consulta a Conta na API e bloqueia a navegação de contas internas enquanto a troca de senha estiver pendente. A opção **Sair** remove os cookies de sessão mesmo se a API estiver indisponível.

O Next desabilita o log de argumentos das Server Actions em desenvolvimento para preservar as senhas dos formulários.

## Scripts disponíveis (`pnpm --filter web <script>`)

| Script | Descrição |
|---|---|
| `dev` | Sobe o servidor Next.js 16 com Turbopack em `http://localhost:3000` |
| `build` | Gera o build de produção (exige `.env` válido) |
| `start` | Sobe o servidor de produção a partir de `.next` |
| `lint` | Executa ESLint (`eslint-config-next` + TypeScript) |
| `typecheck` | Verifica tipos TypeScript com `tsc --noEmit` (incluindo `@loja/contrato`) |
| `test` | Executa testes unitários e de componente com Vitest + Testing Library |
| `test:e2e` | Executa testes ponta a ponta e auditoria WCAG 2.2 AA com Playwright + `@axe-core/playwright` |

## Rotas do Marco 0

- `/` — Página inicial base usando os tokens de `DESIGN.md` e alternador Claro/Escuro/Sistema.
- `/design-system` — Vitrine interna (`robots: noindex, nofollow`, `DEC-12`) com tokens OKLCH, escala tipográfica e primitivos `shadcn/ui` sobre Base UI.

## O que o Marco 1 implementa

Conforme [`docs/pre-implementacao.md`](../../docs/pre-implementacao.md) e [`docs/frontend.md`](../../docs/frontend.md), o **Marco 1 (Auth BFF + Catálogo)** entregará sobre esta fundação:

- Camada completa de consumo da API (`lib/api.ts` + validação Zod 4, `lib/erros-api.ts` com os 63 códigos RFC 9457 e `lib/tratar-erro.ts`);
- Sessão via cookies `__Host-` (`HttpOnly`, `Secure`, `SameSite=Lax`), DAL (`lib/dal.ts` com `verificarSessao()` e `exigirPapel()`), renovação rotativa em `proxy.ts`, `/sessao-expirada` e `/acesso-negado`;
- Telas de autenticação (`/cadastro`, `/verificar-email`, `/login`, `/recuperar-senha`, `/trocar-senha-obrigatoria`), Minha Conta e Endereços de Entrega com consulta ViaCEP;
- Vitrine completa da loja (Home, Busca, Categorias com filtros facetados na URL, PDP com cálculo de Frete por CEP, Comparador de até 4 Produtos e proxy `/imagens/[arquivo]`).
