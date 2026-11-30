

REGRAS COMUNS (Marco 2 — tarefa COM loop):
- Voce roda numa WORKTREE FILHA (branch propria) criada a partir de integracao/marco2. Trabalhe e escreva SO nela.
- ANTES de codar, siga a memoria do loop: leia apps/web/AGENTS.md inteiro; as regras de .claude/rules/ cujo `paths:` cobre os arquivos que voce vai mexer; e o roteador .claude/skills/frontend-web/SKILL.md, abrindo SO as references/ do assunto da sua tarefa (para testes E2E/a11y, .claude/skills/e2e-a11y-audit/SKILL.md).
- Fontes da tarefa: docs/piloto-loop/plano-marco2.md (secao 1 e a descricao da SUA tarefa na secao 3: escopo, caminhos, criterio, teto de LOC); docs/plano-de-implementacao.md secao 7.2 (linha da sua entrega M2-FE-0X); DESIGN.md e o prototipo citado em docs/prototipos/ (carrinho.html, checkout.html, confirmacao.html); docs/frontend.md por trechos (secoes 6 e 7 para SSE e checkout); docs/frontend-cache.md; packages/contrato/openapi.yaml (so leitura) para as operacoes usadas. Ao implementar um caso de uso (UC-*), leia o fluxo principal E todas as extensoes e os fluxos de ligacao com outras telas.
- A API real do Marco 2 nao existe: o front roda contra o stub (apps/web/e2e/mocks/). Nos unitarios, simule fetch; so use o stub em E2E.
- CICLO DO LOOP: a cada volta de edicao rode `pnpm --filter web run verify:tarefa` (leve). Se falhar, corrija e repita (no maximo 5 voltas; se a mesma falha repetir 2 voltas seguidas, pare e explique no worker_done). NAO rode `verify:main` (o coordenador roda ao integrar; ha ate 4 agentes em paralelo). Antes do commit rode tambem `pnpm --filter web build`.
- Se a tarefa pedir teste E2E, rode so o arquivo novo: `pnpm --filter web exec playwright test <arquivo> --project=desktop` e diga o resultado; se as portas 3000/3100/4010/4011 estiverem ocupadas por outro agente, nao mate processos alheios: espere uns minutos e tente de novo uma vez, senao registre no worker_done.
- Escopo: so apps/web/ (fora apps/web/e2e/holdout/** e apps/web/e2e/__screenshots__/**). NUNCA edite apps/api/**, packages/contrato/**, infra/**, .github/**, .claude/**, pnpm-lock.yaml, apps/web/app/(cliente)/conta/**, apps/web/app/(cliente)/enderecos/**, nem instale dependencias. components/CabecalhoVitrine.tsx so se a sua tarefa disser.
- SO ESTE REPOSITORIO: nada de configuracao global (~/.claude, ~/.codex, ~/.gemini, agy, git config --global, npm/pnpm -g).
- Se node_modules faltar: `pnpm install --frozen-lockfile` na raiz da worktree.
- Respeite o teto de LOC da sua tarefa. Nao implemente nada de outras tarefas; se faltar algo de uma tarefa anterior, registre no worker_done.
- APRENDIZADO: se voce errou algo que uma regra teria evitado, NAO edite regras; descreva o erro e a regra sugerida numa secao "traco" do worker_done (o coordenador faz a curadoria).
- LIMITES: no maximo ~40 minutos e 50% da sua janela de contexto. Se chegar perto, pare, commite o que estiver consistente e mande worker_done dizendo o que falta.
- No fim: UM commit (Conventional Commits em portugues, ex.: "feat(web): ..."), sem push. worker_done com: hash, arquivos alterados, `git diff --shortstat HEAD~1 -- apps/web`, quantas voltas de verify:tarefa (e quais falharam), resultado do build, desvios e o "traco".
