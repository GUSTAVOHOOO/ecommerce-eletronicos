---
name: verify-web
description: "Executa a verificação estruturada das Cadências 1 e 2 em apps/web (loop:c1, build de produção e test:e2e sobre stub+Prism), com relato objetivo de evidências. Usar após alterar código, testes ou rotas em apps/web/ antes de abrir PR ou encerrar micro-tarefa. Fora de escopo: alterações em apps/api/, packages/contrato/, infra/ ou apenas documentação. Fallback leve: se a mudança for restrita a lógica pura em apps/web/lib/ sem impacto em UI/rotas, execute Cadência 1 (loop:c1) + build e registre o motivo de não rodar test:e2e; se Chromium não estiver disponível, execute loop:c1 + build e oriente test:e2e:docker sem mascarar aprovação."
disable-model-invocation: true
---

# Verificação de Front-End (`apps/web`)

Durante a tarefa, use **só** `pnpm --filter web run verify:tarefa`. Use `pnpm --filter web run verify:main` **apenas** antes de juntar na branch de integração/`main`.

## Regras críticas (ler primeiro)

1. **Invariantes e escopo:** siga `apps/web/AGENTS.md` e `.claude/rules/*.md` sem duplicá-los. Nunca edite `apps/api/**`, `packages/contrato/**`, `apps/web/e2e/holdout/**`, `apps/web/e2e/__screenshots__/**` ou `.env*`.
2. **Oráculos imutáveis:** nunca use `--update-snapshots` (`-u`), `--no-verify`, `HUSKY=0`, nem adicione modificadores de pular ou isolar testes.
3. **Comandos reais:** execute sempre via `pnpm --filter web ...` a partir da raiz do monorepo, usando apenas scripts em `apps/web/package.json` (nunca `npm` direto nem scripts inexistentes).
4. **Evidência antes de afirmação:** só declare aprovação após rodar os comandos e reportar o código de saída real de cada etapa.

## Onde ler conforme a necessidade

| Se você precisa de... | Leia |
|---|---|
| Verificação leve durante a tarefa (`verify:tarefa`), escopo e Cadência 1 (`loop:c1`) | [references/nivel-tarefa.md](references/nivel-tarefa.md) |
| Verificação completa antes de integrar na `main` (`verify:main`, build e E2E) | [references/nivel-main.md](references/nivel-main.md) |
| Contrato de aplicabilidade e fallback leve (só `lib/` ou sem Chromium) | [references/fallback.md](references/fallback.md) |
| Formato do relatório final e conduta em falhas / exit `3` | [references/relatorio.md](references/relatorio.md) |
