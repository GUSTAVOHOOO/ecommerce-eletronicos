# Aplicabilidade e fallback leve

## Contrato de aplicabilidade

- **Aplicável quando:** houver alterações em `apps/web/{app,components,lib,__tests__,e2e}/` ou configuração de build/lint/testes em `apps/web/`.
- **Não aplicável quando:** a tarefa mexer apenas em documentação, `.claude/`, `apps/api/`, `packages/contrato/` ou `infra/` — interrompa esta skill e use a verificação própria da área.

## Fallback leve

- **Mudança pura em `apps/web/lib/` sem impacto em rotas/UI:** rode `pnpm --filter web run verify:tarefa` (ou `loop:c1`) + `pnpm --filter web build`; `test:e2e` pode ser omitido apenas se justificado explicitamente no relatório final.
- **Ambiente sem Chromium local:** rode `pnpm --filter web run verify:tarefa` (ou `loop:c1`) + `pnpm --filter web build`, marque `test:e2e` como `não executado (ambiente)` e indique `pnpm --filter web run test:e2e:docker` — nunca reporte como aprovado.
