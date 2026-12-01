# M4-S1 — Escrever as specs das levas A2 a A8 do Marco 4 (só documentação)

Você é um agente trabalhador. Sua tarefa é **escrever specs de tarefas**, não código.

## O que fazer

Para cada micro-tarefa **M4-04 até M4-24** descrita em `docs/piloto-loop/plano-marco4.md` (§3, Fase A), crie `docs/piloto-loop/m4-tarefas/m4-XX.md` no **mesmo formato** de `docs/piloto-loop/m4-tarefas/m4-01.md`, `m4-02.md` e `m4-03.md` (leia os três como modelo):

1. Linha `TAREFA M4-XX (Marco 4 do front, Fase A, leva AN) — <título>. Modo: COM loop | SEM loop.` (modo e modelo conforme o plano).
2. O que ler (o item da §3 do plano; as operações por `operationId` em `packages/contrato/openapi.yaml`, só leitura; o UC em `docs/casos-de-uso/04-administracao.md`; o protótipo `docs/prototipos/admin.html`).
3. `Vinculos:` (copie do plano).
4. `Base (ja integrada):` arquivos das tarefas de que ela depende, com os nomes exatos que o plano lista (ex.: `apps/web/lib/admin-catalogo.ts` da M4-03, helpers de `stub-m4-categorias-painel.mjs` da M4-01, `app/(admin)/layout.tsx` da M4-02). Não invente arquivos que o plano não cita.
5. `Resumo:` em tópicos curtos e verificáveis, a partir do Objetivo do plano.
6. `Arquivos (lista fechada):` e `Teto: N LOC.` (o `max_loc` do plano).
7. `Criterio:` (do plano).
8. Por fim, **concatene o conteúdo integral** de `docs/piloto-loop/orquestracao/spec-comum-m4-com-loop.md` ou `spec-comum-m4-sem-loop.md`, conforme o modo, exatamente como as specs-modelo fazem.

Regras importantes a repetir nas specs quando couber:
- Tarefas E2E (M4-23, M4-24): usar `adquirirTravaStub()`/`liberarTravaStub()`, `test.describe.configure({ mode: 'serial' })`, `POST ${STUB_API_URL}/__reset`, portas próprias; `aria-label` de link/botão com texto visível deve conter esse texto (WCAG 2.5.3).
- Server Components nunca importam valor runtime de arquivo `'use client'`; sem `loading.tsx` em rota com `notFound()`; sem `redirect()` dentro de `executarAcaoComSessao`.
- Rotas de `409` com `oneOf` no Prism (ocorrências, `P-43` em `docs/pendencias.md`): contorno `TODO(P-43)` só no proxy do `stub-api.mjs`, nunca no contrato.

## Regras

- Edite **somente** `docs/piloto-loop/m4-tarefas/m4-04.md` … `m4-24.md`. Nada mais.
- **Contexto ≤ 50%:** leia o plano por trechos (cada item da §3) e o `openapi.yaml` só por `rg -n` + trechos. Se chegar perto de 50%, commite as specs prontas e reporte no `worker_done` quais faltaram.
- Se faltar `node_modules`: `pnpm install --frozen-lockfile`. Rode `pnpm --filter web run check:ids -- <arquivo>` para cada spec criada e corrija até código 0.
- Não escreva nas specs os nomes das funções do Vitest/Playwright que pulam ou isolam testes (um hook bloqueia).
- Um commit: `docs(piloto-loop): specs das levas A2-A8 do Marco 4`. Sem push.

## Evidência para o `worker_done`

Hash, lista das specs criadas, resumo do `check:ids`, e qualquer incoerência que você achou no plano (dependência faltando, arquivo citado por duas tarefas da mesma leva, teto irreal).
