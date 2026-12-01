# Passagem do orquestrador dos Marcos 3 e 4 (parte 3)

Escrito em 01/12/2026 (~01:50) pelo segundo orquestrador do Marco 3, que também abriu o Marco 4, antes de chegar a 50% de contexto. **Vale este arquivo** sobre `HANDOFF-marco3-parte2.md`, `HANDOFF-marco3.md` e `HANDOFF.md` (leia os três depois deste, para regras e armadilhas).

## 1. Situação e ordens do dono

- O dono **está dormindo** e mandou: "continue trabalhando até acabar os marcos; antes dos 50% dispare outro orquestrador". Siga sozinho. Fale em português. **Só orquestre** (agentes Antigravity: Neon `gemini-4-neon-high` complexa, Hydrogen `gemini-4-hydrogen-high` simples; o modelo de cada M4 está na 1ª linha da spec). Nunca edite `apps/api/**` nem `packages/contrato/**`. Commite cada etapa; **push só se o dono pedir**.
- Decisões do dono nesta noite: **M3-16 aprovada** (sino no `CabecalhoVitrine`); **loop mantido** (reavaliar no fim do M3). O **Marco 4 roda em paralelo**, orquestrado por você também.
- **Você e os agentes: no máximo 50% de contexto.** Antes disso, escreva a `parte4`, commite e lance o próximo orquestrador como eu fiz (§6).
- **Teto: 4–5 agentes ao mesmo tempo somando M3+M4** (máquina carregada gera falso vermelho).

## 2. Como assumir

1. `orca orchestration run-use --id run_232878d87854 --environment local --json` (mesma Run para M3 e M4; títulos "M3-…"/"M4-…").
2. Ligue um cron de 20 em 20 min (CronCreate) que: liste workers (`worker-list --environment local`), veja `worker-show` (activity) e `git -C <wt> status --short`; trate mensagens; integre; dispare a próxima tarefa; e verifique seu contexto.
3. Brief parado (`start-unconfirmed`, activity `idle`): `orca terminal send --terminal <term> --enter --json` (sem `--wait-submit`). Agente esperando resposta que não chegou: `orca terminal send --terminal <term> --text "Rode: orca orchestration check --terminal <term> e siga a resposta." --enter --json`.

## 3. Marco 3 (worktree `marco3`, branch `integracao/marco3`)

- **Integradas 24 de 26**: M3-01..15, M3-17..23, M3-25 (+ fix WCAG `3f4aa47`), M3-26, e o fix `erros-bff`.
- **Rodando:** M3-16 SinoNotificacoes — worktree `m3-mt16`, dispatch `ctx_edfadda3b3c5` (Neon, com loop). Ao integrar, **confira o JS da Home ≤ 185.000 B** informado no `worker_done` (antes 176.421 B); se passar, não integre e peça corte. Confira também `aria-label` contendo o texto visível e ilha SSE no padrão (router em ref, 1ª abertura ignorada).
- **Falta disparar:** **M3-24** E2E `TC-NOT-01` — spec pronta `docs/piloto-loop/m3-tarefas/m3-24.md` (`d66b5af`). Dispare logo após integrar a M3-16 (`--name m3-mt24 --base-branch integracao/marco3`, Neon).
- **`verify:main` decisivo pendente** (último verde 23:57 em `3cd4128`; entraram depois M3-18, 20, 21, 22, 23, 25, 26). Rode quando M3-16 e M3-24 estiverem integradas e **nenhum agente estiver rodando Playwright** (os da leva A do M4 só rodam unitários até as levas E2E A8): `& docs/piloto-loop/orquestracao/verify-main-trava.ps1 -Rotulo m3-final -PastaLog <scratchpad>`. Nunca integre durante o verify. Unitários de `/conta` ou `stub-pedidos` caindo com máquina livre ⇒ tarefa de correção (traço M3-T9).
- **Métricas pendentes** em `docs/piloto-loop/metricas-marco3.csv` (`fim_integracao` = hora do verify verde): M3-20, M3-18, M3-22, M3-21 (dados na `parte2` §3), e: M3-23 (reiniciada 01:03 → ~01:20, 236 LOC, 3 voltas, Neon, com loop), M3-25 (~01:06 → 01:26, 240 LOC + fix 3/3, 3 voltas + 1 follow-up, **1º defeito real barrado pelo loop**: WCAG 2.5.3), M3-26 (~01:06 → 01:31, 154 LOC, sem loop, Hydrogen, 1 pergunta que não foi entregue e precisou de `terminal send`), M3-16 e M3-24 quando chegarem.
- Traços novos já registrados: M3-T10 (`Last-Event-ID` invisível no `page.route`), M3-T11 (WCAG 2.5.3).
- **Ao fechar o M3**: verify verde, métricas, `git -C <marco4> merge integracao/marco3` (trazer M3 para o M4) e reavaliar o loop com o dono (mediana do lead time > 18,7 min, mas agora o loop barrou um defeito).

## 4. Marco 4 (worktree `marco4`, branch `integracao/marco4`)

- Plano: `docs/piloto-loop/plano-marco4.md` (na `marco4`): **32 tarefas, 12 levas** — Fase A admin (M4-01..24, levas A1–A8), Fase B rodapé/LGPD (M4-25..29, só depois do M3 fechar), Fase C CSP/Lighthouse/3 navegadores (M4-30..32). Specs prontas: `m4-tarefas/m4-01.md` … `m4-24.md`. **Specs m4-25..32 ainda não existem** (delegue a um Hydrogen como a M4-S1, spec `m4-tarefas/m4-s1-specs.md` como modelo).
- **Integrar M4:** `Push-Location <marco4>; & docs/piloto-loop/orquestracao/integrar.ps1 -Nome m4-mtXX -Dispatch ctx_… -Commit <hash>; Pop-Location` (o script faz cherry-pick na branch do diretório atual). Agentes M4: `--worktree new-child --name m4-mtXX --base-branch integracao/marco4`.
- **Integradas:** plano `ec1a520`, specs A2–A8 `e0bdd80`, **M4-03** `a323200`, **M4-02** `6a683b0`.
- **Rodando:** M4-01 (carregador `stub-m[34]-*` + stub Categorias/Painel) `ctx_b1ebdfc5ddd3` em `m4-mt01`; M4-08 (Route Handler multipart, com loop) `ctx_1c1f02d7b378` em `m4-mt08`; M4-06 (tela `/admin/categorias`, Hydrogen) `ctx_02a279916a0f` em `m4-mt06`.
- **Próximas liberadas (respeite o teto de agentes):** **M4-07** (depende de M4-02+M4-03, já integradas); após M4-01: **M4-04**, **M4-05**, **M4-09**, e daí seguindo o "Depende de" de cada spec. As telas A4–A8 não listam os stubs como dependência; os **E2E M4-23/M4-24** só depois de todos os stubs e telas que eles exercitam estarem integrados. M4-14, 16, 20 e 21 têm teto apertado: se estourarem, quebre em duas.
- Revisão M4 (além da §4 da `parte2`): Server Component não importa valor runtime de arquivo `'use client'` (confira o arquivo importado!), `server-only` nas libs de leitura, `notFound()` em UUID inválido, `exigirPapel('ADMINISTRADOR')`, nada fora da lista fechada de arquivos (autorizei na M4-02 ajustar `__tests__/notificacoes-papeis.test.tsx`).
- **Perguntas ao dono** em `docs/piloto-loop/perguntas-dono-marco4.md` (na `marco4`): 44ª operação `adminCancelarPedido`; OK para `/conta` na M4-27 e UX da aba LGPD; grupos do rodapé; `style-src 'unsafe-inline'` na CSP; Firefox/WebKit do Playwright. A Fase B/C espera essas respostas; a Fase A não.
- Métricas M4 em `docs/piloto-loop/metricas-marco4.csv` (só cabeçalho); traços em `docs/piloto-loop/tracos-M4.md`.

## 5. Memória do Claude

Memórias relevantes (pasta de memória do projeto): `autonomia-ate-fim-dos-marcos`, `estado-marco4`, `estado-marco3`. Atualize `estado-marco4` quando mudar algo importante.

## 6. Como passar o bastão (quando chegar perto de 50%)

1. Escreva `HANDOFF-marco3-parte4.md` neste formato e commite na `marco3`.
2. Desligue o seu cron (CronDelete).
3. `orca agent launch --agent claude --worktree "path:C:/Users/Windows 11/orca/workspaces/Ecomerce-Trabalho/marco3" --prompt "<instrucao para ler a parte4 e assumir a Run>" --json`.
4. Pare de agir na Run depois que o novo orquestrador confirmar (ele roda `run-use`).
