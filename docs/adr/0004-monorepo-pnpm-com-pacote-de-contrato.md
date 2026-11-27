# Monorepo com pnpm workspaces e um pacote de contrato compartilhado

Front (`apps/web`) e back (`apps/api`) ficam no mesmo repositório, com pnpm workspaces e sem Turborepo, porque com dois devs o ganho não compensa a configuração. O `packages/contrato` guarda o `openapi.yaml` e os tipos TypeScript gerados dele. Quando o contrato muda, os tipos são gerados de novo e o TypeScript aponta erro nos dois lados. Mudanças em `packages/contrato` só entram por PR aprovado pelos dois devs.
