# Passagem do orquestrador do Marco 3 (parte 2)

Escrito em 01/12/2026 (~01:15) pelo primeiro orquestrador do Marco 3, a pedido do dono. Leia este arquivo inteiro, depois [`HANDOFF-marco3.md`](HANDOFF-marco3.md) (papel, decisões do dono, armadilhas, trava de portas) e [`HANDOFF.md`](HANDOFF.md) (regras e ferramentas). Quando disserem coisas diferentes, vale este arquivo.

## 1. Seu papel e como assumir

- Você é o **orquestrador do Marco 3 do front** (`apps/web`) na worktree `orca/workspaces/Ecomerce-Trabalho/marco3`, branch **`integracao/marco3`**. Fale **sempre em português** com o dono. **Só orquestre**: quem implementa são agentes Antigravity (Neon `gemini-4-neon-high` para complexas, Hydrogen `gemini-4-hydrogen-high` para simples). Nunca edite `apps/api/**` nem `packages/contrato/**` (são do Caio). Commite cada etapa; **push só se o dono pedir**.
- **Assuma a Run** para receber os `worker_done` dos agentes que já estão rodando: `orca orchestration run-use --id run_232878d87854 --environment local --json`. Depois `orca orchestration inbox --terminal run:run_232878d87854 --limit 20` mostra o histórico de mensagens.
- **Ligue um cron de supervisão** de 20 em 20 min enquanto houver agentes (`worker-list` + `git -C <worktree> status --short` + `worker-read --dispatch <id> --limit 10`) e desligue quando não houver. O cron do orquestrador anterior foi desligado.
- Plano completo: [`../plano-marco3.md`](../plano-marco3.md) (26 micro-tarefas, levas 0–6). Specs completas de cada agente: `docs/piloto-loop/m3-tarefas/m3-XX.md` (cabeça + regra comum já concatenadas). Brief do Antigravity = **uma linha**: `Leia e siga integralmente o arquivo docs/piloto-loop/m3-tarefas/m3-XX.md desta worktree.`

## 2. Estado em 01/12 ~01:15

**Integradas na `integracao/marco3` (21 de 26 + 1 correção):** M3-01..M3-15, M3-17..M3-22 e o fix do E2E instável `erros-bff` (`a815396`). Último commit de código: `2106dd4` (M3-21); depois só docs.

**Rodando (run `run_232878d87854`):**

| Tarefa | Worktree | Dispatch | Modo | Observação |
|---|---|---|---|---|
| M3-23 E2E `TC-PED-09` | `m3-mt23` | `ctx_799cc4bbddb9` | com loop, Neon | Reiniciado após o Orca cair às 01:03; o spec `apps/web/e2e/meus-pedidos.spec.ts` (234 LOC, sem commit) já estava na worktree. |
| M3-25 E2E `TC-LOG-01` | `m3-mt25` | `ctx_3a505de3150a` | com loop, Neon | Iniciado ~01:06. |
| M3-26 E2E `TC-LEG-02` | `m3-mt26` | `ctx_19c93d3be11c` | sem loop, Hydrogen | Iniciado ~01:06. |

**Falta disparar:**
- **M3-16 `SinoNotificacoes`** — **precisa do OK do dono** (mexe em `components/CabecalhoVitrine.tsx`). Proposta já mostrada ao dono: contador de não lidas renderizado no servidor só para sessão autenticada (`aria-live`), ilha cliente pequena e sob demanda que assina o SSE (`lib/sse-cliente.ts`, singleton) e refaz a contagem na reconexão, popover das últimas notificações carregado só ao abrir (`dynamic`). **JS da Home hoje: 176.421 B gzip** (medido pela M3-14) → sobram ~8,5 KB até o teto de **185.000 B**; trave a integração se passar. A spec `m3-16.md` **ainda não existe**: escreva a partir do item 14 da §3 do plano (com loop, Neon, ≤ 240 LOC) seguindo o padrão das outras (ex.: `m3-17.md`, que tem a ilha SSE com `router` em ref e primeira abertura ignorada).
- **M3-24 E2E `TC-NOT-01`** — depende da M3-16 (spec ainda não escrita; item 24 da §3).

**Perguntas abertas ao dono (sem resposta):**
1. OK para disparar a M3-16 do jeito acima?
2. **Regra de rollback disparada:** mediana do lead time **38 min** (n=18) > 18,7 min, e o loop ainda **não barrou defeito relevante** (voltas foram por teto de LOC e `node_modules` ausente; o único defeito real — rótulo "produtos" em `/pedidos` — foi achado na revisão do orquestrador numa tarefa sem loop). Sugestão dada: manter o loop só nos E2E restantes e reavaliar no fim do Marco 3.

## 3. Verificação pendente (importante)

- O último `verify:main` **verde** foi às 23:57 (HEAD `3cd4128`, 362 unitários, 62 E2E, LHCI). Depois entraram **M3-20 (`2fd3261`), M3-18 (`681e353`), M3-22 (`5aebf46`) e M3-21 (`2106dd4`)** sem `verify:main` verde:
  - `vm-leva5a` morreu na etapa E2E com exit `0x40010004` (processo encerrado pelo reinício do Orca, não é falha); os unitários desse mesmo commit **passaram**.
  - `vm-leva5b` falhou em **3 unitários fora do escopo do M3** com a máquina carregada (Orca reiniciando + M3-23 rodando Playwright `--repeat-each 3`): `__tests__/conta-perfil.test.tsx` (2: botão "Salvar alterações" não encontrado) e `__tests__/stub-pedidos.test.ts` (contorno P-43 via Prism, 16,6 s). Worktree limpa; nenhuma tarefa do M3 toca nesses arquivos. Registrado como traço **M3-T9**.
- **Faça o `verify:main` decisivo com a máquina livre** (sem agentes rodando Playwright), integrando M3-23/25/26 antes se já tiverem chegado. Use o script versionado: `& docs/piloto-loop/orquestracao/verify-main-trava.ps1 -Rotulo <x> -PastaLog <sua pasta>` (pega a trava `.git/verify-main.lock`, espera até 60 min, libera no fim). **Nunca integre (cherry-pick) enquanto o `verify:main` roda na worktree `marco3`.** Se os unitários de `/conta` ou o `stub-pedidos` caírem de novo **com a máquina livre**, investigue e abra tarefa de correção (o spec `m3-e2e-erros-bff.md` é um bom modelo).
- **Métricas pendentes** em `docs/piloto-loop/metricas-marco3.csv` (registrar quando o verify passar; `fim_integracao` = hora do verify verde): M3-20 (início 23:45, agente até ~23:52, 117 LOC, sem loop, Hydrogen), M3-18 (23:37→~23:55, 236 LOC, 3 voltas), M3-22 (23:59→~00:20, 213 LOC, 2 voltas + 1 de ambiente), M3-21 (00:03→~00:35, 226 LOC, 3 voltas). As demais já estão no CSV.

## 4. Como integrar (revise antes!)

1. Leia o `worker_done` e **revise o diff** do commit na worktree do agente (achei defeito real assim na M3-03). Confira: nada fora de `apps/web/`, Server Component sem importar valor runtime de `'use client'`, sem `redirect()` em `executarAcaoComSessao`, sem `loading.tsx` em rota com `notFound()`, specs E2E com `adquirirTravaStub()`/`liberarTravaStub()` + `mode: 'serial'` + `/__reset`.
2. `& docs/piloto-loop/orquestracao/integrar.ps1 -Nome m3-mtXX -Dispatch ctx_... -Commit <hash>` (cherry-pick + release + remove worktree). Se houver 2 commits (follow-up de correção), faça `git cherry-pick <primeiro>` antes e passe o último ao script.
3. Ao fim do Marco 3: `verify:main` verde, métricas, traços, atualizar `docs/piloto-loop/orquestracao/` com uma passagem para o Marco 4 e avisar o dono. O Marco 4 (painel do Admin, LGPD, E2E finais, k6 — `docs/plano-de-implementacao.md` §9) é o último.

## 5. Armadilhas novas do Marco 3 (além das do `HANDOFF-marco3.md` §6)

1. **Brief parado no prompt do Antigravity** (`start-unconfirmed`): rode `orca orchestration worker-show --dispatch <id> --json`; se `activity` vier vazia e o `worker-read` mostrar o brief no prompt, mande `orca terminal send --terminal <term> --enter --json`. Se vier `working`, o aviso é falso (traço M3-T6).
2. **Worktree filha sem `node_modules`** gasta a 1ª volta do loop (traço M3-T3); a spec comum já manda instalar, mas os agentes esquecem.
3. **Prefetch do `<Link href="/">`** monta o layout da loja no servidor e faz `GET /conta` extra: specs E2E com `/__cenario` de `vezes` limitado precisam bloquear prefetch do roteador no `beforeEach` (fix `a815396`, traço M3-T8).
4. **Ilhas SSE**: `router` em ref, assinatura em efeito com dependências vazias, primeira abertura ignorada, reconexão faz `router.refresh()` (traço M3-T7; modelos `AtualizadorPedidoAoVivo.tsx` e `AtualizadorFilaAoVivo.tsx`).
5. **Stub modular**: arquivos `apps/web/e2e/mocks/stub-m3-*.mjs` são carregados sozinhos pelo `stub-api.mjs` (exportam `tratarRota`/`aplicarCenario`); notificação + SSE só por `registrarNotificacao` de `stub-m3-notificacoes.mjs`. Cenários úteis: `ESTORNO_CONCLUIDO`, `PEDIDO_STATUS`, `PEDIDO_ATRASADO`, `AVALIACAO_OCULTA`.
6. **Pendência de contrato P-44** (`docs/pendencias.md`): `AvaliacaoClienteSaida` sem `produtoSlug`; `/avaliacoes` usa contorno (`mapearSlugsProdutos`).
7. Se o **Orca reiniciar**, agentes podem sumir (`stopReason` lost): veja `git status` na worktree, e se houver trabalho sem commit reinicie na mesma worktree com `orca orchestration worker-start --environment local --task <task_id> --run run_232878d87854 --worktree "path:<worktree>" --agent antigravity --model <modelo> --json` (o `--retry-of` foi recusado nesse caso).
8. Rodar dois `verify:main`/Playwright pesados ao mesmo tempo gera falso vermelho; o `verify:main` que decide algo precisa da máquina livre.

## 6. Onde está cada coisa

| O quê | Onde |
|---|---|
| Plano e specs | `docs/piloto-loop/plano-marco3.md`, `docs/piloto-loop/m3-tarefas/` |
| Specs comuns | `docs/piloto-loop/orquestracao/spec-comum-m3-{com,sem}-loop.md` |
| Métricas / traços | `docs/piloto-loop/metricas-marco3.csv`, `docs/piloto-loop/tracos-M3.md` (M3-T1..T9) |
| Integrar / verificar | `docs/piloto-loop/orquestracao/integrar.ps1`, `docs/piloto-loop/orquestracao/verify-main-trava.ps1` |
| Pendências de contrato | `docs/pendencias.md` (P-43, P-44) |
