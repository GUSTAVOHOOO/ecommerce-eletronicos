# Traços do Marco 2 do front

Aprendizados relatados pelos agentes no `worker_done` (seção "traço"). A curadoria (virar regra ou não) é do dono, com o orquestrador do Marco 1.

## Leva 0 (30/11)

| # | Tarefa | Erro | Regra sugerida pelo agente |
|---|---|---|---|
| M2-T1 | `M2-15` | Espião `vi.fn((nome, valor) => ...)` sem o 3º parâmetro de `EscritorCookies.set` quebrou o typecheck ao ler `mock.calls[0]` (TS2493/TS18048). | Em `web-testes-vitest.md`: tipar todos os parâmetros esperados nos espiões `vi.fn` quando o teste desestruturar `mock.calls`. |
| M2-T2 | `M2-02` | Primeira escrita estourou o teto (277 → 235 → 209 de 220 LOC) por fixtures verbosas; duas voltas extras só para compactar. | Conferir a contagem já na 1ª volta e passar o teto da tarefa ao `verify:tarefa` (traço 16 do S1, ainda pendente). |
| M2-T3 | `M2-11` (orquestração) | Brief chegou embaralhado no Antigravity e o turno não começou; `terminal send --enter` não resolveu. | Mantida a receita: `worker-stop` + `worker-start --retry-of` na mesma worktree. |
