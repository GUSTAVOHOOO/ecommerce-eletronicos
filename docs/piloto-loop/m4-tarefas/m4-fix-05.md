TAREFA M4-FIX-05 (Marco 4 do front) — Ajustar o layout do Painel do Administrador: cabecalho fixo e largura total. Modo: SEM loop. Modelo: gemini-4-hydrogen-high.

PEDIDO DO DONO (01/12/2026), olhando `/admin/produtos` numa tela de 1920 px:
1. "Quero que o nav bar fique fixo quando eu scrollo a pagina." Hoje o cabecalho do painel rola junto com a pagina, embora `app/(admin)/layout.tsx` ja use `sticky top-0`.
   - Descubra POR QUE o sticky nao funciona. Causa provavel: um ancestral com `overflow` (hidden/auto/clip) em `app/layout.tsx`, `app/globals.css`, `body` ou `html`.
   - Corrija sem quebrar o resto do site.
   - O menu lateral (`aside` com `NavAdmin`) tambem deve ficar fixo no desktop (lg+): `sticky` logo abaixo do cabecalho, com altura da viewport menos o cabecalho e `overflow-y-auto` proprio, para que role so o conteudo.
2. "Quero que os componentes tomem o espaco completo da tela; tem barras brancas dos lados." Hoje `app/(admin)/layout.tsx` limita o cabecalho e o corpo a `max-w-[1440px] mx-auto`, o que deixa faixas vazias nas laterais em telas largas.
   - O painel deve ocupar 100% da largura: cabecalho de ponta a ponta, menu lateral colado a esquerda e conteudo (`main`) preenchendo o resto.
   - Mantenha o padding interno.
   - Revise as paginas em `app/(admin)/admin/**` que tenham `max-w-*` proprio (ex.: `notificacoes/page.tsx` com `max-w-4xl`) e deixe-as usar a largura do `main`, salvo formulario estreito de proposito.
3. Bonus, se couber no teto: em `/admin/produtos`, os 4 botoes da coluna Acoes (Editar, Estoque, Promocoes, Desativar) quebram em 2 linhas e deixam cada linha da tabela muito alta. Deixe-os em uma linha so quando houver largura (`flex-nowrap`/`gap` menor), sem esconder nenhuma acao e sem reduzir a area de toque abaixo do minimo do `DESIGN.md`.

REGRAS:
- Siga `DESIGN.md` (tokens, `shadow-hairline`, raios e espacamentos) e `docs/prototipos/admin.html` como referencia visual.
- Nada de JS novo no client: so classes Tailwind e CSS. Nao mexa na loja `(loja)` nem no `CabecalhoVitrine.tsx`, que outro agente esta alterando.
- Confira no Escuro e no Claro, em desktop (1920 e 1280) e mobile (390). No mobile, o menu continua no topo como hoje, e o cabecalho fixo nao pode cobrir o conteudo.
- Arquivos (lista fechada): `apps/web/app/(admin)/layout.tsx`, `apps/web/components/admin/**`, `apps/web/app/(admin)/admin/**/page.tsx` (so classes de largura e de layout) e, se a causa do sticky estiver la, `apps/web/app/layout.tsx` ou `apps/web/app/globals.css` (mudanca minima, explicada no worker_done). Teto: 150 LOC.

VERIFICACAO (portas proprias, NUNCA 3000/3100/4010/4011, porque o front do dono esta no ar nelas):
- `pnpm --filter web lint`, `typecheck`, `test:run` e `build` verdes;
- rode os E2E do admin (`e2e/admin-*.spec.ts`) nos projetos `desktop` e `mobile`, com N sorteado (`PLAYWRIGHT_PORT`, `PRISM_PORT`, `STUB_API_PORT`, `STUB_API_URL`);
- tire screenshots de `/admin/produtos` em 1920 px, com a pagina rolada (prova de que o cabecalho e o menu ficam fixos) e sem rolar, nos temas Claro e Escuro. Salve em `docs/piloto-loop/m4-fix-05/` (no maximo 6 PNG) e commite junto.

ENTREGA: UM commit (`fix(web): fixar cabecalho e menu do painel admin e usar largura total`), sem push. No worker_done informe:
- o hash do commit e os arquivos alterados;
- a causa do sticky que nao funcionava;
- os resultados dos testes e os caminhos dos screenshots;
- a secao "traco".
