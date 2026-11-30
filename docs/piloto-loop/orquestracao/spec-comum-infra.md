

REGRAS COMUNS (valem para toda tarefa do self-improving loop):
- Voce roda numa WORKTREE FILHA (branch propria) criada a partir de integracao/marcos. Trabalhe e escreva SO nela.
- Fonte da tarefa: docs/plano-self-improving-loop.md, na SUA worktree. Leia a secao 1 (contexto) e a secao da SUA tarefa inteira (objetivo, "Pode editar", "NAO pode tocar", dependencias, criterio de pronto). Para justificativa tecnica, consulte docs/pesquisa/05-self-improving-loop-frontend.md por trechos (nao leia inteiro).
- Edite SOMENTE os arquivos listados em "Pode editar" da sua tarefa. Se precisar de outro arquivo, NAO edite: explique no worker_done.
- NUNCA edite apps/api/** (e do Caio) nem packages/contrato/**.
- SO ESTE REPOSITORIO: nao crie nem altere nenhuma configuracao global de agente ou ferramenta (~/.claude, ~/.codex, ~/.gemini, Antigravity/agy, git config --global, npm/pnpm install -g, variaveis de ambiente do sistema). Tudo deve ficar em arquivos versionados do repo. Comandos de hooks/scripts usam caminhos relativos ao repo, nunca caminhos absolutos de usuario.
- Dependencias: se node_modules faltar na worktree, rode `pnpm install --frozen-lockfile` na raiz da worktree. Nao adicione dependencias novas a menos que a sua tarefa diga explicitamente.
- Nao implemente features do e-commerce; esta tarefa e so infraestrutura do loop (protecoes, testes, scripts, docs).
- Rode TODOS os comandos do criterio de pronto da sua tarefa e copie o resultado (pass/fail) no worker_done. Teste falhando por problema real do codigo existente e resultado a reportar, nao motivo para mexer fora da sua lista.
- LIMITES: no maximo ~40 minutos e no maximo 50% da sua janela de contexto. Se chegar perto de qualquer um, pare, commite o que estiver consistente e mande worker_done dizendo exatamente o que falta.
- No fim: UM commit na sua branch (Conventional Commits em portugues, ex.: "chore(web): ..."), sem push. worker_done com: hash do commit, arquivos alterados, saida resumida dos comandos do criterio de pronto, e qualquer desvio do plano.
