/**
 * Ponto de entrada de tipos do contrato OpenAPI 3.1 (`@loja/contrato`).
 *
 * Os tipos em `./gerado/api.d.ts` são gerados a partir de `packages/contrato/openapi.yaml`
 * via `pnpm --filter @loja/contrato gerar` (openapi-typescript).
 * Não edite os arquivos gerados manualmente.
 */
export type { paths, components, operations, webhooks } from './gerado/api.js';
