# Relatório obrigatório ao concluir

Entregue um resumo curto com os comandos realmente executados e seus códigos de saída:

| Etapa | Comando | Resultado (`pass` / `fail` / `não executado`) | Observações (`duration_ms`, `remaining_delta`, traces) |
|---|---|---|---|
| Nível tarefa (Cadência 1) | `pnpm --filter web run verify:tarefa` (ou `loop:c1`) | ... | ... |
| Build (pré-integração) | `pnpm --filter web build` | ... | ... |
| Nível main (Cadência 2 + holdouts) | `pnpm --filter web run verify:main` (ou `test:e2e`) | ... | projetos `mobile` e `desktop` |

Se qualquer etapa falhar ou atingir exit `3`, liste a causa raiz observada, o caminho do artefato/trace e o próximo passo recomendado sem mascarar o erro.
