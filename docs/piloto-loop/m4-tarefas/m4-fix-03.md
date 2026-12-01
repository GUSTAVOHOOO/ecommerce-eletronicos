TAREFA M4-FIX-03 (Marco 4 do front) — Trazer o redesenho do Marco 1 (origin/main) para a integracao/marco4 e encaixar nele o que os Marcos 3 e 4 criaram. Modo: SEM loop. Modelo: gemini-4-neon-high.

CONTEXTO: as branches dos Marcos 2, 3 e 4 sairam de um ponto anterior ao redesenho do Marco 1, que entrou depois no `main` (PR #27, commits 620316a..e9a000f mais o fix de deps 99ae242). A `integracao/marco4` NUNCA recebeu esse redesenho. Por isso `/conta`, `/enderecos`, login, cadastro, telas de senha e telas de erro aparecem no layout antigo. O dono viu `/conta` antiga e pediu a correcao.

O QUE FAZER (nesta ordem):
1. Na sua worktree (branch criada de `integracao/marco4`), rode `git fetch origin` e `git merge origin/main`. A simulacao do coordenador (`git merge-tree`) deu conflito em 5 arquivos:
   - `apps/web/app/(cliente)/conta/page.tsx`: o redesenho (moldura `components/conta/AreaConta.tsx`, secoes "Meus dados" e "Seguranca") contra a secao "Privacidade e LGPD" da M4-27. Fique com a estrutura do redesenho e encaixe a LGPD conforme o passo 2.
   - `apps/web/components/CabecalhoVitrine.tsx`: do `main` mantenha o `prefetch={false}` do link `/` (bfdde97) e o que mais ele mudou; do M3/M4 mantenha o `SinoNotificacoes` lazy da M3-16 e o que mais entrou. Nada pode sumir dos dois lados.
   - `apps/web/app/(loja)/contato/page.tsx` (add/add): as duas versoes criaram a pagina. Use a versao do redesenho (`main`, prototipo `docs/prototipos/estados.html`) e reaproveite do lado M4 so o que o rodape institucional da M4-26 precisar (links e textos).
   - `apps/web/e2e/erros-bff.spec.ts` e `apps/web/__tests__/barra-busca.test.tsx`: combine as duas correcoes de estabilidade sem perder nenhum caso de teste.
   - Arquivos fora de `apps/web` que o merge traz (`docs/prototipos/*.html`, `docs/piloto-loop/*`, `package.json`, `pnpm-lock.yaml`) entram como vieram do `main`. Nao edite esses arquivos a mao. Depois do merge rode `pnpm install --frozen-lockfile` na raiz.
   - Commite o merge com a mensagem padrao do git ("Merge remote-tracking branch 'origin/main' into ...").
2. Num SEGUNDO commit (`feat(web): encaixar Privacidade e LGPD e itens dos Marcos 3 e 4 na AreaConta`), siga `docs/prototipos/conta.html`:
   - Mova a secao da M4-27 (`app/(cliente)/conta/privacidade-lgpd.tsx`) para dentro da `AreaConta` como `<section id="privacidade" aria-labelledby="h-privacidade" className="scroll-mt-24">`, no visual da secao 6 do prototipo ("Privacidade e LGPD"), so para CLIENTE.
   - Em `components/conta/MenuConta.tsx`, acrescente os itens que o proprio arquivo preve ("Itens futuros entram nos Marcos 3 (Meus Pedidos, Lista de Desejos) e 4 (Privacidade)"): "Meus pedidos" (`/pedidos`), "Lista de desejos" (`/lista-de-desejos`) e "Privacidade" (`/conta#privacidade`), todos `somenteCliente: true`, na ordem do prototipo.
   - Nao mude as regras da M4-27 (Server Actions, schemas, 409, apagarSessao, redirect fora do callback).
   - Teto: 250 LOC neste segundo commit.
3. Ajuste os testes que quebrarem por causa do layout novo (seletores de `/conta`, `/enderecos`, login), sem enfraquecer nenhuma assercao e sem apagar caso de teste. Inclua esses ajustes no 2º commit; eles nao contam no teto se forem so troca de seletor.

VERIFICACAO OBRIGATORIA (portas proprias; NUNCA 3000/3100/4010/4011, porque o front do dono esta no ar em 3000/4010/4011):
- `pnpm --filter web lint`, `pnpm --filter web typecheck`, `pnpm --filter web test:run` e `pnpm --filter web build`, todos verdes;
- suite E2E completa nos projetos `desktop`, `mobile` e `firefox`, com N sorteado: `$env:PLAYWRIGHT_PORT = 3200 + N; $env:PRISM_PORT = 5000 + 2*N; $env:STUB_API_PORT = 5001 + 2*N; $env:STUB_API_URL = "http://127.0.0.1:$env:STUB_API_PORT"`;
- LHCI em portas proprias, como a M4-31 fez (`$env:LHCI_PORT`, `$env:PRISM_PORT`, `$env:STUB_API_PORT`; `pnpm --filter web run lhci:autorun`). O JS da Home tem de ficar <= 185.000 B, e o teto NAO pode ser afrouxado. Se estourar, pare e reporte.

ENTREGA: a sua branch com os 2 commits (merge + encaixe), sem push. O coordenador integra com `git merge --ff-only`. No worker_done informe:
- os hashes dos 2 commits;
- como resolveu cada conflito;
- os testes ajustados e por que;
- os resultados (unitarios, E2E por projeto, LHCI com o JS da Home e o LCP);
- a secao "traco".


EXCECOES QUE PREVALECEM SOBRE AS REGRAS COMUNS ABAIXO: (a) o merge pode trazer pnpm-lock.yaml, package.json e docs/** do main sem edicao manual; (b) a entrega tem 2 commits (merge + encaixe), nao 1; (c) a verificacao e a lista acima, nao o verify:tarefa (o teto de LOC vale so para o 2o commit).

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
