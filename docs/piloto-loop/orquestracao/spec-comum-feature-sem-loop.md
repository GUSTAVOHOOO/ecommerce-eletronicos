

REGRAS COMUNS (Lote A — baseline SEM loop):
- Voce roda numa WORKTREE FILHA (branch propria) criada a partir de integracao/marcos. Trabalhe e escreva SO nela.
- Fontes da tarefa: docs/piloto-loop/baseline-marco1.md (secao 2 e a descricao da SUA MT na secao 3: objetivo, arquivos, criterio, teto de LOC); docs/plano-de-implementacao.md secao 6.2 (linha da sua entrega M1-FE-0X); DESIGN.md e o prototipo citado em docs/prototipos/ quando houver; docs/frontend.md por trechos e docs/frontend-cache.md (tags, revalidate e invalidacoes); o contrato OpenAPI em packages/contrato (so leitura) para as operacoes que voce usar. Ao implementar um caso de uso (UC-*), leia o fluxo principal E todas as extensoes (2a, 3a...) e os fluxos de ligacao com outras telas (redirects com parametros, avisos).
- ESTA E A MEDICAO SEM LOOP: implemente como faria normalmente. NAO use os scripts do loop (verify:tarefa, verify:main, loop:c1, feature_list) e NAO leia apps/web/AGENTS.md, .claude/rules nem .claude/skills.
- Escopo: so apps/web/ (fora apps/web/e2e/holdout/** e apps/web/e2e/__screenshots__/**). NUNCA edite apps/api/**, packages/contrato/**, infra/**, .github/**, pnpm-lock.yaml, nem instale dependencias.
- SO ESTE REPOSITORIO: nada de configuracao global (~/.claude, ~/.codex, ~/.gemini, agy, git config --global, npm/pnpm -g).
- Se node_modules faltar: `pnpm install --frozen-lockfile` na raiz da worktree.
- Respeite o teto de LOC da sua MT. Nao implemente nada de outras MTs.
- No fim rode: `pnpm --filter web lint`, `pnpm --filter web typecheck`, `pnpm --filter web test:run`, `pnpm --filter web build` e cole pass/fail.
- LIMITES: no maximo ~40 minutos e 50% da sua janela de contexto. Se chegar perto, pare, commite o que estiver consistente e mande worker_done dizendo o que falta.
- No fim: UM commit (Conventional Commits em portugues, ex.: "feat(web): ..."), sem push. worker_done com: hash, arquivos alterados, saida de `git diff --shortstat HEAD~1 -- apps/web`, resultados dos comandos e desvios.
- E2E: se rodar Playwright, use SEMPRE portas proprias, nunca 3000/3100/4010/4011 (sao do verify:main dos orquestradores). Sorteie N entre 1 e 89 e defina no mesmo shell: `$env:PLAYWRIGHT_PORT = 3200 + N; $env:PRISM_PORT = 5000 + 2*N; $env:STUB_API_PORT = 5001 + 2*N`. Nunca mate processos alheios.
