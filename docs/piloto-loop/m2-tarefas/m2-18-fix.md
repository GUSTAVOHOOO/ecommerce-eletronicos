TAREFA M2-18-FIX (Marco 2 do front) — Adicionar mock de useRouter em pagamento-cartao-boleto.test.tsx. Modo: SEM loop.
Vinculos: UC-COM-03, UC-COM-04, UC-SIS-04.
Diagnostico:
Apos o merge entre M2-21 (que adicionou `useRouter()` em `apps/web/components/pagamento/StatusPagamento.tsx` para reler o status ao abrir o SSE) e M2-18 (que havia saide de uma base anterior), o teste `apps/web/__tests__/pagamento-cartao-boleto.test.tsx` falha nos 3 casos com:
`Error: [vitest] No "useRouter" export is defined on the "next/navigation" mock.`
Resumo:
1. Em `apps/web/__tests__/pagamento-cartao-boleto.test.tsx` (linha 8), inclua `useRouter: () => ({ refresh: vi.fn() })` (mesmo padrao de `apps/web/__tests__/pagamento-pix.test.tsx`) no mock de `next/navigation`.
2. Rode `pnpm --filter web lint`, `pnpm --filter web typecheck`, `pnpm --filter web test:run` e `pnpm --filter web build` e confirme tudo verde.
Arquivos: apps/web/__tests__/pagamento-cartao-boleto.test.tsx. Teto: 20 LOC.
Criterio: todos os testes unitarios (incluindo os 3 de pagamento-cartao-boleto.test.tsx), lint, typecheck e build verdes.


REGRAS COMUNS (Marco 2 — tarefa SEM loop):
- Voce roda numa WORKTREE FILHA (branch propria) criada a partir de integracao/marco2. Trabalhe e escreva SO nela.
- Leia apps/web/AGENTS.md antes de codar (convencoes do front). Nao precisa usar os scripts do loop (verify:tarefa, loop:c1).
- Escopo: so apps/web/ (fora apps/web/e2e/holdout/** e apps/web/e2e/__screenshots__/**). NUNCA edite apps/api/**, packages/contrato/**, infra/**, .github/**, .claude/**, pnpm-lock.yaml, apps/web/app/(cliente)/conta/**, apps/web/app/(cliente)/enderecos/**, nem instale dependencias. components/CabecalhoVitrine.tsx so se a sua tarefa disser.
- SO ESTE REPOSITORIO: nada de configuracao global (~/.claude, ~/.codex, ~/.gemini, agy, git config --global, npm/pnpm -g).
- Se node_modules faltar: `pnpm install --frozen-lockfile` na raiz da worktree.
- Respeite o teto de LOC da sua tarefa. Nao implemente nada de outras tarefas; se faltar algo de uma tarefa anterior, registre no worker_done.
- No fim rode: `pnpm --filter web lint`, `pnpm --filter web typecheck`, `pnpm --filter web test:run`, `pnpm --filter web build` e cole pass/fail.
- LIMITES: no maximo ~40 minutos e 50% da sua janela de contexto. Se chegar perto, pare, commite o que estiver consistente e mande worker_done dizendo o que falta.
- No fim: UM commit (Conventional Commits em portugues, ex.: "fix(web): ..."), sem push. worker_done com: hash, arquivos alterados, saida de `git diff --shortstat HEAD~1 -- apps/web`, resultados dos comandos e desvios.
