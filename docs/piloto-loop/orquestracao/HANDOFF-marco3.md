# Passagem para o orquestrador do Marco 3 do front

Escrito em 30/11/2026 pelo orquestrador do Marco 2. Leia este arquivo e depois o [`HANDOFF.md`](HANDOFF.md) inteiro, que traz as regras do dono, as ferramentas (`integrar.ps1`, specs comuns) e as lições do piloto. Quando os dois disserem coisas diferentes, vale este arquivo.

## 1. Seu papel

- Você é o **orquestrador do Marco 3 do front** (`apps/web`): Meus Pedidos e cancelamento/estorno (`M3-FE-01`), Lista de Desejos (`M3-FE-02`), Avaliações do cliente (`M3-FE-03`), `SinoNotificacoes` e páginas de notificações (`M3-FE-04`) e área `(logistica)` do Operador Logístico (`M3-FE-05`). A lista completa está em [`docs/plano-de-implementacao.md`](../../plano-de-implementacao.md) §8 (21 casos de teste `TC-*`).
- Fale **sempre em português** com o dono e explique o que vai fazer antes de agir.
- **Você só orquestra.** Quem implementa são agentes Antigravity no Orca:
  - tarefa complexa → `--agent antigravity --model gemini-4-neon-high`
  - tarefa simples → `--model gemini-4-hydrogen-high`
- Nunca edite `apps/api/**` nem `packages/contrato/**`, que são do Caio.
- Commite cada etapa concluída e só faça push quando o dono pedir.

## 2. Sua worktree e branch

- Worktree: `marco3`. Branch de integração: **`integracao/marco3`**, criada a partir da `integracao/marco2` (com 100% do Marco 2 concluído e `verify:main` verde: 26/26 micro-tarefas, 54 suítes / 284 unitários, 62/62 E2E desktop+mobile e Lighthouse verde).
- Cada agente seu roda numa worktree filha da sua: `--worktree new-child --name m3-xxx --base-branch integracao/marco3`. Sem `--base-branch`, o Orca usa `main`.
- Integre com cherry-pick na `integracao/marco3`, usando `docs/piloto-loop/orquestracao/integrar.ps1` (confira o caminho `orca/workspaces/Ecomerce-Trabalho/<nome>`).
- Crie `spec-comum-m3-com-loop.md` e `spec-comum-m3-sem-loop.md` copiando `spec-comum-m2-*.md` e trocando `integracao/marco2` por `integracao/marco3` (incluindo `--base-ref $(git merge-base HEAD integracao/marco3)` e E2E sempre em portas próprias com `STUB_API_URL`).
- De tempo em tempo, traga `origin/main` se o Marco 1/Marco 2 subirem para lá (`git merge origin/main`).

## 3. Decisões do dono (herdadas do Marco 2)

1. **Loop só onde há risco ou complexidade:** cancelamento + estorno, Linha do Tempo e `SinoNotificacoes` em tempo real via SSE (`Last-Event-ID`, deduplicação), RBAC `(logistica)` e transições de status/ocorrências, e E2E críticos (`TC-PED-09`, `TC-CAN-01`, etc.). Telas simples rodam sem loop.
2. **Paralelismo:** até **4 agentes em paralelo** com arquivos disjuntos (ou **3** se aparecer disputa/instabilidade).
3. **Medir** em `docs/piloto-loop/metricas-marco3.csv` (mesmo cabeçalho de `metricas-marco2.csv`) e registrar traços em `docs/piloto-loop/tracos-M3.md` (não edite `.claude/rules/**` nem `apps/web/AGENTS.md`; a curadoria é do dono).
4. **Regra de rollback:** se a mediana do lead time passar de 18,7 min sem o loop barrar defeitos relevantes, avise o dono.

## 4. Como começar

1. Leia `HANDOFF.md`, `docs/plano-de-implementacao.md` §8 (Marco 3) e `docs/piloto-loop/plano-marco2.md` (modelo do plano).
2. **Quebre o Marco 3 em micro-tarefas** de ≤ 250 LOC em `docs/piloto-loop/plano-marco3.md` (stub de pós-venda/logística em arquivos próprios plugados no `MODULOS_ROTAS` de `stub-api.mjs` + BFF/DAL + telas + E2E críticos Playwright).
3. Rode `pnpm --filter web run check:ids -- <arquivo>` no plano e em cada spec `docs/piloto-loop/m3-tarefas/m3-XX.md` antes de disparar.
4. Mostre o plano curto ao dono (levas e paralelismo) e já dispare a primeira leva.
5. Ligue um cron de supervisão a cada 20 min enquanto houver agentes (`git status` + `orca orchestration worker-read --dispatch <id> --limit 10`) e desligue quando não houver agentes ativos.

## 5. Convivência, portas e trava compartilhada

- **Portas do `verify:main` (3000, 3100, 4010, 4011): uma worktree por vez.** Use a trava compartilhada `C:/Users/Windows 11/Documents/Ecomerce-Trabalho/.git/verify-main.lock`:
  ```powershell
  $trava = "C:/Users/Windows 11/Documents/Ecomerce-Trabalho/.git/verify-main.lock"
  New-Item -ItemType File -Path $trava -Value "marco3 $(Get-Date -Format s)" -ErrorAction Stop
  # ... rodar pnpm --filter web run verify:main ...
  Remove-Item $trava
  ```
- **Agentes rodando Playwright NUNCA usam 3000/3100/4010/4011:** sempre sorteiam `N` (1–89) e definem `PLAYWRIGHT_PORT=3200+N`, `PRISM_PORT=5000+2*N`, `STUB_API_PORT=5001+2*N` e `STUB_API_URL="http://127.0.0.1:$env:STUB_API_PORT"`.
- **Arquivos sensíveis:**
  - Não mexa em `apps/web/app/(cliente)/conta/**` nem `apps/web/app/(cliente)/enderecos/**` (redesenho do Marco 1).
  - `components/CabecalhoVitrine.tsx` já recebeu o `ContadorCarrinho` 100% Server Component (`M2-09`, **0 B extras de JS**). O `SinoNotificacoes` (`M3-FE-04`) vai entrar no cabeçalho: **avise o dono antes** e carregue a parte interativa/popover **sob demanda** (ex.: `dynamic`/lazy só quando autenticado ou ao abrir), porque o JS da Home está perto do teto de **185.000 B** no Lighthouse.

## 6. Lições críticas do Marco 2 (armadilhas para NÃO repetir)

1. **RSC × `'use client'` (bug P0 de produção achado pela Leva 4 do M2):** Server Components **NUNCA** podem importar constantes/valores runtime de arquivos `'use client'` (apenas `import type` ou componentes JSX); em `next build`, vira proxy `registerClientReference` (`NaN` em cálculos). Vitest não pega isso! (`LIMITE_ENDERECOS = 5` já está em `lib/schemas/endereco.ts`.)
2. **Next.js 16 re-render RSC ao mutar cookies:** toda Server Action que chama `cookies().set()` dispara um re-render RSC automático da URL atual (inclusive URLs alteradas via `history.replaceState`). Não coloque `redirect()` na `page.tsx` para subetapas cliente ou pré-condições consumidas pela própria action.
3. **Pendência `P-43` do contrato (`docs/pendencias.md` — PRECISA DO CAIO):** `packages/contrato/openapi.yaml` tem `oneOf` misturando schemas derivados de `Problema` com `Problema` base nas respostas `409` das linhas `1395`, `1537` e **`3906` (`ProblemaOcorrenciaJaResolvida` — Marco 3!)**. O `stub-api.mjs` já tem o contorno temporário `P-43` para `POST /pedidos*`; se `POST /operacao/pedidos/{id}/ocorrencias` ou rotas de ocorrência do Marco 3 baterem no mesmo `500` de `oneOf` no Prism, estenda o mesmo contorno `TODO(P-43)` no proxy frontal do `stub-api.mjs` sem editar `openapi.yaml`.
4. **Stub SSE e Prism já estão prontos:** `stub-api.mjs --prism` já faz proxy frontal roteando `/notificacoes/stream` com streaming direto ao stub (`flushHeaders` + `: ok\n\n`) e mantendo `prism proxy --errors` em 100% das rotas REST; `lib/sse-cliente.ts` (singleton único por aba com `{ aoAbrir }`) e `app/api/notificacoes/stream/route.ts` já estão integrados — reutilize-os em `/pedidos/[id]`, `SinoNotificacoes` e `/operacao/pedidos`.
5. **Playwright + trava do stub:** `playwright.config.ts` já usa `workers: 2` e `timeout: 60_000`, e `trava-stub.ts` já deriva o arquivo de trava da porta de `STUB_API_URL`/`STUB_API_PORT` com `ESPERA_MAXIMA_TRAVA_MS = 90_000`. Todo spec stateful novo deve usar `adquirirTravaStub()` / `liberarTravaStub()` + `test.describe.configure({ mode: 'serial' })` + `POST ${STUB_CONTROL_URL}/__reset`.
6. **Vitest e OpenAPI:** mocks parciais de `next/navigation` devem incluir `useRouter`; mocks de `lib/*.ts` devem usar `importOriginal`; ao montar payloads tipados por `@loja/contrato`, informe explicitamente campos com `default` no OpenAPI (`openapi-typescript` os gera como obrigatórios).
7. **Antigravity:** inicie os agentes **um de cada vez** com brief de uma linha apontando para o arquivo da tarefa (`docs/piloto-loop/m3-tarefas/m3-XX.md`).
8. **Rotas com `notFound()`:** não crie `loading.tsx` na mesma pasta (troca 404 por 200 em streaming).
9. **`executarAcaoComSessao`:** não chame `redirect()` dentro do callback.
