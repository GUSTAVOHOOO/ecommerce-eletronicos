# Traços do Marco 2 do front

Aprendizados relatados pelos agentes no `worker_done` (seção "traço"). A curadoria (virar regra ou não) é do dono, com o orquestrador do Marco 1.

## Leva 0 (30/11)

| # | Tarefa | Erro | Regra sugerida pelo agente |
|---|---|---|---|
| M2-T1 | `M2-15` | Espião `vi.fn((nome, valor) => ...)` sem o 3º parâmetro de `EscritorCookies.set` quebrou o typecheck ao ler `mock.calls[0]` (TS2493/TS18048). | Em `web-testes-vitest.md`: tipar todos os parâmetros esperados nos espiões `vi.fn` quando o teste desestruturar `mock.calls`. |
| M2-T2 | `M2-02` | Primeira escrita estourou o teto (277 → 235 → 209 de 220 LOC) por fixtures verbosas; duas voltas extras só para compactar. | Conferir a contagem já na 1ª volta e passar o teto da tarefa ao `verify:tarefa` (traço 16 do S1, ainda pendente). |
| M2-T3 | `M2-11` (orquestração) | Brief chegou embaralhado no Antigravity e o turno não começou; `terminal send --enter` não resolveu. | Mantida a receita: `worker-stop` + `worker-start --retry-of` na mesma worktree. |

## Leva 1 (30/11)

| # | Tarefa | Erro | Regra sugerida pelo agente |
|---|---|---|---|
| M2-T4 | `M2-08` | Testes antigos com mock parcial de `@/lib/cookie`/`@/lib/dal` (sem `importOriginal`) quebraram quando as actions de login/cadastro passaram a importar `lib/carrinho`. | Em `web-testes-vitest.md`: mock parcial com `importOriginal`, ou mockar o módulo de domínio importado. |
| M2-T5 | `M2-08`, `M2-02` | `cadencia1-check.mjs` mede LOC contra `integracao/marcos`; no Marco 2 isso soma as tarefas já integradas e gera voltas falsas. | **Aplicado pelo orquestrador do M2** só na spec comum dele: `--base-ref $(git merge-base HEAD integracao/marco2) --max-loc <teto>`. Sugestão para a curadoria: o script detectar a branch base da worktree. |
| M2-T6 | `M2-11` | `react.cache` não memoiza fora do runtime RSC no Vitest; páginas com `exigirPapel` + `obterCarrinho` chamam `GET /conta` duas vezes e quebram `mockResolvedValueOnce` posicional. | Em `web-testes-vitest.md`: rotear o mock de `fetch` por URL em vez de respostas posicionais. |
| M2-T7 | orquestração | Briefs longos digitados no Antigravity chegavam embaralhados ou cortados (`M2-11`, `M2-04b`); `--enter` no meio da digitação piora. | Brief de uma linha apontando para `docs/piloto-loop/m2-tarefas/m2-XX.md`; não mandar `--enter` enquanto o texto ainda aparece mudando. |

## Leva 2–3 (30/11)

| # | Tarefa | Erro | Regra sugerida |
|---|---|---|---|
| M2-T8 | `M2-05` → achado pela `M2-10` | `<progress>` aninhado em `div role="progressbar"`: axe `nested-interactive` (serious). Os unitários não pegaram. | Barras de progresso: um único elemento com papel de progresso; E2E com axe na tela cobre o que o unitário não vê. |
| M2-T9 | `M2-08` → achado pela `M2-08b` | Avisos de `POST /carrinho/uniao` descartados antes do `redirect('/carrinho')`; o `GET /carrinho` seguinte vem sem eles (RN-CAR-05). O loop passou porque o unitário só conferia a URL do redirect. | Mutação que devolve avisos transitórios seguida de `redirect()`: transportar os avisos até a página destino (flash HttpOnly) e testar a página destino. |
| M2-T10 | `M2-21` (revisão do orquestrador) | Corrida: evento SSE emitido entre a renderização no servidor e a abertura do `EventSource` se perde (sem `Last-Event-ID` na 1ª conexão). | Ao abrir/reabrir o `EventSource`, reler o estado no servidor enquanto ele não for final. |
| M2-T11 | orquestração (aviso do orquestrador do M1) | Agente do M2 rodou Playwright nas portas fixas e derrubou o `verify:main` do M1; e as portas próprias sozinhas não bastam: os specs chamam o stub por `STUB_API_URL`. | Specs comuns: E2E de agente em portas próprias **com** `STUB_API_URL` (c93f1cd). Sugestão p/ curadoria: `playwright.config.ts` exportar `STUB_API_URL` a partir de `STUB_API_PORT`. |
| M2-T12 | `M2-21` (fix) | Sincronizar estado derivado de `statusInicial` após `router.refresh()` em `useEffect` viola `react-hooks/set-state-in-effect` no ESLint do Next 16; e adicionar `useRouter()` quebrou mock parcial de `next/navigation` em teste existente. | Usar ajuste de estado condicionado à prop anterior no render (padrão React 19) e conferir mocks parciais de `next/navigation` ao adicionar hooks de roteamento. |
| M2-T13 | `M2-14` | `executarAcaoComSessao` redireciona em `403 EMAIL_NAO_VERIFICADO` por padrão; espaço inicial em `span.sr-only` colapsa no nome acessível em jsdom. | Registrar em `web-bff-e-estilo.md` quando a action precisa mapear `403` sem redirecionar; preferir `aria-label` completo começando pelo rótulo visível (WCAG 2.5.3). |
| M2-T14 | `M2-18` | Omitir `parcelas: 1` em PIX/Boleto gerou erro `TS2741` porque `openapi-typescript` gera campos com `default` no OpenAPI como obrigatórios. | Em `web-bff-e-estilo.md`: informar explicitamente propriedades com `default` no OpenAPI ao montar payloads tipados por `@loja/contrato`. |
| M2-T15 | `M2-08b` (fix RN-CAR-05) | (1) Adicionar export em `lib/carrinho.ts` quebrou testes com mock parcial de `@/lib/carrinho`; (2) no Next.js 16, limpar cookie flash via Server Action no mount dispara re-render RSC imediato e apaga o aviso do DOM na 1ª visita. | Isolar helpers novos em módulo próprio (ou conferir mocks parciais em `__tests__/`); em cookie flash limpo no mount, reter o payload em `useState` na visita atual e deixar o cookie apagado atuar no próximo reload. |
| M2-T16 | `M2-16` | Importar `useRouter` diretamente em componente referenciado por `EstadoCheckout` quebrou testes de outras etapas que faziam mock parcial de `next/navigation` (só com `redirect`). | Em `web-testes-vitest.md`: mocks de `next/navigation` em testes de componentes de fluxo devem sempre incluir `useRouter` (ou usar `importOriginal`), evitando quebra em cascata quando novas etapas adotam navegação cliente. |
| M2-T17 | `M2-12` → achado por `M2-22`/`23`/`24` | Server Component (`checkout/page.tsx`, e também `enderecos/page.tsx`) importou constante runtime `LIMITE_ENDERECOS` de módulo `'use client'` (`lista-enderecos.tsx`). Em `next build`, vira proxy `registerClientReference` (`NaN` no `.slice`), zerando os endereços salvos em produção. Vitest não pega porque não aplica transform RSC. | Em `.claude/rules/web-bff-e-estilo.md` (e guardrail ESLint): proibir Server Components de importar constantes/valores runtime de arquivos `'use client'` (apenas `import type` ou componentes JSX); constantes compartilhadas ficam em módulos neutros (`lib/schemas/*`). |
| M2-T18 | `M2-04b` → achado por `M2-22`/`23` | (1) `stub-pagamentos.mjs` não fazia `flushHeaders()` nem escrevia comentário inicial (`: ok\n\n`) ao abrir SSE, colidindo com o timeout de 15 s do `lib/api.ts`; (2) `prism proxy --errors` bufferiza `text/event-stream` indefinidamente tentando validar o corpo OpenAPI. | Em `.claude/rules/web-e2e-playwright.md`: stubs SSE devem fazer `flushHeaders()` + `: ok\n\n` imediato; no `stub-api.mjs --prism`, rotear `/notificacoes/stream` com streaming direto ao stub mantendo o Prism nas rotas REST. |
| M2-T19 | `M2-23` | `trava-stub.ts` usava nome fixo global mesmo quando o agente rodava Playwright em porta própria (`STUB_API_PORT` customizada). | Derivar o nome padrão da trava em `trava-stub.ts` a partir da porta de `STUB_API_URL`/`STUB_API_PORT`. |
| M2-T20 | `M2-L4-FIX` | Em proxy HTTP Node.js de SSE `GET`, fazer `req.pipe(upReq)` dispara `req 'close'` no EOF; e encerrar o servidor sem `closeAllConnections?.()` trava com streams SSE abertos. | Em proxy HTTP Node.js para SSE `GET`, usar `upReq.end()` e `server.closeAllConnections?.()` no shutdown. |
