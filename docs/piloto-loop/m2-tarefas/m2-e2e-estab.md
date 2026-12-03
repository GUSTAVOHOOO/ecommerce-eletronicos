TAREFA M2-E2E-ESTAB (Marco 2 do front) — Estabilizar concorrencia da trava do stub e workers do Playwright no verify:main. Modo: SEM loop.
Vinculos: D-38, TC-PED-10, TC-PED-11, TC-PAG-01, TC-PAG-03.
Diagnostico (verificado em vm-m2-completo.log):
Com os 6 specs stateful novos do Marco 2 somados aos do Marco 1, `playwright.config.ts` (`fullyParallel: true` sem limite de `workers`) sobe 6-8 workers Chromium simultaneos disputando a fila FIFO da unica trava do stub (`loja-eletronicos-stub-4011.lock` com `ESPERA_MAXIMA_TRAVA_MS = 30_000` e timeout padrao de 30 s). Isso gera:
(1) timeouts de 30 s ainda aguardando na fila de `adquirirTravaStub`;
(2) roubo prematuro da trava por `limparSeExpirado` apos 30 s enquanto um teste longo (com 2 auditorias axe) ainda executa, disparando `POST /__reset` no meio do teste ativo (`/login?expirou=1`);
(3) sobrecarga de CPU que atrasa `page.reload()` em > 1 s no cronometro PIX de `TC-PAG-01`.
Resumo:
1. Em `apps/web/playwright.config.ts`:
   - Defina `workers: process.env.PLAYWRIGHT_WORKERS ? Number(process.env.PLAYWRIGHT_WORKERS) : 2` e `timeout: 60_000` no `defineConfig` (mantendo `fullyParallel: true` e todas as demais configuracoes intactas).
2. Em `apps/web/e2e/helpers/trava-stub.ts`:
   - Derive a porta padrao de `CAMINHO_TRAVA_STUB` a partir de `process.env.STUB_API_URL` / `process.env.STUB_API_PORT` (fallback `'4011'`, resolvendo tambem o traco M2-T19).
   - Aumente `ESPERA_MAXIMA_TRAVA_MS` de `30_000` para `90_000` (para nunca roubar a trava de um teste stateful legitimo com auditoria axe).
3. Rode `pnpm --filter web lint`, `pnpm --filter web typecheck`, `pnpm --filter web test:run` e `pnpm --filter web build`.
Arquivos: apps/web/playwright.config.ts, apps/web/e2e/helpers/trava-stub.ts. Teto: 30 LOC.
Criterio: lint, typecheck, test:run e build verdes; diff <= 30 LOC.


REGRAS COMUNS (Marco 2 — tarefa SEM loop):
- Voce roda numa WORKTREE FILHA (branch propria) criada a partir de integracao/marco2. Trabalhe e escreva SO nela.
- Leia apps/web/AGENTS.md antes de codar (convencoes do front). Nao precisa usar os scripts do loop (verify:tarefa, loop:c1).
- Escopo: so apps/web/ (fora apps/web/e2e/holdout/** e apps/web/e2e/__screenshots__/**). NUNCA edite apps/api/**, packages/contrato/**, infra/**, .github/**, .claude/**, pnpm-lock.yaml, apps/web/app/(cliente)/conta/**, apps/web/app/(cliente)/enderecos/**, nem instale dependencias.
- SO ESTE REPOSITORIO: nada de configuracao global (~/.claude, ~/.codex, ~/.gemini, agy, git config --global, npm/pnpm -g).
- Se node_modules faltar: `pnpm install --frozen-lockfile` na raiz da worktree.
- Respeite o teto de LOC da sua tarefa. Nao implemente nada de outras tarefas.
- No fim rode: `pnpm --filter web lint`, `pnpm --filter web typecheck`, `pnpm --filter web test:run`, `pnpm --filter web build` e cole pass/fail.
- LIMITES: no maximo ~40 minutos e 50% da sua janela de contexto.
- No fim: UM commit (Conventional Commits em portugues, ex.: "fix(web): ..."), sem push. worker_done com: hash, arquivos alterados, saida de `git diff --shortstat HEAD~1 -- apps/web`, resultados dos comandos e desvios.
