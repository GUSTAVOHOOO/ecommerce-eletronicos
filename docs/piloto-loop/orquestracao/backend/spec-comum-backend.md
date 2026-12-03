

REGRAS COMUNS (worker do back-end, apps/api):
- Voce roda numa WORKTREE FILHA (branch propria) criada a partir da branch da entrega indicada na tarefa. Trabalhe e escreva SO nela.
- Antes de codar, leia: .claude/skills/backend-api/SKILL.md (e so as referencias dela que a tarefa usar); a linha da sua entrega em docs/plano-de-implementacao.md (secao 7.3 no Marco 2, 8.3 no Marco 3, 9.3 no Marco 4); as regras RN-* e decisoes D-*/ADR-* citadas na sua tarefa (docs/regras-de-negocio.md, docs/decisoes.md, docs/adr/); os casos de uso citados em docs/casos-de-uso/ (fluxo principal E todas as extensoes); a operacao no contrato packages/contrato/openapi.yaml (SO LEITURA); e o codigo vizinho que ja resolve o mesmo problema (siga o padrao dele em vez de inventar outro).
- Escopo: so apps/api/src/** e apps/api/test/**. NUNCA edite packages/contrato/**, infra/**, .github/**, .claude/**, docs/**, pnpm-lock.yaml, migracoes ja existentes em apps/api/src/database/migrations/, nem instale dependencias.
- Se o contrato e a tarefa divergirem, ou faltar algo no contrato, PARE e pergunte ao coordenador com `ask`. Nao contorne o contrato.
- SO ESTE REPOSITORIO: nada de configuracao global (~/.claude, ~/.codex, ~/.gemini, git config --global, npm/pnpm -g).
- O pnpm nao esta no PATH: use `npx -y pnpm@10.19.0 ...`. Se node_modules faltar: `npx -y pnpm@10.19.0 install --frozen-lockfile` na raiz da worktree.
- Teste primeiro (skill test-driven-development): escreva o teste unitario que falha, depois o codigo. Testes unitarios usam fakes de DataSource/EntityManager como os specs vizinhos (ex.: src/modules/pedidos/*.spec.ts); NAO conecte no banco.
- Modulo que usa DataSource fica SO em src/app.module.ts, nunca em src/app-core.module.ts (nucleo sem banco dos e2e leves: saude, cep, rate-limit). Ao registrar ou dar providers a um modulo, confira os dois arquivos: o LogisticaModule ja estava no nucleo desde o Marco 1 e quebrou 14 e2e quando ganhou servico com banco.
- Verificacao a cada volta (no maximo 5 voltas; se travar no mesmo erro 2 vezes, pare e relate):
  `npx -y pnpm@10.19.0 --filter api typecheck` ; `npx -y pnpm@10.19.0 --filter api lint` ; `npx -y pnpm@10.19.0 --filter api test`
- NAO rode test:e2e, migration:run, db:seed nem suba a API: o banco local e compartilhado e o e2e e do coordenador. Se a tarefa pedir testes e2e, escreva-os em apps/api/test/ e deixe a execucao para o coordenador.
- Nunca desative teste, nunca pule teste e nunca use supressao (@ts-ignore, @ts-nocheck, eslint-disable) sem justificativa escrita na linha.
- Seguranca: numero completo de cartao e CVV nunca vao para banco, log, erro nem resposta (RNF-SEG-15). Erros seguem Problem Details (common/errors/problema.exception.ts) com os codigos do contrato.
- Teto de LOC: o da sua tarefa, contando so codigo de producao (`git diff --shortstat HEAD~1 -- apps/api/src ':!*.spec.ts'`). Testes nao contam. Nao implemente nada de outras tarefas.
- LIMITES: no maximo ~40 minutos e 50% da sua janela de contexto. Se chegar perto, pare, commite o que estiver consistente e mande worker_done dizendo o que falta.
- No fim: UM commit (Conventional Commits em portugues, ex.: "feat(api): ..."), sem push. worker_done com: hash; arquivos alterados; saida do shortstat de producao e do shortstat total; resultado (pass/fail + contagem) de typecheck, lint e test; desvios da spec; e ate 3 "tracos" (erros que voce cometeu ou armadilhas do repo que valem virar regra).
