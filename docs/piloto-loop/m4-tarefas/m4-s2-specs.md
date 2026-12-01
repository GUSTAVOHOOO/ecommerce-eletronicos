# M4-S2 — Escrever as specs das Fases B e C do Marco 4 (só documentação)

Você é um agente trabalhador. Sua tarefa é **escrever specs de tarefas**, não código.

## O que fazer

Para cada micro-tarefa **M4-25 até M4-32** descrita em `docs/piloto-loop/plano-marco4.md` (§3, Fases B e C), crie `docs/piloto-loop/m4-tarefas/m4-XX.md` no **mesmo formato** de `docs/piloto-loop/m4-tarefas/m4-17.md`, `m4-18.md` e `m4-22.md` (leia os três como modelo):

1. Linha `TAREFA M4-XX (Marco 4 do front, Fase B|C, leva B1|B2|C1|C2) — <título>. Modo: COM loop | SEM loop. Modelo: <modelo do plano>.`
2. O que ler: o item da §3 do plano; as operações por `operationId` em `packages/contrato/openapi.yaml` (só leitura; para a M4-25 procure `exportacao` e `exclusao` em `/conta`); os UC citados (`docs/casos-de-uso/`); `DESIGN.md`; o protótipo citado (`docs/prototipos/home.html` ou `conta`/`admin` quando couber); `docs/frontend.md` §10.2 para CSP (M4-30).
3. `Vinculos:` (copie do plano).
4. `Base (ja integrada):` arquivos de que ela depende, com os nomes exatos que existem hoje no repositório (confira com `rg --files apps/web | rg <nome>`). Exemplos: helpers de `apps/web/e2e/mocks/stub-m4-categorias-painel.mjs` (M4-01: `autenticarAdmin` etc.), `apps/web/e2e/mocks/stub-api.mjs`, `apps/web/proxy.ts`, `apps/web/next.config.ts`, `apps/web/app/(loja)/layout.tsx`. Não invente arquivos.
5. `Resumo:` em tópicos curtos e verificáveis, a partir do Objetivo do plano.
6. `Arquivos (lista fechada):` e `Teto: N LOC.` (o `max_loc` do plano).
7. `Criterio:` (do plano).
8. Por fim, **concatene o conteúdo integral** de `docs/piloto-loop/orquestracao/spec-comum-m4-com-loop.md` ou `spec-comum-m4-sem-loop.md`, conforme o modo, exatamente como as specs-modelo fazem.

## Pontos obrigatórios em cada spec

- **Perguntas ao dono ainda sem resposta** (`docs/piloto-loop/perguntas-dono-marco4.md`). Escreva na spec, logo depois da 1ª linha, uma linha `DECISAO PENDENTE DO DONO:` quando couber:
  - **M4-26:** pergunta 3 (em quais grupos o rodapé aparece). Default da spec: rodapé em `(loja)` (substituindo o `<footer>` inline) e nas telas de cliente/autenticação que já usam o layout da loja; **não** colocar em `(admin)` nem `(logistica)` até o dono responder.
  - **M4-27:** pergunta 2. A spec deve começar com `BLOQUEADA ATE OK EXPLICITO DO DONO (edita apps/web/app/(cliente)/conta/**). Nao dispare sem o OK.` e propor como default a seção na mesma página (sem abas na URL).
  - **M4-30:** pergunta 4. Default: `script-src` estrito com nonce; `style-src 'self' 'unsafe-inline'` só se os portais do Base UI emitirem estilo inline (registrar no `worker_done`).
  - **M4-32:** pergunta 5. A spec deve dizer: se os binários Firefox/WebKit do Playwright não estiverem instalados, **parar e reportar no `worker_done`** (não rodar `playwright install`, que baixa pacotes).
- **JS da Home (M4-26 e M4-31):** a Home está em **184.967 B** no LHCI, **margem de 33 B** do teto de 185.000 B (traço M3-T12 em `docs/piloto-loop/tracos-M3.md`). Um chunk novo do Turbopack soma ~0,9 KB só de cabeçalhos. O rodapé tem de ser Server Component puro, **sem nenhum import de arquivo `'use client'`**, e o critério deve exigir medir o JS da Home pelo LHCI (`pnpm --filter web run lhci:autorun` em portas próprias, ou o resultado reportado pelo `verify:main` do coordenador), não só pelo manifesto do build.
- **E2E (M4-28, M4-29, M4-30):** `adquirirTravaStub()`/`liberarTravaStub()`, `test.describe.configure({ mode: 'serial' })`, `POST ${STUB_API_URL}/__reset`, portas próprias sorteadas; `aria-label` de link/botão com texto visível contém esse texto (WCAG 2.5.3); no axe com tema Escuro, reabrir popover/diálogo depois de trocar o tema (M3-T14).
- **Stub (M4-25):** módulo `apps/web/e2e/mocks/stub-m4-lgpd.mjs` carregado sozinho pelo `stub-api.mjs` (exporta `tratarRota`/`aplicarCenario`); o `tratarRota` só captura as próprias rotas com regex exata, e o `lerBody` só lê o corpo das próprias rotas (os `stub-m*` são chamados em ordem alfabética). Nos testes, nada de regex ampla como `/(senha|hash)/i` sobre o JSON (casa com `trocaSenhaObrigatoria`): confira chaves exatas.
- Server Components nunca importam valor runtime de arquivo `'use client'`; sem `loading.tsx` em rota com `notFound()`; sem `redirect()` dentro do callback de `executarAcaoComSessao`.
- Somar a LOC de stub + teste antes da 1ª volta (M3-T4): os tetos são apertados.

## Regras

- Edite **somente** `docs/piloto-loop/m4-tarefas/m4-25.md` … `m4-32.md`. Nada mais.
- **Contexto ≤ 50%:** leia o plano por trechos (cada item da §3) e o `openapi.yaml` só por `rg -n` + trechos. Se chegar perto de 50%, commite as specs prontas e reporte no `worker_done` quais faltaram.
- Se faltar `node_modules`: `pnpm install --frozen-lockfile`. Rode `pnpm --filter web run check:ids -- <arquivo>` para cada spec criada e corrija até código 0.
- Não escreva nas specs os nomes das funções do Vitest/Playwright que pulam ou isolam testes (um hook bloqueia).
- Um commit: `docs(piloto-loop): specs das Fases B e C do Marco 4`. Sem push.

## Evidência para o `worker_done`

Hash, lista das specs criadas, resumo do `check:ids`, e qualquer incoerência que você achou no plano (dependência faltando, arquivo citado por duas tarefas da mesma leva, teto irreal, operação do contrato que não existe).
