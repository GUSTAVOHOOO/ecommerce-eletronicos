# `@loja/contrato`

Pacote compartilhado do monorepo que mantém `openapi.yaml` como fonte única da verdade da API REST da Loja de Eletrônicos (`ADR-0001`, `ADR-0004`) e exporta os tipos TypeScript gerados sem custo de runtime para `apps/web` e `apps/api`.

## Governança (`CODEOWNERS`)

Qualquer alteração em `packages/contrato/` exige aprovação de ambos os desenvolvedores (`@dev-frontend` e `@dev-backend`) conforme `.github/CODEOWNERS` (`RNF-MAN-03`).

## Comandos disponíveis

A partir da raiz do monorepo ou com `--filter @loja/contrato`:

| Comando | Ação |
|---|---|
| `pnpm contrato:lint` | Valida `openapi.yaml` (OpenAPI 3.1) com Redocly CLI (`RNF-COM-03`). |
| `pnpm contrato:gerar` | Gera `src/gerado/api.d.ts` a partir de `openapi.yaml` via `openapi-typescript`. |
| `pnpm contrato:verificar` | Regenera os tipos e falha se houver `git diff` pendente (`RNF-MAN-01`). |
| `pnpm contrato:mock` | Sobe o mock Stoplight Prism na porta `4010` (`RNF-COM-04`). |
| `pnpm contrato:proxy` | Sobe o Validation Proxy (`prism proxy --errors`) contra `http://localhost:3001/v1` na porta `4010` (`RNF-MAN-02`). |
| `pnpm --filter @loja/contrato typecheck` | Executa checagem TypeScript dos tipos exportados (`tsc --noEmit`). |

> **Observação sobre o Prism (`docs/frontend.md` §11.2):** o Stoplight Prism ignora o prefixo `/v1` declarado em `servers[0].url`. Em modo mock, configure `API_BASE_URL=http://localhost:4010` em `apps/web/.env`; contra a API NestJS real, use `API_BASE_URL=http://localhost:3001/v1`.

## Consumo via `workspace:*`

Adicione `"@loja/contrato": "workspace:*"` em `package.json` de `apps/web` ou `apps/api` e importe apenas os tipos:

```ts
import type { paths, components, operations } from '@loja/contrato';
```
