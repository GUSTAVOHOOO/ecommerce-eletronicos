TAREFA M4-FIX-04 (Marco 4 do front) — Navegacao por papel: Administrador e Operador vao para o painel depois do login, e o Cliente ganha links para as suas areas. Modo: SEM loop. Modelo: gemini-4-neon-high.

DEFEITO (achado pelo dono em 01/12/2026):
- Ao entrar com `admin@loja-eletronicos.local`, o login leva a `/conta` (a loja) e nenhum link leva a `/admin`.
- `docs/casos-de-uso/04-administracao.md:455` diz: "O Administrador abre o painel, que e a primeira tela depois do login".
- Causa: `destinoAutenticado()` em `apps/web/lib/schemas/auth.ts` usa `/conta` como padrao para todos os papeis, e `apps/web/app/(auth)/login/actions.ts` redireciona para ele. Alem disso, `components/CabecalhoVitrine.tsx` nao tem link de painel para papeis internos.

O QUE FAZER:
1. Destino padrao por papel. Vale quando NAO ha `retorno` explicito ou quando o `retorno` cai no fallback:
   - ADMINISTRADOR -> `/admin`;
   - OPERADOR_LOGISTICO -> `/operacao/pedidos`;
   - CLIENTE -> `/conta` (como hoje).

   Aplique no login (`app/(auth)/login/actions.ts`) e no fim da troca de senha obrigatoria (`app/(auth)/trocar-senha-obrigatoria/actions.ts`). Mantenha `retornoSeguro` e o bloqueio de `/login`, `/cadastro`, `/sessao-expirada` e `/trocar-senha-obrigatoria` como destino. Um `retorno` explicito e seguro continua valendo. Se um papel interno vier com `retorno` para uma area de outro papel (ex.: admin com `retorno=/pedidos`), mande para o destino padrao do papel, e nao para `/acesso-negado`.
2. Link para o painel no cabecalho da loja (`components/CabecalhoVitrine.tsx`, Server Component, 0 B de JS novo):
   - para ADMINISTRADOR, "Painel" -> `/admin`;
   - para OPERADOR_LOGISTICO, "Operacao" -> `/operacao/pedidos`;
   - use `prefetch={false}`, o mesmo estilo dos links vizinhos e icone lucide;
   - para CLIENTE e Visitante, nada muda.
3. Em `/conta`, para papel interno, um link visivel "Ir para o Painel" ou "Ir para a Operacao", no topo da area. Siga o estilo da moldura `AreaConta` que ja esta integrada.
4. DEF-04 de `docs/piloto-loop/testes-exploratorios/admin.md`: `obterUsuarioOpcional()` em `apps/web/lib/dal.ts` faz `redirect('/trocar-senha-obrigatoria')` sem repassar o `retorno`. Repasse `?retorno=` (ja sanitizado) para que, depois da troca obrigatoria, o usuario volte para onde ia, ou para o destino padrao do papel (item 1). Inclua `apps/web/lib/dal.ts` na lista fechada so para isso.
5. DEF-07 do mesmo relatorio: `/carrinho` abre para Administrador e Operador. O carrinho e so de Visitante e Cliente (`docs/casos-de-uso/01-catalogo-e-carrinho.md`). Papel interno que abre `/carrinho` vai para o seu destino padrao (item 1). Use o mesmo helper. Inclua `apps/web/app/(loja)/carrinho/page.tsx` na lista fechada so para isso.
6. Defeito 2 de `docs/piloto-loop/testes-exploratorios/cliente.md`: o Cliente nao tem link para Meus Pedidos (`/pedidos`), Lista de Desejos (`/lista-desejos`) nem Minhas Avaliacoes (`/avaliacoes`). No mobile, o cabecalho esconde ate Enderecos. ATENCAO: o teste rodou antes do redesenho; o `MenuConta` da `AreaConta` JA ganhou "Meus pedidos", "Lista de desejos" e "Privacidade" na M4-FIX-03. Confira o que ainda falta e complete, seguindo `docs/prototipos/conta.html` e `docs/prototipos/home.html`:
   - item "Minhas avaliacoes" (`/avaliacoes`) no `MenuConta`, se o prototipo tiver;
   - no cabecalho, um acesso a "Meus pedidos" para o Cliente logado;
   - no mobile, as areas do Cliente alcancaveis (menu da conta ou o padrao do prototipo).
   Inclua `apps/web/components/conta/MenuConta.tsx` na lista fechada so para isso. Nao some JS client novo na Home: o LHCI tem de continuar <= 185.000 B.
7. Testes:
   - unitarios do destino por papel: os 3 papeis, `retorno` explicito, `retorno` inseguro e `retorno` de outra area;
   - ajuste os E2E existentes que esperam `/conta` depois do login de admin ou operador, sem enfraquecer nenhuma assercao;
   - acrescente casos E2E: admin entra e cai em `/admin` com a navegacao do painel visivel; operador entra e cai em `/operacao/pedidos`; cliente logado chega a `/pedidos`, `/lista-desejos` e `/avaliacoes` pelos links (desktop e mobile).

VERIFICACAO (portas proprias, NUNCA 3000/3100/4010/4011, porque o front do dono esta no ar):
- `pnpm --filter web lint`, `typecheck`, `test:run` e `build` verdes;
- E2E completa nos projetos `desktop`, `mobile` e `firefox`, com N sorteado (`PLAYWRIGHT_PORT`, `PRISM_PORT`, `STUB_API_PORT`, `STUB_API_URL`);
- LHCI em portas proprias: JS da Home <= 185.000 B. O teto NAO pode ser afrouxado.

Arquivos (lista fechada): `apps/web/lib/schemas/auth.ts` (ou um helper novo em `apps/web/lib/`), `apps/web/app/(auth)/login/actions.ts`, `apps/web/app/(auth)/trocar-senha-obrigatoria/actions.ts`, `apps/web/components/CabecalhoVitrine.tsx`, `apps/web/app/(cliente)/conta/page.tsx` ou `apps/web/components/conta/*`, e os testes em `apps/web/__tests__/**` e `apps/web/e2e/**`. Teto: 250 LOC, sem contar troca de seletor em teste.

ENTREGA: UM commit (`fix(web): levar Administrador e Operador ao painel apos login`), sem push. No worker_done informe:
- o hash do commit e os arquivos alterados;
- os resultados (unitarios, E2E por projeto, LHCI com o JS da Home);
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
