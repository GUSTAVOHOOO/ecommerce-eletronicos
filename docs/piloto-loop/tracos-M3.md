# Traços do Marco 3 do front

Aprendizados relatados pelos agentes no `worker_done` (seção "traço"). A curadoria (virar regra ou não) é do dono.

## Leva 0

| # | Tarefa | Erro | Regra sugerida pelo agente |
|---|---|---|---|
| M3-T1 | orquestração | Worktree de integração `marco3` (e as filhas) nasceu sem `node_modules`: o 1º `verify:main` caiu no lint em 2 s. | Orquestrador: `pnpm install --frozen-lockfile` logo após criar a worktree de integração. |
| M3-T2 | `M3-03` (revisão) | `PaginacaoExplicita` tinha rótulo fixo "produto/produtos" e `/pedidos` mostrava "N produtos"; o agente viu e não mexeu por estar fora da lista de arquivos. | Componente compartilhado com texto de domínio recebe o rótulo por prop; spec deve autorizar ajuste mínimo em componente compartilhado quando o texto não servir. |

## Leva 1

| # | Tarefa | Erro | Regra sugerida pelo agente |
|---|---|---|---|
| M3-T3 | `M3-05`, `M3-06`, `M3-08` | Volta 1 do `verify:tarefa` perdida em worktree filha sem `node_modules`. | Conferir `node_modules` (e rodar `pnpm install --frozen-lockfile`) antes da 1ª volta; sugestão: o `cadencia1-check.mjs` detectar e avisar. |
| M3-T4 | `M3-05`, `M3-06`, `M3-08` | Primeira escrita acima do teto (266/250, 278/250, 346/240): voltas extras só para compactar (mesmo padrão do M2-T2). | Medir LOC antes da 1ª volta; tetos ≤ 240 exigem planejar o corte já no desenho. |
| M3-T5 | `M3-06` | Teste de `tratarRota` falhou porque o handler usa `Date.now()` e o token do teste expirava numa data fixa anterior ao relógio real. | Em `web-testes-vitest.md`: em testes de `tratarRota` de stubs, `expiraEmMs = Math.max(AGORA_MS, Date.now()) + TTL`. |
