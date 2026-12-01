# Traços do Marco 3 do front

Aprendizados relatados pelos agentes no `worker_done` (seção "traço"). A curadoria (virar regra ou não) é do dono.

## Leva 0

| # | Tarefa | Erro | Regra sugerida pelo agente |
|---|---|---|---|
| M3-T1 | orquestração | Worktree de integração `marco3` (e as filhas) nasceu sem `node_modules`: o 1º `verify:main` caiu no lint em 2 s. | Orquestrador: `pnpm install --frozen-lockfile` logo após criar a worktree de integração. |
| M3-T2 | `M3-03` (revisão) | `PaginacaoExplicita` tinha rótulo fixo "produto/produtos" e `/pedidos` mostrava "N produtos"; o agente viu e não mexeu por estar fora da lista de arquivos. | Componente compartilhado com texto de domínio recebe o rótulo por prop; spec deve autorizar ajuste mínimo em componente compartilhado quando o texto não servir. |

## Leva 1

| # | Tarefa | Erro | Regra sugerida pelo agente |
|---|---|---|---|
| M3-T3 | `M3-05`, `M3-06`, `M3-08` | Volta 1 do `verify:tarefa` perdida em worktree filha sem `node_modules`. | Conferir `node_modules` (e rodar `pnpm install --frozen-lockfile`) antes da 1ª volta; sugestão: o `cadencia1-check.mjs` detectar e avisar. |
| M3-T4 | `M3-05`, `M3-06`, `M3-08` | Primeira escrita acima do teto (266/250, 278/250, 346/240): voltas extras só para compactar (mesmo padrão do M2-T2). | Medir LOC antes da 1ª volta; tetos ≤ 240 exigem planejar o corte já no desenho. |
| M3-T5 | `M3-06` | Teste de `tratarRota` falhou porque o handler usa `Date.now()` e o token do teste expirava numa data fixa anterior ao relógio real. | Em `web-testes-vitest.md`: em testes de `tratarRota` de stubs, `expiraEmMs = Math.max(AGORA_MS, Date.now()) + TTL`. |

## Leva 2–4

| # | Tarefa | Erro | Regra sugerida pelo agente |
|---|---|---|---|
| M3-T6 | orquestração (`m3-errosbff`, `M3-20`) | Brief digitado pelo Orca ficou parado no prompt do Antigravity (`start-unconfirmed`, `activity` vazia) até o orquestrador mandar `orca terminal send --terminal <t> --enter`; em `M3-11`, `M3-17`, `M3-18` o mesmo aviso era falso (agente já trabalhando). | Ao receber `start-unconfirmed`: `worker-show` → se `activity` estiver vazia/`idle` e o brief aparecer no `worker-read`, mandar um `--enter`; se `working`, ignorar. |
| M3-T7 | `M3-17` | Mock de `useRouter` criando objeto novo a cada render reabria o `EventSource` quando o `router` estava nas dependências do efeito. | Em ilhas SSE: guardar `router` numa ref e assinar o SSE num efeito com dependências vazias. |
| M3-T8 | verify:main leva 2 | `e2e/erros-bff.spec.ts` (Marco 1) falhou 2× seguidas sob carga (2 agentes rodando): falha `vezes: 1` em `GET /conta` consumida por outra requisição antes do `goto`. | Resolvido em a815396: causa = prefetch automático de `<Link href="/">` (LayoutLoja → `LinkEnderecosCliente` → `GET /conta`). Regra sugerida em `web-e2e-playwright.md`: specs com `/__cenario` de `vezes` limitado bloqueiam prefetch do roteador (`next-router-prefetch`/`purpose=prefetch`) no `beforeEach`. |
| M3-T9 | verify:main leva 5 | Com o Orca reiniciando e a M3-23 rodando Playwright `--repeat-each 3`, caíram unitários fora do escopo do M3: `conta-perfil.test.tsx` (botão "Salvar alterações" não encontrado; 2 testes) e `stub-pedidos.test.ts` (P-43 via Prism, 16,6 s). O mesmo commit tinha passado nos unitários 1 h antes. | Rodar o `verify:main` decisivo com a máquina livre (sem agentes em Playwright); candidato à curadoria: timeouts/`findBy` dos testes de `/conta` e subida do Prism no `stub-pedidos.test.ts` sensíveis a carga. **Atualização (01/12):** 4ª ocorrência no `verify:main` m3-final (só `stub-pedidos`, P-43). Corrigido pela M3-FIX-02 (`4e935b1`): espera de 15 s pelo stub via `/__health`, 45 s pelo Prism com mensagem clara e `it` com 75 s. O `verify:main` m3-final2 passou verde (375/375, 90 E2E, LHCI). |

## Leva 6

| # | Tarefa | Erro | Regra sugerida pelo agente |
|---|---|---|---|
| M3-T10 | `M3-23` | No Playwright/Chromium, `page.route()` não expõe o cabeçalho `Last-Event-ID` em `route.request().headers()`/`allHeaders()`, embora o navegador o envie. Rota do stream registrada antes do login colidia com o `SinoNotificacoes`. | Em `web-e2e-playwright.md`: validar reconexão SSE pelo replay de ponta a ponta no DOM/`aria-live` com contagem exata sem duplicação; registrar `page.route` do stream depois do login. |
| M3-T11 | `M3-25` (defeito real barrado pelo loop, corrigido em `3f4aa47`) | `FilaOperacao.tsx` tinha `<Link aria-label="Abrir Pedido #N">Ver pedido</Link>`: axe `label-content-name-mismatch` (WCAG 2.1 SC 2.5.3), 6/24 E2E vermelhos. | Em `web-acessibilidade` (ou `AGENTS.md`): `aria-label` de botão/link com texto visível tem de conter literalmente esse texto. |
| M3-T12 | `M3-16` (follow-up `a4fe8d2`) | O LHCI mediu 186.157 B de JS na Home (teto 185.000 B): cada chunk novo do Turbopack soma ~0,9 KB de cabeçalhos no `transferSize`, mesmo com pouco código. Depois do corte do chunk `HeadManagerContext`, a Home ficou em 184.967 B, **margem de 33 B**. | Em `web-desempenho` (ou `AGENTS.md`): medir o JS da Home pelo LHCI (não só pelo manifesto) e não criar chunk novo na Home; qualquer JS novo na Home (Fase B/C do M4) precisa de corte compensatório ou de decisão do dono sobre o teto. |
| M3-T13 | `M3-16` | Fallback de Suspense do popover lazy com o papel do conteúdo final (`dialog`) em vez de `role="status"`. | Em `web-acessibilidade`: fallback de componente lazy usa `role="status"`/`aria-busy`, nunca o papel do conteúdo final. |
| M3-T14 | `M3-24` | No axe do tema Escuro, `definirTema` re-renderiza e fecha o popover do sino, e a varredura rodava com ele fechado. | Em `web-e2e-playwright.md`: depois de trocar o tema, reabrir o popover/diálogo antes de rodar o axe. |
