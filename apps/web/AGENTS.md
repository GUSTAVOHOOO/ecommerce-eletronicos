# AGENTS.md — `apps/web` (Front-End e BFF)

Instruções operacionais para agentes atuando em `apps/web/` (Next.js 16 App Router + BFF da Loja de Eletrônicos).
Raiz compartilha apenas contexto geral do monorepo; regras de back-end (`apps/api/`) e contrato (`packages/contrato/`) estão fora do escopo deste arquivo.

## Escopo e áreas proibidas

- **Escopo de edição permitido:** apenas `apps/web/`, excluindo `apps/web/e2e/holdout/**`, `apps/web/e2e/__screenshots__/**` e arquivos `.env*`.
- **Proibido editar:** `apps/api/**`, `packages/contrato/**`, `infra/**`, `.github/**`, `.claude/**`, `.hyperresearch/**`, `pnpm-lock.yaml`, `AGENTS.md` e `CLAUDE.md` da raiz.
- **Pacotes (`STACK-06`):** não instale dependências novas sem decisão formal prévia (altera `pnpm-lock.yaml` compartilhado). Proibidos: `axios`, `tanstack-query`, `swr`, `zustand`, `redux`, `yup`, `formik`, `valibot`, `@radix-ui/*`, `jose`, `next-auth` e `middleware.ts` (usar `proxy.ts`).
- **Tamanho de PR/sessão:** mantenha alterações incrementais dentro do teto de `<= 250` LOC em `apps/web/` (ou `max_loc` da micro-tarefa ativa em `feature_list.json`). Não implemente features fora da tarefa atual.
- **Flags e atalhos proibidos:** nunca use `--update-snapshots` (`-u`), `--no-verify`, `HUSKY=0`, `--bare` nem modificadores de teste `.skip`, `.only` ou `.fixme`.

## Comandos reais (`apps/web/package.json`)

Execute sempre com `pnpm --filter web ...` a partir da raiz do monorepo (nunca `npm` direto):

- `pnpm --filter web dev` — servidor de desenvolvimento Next.js 16 (Turbopack) em `http://localhost:3000`.
- `pnpm --filter web build` — build de produção (valida `.env`, tipos e bundle).
- `pnpm --filter web start` — servidor de produção sobre `.next/`.
- `pnpm --filter web lint` — ESLint (`eslint-config-next` + guardrails arquiteturais e anti-supressão em `eslint.config.mjs`).
- `pnpm --filter web typecheck` — `tsc --noEmit` (inclui tipos gerados de `@loja/contrato`).
- `pnpm --filter web test` — Vitest + Testing Library em `__tests__/**/*.test.{ts,tsx}` (alias equivalente: `pnpm --filter web run test:run`).
- `pnpm --filter web run loop:c1` — harness da Cadência 1 (`scripts/front-loop/cadencia1-check.mjs`): valida `feature_list`, roda `tsc --noEmit --incremental`, ESLint incremental nos arquivos alterados de `apps/web/`, Vitest e sondas `*.agent.spec.ts`. Suporta `-- --validate-only`, `-- --eslint-all` e `-- --skip-probes`.
- `pnpm --filter web run e2e:stub` — sobe stub determinístico *stateful* do Marco 1 (`127.0.0.1:4011`) atrás de `prism proxy --errors` (`127.0.0.1:4010`).
- `pnpm --filter web run front:stub` — sobe stub + Prism (`4011`/`4010`, reutilizando se já ativo), compila `.next` só se faltar (`--build` força) e inicia o front em `http://127.0.0.1:3000` (`--porta N` altera a porta).
- `pnpm --filter web run test:e2e` — suíte Playwright (`mobile` e `desktop`, excluindo `holdout/**`) contra `pnpm start` em produção na porta `3000`.
- `pnpm --filter web run test:e2e:holdout` — projetos `holdout-mobile`, `holdout-tablet` e `holdout-desktop` (somente leitura; não modifique testes nem snapshots de holdout).
- `pnpm --filter web run test:e2e:docker` — roda `scripts/front-loop/playwright-docker.sh` em container Linux canônico (`mcr.microsoft.com/playwright`).

## Arquitetura, BFF e invariantes (`STACK-01..03, 05..06`, `DEC-10`)

- **Layout sem `src/` (`STACK-01`):** rotas, componentes, utilitários e testes ficam diretamente em `app/`, `components/`, `lib/`, `__tests__/` e `e2e/` sob `apps/web/`, com alias `@/*` apontando para `./*`.
- **UI e formulários (`STACK-02`, `STACK-03`, `STACK-05`):** use `shadcn/ui` sobre `@base-ui/react` (`components/ui/`) e React Hook Form + `@hookform/resolvers` + Zod 4 (`lib/schemas/`). Rotas, pastas e identificadores de domínio usam português sem acentos; UI, moeda (`BRL`, centavos inteiros) e datas (`America/Sao_Paulo`) seguem `pt-BR`.
- **Sem flags experimentais (`DEC-10`):** em `next.config.ts`, são proibidos `cacheComponents`, `partialPrefetching`, `reactCompiler` e qualquer chave `experimental.*` (inclusive `experimental.testProxy`). Cache é explícito por chamada via `PoliticaCacheFetch` em `lib/api.ts`, seguindo obrigatoriamente a tabela de tags, TTLs e invalidações em `docs/frontend-cache.md`.
- **Leitura de casos de uso (`UC-*`) e índice de regras:** ao implementar um caso de uso (`UC-*`), leia o fluxo principal **e** todas as extensões (`2a`, `3a`...) e os fluxos de ligação com outras telas (redirects com parâmetros como `?redefinida=1` ou `?pendente=1`, avisos e links entre telas). Para localizar rapidamente regras e decisões por ID, consulte `docs/indice-de-ids.md`.
- **Cliente BFF único (`API-17`, `AUTH-12`):** `fetch()` global é permitido exclusivamente em `lib/api.ts` (enforçado por `guardrails/no-fetch-outside-api`). Módulos de servidor (`lib/api.ts`, `lib/auth.ts`, `lib/dal.ts`, serviços `lib/<recurso>.ts`) devem iniciar com `import 'server-only'`.
- **Fronteira de imports:** proibido importar `apps/api/**`, `@loja/api/*` ou usar caminhos relativos que escapem de `apps/web/` (`guardrails/no-escape-web-root` e `no-restricted-imports`).
- **Cookies e sessão (`AUTH-02`, `AUTH-12`):** sessão fica somente em cookies `HttpOnly` `__Host-` gerenciados no servidor (`lib/cookie.ts` alterna para `dev_` apenas com `NODE_ENV !== 'production'` e `APP_BASE_URL` `http://`). Nunca use `localStorage`, `sessionStorage` ou `document.cookie` para tokens, nem exponha segredos em props ou logs. Mantenha host consistente (`127.0.0.1` vs `localhost`) em testes E2E.
- **Erros RFC 9457 (`API-18`):** `application/problem+json` é tratado apenas em `lib/api.ts`, `lib/api-error.ts`, `lib/erros-api.ts` e `lib/tratar-erro.ts`. Nunca compare strings de `detail` nem exiba stack trace ao usuário.
- **Prism (`e2e:stub`):** quando `API_BASE_URL` apontar para o `prism proxy` (`http://127.0.0.1:4010`), configure **sem** o sufixo `/v1`; o contrato declara rotas sem `/v1` em `paths:`. Injeção de falhas BFF (`401`/`403`/`404`/`429`/`500`) usa `POST /__cenario` e `POST /__reset` diretamente no stub (`127.0.0.1:4011`), nunca passando pelo Prism.
- **Anti-supressão (ESLint/TS):** `eslint-disable` irrestrito é bloqueado; toda supressão exige regra explícita e justificativa após ` -- ` (>= 5 caracteres). `@ts-ignore` e `@ts-nocheck` são proibidos; `@ts-expect-error` exige descrição (>= 10 caracteres).

## Infraestrutura do loop, hooks e sandbox

- **Cadência 1 (loop rápido intra-tarefa):** orientada por `scripts/front-loop/cadencia1-check.mjs` e `scripts/front-loop/feature_list.schema.json` (exemplo em `scripts/front-loop/feature_list.exemplo.json`). Garante no máximo 1 micro-tarefa `in_progress`, `max_rounds <= 5`, `max_turns <= 15`, `max_budget_usd <= 3.00`, `max_stagnant_rounds <= 2` e `passes: true` somente quando `status === "passed"`.
- **Sandbox e perfis Claude Code (`.claude/hooks/README.md`, `docs/frontend-loop-sandbox.md`):**
  - Perfil interativo: `.claude/settings.json` (`guard-flags.mjs`).
  - Perfil autônomo: `.claude/settings.agente.json` (`guard-frontend-scope.mjs`, `block-config-tampering.mjs`, `bubblewrap`/`seccomp` sem acesso à rede externa).
- **Regra Windows vs. WSL2/Docker:** loops autônomos (`claude -p` / `codex exec`) são **proibidos em Windows nativo**; rode apenas em Linux/WSL2 via `scripts/front-loop/run-autonomous-wsl.sh` (`--validate-settings`, `--check`, `--dry-run`). Playwright em Cadência 2/3 roda fora do `bubblewrap`, em container Docker Linux via `pnpm --filter web run test:e2e:docker`.

## Code Review Rules

Ao revisar diffs em `apps/web/`, rejeite ou sinalize como bloqueante qualquer ocorrência abaixo:

1. **Vazamento de escopo:** alterações fora de `apps/web/` ou modificações em `apps/web/e2e/holdout/**`, `apps/web/e2e/__screenshots__/**` ou `.env*`.
2. **Violações de BFF/segurança:** `fetch()` fora de `lib/api.ts`, módulo de servidor sem `import 'server-only'`, chamada sem `PoliticaCacheFetch` (ou divergente de `docs/frontend-cache.md`), import de `apps/api`/`@loja/api` ou token/credencial em código client-side, props ou logs.
3. **Desvio de stack (`STACK-01..03, 05..06`, `DEC-10`):** criação de diretório `src/`, introdução de flags `experimental.*`/`cacheComponents`/`reactCompiler` em `next.config.ts`, `middleware.ts` no lugar de `proxy.ts`, ou pacote novo fora da stack sem decisão formal.
4. **Erosão de oráculos:** supressões `@ts-ignore`/`@ts-nocheck`, `eslint-disable` sem regra e justificativa ` -- `, modificadores `.skip`/`.only`/`.fixme` em testes, ou comandos com `--update-snapshots`/`--no-verify`.
5. **Regressão de qualidade e a11y:** ausência de cobertura unitária (`pnpm --filter web test`) ou E2E/WCAG 2.2 AA (`pnpm --filter web run test:e2e`) para novos fluxos, ou PR excedendo 250 LOC sem justificativa de fatiamento.
