# Traços do Marco 2 do front

Aprendizados relatados pelos agentes no `worker_done` (seção "traço"). A curadoria (virar regra ou não) é do dono, com o orquestrador do Marco 1.

## Leva 0 (30/11)

| # | Tarefa | Erro | Regra sugerida pelo agente |
|---|---|---|---|
| M2-T1 | `M2-15` | Espião `vi.fn((nome, valor) => ...)` sem o 3º parâmetro de `EscritorCookies.set` quebrou o typecheck ao ler `mock.calls[0]` (TS2493/TS18048). | Em `web-testes-vitest.md`: tipar todos os parâmetros esperados nos espiões `vi.fn` quando o teste desestruturar `mock.calls`. |
| M2-T2 | `M2-02` | Primeira escrita estourou o teto (277 → 235 → 209 de 220 LOC) por fixtures verbosas; duas voltas extras só para compactar. | Conferir a contagem já na 1ª volta e passar o teto da tarefa ao `verify:tarefa` (traço 16 do S1, ainda pendente). |
| M2-T3 | `M2-11` (orquestração) | Brief chegou embaralhado no Antigravity e o turno não começou; `terminal send --enter` não resolveu. | Mantida a receita: `worker-stop` + `worker-start --retry-of` na mesma worktree. |

## Leva 1 (30/11)

| # | Tarefa | Erro | Regra sugerida pelo agente |
|---|---|---|---|
| M2-T4 | `M2-08` | Testes antigos com mock parcial de `@/lib/cookie`/`@/lib/dal` (sem `importOriginal`) quebraram quando as actions de login/cadastro passaram a importar `lib/carrinho`. | Em `web-testes-vitest.md`: mock parcial com `importOriginal`, ou mockar o módulo de domínio importado. |
| M2-T5 | `M2-08`, `M2-02` | `cadencia1-check.mjs` mede LOC contra `integracao/marcos`; no Marco 2 isso soma as tarefas já integradas e gera voltas falsas. | **Aplicado pelo orquestrador do M2** só na spec comum dele: `--base-ref $(git merge-base HEAD integracao/marco2) --max-loc <teto>`. Sugestão para a curadoria: o script detectar a branch base da worktree. |
| M2-T6 | `M2-11` | `react.cache` não memoiza fora do runtime RSC no Vitest; páginas com `exigirPapel` + `obterCarrinho` chamam `GET /conta` duas vezes e quebram `mockResolvedValueOnce` posicional. | Em `web-testes-vitest.md`: rotear o mock de `fetch` por URL em vez de respostas posicionais. |
| M2-T7 | orquestração | Briefs longos digitados no Antigravity chegavam embaralhados ou cortados (`M2-11`, `M2-04b`); `--enter` no meio da digitação piora. | Brief de uma linha apontando para `docs/piloto-loop/m2-tarefas/m2-XX.md`; não mandar `--enter` enquanto o texto ainda aparece mudando. |
