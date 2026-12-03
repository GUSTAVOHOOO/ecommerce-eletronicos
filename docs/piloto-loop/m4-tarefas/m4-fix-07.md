TAREFA M4-FIX-07 (Marco 4 do front) — Corrigir os defeitos do Painel do Administrador achados no teste exploratorio. Modo: SEM loop. Modelo: gemini-4-neon-high.

FONTE: leia inteiro `docs/piloto-loop/testes-exploratorios/admin.md` desta worktree (secao "Defeitos"). Corrija DEF-01, DEF-02, DEF-03, DEF-05, DEF-06 e DEF-08. DEF-04 e DEF-07 NAO entram (vao para a M4-FIX-04, que mexe no login).

1. DEF-01: filtro por periodo em `/admin/pedidos`.
   - O contrato `adminListarPedidos` aceita `criadoDe` e `criadoAte` (date-time UTC; `packages/contrato/openapi.yaml` linhas ~3667-3678, so leitura).
   - Adicione dois campos de data ("De" e "Ate") no formulario de filtros e repasse em `lib/admin-pedidos.ts`: inicio do dia e fim do dia, convertidos para UTC a partir do fuso `America/Sao_Paulo`.
   - Valide `De <= Ate` e mostre erro claro.
2. DEF-02: filtro visivel por Produto em `/admin/avaliacoes`. O contrato `adminListarAvaliacoes` aceita `produtoId` (uuid). Troque o `<input type="hidden">` por um `<select>` "Produto" com "Todos" e os produtos do catalogo admin (use a lib de leitura de produtos do admin que ja existe), mantendo o valor da URL selecionado.
3. DEF-03: sino de notificacoes no cabecalho do painel (`app/(admin)/layout.tsx`), como `UC-COM-08` passo 1 e `UC-SIS-04` pedem.
   - Reaproveite `components/notificacoes/SinoNotificacoes.tsx` do jeito que o `CabecalhoVitrine` faz: ilha lazy e contador no servidor.
   - Para ADMINISTRADOR, "ver todas" leva a `/admin/notificacoes`.
   - Outro agente (M4-FIX-06) esta pondo o sino no layout `(logistica)`. Se precisar mudar o `SinoNotificacoes`, mexa so no mapeamento do ADMINISTRADOR, para nao conflitar. NAO mexa no `CabecalhoVitrine.tsx`.
   - Mantenha o layout fixo e de largura total da M4-FIX-05 (`sticky`, sem `max-w`).
4. DEF-05: em `/admin/produtos`, "Limpar" nao reseta o `<select>` Situacao, porque a navegacao suave mantem o DOM do formulario nao controlado. Faca o formulario remontar quando a query mudar (ex.: `key` derivada dos `searchParams`) ou controle os campos. Confira os outros formularios de filtro do admin com o mesmo padrao e corrija igual.
5. DEF-06: em `components/admin/FormMovimentacaoEstoque.tsx` e `components/admin/FormProduto.tsx`, a validacao `onBlur` insere ou remove `<p role="alert">` acima do botao entre o `mousedown` e o `mouseup`, e o primeiro clique se perde. Corrija sem perder a validacao acessivel: por exemplo, `mode: 'onSubmit'` com `reValidateMode: 'onChange'`, ou reservando a altura da linha de erro. Confira os demais formularios em `components/admin/**` com o mesmo problema.
6. DEF-08: upload de PNG valido retorna 400 pelo proxy Prism (`stub-api.mjs --prism`), porque bytes > 0x7F do multipart sao corrompidos. Afeta o dono, que testa o front com o stub+Prism. Faca o proxy frontal do `stub-api.mjs` encaminhar as rotas multipart de imagem de produto DIRETO ao stub, sem passar pelo Prism, do mesmo jeito que ja faz com o SSE `/notificacoes/stream`, com um comentario `TODO` explicando. Confirme com um PNG real pela UI.

TESTES:
- unitarios: filtros de periodo e produto (repasse de query e validacao) e o remount do "Limpar";
- E2E: estenda os specs `e2e/admin-*.spec.ts` existentes (ou crie um) cobrindo o filtro por periodo, o filtro por produto, o sino no `/admin`, o upload de PNG pela UI e o clique unico no "Salvar" do estoque.

VERIFICACAO (portas proprias, NUNCA 3000/3100/4010/4011, porque o front do dono esta no ar):
- `pnpm --filter web lint`, `typecheck`, `test:run` e `build` verdes;
- `e2e/admin-*.spec.ts` nos projetos `desktop`, `mobile` e `firefox`, com N sorteado (`PLAYWRIGHT_PORT`, `PRISM_PORT`, `STUB_API_PORT`, `STUB_API_URL`). Antes, confira com `Get-NetTCPConnection` que a porta esta livre, porque o Playwright reaproveita em silencio um servidor de outra worktree.

Arquivos (lista fechada):
- `apps/web/app/(admin)/**`;
- `apps/web/components/admin/**`;
- `apps/web/components/notificacoes/SinoNotificacoes.tsx` (so o mapeamento do ADMINISTRADOR);
- `apps/web/lib/admin-*.ts`;
- `apps/web/e2e/mocks/stub-api.mjs`;
- testes em `apps/web/__tests__/**` e `apps/web/e2e/**`.

Teto: 250 LOC (sem contar os testes).

ENTREGA: UM commit (`fix(web): corrigir defeitos do painel admin do teste exploratorio`), sem push. No worker_done informe:
- o hash do commit e os arquivos alterados;
- o que foi feito em cada DEF;
- os resultados por projeto;
- a secao "traco".


REGRAS COMUNS (Marco 4 — tarefa SEM loop):
- Voce roda numa WORKTREE FILHA (branch propria) criada a partir de integracao/marco4. Trabalhe e escreva SO nela.
- Leia apps/web/AGENTS.md antes de codar (convencoes do front). Nao precisa usar os scripts do loop (verify:tarefa, loop:c1).
- Fontes da tarefa: docs/piloto-loop/plano-marco4.md (secao 1 e a descricao da SUA tarefa na secao 3: escopo, caminhos, criterio, teto de LOC); docs/plano-de-implementacao.md secao 9.2 (linha da sua entrega M4-FE-0X); DESIGN.md e o prototipo citado em docs/prototipos/ quando houver; docs/frontend.md por trechos (secao 8.4 para o Painel do Administrador); docs/frontend-cache.md; packages/contrato/openapi.yaml (so leitura) para as operacoes usadas. Ao implementar um caso de uso (UC-*), leia o fluxo principal E todas as extensoes.
- A API real do Marco 4 nao existe: o front roda contra o stub (apps/web/e2e/mocks/). Nos unitarios, simule fetch; so use o stub em E2E.
- Escopo: so apps/web/ (fora apps/web/e2e/holdout/** e apps/web/e2e/__screenshots__/**). NUNCA edite apps/api/**, packages/contrato/**, infra/**, .github/**, .claude/**, pnpm-lock.yaml, apps/web/app/(cliente)/enderecos/**, nem instale dependencias. apps/web/app/(cliente)/conta/** e components/CabecalhoVitrine.tsx so se a sua tarefa disser explicitamente (e apps/web/app/(cliente)/conta/** exige OK previo do dono).
- SO ESTE REPOSITORIO: nada de configuracao global (~/.claude, ~/.codex, ~/.gemini, agy, git config --global, npm/pnpm -g).
- Se node_modules faltar: `pnpm install --frozen-lockfile` na raiz da worktree.
- Respeite o teto de LOC da sua tarefa. Nao implemente nada de outras tarefas; se faltar algo de uma tarefa anterior, registre no worker_done.
- Se a tarefa pedir teste E2E, rode so o arquivo novo e SEMPRE em portas proprias, nunca nas fixas 3000/3100/4010/4011 (sao do `verify:main` dos orquestradores; usa-las derruba a verificacao de outra worktree). Antes do comando, sorteie um numero N entre 1 e 89 e defina, no mesmo shell: `$env:PLAYWRIGHT_PORT = 3200 + N; $env:PRISM_PORT = 5000 + 2*N; $env:STUB_API_PORT = 5001 + 2*N; $env:STUB_API_URL = "http://127.0.0.1:$env:STUB_API_PORT"` (os specs E2E chamam o stub por STUB_API_URL; sem ela o /__reset cai no stub de outra worktree). Depois: `pnpm --filter web exec playwright test <arquivo> --project=desktop` e diga o resultado e as portas usadas. Se alguma porta estiver ocupada, sorteie outro N; nunca mate processos alheios.
- No fim rode: `pnpm --filter web lint`, `pnpm --filter web typecheck`, `pnpm --filter web test:run`, `pnpm --filter web build` e cole pass/fail.
- LIMITES: no maximo ~40 minutos e 50% da sua janela de contexto. Se chegar perto, pare, commite o que estiver consistente e mande worker_done dizendo o que falta.
- No fim: UM commit (Conventional Commits em portugues, ex.: "feat(web): ..."), sem push. worker_done com: hash, arquivos alterados, saida de `git diff --shortstat HEAD~1 -- apps/web`, resultados dos comandos e desvios.
