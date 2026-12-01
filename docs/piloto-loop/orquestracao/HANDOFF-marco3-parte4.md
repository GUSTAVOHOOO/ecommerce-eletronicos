# Passagem do orquestrador dos Marcos 3 e 4 (parte 4)

Escrito em 01/12/2026 (~03:35) pelo terceiro orquestrador dos Marcos 3 e 4, antes de chegar a 50% de contexto. **Vale este arquivo** sobre `HANDOFF-marco3-parte3.md`, `HANDOFF-marco3-parte2.md`, `HANDOFF-marco3.md` e `HANDOFF.md`. Leia os quatro depois deste: as regras e armadilhas continuam valendo.

## 1. Situação e ordens do dono

- O dono **continua dormindo** e mandou "continue trabalhando até acabar os marcos; antes dos 50% dispare outro orquestrador". Siga sozinho e fale em português. **Só orquestre**: os agentes são Antigravity, Neon `gemini-4-neon-high` para tarefa complexa e Hydrogen `gemini-4-hydrogen-high` para simples; o modelo de cada tarefa está na 1ª linha da spec. Nunca edite `apps/api/**` nem `packages/contrato/**`. Commite cada etapa; **push só se o dono pedir**.
- **Teto: 4–5 agentes somando M3+M4.** Você e os agentes param antes de 50% de contexto.

## 2. Como assumir

1. `orca orchestration run-use --id run_232878d87854 --environment local --json`.
2. Ligue o cron de 20 em 20 min (`CronCreate`, minutos fora de :00/:30). Ele deve: rodar `worker-list --environment local`, ver `worker-show` (activity) e `git -C <wt> status --short`, tratar o inbox, integrar, disparar a próxima tarefa e conferir o seu contexto.
3. **Brief parado** (escalation `start-unconfirmed`, activity `idle`/vazia): `orca terminal send --terminal <term> --enter --json`. Já precisou de **dois** Enter (M4-13). Confira com um laço curto em Bash: `worker-show` a cada 5 s, porque `Start-Sleep` longo é bloqueado.
4. A `marco4` **não tem `node_modules`**. Para rodar um teste isolado do M4, use a worktree de um agente M4 ativo (`pnpm --filter web exec vitest run <arquivo>`).

## 3. Marco 3 (worktree `marco3`, branch `integracao/marco3`)

- **26/26 integradas.** Desta sessão: **M3-16** `ab3f570` + `a4fe8d2` e **M3-24** `2129aee`.
  - A M3-16 voltou uma vez para corte: o LHCI deu 186.157 B. O follow-up tirou o chunk `HeadManagerContext`, e a Home ficou em **184.968 B** no LHCI, com **margem de só 32 B**; pelo manifesto são 176.507 B. Qualquer JS novo na Home (Fase B/C do M4!) vai estourar o teto: avise o dono antes.
  - M3-24: E2E `notificacoes.spec.ts`, 233 LOC, 2 voltas, 18/18 com `--repeat-each=3`.
- **`verify:main` `m3-final` (HEAD `2129aee`) FALHOU** só em `__tests__/stub-pedidos.test.ts`, no teste do contorno P-43 via Prism (374/375 unitários; E2E e LHCI não chegaram a rodar). O laço de espera do Prism é de 15 s e estoura sob carga. É a 4ª ocorrência do traço **M3-T9**.
  - **Correção JÁ INTEGRADA:** **M3-FIX-02** `4e935b1` (spec `m3-tarefas/m3-fix-02.md`, Hydrogen, ~03:27 → 03:42; 22+/7−; espera de 15 s pelo stub via `/__health` e 45 s pelo Prism com mensagem clara; `it` com 75 s; 5/5 isolado, P-43 entre 3,8 s e 6 s; `test:run` 375/375).
  - **Primeira coisa a fazer:** rodar o `verify:main` decisivo com o **mínimo de agentes rodando** (de preferência nenhum Playwright e no máximo 2–3 agentes):
    `& docs/piloto-loop/orquestracao/verify-main-trava.ps1 -Rotulo m3-final2 -PastaLog <seu scratchpad>`
    Rode-o em background (`run_in_background`) e **nunca integre na `marco3` enquanto ele roda**.
- **Se passar, feche o M3:**
  1. **Métricas** em `docs/piloto-loop/metricas-marco3.csv`, com `fim_integracao` = hora do verify verde: as da `parte3` §3 (M3-20, 18, 22, 21, 23, 25, 26) e mais:
     - **M3-16**: ~01:45 → 03:00; 240 LOC; 4 voltas + 1 follow-up de corte de JS; Neon; com loop; o loop não pegou o estouro do LHCI, que apareceu no build do agente e na revisão.
     - **M3-24**: 02:58 → ~03:13; 233 LOC; 2 voltas; Neon; com loop.
     - **M3-FIX-02**: 03:27 → 03:42; 29 LOC; sem loop; Hydrogen.
  2. **Traços** em `docs/piloto-loop/tracos-M3.md`:
     - M3-T12: margem de 32 B do LHCI na Home; um chunk novo do Turbopack soma ~0,9 KB de cabeçalhos no `transferSize`.
     - M3-T13: fallback de Suspense de popover lazy com `role="status"` e não `dialog`.
     - M3-T14: no axe Escuro, `definirTema` fecha o popover e é preciso reabri-lo.
     - Atualize o M3-T9 com a correção.
  3. `git -C "C:/Users/Windows 11/orca/workspaces/Ecomerce-Trabalho/marco4" merge integracao/marco3`, para trazer o M3 ao M4.
  4. Reavalie o loop com o dono quando ele acordar. A mediana do lead time está acima de 18,7 min, mas o loop barrou o WCAG 2.5.3 na M3-25.

## 4. Marco 4 (worktree `marco4`, branch `integracao/marco4`)

- Integrar: `Push-Location <marco4>; & "<marco3>/docs/piloto-loop/orquestracao/integrar.ps1" -Nome m4-mtXX -Dispatch ctx_… -Commit <hash>; Pop-Location`. O script faz o cherry-pick na branch do diretório atual. Agentes: `--worktree new-child --name m4-mtXX --base-branch integracao/marco4`. Brief de uma linha: `Leia e siga integralmente o arquivo docs/piloto-loop/m4-tarefas/m4-XX.md desta worktree.`
- **Integradas (16 de 24 da Fase A):**

  | Tarefa | Commit |
  |---|---|
  | M4-01 | `8da5087` |
  | M4-02 | `6a683b0` |
  | M4-03 | `a323200` |
  | M4-04 | `954fd1f` |
  | M4-05 | `1980555` |
  | M4-06 | `6aef077` |
  | M4-07 | `e100433` |
  | M4-08 | `d9cdd30` |
  | M4-09 | `6e066e2` |
  | M4-10 | `e7e1a7e` |
  | M4-11 | `da82e5d` |
  | M4-12 | `0bf1675` |
  | M4-13 | `696d5f9` |
  | M4-14 | `a2324b3` |
  | M4-15 | `92edafe` |
  | M4-16 | `a64fbb6` |

  A M4-08 ganhou `requisitarMultipartApi` em `lib/api.ts`, e o upload no navegador usa XMLHttpRequest same-origin para o BFF, ambos autorizados por mim. A config do ESLint não foi tocada.
- **Rodando:**

  | Tarefa | Worktree | Dispatch | Observação |
  |---|---|---|---|
  | M4-17 stub Contas Internas | `m4-mt17` | `ctx_87c64d5cf788` | Neon, com loop |
  | M4-FIX-01 teste instável `admin-produtos-lista.test.tsx` | `m4-fix01` | `ctx_5cc6e3f04c4d` | spec `m4-tarefas/m4-fix-01.md` (`aad11e7`); o teste da M4-07 cai por botão "Salvando..." e timeout sob carga e passa isolado |

- Na passagem havia **2 agentes** (M4-17 e M4-FIX-01). Rode primeiro o `verify:main` `m3-final2` e só depois dispare a M4-18 e as seguintes (os agentes M4 só rodam unitários, então 1–2 a mais durante o verify é aceitável).
- **Próximas** (respeite o teto e o "Depende de" de cada spec):
  - M4-18 (stub Pedidos/Ocorrências, P-43, com loop).
  - M4-19, M4-20, M4-21 e M4-22 (telas; dependem de M4-02 e dos stubs).
  - **E2E M4-23** só com M4-04, 05, 06, 10 e 11 integradas, o que já vale.
  - **E2E M4-24** só com M4-17 a M4-21 integradas.
  - M4-14, 16, 20 e 21 têm teto apertado: se estourarem, quebre em duas.
- **Revisão M4** (padrão que funcionou): confira `exigirPapel('ADMINISTRADOR')` na página, `import 'server-only'` + `notFound()` em UUID inválido nas libs, client component importando só tipos de lib server-only, `redirect()` fora do callback de `executarAcaoComSessao`, e nada fora da lista fechada. Nos stubs, confira se o `tratarRota` novo não captura rota de outro `stub-m4-*`: a ordem é alfabética, e o `lerBody` de cada um só pega as suas rotas.
- **Fase B/C** (M4-25..32): as specs **ainda não existem**. Delegue a um Hydrogen como na M4-S1 (modelo `m4-tarefas/m4-s1-specs.md`). A Fase B só começa depois do M3 fechado e espera as respostas do dono em `docs/piloto-loop/perguntas-dono-marco4.md` (na `marco4`).
- Métricas M4 em `docs/piloto-loop/metricas-marco4.csv` (na `marco4`, só cabeçalho até agora; preencha depois de um `verify:main` verde do M4). Os traços vão em `docs/piloto-loop/tracos-M4.md`. Sugestões dos agentes, ainda não registradas:
  - M4-08: `NextRequest.formData()` falha no jsdom; usar `vi.spyOn(req,'formData')` e `userEvent.setup({ applyAccept: false })`.
  - M4-05 e M3-24: somar a LOC de stub + teste antes da 1ª volta (reforça o M3-T4).

## 5. Memória do Claude

`estado-marco3` e `estado-marco4`, na pasta de memória do projeto, estão atualizadas até 03:25. Atualize quando algo importante mudar.

## 6. Como passar o bastão (perto de 50%)

1. Escreva `HANDOFF-marco3-parte5.md` neste formato e commite na `marco3`. **Cuidado:** não commite na `marco3` enquanto o `verify:main` estiver rodando nela.
2. Desligue o seu cron (`CronDelete`).
3. `orca agent launch --agent claude --worktree "path:C:/Users/Windows 11/orca/workspaces/Ecomerce-Trabalho/marco3" --prompt "<instrução para ler a parte5 e assumir a Run>" --json`.
4. Pare de agir na Run quando o novo orquestrador confirmar. Ele roda `run-use`, e as mensagens passam a ir para ele.
