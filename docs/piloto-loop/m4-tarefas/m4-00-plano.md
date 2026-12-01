# M4-00 — Planejar o Marco 4 do front (só documentação)

Você é um agente trabalhador. Sua tarefa é **planejar** o Marco 4 do front (`apps/web`) e escrever as specs da primeira leva. **Não escreva código de produto.**

## Contexto

- Repositório do e-commerce. O front é `apps/web` (Next.js 16 App Router). O back (`apps/api`) e o contrato (`packages/contrato`) são de outra pessoa: **nunca edite `apps/api/**` nem `packages/contrato/**`**.
- Sua worktree saiu da branch `integracao/marco4`, que contém o Marco 1, o Marco 2 e quase todo o Marco 3 (falta M3-16 sino de notificações, M3-23..26 E2E). O Marco 3 continua sendo terminado em paralelo na branch `integracao/marco3`.
- O escopo do Marco 4 está em `docs/plano-de-implementacao.md` §9 (linhas ~539-700): `M4-FE-01` a `M4-FE-05`, 43 operações OpenAPI (§9.4) e 23 casos de teste (§9.5).
- Modelo a seguir: `docs/piloto-loop/plano-marco3.md` (estrutura, levas, tabela de micro-tarefas) e `docs/piloto-loop/m3-tarefas/m3-17.md` (formato de uma spec de tarefa = cabeça + spec comum concatenada). Specs comuns do M3: `docs/piloto-loop/orquestracao/spec-comum-m3-com-loop.md` e `spec-comum-m3-sem-loop.md`.
- Já existem do Marco 3: o grupo `(admin)` com layout e `/admin/notificacoes` (M3-20), o grupo `(logistica)`, stubs modulares `apps/web/e2e/mocks/stub-m3-*.mjs` carregados sozinhos pelo `stub-api.mjs` (exportam `tratarRota`/`aplicarCenario`). Reaproveite; não duplique.

## Entregáveis (todos em `docs/piloto-loop/`)

1. **`plano-marco4.md`** — quebra do Marco 4 em micro-tarefas de **≤ 250 LOC** cada (`max_loc` explícito por tarefa), numeradas `M4-01`, `M4-02`, ... Para cada uma: objetivo, arquivos que cria/edita (lista fechada), IDs vinculados (UC/RN/D/RNF/TC), dependências, modelo (`gemini-4-neon-high` complexa / `gemini-4-hydrogen-high` simples) e **com loop / sem loop**. Organize em levas com **no máximo 3 tarefas paralelas por leva e arquivos disjuntos**, em três fases:
   - **Fase A (pode começar já, em paralelo ao Marco 3):** stubs do admin em arquivos próprios `apps/web/e2e/mocks/stub-m4-*.mjs` (sem editar `stub-api.mjs` além de, no máximo, registrar o módulo se o carregador exigir), BFF/DAL e schemas do admin, telas `(admin)` de `M4-FE-01`, `M4-FE-02`, `M4-FE-03`, e E2E Playwright das telas críticas do admin.
   - **Fase B (só depois que o Marco 3 fechar):** `M4-FE-04` — rodapé institucional + `/contato` + `robots.ts`/`sitemap.ts` + aba Privacidade/LGPD em `/conta`. Marque explicitamente: **mexer em `apps/web/app/(cliente)/conta/**` precisa de OK do dono**; o rodapé tem de ser Server Component com **0 B de JS extra** (JS da Home está em 176.421 B gzip, teto 185.000 B no Lighthouse, e o sino da M3-16 ainda vai consumir parte disso).
   - **Fase C (fechamento):** `M4-FE-05` — CSP imposta com nonce, Lighthouse LCP ≤ 2,5 s, suíte Playwright + axe em Chromium/Firefox/WebKit.
   - **Regra de loop do dono:** loop só onde há risco — upload multipart com validação de `Origin`, contas internas (senha temporária exibida uma vez, auto-desativação/último admin), resolução de ocorrência com `409` concorrente, cancelamento admin com motivo, LGPD (exportação/exclusão), CSP e E2E críticos. Telas simples de listagem/formulário sem loop.
   - Anote riscos conhecidos: pendência `P-43` em `docs/pendencias.md` (409 `oneOf` no Prism; ocorrências admin podem precisar do mesmo contorno `TODO(P-43)` no proxy do `stub-api.mjs`), RSC nunca importa valor runtime de arquivo `'use client'`, sem `loading.tsx` em rota com `notFound()`, sem `redirect()` dentro de `executarAcaoComSessao`.
2. **`orquestracao/spec-comum-m4-com-loop.md` e `orquestracao/spec-comum-m4-sem-loop.md`** — cópias das `spec-comum-m3-*.md` trocando `integracao/marco3` por `integracao/marco4` (inclusive `--base-ref $(git merge-base HEAD integracao/marco4)`) e `M3`/`m3` por `M4`/`m4` onde for nome de tarefa/arquivo. Mantenha o resto igual.
3. **`m4-tarefas/m4-XX.md` só para a PRIMEIRA leva da Fase A** (no máximo 3 specs): cabeça da tarefa + conteúdo da spec comum correspondente concatenado no fim, no mesmo formato de `m3-tarefas/m3-17.md`.
4. Crie também `docs/piloto-loop/metricas-marco4.csv` só com o cabeçalho copiado de `metricas-marco3.csv`, e `docs/piloto-loop/tracos-M4.md` vazio com um título.

## Regras

- Edite **somente** arquivos dentro de `docs/piloto-loop/` (os listados acima). Nada em `apps/**`, `packages/**`, `.claude/**`.
- **Contexto ≤ 50%:** não leia `packages/contrato/openapi.yaml` inteiro; use `rg -n` para achar os `operationId` e schemas do admin e leia só trechos. Não leia `docs/plano-de-implementacao.md` inteiro; leia o §9 e o que precisar por busca. Se perceber que está perto de 50% de contexto, pare, commite o que tiver e reporte no `worker_done` o que faltou.
- Antes de commitar, instale dependências se faltar `node_modules` (`pnpm install --frozen-lockfile`) e rode `pnpm --filter web run check:ids -- docs/piloto-loop/plano-marco4.md` e o mesmo para cada `m4-tarefas/m4-XX.md` criado. Corrija até retornar código 0.
- Não escreva nas specs os nomes das funções do Vitest/Playwright que pulam ou isolam testes (um hook bloqueia).
- Faça **um commit** na sua branch: `docs(piloto-loop): plano do Marco 4 e specs da leva A1`. Não faça push.

## Evidência para o `worker_done`

Hash do commit; número de micro-tarefas e de levas por fase; lista das specs criadas; saída final do `check:ids`; e uma lista curta de **perguntas abertas para o dono** (ex.: escopo que não coube, decisões de UX, dúvidas de contrato).
