TAREFA M2-10-FIX (Marco 2 do front) — Corrigir corrida intermitente no E2E do carrinho (apps/web/e2e/carrinho.spec.ts). Modo: SEM loop.
Vinculos: TC-CAR-03, D-25, RNF-INT-13.
Diagnostico:
No 2o teste de apps/web/e2e/carrinho.spec.ts ("exibe os tres avisos D-25 via /__cenario e recalcula ao ajustar estoque e remover item desativado", linhas 95-99), o teste clica "+" duas vezes no Teclado Mecanico e verifica `expect(campoTeclado).toHaveValue('3')` antes de chamar `configurarCenarioD25(ESTOQUE_REDUZIDO, estoqueDisponivel: 2)`. Como o campo numerico atualiza otimisticamente no cliente antes da Server Action (PATCH /carrinho/itens/{produtoId}) concluir no servidor, sob carga (projeto mobile) o 2o PATCH pode chegar depois do /__cenario, deixando o stub com quantidade 2 (igual ao estoque reduzido) e sem o aviso "Estoque reduzido".
Resumo:
1. Inspecione apps/web/e2e/carrinho.spec.ts e o componente de quantidade do carrinho para ver como a confirmacao do servidor aparece na UI (ex.: subtotal no Resumo do Pedido atualizado para o valor correspondente a 3 teclados, ou resposta da mutacao / fim do estado pendente).
2. Ajuste apps/web/e2e/carrinho.spec.ts para aguardar a confirmacao no servidor (sem sleeps fixos / waitForTimeout) apos os cliques de aumento (e tambem na diminuicao de quantidade no fim do teste, se houver corrida analoga) antes de chamar configurarCenarioD25 / page.reload().
3. Nao altere codigo de produto, apenas apps/web/e2e/carrinho.spec.ts (a menos que encontre bug real no componente — nesse caso, pare e reporte no worker_done).
4. Rode o spec em desktop E mobile em portas proprias (`PLAYWRIGHT_PORT`, `PRISM_PORT`, `STUB_API_PORT`, `STUB_API_URL`) e confirme 100% verde em ambos.
Arquivos: apps/web/e2e/carrinho.spec.ts. Teto: 60 LOC.
Criterio: `pnpm --filter web exec playwright test e2e/carrinho.spec.ts --project=desktop --project=mobile` verde em portas proprias; lint, typecheck, test:run e build verdes.


REGRAS COMUNS (Marco 2 — tarefa SEM loop):
- Voce roda numa WORKTREE FILHA (branch propria) criada a partir de integracao/marco2. Trabalhe e escreva SO nela.
- Leia apps/web/AGENTS.md antes de codar (convencoes do front). Nao precisa usar os scripts do loop (verify:tarefa, loop:c1).
- Fontes da tarefa: docs/piloto-loop/plano-marco2.md (secao 1 e a descricao da SUA tarefa na secao 3: escopo, caminhos, criterio, teto de LOC); docs/plano-de-implementacao.md secao 7.2 (linha da sua entrega M2-FE-0X); DESIGN.md e o prototipo citado em docs/prototipos/ quando houver; docs/frontend.md por trechos; docs/frontend-cache.md; packages/contrato/openapi.yaml (so leitura) para as operacoes usadas. Ao implementar um caso de uso (UC-*), leia o fluxo principal E todas as extensoes.
- A API real do Marco 2 nao existe: o front roda contra o stub (apps/web/e2e/mocks/). Nos unitarios, simule fetch; so use o stub em E2E.
- Escopo: so apps/web/ (fora apps/web/e2e/holdout/** e apps/web/e2e/__screenshots__/**). NUNCA edite apps/api/**, packages/contrato/**, infra/**, .github/**, .claude/**, pnpm-lock.yaml, apps/web/app/(cliente)/conta/**, apps/web/app/(cliente)/enderecos/**, nem instale dependencias. components/CabecalhoVitrine.tsx so se a sua tarefa disser.
- SO ESTE REPOSITORIO: nada de configuracao global (~/.claude, ~/.codex, ~/.gemini, agy, git config --global, npm/pnpm -g).
- Se node_modules faltar: `pnpm install --frozen-lockfile` na raiz da worktree.
- Respeite o teto de LOC da sua tarefa. Nao implemente nada de outras tarefas; se faltar algo de uma tarefa anterior, registre no worker_done.
- Se a tarefa pedir teste E2E, rode so o arquivo novo e SEMPRE em portas proprias, nunca nas fixas 3000/3100/4010/4011 (sao do `verify:main` dos orquestradores; usa-las derruba a verificacao de outra worktree). Antes do comando, sorteie um numero N entre 1 e 89 e defina, no mesmo shell: `$env:PLAYWRIGHT_PORT = 3200 + N; $env:PRISM_PORT = 5000 + 2*N; $env:STUB_API_PORT = 5001 + 2*N; $env:STUB_API_URL = "http://127.0.0.1:$env:STUB_API_PORT"` (os specs E2E chamam o stub por STUB_API_URL; sem ela o /__reset cai no stub de outra worktree). Depois: `pnpm --filter web exec playwright test <arquivo> --project=desktop` e diga o resultado e as portas usadas. Se alguma porta estiver ocupada, sorteie outro N; nunca mate processos alheios.
- No fim rode: `pnpm --filter web lint`, `pnpm --filter web typecheck`, `pnpm --filter web test:run`, `pnpm --filter web build` e cole pass/fail.
- LIMITES: no maximo ~40 minutos e 50% da sua janela de contexto. Se chegar perto, pare, commite o que estiver consistente e mande worker_done dizendo o que falta.
- No fim: UM commit (Conventional Commits em portugues, ex.: "feat(web): ..."), sem push. worker_done com: hash, arquivos alterados, saida de `git diff --shortstat HEAD~1 -- apps/web`, resultados dos comandos e desvios.
