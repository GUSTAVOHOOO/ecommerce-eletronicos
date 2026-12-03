# Plano de micro-tarefas do Marco 4 do front (`apps/web`)

Escrito em 01/12/2026 para a branch de integração `integracao/marco4`. Fonte: `docs/plano-de-implementacao.md` §9 (`M4-FE-01`..`M4-FE-05`, 23 casos de teste em §9.5) e `docs/frontend.md` §4, §7.3, §8.4 e §10. Formato alinhado a `docs/piloto-loop/plano-marco3.md`.

> **Nota sobre a contagem de operações OpenAPI:** a tabela §9.4 de `docs/plano-de-implementacao.md` lista 43 operações do Marco 4, mas `packages/contrato/openapi.yaml` (linha 3747) e `docs/frontend.md` §8.4 (#84) também incluem `POST /v1/admin/pedidos/{pedidoId}/cancelamento` (`adminCancelarPedido`), exigida por `M4-FE-03` e `UC-ADM-08`. Este plano cobre todas as **44 operações** (42 administrativas + 2 de LGPD).

## 1. Premissas

- A API real do Marco 4 (`apps/api`) ainda não existe: o front roda contra o **stub** (`apps/web/e2e/mocks/stub-api.mjs` + Prism `--errors`). Nunca editar `apps/api/**` nem `packages/contrato/**`.
- **Stub modular do Marco 4 (`stub-m4-*.mjs`).** Atualmente `apps/web/e2e/mocks/stub-api.mjs` carrega apenas `/^stub-m3-.*\.mjs$/`. A `M4-01` amplia o carregador automático para `/^stub-m[34]-.*\.mjs$/` (ordem alfabética, carregando `stub-m4-*.mjs` antes dos módulos de M2 e junto aos de M3 em `MODULOS_ROTAS` e `MODULOS_CENARIO`). Depois disso nenhuma tarefa edita a lista de módulos do `stub-api.mjs` (a única outra edição eventual no `stub-api.mjs` é estender o contorno `TODO(P-43)` na `M4-18` para `409` `oneOf` de ocorrências admin). Contrato de cada módulo `stub-m4-*.mjs`:
  - `export async function tratarRota({ req, res, estado, metodo, caminho, url, instance, correlationId, enviarJson, enviarProblema, lerCorpoJson })` → `true` se atendeu, `false` caso contrário;
  - opcional `export function aplicarCenario(corpo, estado, agoraMs)` → objeto ou `null` (`POST /__cenario`);
  - função pura `manipular*({ metodo, caminho, query, headers, corpo, estado, agoraMs })` → `{ status, corpo, problema?, headers? } | null`, testada direto no Vitest.
  - `M4-01` exporta helpers compartilhados (`autenticarAdmin`, `erroAdmin`, `proximoUuidAdmin`, `paginarAdmin`, `registrarAuditoria`) para reuso pelos demais `stub-m4-*.mjs`. Notificações geradas por eventos admin (ex.: estoque mínimo `RN-EST-06`, cancelamento) usam `registrarNotificacao` de `stub-m3-notificacoes.mjs`.
- **Reaproveitamento do Marco 3:** já existem `app/(admin)/admin/notificacoes/page.tsx` (`M3-20`), o grupo `(logistica)` (`app/(logistica)/layout.tsx` como modelo estrutural), `lib/operacao.ts`, `lib/sessao-action.ts`, `components/PaginacaoExplicita.tsx`, `components/pedido/LinhaDoTempo.tsx` e `components/pedido/BadgeStatusPedido.tsx`. Como `app/(admin)/layout.tsx` ainda não existe, `M4-02` cria o layout do grupo `(admin)` e remove o `<header>`/`<main>` duplicado de `app/(admin)/admin/notificacoes/page.tsx`.
- **Separação de responsabilidades (Front × Back):** os casos de teste "Ponta a ponta da API" e "Contrato" da §9.5 (`TC-AVA-03`, `TC-ADM-01`..`14`, `TC-LEG-03`, `TC-LEG-04`, `TC-SEG-01`..`04`) são implementados na API pelo back-end. O front entrega os de nível Playwright da §9.5 (`TC-LEG-01`, `TC-LEG-05`), os fluxos críticos E2E do Painel do Administrador e LGPD, o endurecimento de CSP imposta com nonce (`PROD-03`), Lighthouse mobile (`RNF-DES-01`) e a suíte Playwright + `@axe-core/playwright` em **Chromium, Firefox e WebKit** (`RNF-COM-01`, `D-35`, `D-38`).
- **Teto de LOC:** no máximo **250 LOC** por micro-tarefa (adições + remoções em `apps/web/`, incluindo testes), com `max_loc` explícito em cada item e um commit por tarefa.
- **Regra de loop do dono:** `spec-comum-m4-com-loop.md` **somente** nas tarefas de risco: upload multipart com validação de `Origin` (`M4-05`, `M4-08`), contas internas (`M4-17`, `M4-19`), resolução de ocorrência com `409` concorrente (`M4-18`, `M4-21`), cancelamento admin com motivo (`M4-18`, `M4-20`), LGPD exportação/exclusão (`M4-25`, `M4-27`), CSP imposta (`M4-30`), Lighthouse/3 motores (`M4-31`, `M4-32`) e E2E críticos (`M4-23`, `M4-24`, `M4-29`). Telas simples de listagem/formulário e stubs simples usam `spec-comum-m4-sem-loop.md`.
- **Modelo por tarefa:** `gemini-4-neon-high` para tarefas complexas (stubs com regras densas, uploads, governança, concorrência, LGPD, CSP, E2E críticos, Lighthouse/cross-browser); `gemini-4-hydrogen-high` para telas simples de listagem/formulário, páginas estáticas e E2E simples.
- **Restrições críticas da Fase B (aguardar fechamento do Marco 3):**
  - **OK obrigatório do dono:** mexer em `apps/web/app/(cliente)/conta/**` (`M4-27`) **precisa de OK explícito do dono** antes de despachar a tarefa.
  - **Orçamento de JS da Home (`RNF-DES-01`):** o JS da Home está em **176.421 B gzip** (teto **185.000 B** no Lighthouse) e o sino da `M3-16` ainda vai consumir parte dessa margem. O rodapé institucional (`M4-26`) **tem de ser Server Component puro com 0 B de JS extra** (nenhum `'use client'`, nenhum import de cliente).
- **Riscos e armadilhas conhecidos (valem para todas as tarefas):**
  1. **Pendência `P-43` (`docs/pendencias.md`):** `POST /v1/admin/ocorrencias/{ocorrenciaId}/resolucao` declara resposta `409` com `oneOf` misturando `ProblemaOcorrenciaJaResolvida` e `Problema` base (`packages/contrato/openapi.yaml` linhas 3906–3908). O `prism proxy --errors` converte esse `409` em HTTP `500`. Na `M4-18`, estender o contorno `TODO(P-43)` do proxy frontal em `apps/web/e2e/mocks/stub-api.mjs`, **sem editar `openapi.yaml`**.
  2. **Fronteira RSC × Client:** Server Component **nunca** importa valor runtime (constante, função, objeto) de arquivo `'use client'` — tipos (`import type`) ou módulos neutros sem diretiva.
  3. **Sem `loading.tsx` em rota com `notFound()`:** rotas de detalhe dinâmico (`/admin/produtos/[id]`, `/admin/produtos/[id]/estoque`, `/admin/produtos/[id]/promocoes`, `/admin/cupons/[id]`, `/admin/pedidos/[id]`, `/admin/ocorrencias/[id]`) que chamam `notFound()` **não** recebem `loading.tsx` próprio (evita regressão de streaming/404 no App Router).
  4. **Sem `redirect()` dentro de `executarAcaoComSessao`:** o callback de `executarAcaoComSessao` nunca chama `redirect()`; capture o resultado e redirecione fora do callback (ex.: após criar produto em `/admin/produtos/novo` ou excluir conta em `/conta`).
  5. **E2E stateful e portas isoladas:** specs E2E stateful usam trava de stub + modo serial + `POST ${STUB_CONTROL_URL}/__reset` e **sempre** rodam em portas próprias sorteadas (`PLAYWRIGHT_PORT`, `PRISM_PORT`, `STUB_API_PORT`, `STUB_API_URL`), nunca nas portas fixas `3000/3100/4010/4011`.
- **Paralelismo:** no máximo **3 tarefas paralelas por leva**, sempre com **arquivos estritamente disjuntos**. Uma tarefa de leva seguinte pode começar assim que suas dependências diretas estiverem integradas em `integracao/marco4`.

---

## 2. Fases, Levas e Paralelismo

Total: **32 micro-tarefas em 12 levas** (Fase A: 24 tarefas em 8 levas · Fase B: 5 tarefas em 2 levas · Fase C: 3 tarefas em 2 levas).

### Fase A — Painel do Administrador (pode começar já, em paralelo ao Marco 3)

| Leva | Tarefas (máx. 3 paralelas · arquivos disjuntos) | Depende de |
|---|---|---|
| **A1 — Fundação** | `M4-01` carregador `stub-m4-*` + stub Categorias/Painel · `M4-02` layout `(admin)` + Dashboard `/admin` · `M4-03` schemas + BFF Catálogo Admin | — |
| **A2 — Catálogo base e stubs** | `M4-04` stub Produtos CRUD/ativação · `M4-05` stub Imagens multipart + Estoque · `M4-06` tela `/admin/categorias` | `M4-01`; `M4-01`; `M4-02`, `M4-03` |
| **A3 — Produtos, multipart e stub promoções** | `M4-07` telas `/admin/produtos` e `/novo` · `M4-08` Route Handler multipart + `GaleriaImagensAdmin` · `M4-09` stub Promoções + Config | `M4-02`, `M4-03`; `M4-03`; `M4-01` |
| **A4 — Detalhe Produto, Estoque e stub Cupons** | `M4-10` tela `/admin/produtos/[id]` · `M4-11` tela `/admin/produtos/[id]/estoque` · `M4-12` stub Cupons | `M4-07`, `M4-08`; `M4-02`, `M4-03`; `M4-01` |
| **A5 — Promoções, Cupons e stub Frete/Avaliações** | `M4-13` tela `/admin/produtos/[id]/promocoes` · `M4-14` telas `/admin/cupons` e `/[id]` · `M4-15` stub Frete + Moderação Avaliações | `M4-02`, `M4-03`; `M4-02`; `M4-01` |
| **A6 — Frete e stubs de risco operacional** | `M4-16` tela `/admin/frete` · `M4-17` stub Contas Internas · `M4-18` stub Pedidos Admin + Ocorrências (`P-43`) | `M4-02`; `M4-01`; `M4-01` |
| **A7 — Telas de governança e risco** | `M4-19` tela `/admin/contas-internas` · `M4-20` telas `/admin/pedidos` e `/[id]` · `M4-21` telas `/admin/ocorrencias` e `/[id]` | `M4-02` |
| **A8 — Avaliações e E2E críticos Admin** | `M4-22` tela `/admin/avaliacoes` · `M4-23` E2E Admin Catálogo + Multipart + RBAC · `M4-24` E2E Admin Operação + Contas + `409` | `M4-02`; `M4-04`..`M4-06`, `M4-10`, `M4-11`; `M4-17`..`M4-21` |

### Fase B — `M4-FE-04`: Institucional, SEO e LGPD (só depois que o Marco 3 fechar)

| Leva | Tarefas (máx. 3 paralelas · arquivos disjuntos) | Depende de |
|---|---|---|
| **B1 — Stub LGPD, institucional e aba `/conta`** | `M4-25` stub LGPD (`exportacao`/`exclusao`) · `M4-26` rodapé Server Component (0 B JS) + `/contato` + `robots.ts`/`sitemap.ts` · `M4-27` aba Privacidade/LGPD em `/conta` *(**requer OK do dono**)* | Marco 3 fechado (`M3-16`..`M3-26` integrados) + `M4-01` |
| **B2 — E2E Institucional e LGPD** | `M4-28` E2E `TC-LEG-01` · `M4-29` E2E `TC-LEG-05` + fluxo LGPD completo | `M4-26`; `M4-25`, `M4-27` |

### Fase C — `M4-FE-05`: Fechamento (CSP imposta, Lighthouse e 3 motores)

| Leva | Tarefas (máx. 3 paralelas · arquivos disjuntos) | Depende de |
|---|---|---|
| **C1 — Endurecimento CSP** | `M4-30` CSP imposta com nonce (`proxy.ts` + `next.config.ts`) + E2E de cabeçalhos/violações | Fases A e B integradas |
| **C2 — Desempenho e compatibilidade final** | `M4-31` Auditoria Lighthouse mobile (`LCP ≤ 2,5 s`, Home `≤ 185.000 B`) · `M4-32` Suíte Playwright + axe em Chromium, Firefox e WebKit | `M4-30` |

---

## 3. Micro-tarefas

### Fase A — Fundação, Stubs e `M4-FE-01` (Dashboard, Categorias, Produtos e Multipart)

1. **`M4-01` (sem loop · `gemini-4-neon-high` · `max_loc: 240`):** **Carregador `stub-m4-*` + stub admin Categorias e Painel (`D-28`)**
   - **Depende de:** — (Leva A1).
   - **Vínculos:** `M4-FE-01`, `UC-ADM-01`, `UC-ADM-11`, `RN-CAT-01`..`04`, `D-28`, `D-65`, `RF-ADM-14`, `TC-ADM-01`, `TC-ADM-13`.
   - **Objetivo:** estender o carregador automático em `stub-api.mjs` para descobrir `/^stub-m[34]-.*\.mjs$/` (ordenando `stub-m4-*` antes de `stub-m3-*` e M2) e criar `stub-m4-categorias-painel.mjs` com helpers compartilhados (`autenticarAdmin`, `erroAdmin`, `proximoUuidAdmin`, `paginarAdmin`, `registrarAuditoria`) + 5 operações: `GET/POST /admin/categorias`, `PATCH/DELETE /admin/categorias/{categoriaId}` (limite 2 níveis, unicidade case-insensitive entre irmãs `D-65`, bloqueio de exclusão com filhas ou Produtos vinculados) e `GET /admin/painel` (receita dia/mês, ticket médio `0` sem divisão por zero quando zero pedidos pagos, contagem por status, estoque mínimo, atrasados usando `pedidoAtrasado` de `stub-m3-logistica.mjs`, ocorrências abertas).
   - **Arquivos (lista fechada):** `apps/web/e2e/mocks/stub-api.mjs` (apenas carregador de módulos), `apps/web/e2e/mocks/stub-m4-categorias-painel.mjs`, `apps/web/__tests__/stub-m4-categorias-painel.test.ts`.
   - **Critério:** unitários cobrem RBAC (`401`/`403` para não admin e `TROCA_SENHA_OBRIGATORIA`), 2 níveis, irmãs duplicadas case-insensitive, bloqueio de exclusão e painel com zero e com pedidos pagos; `e2e:stub` continua subindo.

2. **`M4-02` (sem loop · `gemini-4-neon-high` · `max_loc: 240`):** **Layout `(admin)` + navegação lateral + Dashboard `/admin` (`D-28`)**
   - **Depende de:** — (Leva A1).
   - **Vínculos:** `M4-FE-01`, `UC-ADM-11`, `D-28`, `RNF-SEG-01`, `RNF-INT-01`, `RNF-INT-03`, `TC-ADM-13`.
   - **Objetivo:** criar `app/(admin)/layout.tsx` com `exigirPapel('ADMINISTRADOR')`, barra superior, `NavAdmin.tsx` (seguindo `docs/prototipos/admin.html` e o padrão de `app/(logistica)/layout.tsx`), BFF `lib/admin-painel.ts` (`obterPainelAdmin`, `no-store`, Zod de `PainelAdminSaida`) e tela `app/(admin)/admin/page.tsx` exibindo receita dia/mês, ticket médio (formatado em BRL sem divisão por zero), pedidos por status, lista de Produtos abaixo do Estoque Mínimo, pedidos atrasados e ocorrências abertas com atalhos diretos; remover o `<header>`/`<main>` duplicado de `app/(admin)/admin/notificacoes/page.tsx` para herdar o novo layout.
   - **Arquivos (lista fechada):** `apps/web/app/(admin)/layout.tsx`, `apps/web/components/admin/NavAdmin.tsx`, `apps/web/lib/admin-painel.ts`, `apps/web/app/(admin)/admin/page.tsx`, `apps/web/app/(admin)/admin/notificacoes/page.tsx`, `apps/web/__tests__/admin-painel.test.tsx`.
   - **Critério:** unitários do BFF e de componente cobrem painel com zero pedidos e com indicadores populados, links de navegação e RBAC do layout; build verde.

3. **`M4-03` (sem loop · `gemini-4-neon-high` · `max_loc: 230`):** **Schemas Zod + BFF/DAL de Catálogo Admin (Categorias e Produtos)**
   - **Depende de:** — (Leva A1).
   - **Vínculos:** `M4-FE-01`, `UC-ADM-01`, `UC-ADM-02`, `RN-CAT-01`..`09`, `D-22`, `D-31`, `D-32`, `D-65`, `RNF-SEG-20`.
   - **Objetivo:** criar `lib/schemas/admin-catalogo.ts` (módulo neutro sem `'use client'` para uso em RSC e Client: schemas Zod 4 de criar/editar Categoria, criar/editar Produto com Estoque Mínimo padrão `5`, reordenação de imagens e `arquivoImagemProdutoSchema` usando `z.file().min(1).max(5_242_880).mime(['image/jpeg', 'image/png', 'image/webp'])`) e `lib/admin-catalogo.ts` (`'server-only'`: `listarCategoriasAdmin`, `listarProdutosAdmin`, `detalharProdutoAdmin` com `no-store`, validação de UUID chamando `notFound()` e `tratarErroDeLeitura`).
   - **Arquivos (lista fechada):** `apps/web/lib/schemas/admin-catalogo.ts`, `apps/web/lib/admin-catalogo.ts`, `apps/web/__tests__/admin-catalogo-lib.test.ts`.
   - **Critério:** unitários validam todos os schemas (incluindo rejeição de SVG e arquivo > 5 MB em `z.file()`), leituras BFF e `notFound()` para UUID inválido.

4. **`M4-04` (sem loop · `gemini-4-neon-high` · `max_loc: 240`):** **Stub admin Produtos (CRUD, ativação e desativação)**
   - **Depende de:** `M4-01` (Leva A2).
   - **Vínculos:** `M4-FE-01`, `UC-ADM-02`, `RN-CAT-01`..`09`, `D-31`, `D-32`, `TC-ADM-02`, `TC-ADM-04`.
   - **Objetivo:** criar `stub-m4-produtos.mjs` reutilizando helpers de `M4-01` para 6 operações: `GET /admin/produtos` (filtros `q`, `categoriaId`, `ativo`, `abaixoEstoqueMinimo`, paginação), `POST /admin/produtos` (cria desativado com Estoque `0` e Estoque Mínimo padrão `5`), `GET/PATCH /admin/produtos/{produtoId}`, `POST .../ativacao` (exige ≥ 1 imagem e categoria ativa; `409`/`422` conforme contrato) e `POST .../desativacao` (desativação lógica preservando histórico e refletindo indisponibilidade no catálogo/carrinho/lista de desejos).
   - **Arquivos (lista fechada):** `apps/web/e2e/mocks/stub-m4-produtos.mjs`, `apps/web/__tests__/stub-m4-produtos.test.ts`.
   - **Critério:** unitários cobrem criação desativada com estoque 0, ativação bloqueada sem imagem, desativação lógica, filtros e RBAC.

5. **`M4-05` (com loop · `gemini-4-neon-high` · `max_loc: 240`):** **Stub admin Imagens multipart + Movimentações de Estoque**
   - **Depende de:** `M4-01` (Leva A2).
   - **Vínculos:** `M4-FE-01`, `M4-FE-02`, `UC-ADM-02`, `UC-ADM-03`, `RN-CAT-05`, `RN-CAT-06`, `RN-EST-01`..`06`, `RN-NOT-03`, `RNF-SEG-20`, `TC-ADM-03`, `TC-ADM-05`.
   - **Objetivo:** criar `stub-m4-imagens-estoque.mjs` para 5 operações: `POST /admin/produtos/{produtoId}/imagens` (parse multipart validando *magic bytes* JPEG/PNG/WebP, recusa SVG `400`, > 5 MB `413`, limite 8 imagens, retorna UUID `.webp`), `PATCH /admin/produtos/{produtoId}/imagens` (reordenar), `DELETE /admin/produtos/{produtoId}/imagens/{imagemId}` (bloqueia remoção da última imagem de Produto ativo), `GET /admin/produtos/{produtoId}/movimentacoes-estoque` (ledger paginado imutável) e `POST .../movimentacoes-estoque` (entrada/ajuste com motivo obrigatório, bloqueia saldo `< 0` e dispara notificação única via `registrarNotificacao` ao cruzar `estoque <= estoqueMinimo` `RN-EST-06`).
   - **Arquivos (lista fechada):** `apps/web/e2e/mocks/stub-m4-imagens-estoque.mjs`, `apps/web/__tests__/stub-m4-imagens-estoque.test.ts`.
   - **Critério:** unitários cobrem magic bytes, SVG `400`, > 5 MB `413`, teto 8, última imagem de produto ativo, estoque negativo bloqueado e disparo único da notificação de estoque mínimo.

6. **`M4-06` (sem loop · `gemini-4-hydrogen-high` · `max_loc: 240`):** **Tela `/admin/categorias` (CRUD 2 níveis e bloqueio de exclusão)**
   - **Depende de:** `M4-02`, `M4-03` (Leva A2).
   - **Vínculos:** `M4-FE-01`, `UC-ADM-01`, `RN-CAT-01`..`04`, `D-65`, `RNF-INT-01`.
   - **Objetivo:** criar `app/(admin)/admin/categorias/page.tsx`, `actions.ts` (`criarCategoriaAdmin`, `atualizarCategoriaAdmin`, `excluirCategoriaAdmin` via `executarAcaoComSessao`, revalidando `updateTag('categorias')` e `revalidatePath('/admin/categorias')`) e `components/admin/GestorCategorias.tsx` exibindo hierarquia de até 2 níveis (impedindo criar 3º nível), formulário de criação/edição/ordem e tratamento explícito de erro ao tentar excluir categoria com filhas ou Produtos vinculados.
   - **Arquivos (lista fechada):** `apps/web/app/(admin)/admin/categorias/page.tsx`, `apps/web/app/(admin)/admin/categorias/actions.ts`, `apps/web/components/admin/GestorCategorias.tsx`, `apps/web/__tests__/admin-categorias.test.tsx`.
   - **Critério:** unitários das actions e testes de componente (2 níveis, duplicata entre irmãs, bloqueio de exclusão, revalidação de `categorias`).

7. **`M4-07` (sem loop · `gemini-4-hydrogen-high` · `max_loc: 240`):** **Telas `/admin/produtos` e `/admin/produtos/novo` + `FormProduto`**
   - **Depende de:** `M4-02`, `M4-03` (Leva A3).
   - **Vínculos:** `M4-FE-01`, `UC-ADM-02`, `RN-CAT-01`..`09`, `D-31`, `D-32`, `RNF-INT-01`.
   - **Objetivo:** criar `components/admin/FormProduto.tsx` (reutilizado em `/novo` e `/[id]`, RHF + Zod 4 com preço em centavos, peso em gramas, garantia contratual, especificações técnicas chave/valor, estoque mínimo padrão `5`), `app/(admin)/admin/produtos/page.tsx` (filtros na URL, paginação explícita, atalhos para editar/estoque/promoções e ações rápidas ativar/desativar), `app/(admin)/admin/produtos/actions.ts` (`criarProdutoAdmin`, `alternarStatusProdutoAdmin` — `redirect()` para `/admin/produtos/${id}` sempre **fora** do callback de `executarAcaoComSessao`) e `app/(admin)/admin/produtos/novo/page.tsx`.
   - **Arquivos (lista fechada):** `apps/web/components/admin/FormProduto.tsx`, `apps/web/app/(admin)/admin/produtos/page.tsx`, `apps/web/app/(admin)/admin/produtos/actions.ts`, `apps/web/app/(admin)/admin/produtos/novo/page.tsx`, `apps/web/__tests__/admin-produtos-lista.test.tsx`.
   - **Critério:** unitários das actions (criação redirecionando fora do callback, erro de ativação sem imagem) e componente de listagem/formulário.

8. **`M4-08` (com loop · `gemini-4-neon-high` · `max_loc: 240`):** **Route Handler multipart `/api/admin/produtos/[id]/imagens` + `GaleriaImagensAdmin`**
   - **Depende de:** `M4-03` (Leva A3).
   - **Vínculos:** `M4-FE-01`, `UC-ADM-02`, `RN-CAT-05`, `RN-CAT-06`, `D-22`, `RNF-SEG-12`, `RNF-SEG-20`, `RNF-DES-07`, `TC-ADM-03`.
   - **Objetivo:** criar `app/api/admin/produtos/[id]/imagens/route.ts` seguindo `docs/frontend.md` §7.3: (1) validação manual estrita de `Origin` (ou `Referer` fallback) contra `env.APP_BASE_URL` retornando `403 ACESSO_NEGADO` antes de ler corpo (`RNF-SEG-12`); (2) validação de sessão + papel `ADMINISTRADOR` (`401`/`403`) e UUID do `id`; (3) validação de arquivo com `arquivoImagemProdutoSchema` (`z.file()` ≤ 5 MB, JPEG/PNG/WebP); (4) encaminhamento streaming `multipart/form-data` para `POST ${API_BASE_URL}/v1/admin/produtos/${id}/imagens` com `Authorization` e `X-Correlation-Id`; (5) em `201`, `revalidateTag('catalogo', 'max')` e `revalidatePath('/admin/produtos/' + id)`. Criar `components/admin/GaleriaImagensAdmin.tsx` (upload client-side validado com `z.file()`, reordenação e remoção com aviso da proteção da última imagem, `router.refresh()`).
   - **Arquivos (lista fechada):** `apps/web/app/api/admin/produtos/[id]/imagens/route.ts`, `apps/web/components/admin/GaleriaImagensAdmin.tsx`, `apps/web/__tests__/admin-upload-imagens.test.ts`.
   - **Critério:** unitários cobrem `Origin` ausente/divergente (`403`), papel não admin (`403`), arquivo SVG/`> 5 MB` rejeitado antes do upstream, encaminhamento `201` + revalidação e componente de galeria.

9. **`M4-10` (sem loop · `gemini-4-neon-high` · `max_loc: 230`):** **Tela `/admin/produtos/[id]` (edição, ativação/desativação e galeria)**
   - **Depende de:** `M4-07`, `M4-08` (Leva A4).
   - **Vínculos:** `M4-FE-01`, `UC-ADM-02`, `RN-CAT-05`..`09`, `D-22`, `D-31`, `D-32`.
   - **Objetivo:** criar `app/(admin)/admin/produtos/[id]/page.tsx` (**sem `loading.tsx`** pois usa `notFound()`) integrando `FormProduto` em modo edição, `GaleriaImagensAdmin` (upload + reordenação + remoção), botão ativar/desativar (exibindo motivo se sem imagem) e links para `/admin/produtos/[id]/estoque` e `/admin/produtos/[id]/promocoes`; criar `app/(admin)/admin/produtos/[id]/actions.ts` (`atualizarProdutoAdmin`, `reordenarImagensProdutoAdmin`, `removerImagemProdutoAdmin`, `updateTag('catalogo')` e `updateTag('produto:' + slug)`).
   - **Arquivos (lista fechada):** `apps/web/app/(admin)/admin/produtos/[id]/page.tsx`, `apps/web/app/(admin)/admin/produtos/[id]/actions.ts`, `apps/web/__tests__/admin-produto-detalhe.test.tsx`.
   - **Critério:** unitários das actions (edição, reordenação, remoção bloqueada na última imagem de ativo, revalidação) e renderização do detalhe.

### Fase A — `M4-FE-02` (Estoque, Promoções, Cupons e Frete/Limites)

10. **`M4-09` (sem loop · `gemini-4-neon-high` · `max_loc: 230`):** **Stub admin Promoções + Configurações da loja**
    - **Depende de:** `M4-01` (Leva A3).
    - **Vínculos:** `M4-FE-02`, `UC-ADM-04`, `UC-ADM-06`, `RN-PRC-01`..`05`, `RN-PED-03`, `RN-PED-04`, `D-10`, `D-11`, `TC-ADM-06`, `TC-ADM-08`.
    - **Objetivo:** criar `stub-m4-promocoes-config.mjs` para 6 operações: `GET/POST /admin/produtos/{produtoId}/promocoes` (preço promocional `<` normal, bloqueio de vigência sobreposta `409`), `POST /admin/promocoes/{promocaoId}/encerramento` (encerra vigente), `DELETE /admin/promocoes/{promocaoId}` (exclui apenas futura), `GET/PUT /admin/configuracoes` (validação positiva dos limites configuráveis da loja `D-10`/`D-11`).
    - **Arquivos (lista fechada):** `apps/web/e2e/mocks/stub-m4-promocoes-config.mjs`, `apps/web/__tests__/stub-m4-promocoes-config.test.ts`.
    - **Critério:** unitários cobrem preço inválido, sobreposição `409`, encerramento vigente, recusa ao excluir vigente/passada e limites negativos rejeitados.

11. **`M4-11` (sem loop · `gemini-4-hydrogen-high` · `max_loc: 240`):** **Tela `/admin/produtos/[id]/estoque` (ledger + movimentação)**
    - **Depende de:** `M4-02`, `M4-03` (Leva A4).
    - **Vínculos:** `M4-FE-02`, `UC-ADM-03`, `RN-EST-01`..`06`, `RNF-INT-01`.
    - **Objetivo:** criar `lib/admin-estoque.ts` (`listarMovimentacoesEstoqueAdmin`, schemas Zod), `app/(admin)/admin/produtos/[id]/estoque/page.tsx` (**sem `loading.tsx`** por usar `notFound()`), `actions.ts` (`registrarMovimentacaoEstoqueAdmin`, `updateTag('catalogo')`) e `components/admin/FormMovimentacaoEstoque.tsx` (entrada/ajuste com motivo obrigatório, saldo atual e alerta visual/textual quando em Estoque Mínimo, tabela imutável paginada).
    - **Arquivos (lista fechada):** `apps/web/lib/admin-estoque.ts`, `apps/web/app/(admin)/admin/produtos/[id]/estoque/page.tsx`, `apps/web/app/(admin)/admin/produtos/[id]/estoque/actions.ts`, `apps/web/components/admin/FormMovimentacaoEstoque.tsx`, `apps/web/__tests__/admin-estoque.test.tsx`.
    - **Critério:** unitários cobrem validação de motivo obrigatório, erro de estoque negativo e paginação do ledger.

12. **`M4-12` (sem loop · `gemini-4-neon-high` · `max_loc: 230`):** **Stub admin Cupons (CRUD, trava pós-uso e histórico de usos)**
    - **Depende de:** `M4-01` (Leva A4).
    - **Vínculos:** `M4-FE-02`, `UC-ADM-05`, `RN-PRC-06`..`15`, `D-26`, `TC-ADM-07`.
    - **Objetivo:** criar `stub-m4-cupons.mjs` para 5 operações: `GET/POST /admin/cupons` (unicidade de código case-insensitive), `GET/PATCH /admin/cupons/{cupomId}` (trava `RN-PRC-15`: após 1º uso impede alterar tipo/valor devolvendo erro do contrato; permite desativar/ajustar validade/limites permitidos) e `GET /admin/cupons/{cupomId}/usos` (paginado, exibindo devoluções em cancelamento `RN-PRC-14`).
    - **Arquivos (lista fechada):** `apps/web/e2e/mocks/stub-m4-cupons.mjs`, `apps/web/__tests__/stub-m4-cupons.test.ts`.
    - **Critério:** unitários cobrem unicidade case-insensitive, trava pós-uso `RN-PRC-15`, desativação, histórico de usos/devoluções e RBAC.

13. **`M4-13` (sem loop · `gemini-4-hydrogen-high` · `max_loc: 240`):** **Tela `/admin/produtos/[id]/promocoes`**
    - **Depende de:** `M4-02`, `M4-03` (Leva A5).
    - **Vínculos:** `M4-FE-02`, `UC-ADM-04`, `RN-PRC-01`..`05`, `RNF-INT-01`.
    - **Objetivo:** criar `lib/admin-promocoes.ts`, `app/(admin)/admin/produtos/[id]/promocoes/page.tsx` (**sem `loading.tsx`** por usar `notFound()`), `actions.ts` (`criarPromocaoAdmin`, `encerrarPromocaoAdmin`, `excluirPromocaoFuturaAdmin`, `updateTag('catalogo')`) e `components/admin/GestorPromocoes.tsx` (criação validando preço < normal, badge de status vigente/futura/encerrada, encerrar vigente, excluir futura, exibição clara de conflito de vigência `409`).
    - **Arquivos (lista fechada):** `apps/web/lib/admin-promocoes.ts`, `apps/web/app/(admin)/admin/produtos/[id]/promocoes/page.tsx`, `apps/web/app/(admin)/admin/produtos/[id]/promocoes/actions.ts`, `apps/web/components/admin/GestorPromocoes.tsx`, `apps/web/__tests__/admin-promocoes.test.tsx`.
    - **Critério:** unitários das actions e testes de componente (ações permitidas por estado da promoção e erro de sobreposição).

14. **`M4-14` (sem loop · `gemini-4-hydrogen-high` · `max_loc: 240`):** **Telas `/admin/cupons` e `/admin/cupons/[id]`**
    - **Depende de:** `M4-02` (Leva A5).
    - **Vínculos:** `M4-FE-02`, `UC-ADM-05`, `RN-PRC-06`..`15`, `D-26`, `RNF-INT-01`.
    - **Objetivo:** criar `lib/admin-cupons.ts`, `app/(admin)/admin/cupons/page.tsx`, `app/(admin)/admin/cupons/[id]/page.tsx` (**sem `loading.tsx`**), `app/(admin)/admin/cupons/actions.ts` (`criarCupomAdmin`, `atualizarCupomAdmin`) e `components/admin/FormCupom.tsx` (criação e edição respeitando trava pós-uso `RN-PRC-15` com campos de tipo/valor somente leitura e justificativa textual quando `totalUsos > 0`, mais tabela paginada de histórico de usos/devoluções no detalhe).
    - **Arquivos (lista fechada):** `apps/web/lib/admin-cupons.ts`, `apps/web/app/(admin)/admin/cupons/page.tsx`, `apps/web/app/(admin)/admin/cupons/[id]/page.tsx`, `apps/web/app/(admin)/admin/cupons/actions.ts`, `apps/web/components/admin/FormCupom.tsx`, `apps/web/__tests__/admin-cupons.test.tsx`.
    - **Critério:** unitários das actions e componente cobrindo cupom novo, cupom já usado (`RN-PRC-15` travado) e tabela de usos.

15. **`M4-15` (sem loop · `gemini-4-neon-high` · `max_loc: 230`):** **Stub admin Regiões de Frete + Moderação de Avaliações**
    - **Depende de:** `M4-01` (Leva A5).
    - **Vínculos:** `M4-FE-02`, `M4-FE-03`, `UC-ADM-06`, `UC-ADM-10`, `RN-FRT-01`..`07`, `RN-AVA-04`, `RN-AVA-05`, `D-06`, `TC-ADM-08`, `TC-AVA-03`.
    - **Objetivo:** criar `stub-m4-frete-avaliacoes.mjs` para 5 operações: `GET /admin/frete/regioes`, `PUT /admin/frete/regioes/{digitoCep}` (valida continuidade das faixas de peso de `0 g` até faixa aberta sem buraco nem sobreposição `RN-FRT-07`, atualiza `estado.regioesFrete`), `GET /admin/avaliacoes` (filtros/paginação), `POST /admin/avaliacoes/{avaliacaoId}/ocultacao` (motivo obrigatório, recalcula `notaMedia`/`totalAvaliacoes` do produto) e `POST /admin/avaliacoes/{avaliacaoId}/exibicao` (reexibe e recalcula média).
    - **Arquivos (lista fechada):** `apps/web/e2e/mocks/stub-m4-frete-avaliacoes.mjs`, `apps/web/__tests__/stub-m4-frete-avaliacoes.test.ts`.
    - **Critério:** unitários cobrem buraco/sobreposição de peso (`400`), atualização de região, ocultar sem motivo (`400`), recálculo da média pública e RBAC.

16. **`M4-16` (sem loop · `gemini-4-neon-high` · `max_loc: 240`):** **Tela `/admin/frete` (10 Regiões de Frete + Parâmetros/Limites)**
    - **Depende de:** `M4-02` (Leva A6).
    - **Vínculos:** `M4-FE-02`, `UC-ADM-06`, `RN-FRT-01`..`07`, `RN-PED-03`, `RN-PED-04`, `D-06`, `D-10`, `D-11`.
    - **Objetivo:** criar `lib/admin-frete.ts`, `app/(admin)/admin/frete/page.tsx`, `actions.ts` (`atualizarRegiaoFreteAdmin`, `atualizarConfiguracoesAdmin`) e `components/admin/EditorFreteLimites.tsx` permitindo editar cada uma das 10 Regiões de Frete (dígito CEP `0`..`9`, prazo base, frete grátis e faixas de peso validadas com continuidade `0 g` → aberto `RN-FRT-07`) e os parâmetros globais da loja (`D-10`/`D-11`).
    - **Arquivos (lista fechada):** `apps/web/lib/admin-frete.ts`, `apps/web/app/(admin)/admin/frete/page.tsx`, `apps/web/app/(admin)/admin/frete/actions.ts`, `apps/web/components/admin/EditorFreteLimites.tsx`, `apps/web/__tests__/admin-frete.test.tsx`.
    - **Critério:** unitários de validação contínua de faixas de peso, actions e renderização das 10 regiões + limites.

### Fase A — `M4-FE-03` (Contas Internas, Pedidos Admin, Ocorrências e Moderação de Avaliações)

17. **`M4-17` (com loop · `gemini-4-neon-high` · `max_loc: 240`):** **Stub admin Contas Internas (`RN-CON-05`..`07`)**
    - **Depende de:** `M4-01` (Leva A6).
    - **Vínculos:** `M4-FE-03`, `UC-ADM-07`, `RN-CON-05`..`09`, `D-50`, `TC-ADM-09`, `TC-ADM-10`.
    - **Objetivo:** criar `stub-m4-contas-internas.mjs` para 4 operações: `GET /admin/contas-internas`, `POST /admin/contas-internas` (unicidade de e-mail, gera `senhaTemporaria` retornada uma única vez e `trocaSenhaObrigatoria: true`), `PATCH /admin/contas-internas/{usuarioId}` (bloqueia auto-desativação, auto-rebaixamento e desativação/rebaixamento do último Administrador ativo `RN-CON-07`; revoga todas as sessões ao mudar papel ou desativar; ao reativar gera nova `senhaTemporaria` com troca obrigatória) e `POST /admin/contas-internas/{usuarioId}/redefinicao-senha` (gera nova `senhaTemporaria` e revoga sessões).
    - **Arquivos (lista fechada):** `apps/web/e2e/mocks/stub-m4-contas-internas.mjs`, `apps/web/__tests__/stub-m4-contas-internas.test.ts`.
    - **Critério:** unitários cobrem e-mail duplicado, `senhaTemporaria` única, revogação de sessões em todas as mudanças sensíveis, auto-desativação e último administrador (`409`/`422`).

18. **`M4-18` (com loop · `gemini-4-neon-high` · `max_loc: 250`):** **Stub admin Pedidos, Cancelamento com motivo e Ocorrências (`P-43`)**
    - **Depende de:** `M4-01` (Leva A6).
    - **Vínculos:** `M4-FE-03`, `UC-ADM-08`, `UC-ADM-09`, `RN-LOG-02`..`04`, `RN-LOG-06`, `RN-CAN-02`, `RN-CAN-03`, `RN-CAN-05`, `D-17`, `D-19`, `D-57`, `P-43`, `TC-ADM-11`, `TC-ADM-12`.
    - **Objetivo:** criar `stub-m4-pedidos-ocorrencias.mjs` para 6 operações: `GET /admin/pedidos` (filtros status, `atrasado`, `ocorrenciaAberta`, `estornoComFalha` `D-57`, busca e paginação), `GET /admin/pedidos/{pedidoId}`, `POST /admin/pedidos/{pedidoId}/cancelamento` (motivo obrigatório `RN-CAN-02`, antes de `ENVIADO`, devolve estoque/cupom, solicita estorno se pago, notifica cliente via `registrarNotificacao`, `409` se `ENVIADO`/`ENTREGUE`), `GET /admin/ocorrencias`, `GET /admin/ocorrencias/{ocorrenciaId}` e `POST /admin/ocorrencias/{ocorrenciaId}/resolucao` (`SEPARACAO_LIBERADA` com observação ou `PEDIDO_CANCELADO` com motivo; `409 OCORRENCIA_JA_RESOLVIDA` em resolução concorrente) + cenário `ESTORNO_FALHA` para E2E `D-57`. Estender o contorno `TODO(P-43)` do proxy frontal em `stub-api.mjs` para `POST /v1/admin/ocorrencias/{ocorrenciaId}/resolucao` (contornando o `oneOf` da linha 3906 do `openapi.yaml`).
    - **Arquivos (lista fechada):** `apps/web/e2e/mocks/stub-m4-pedidos-ocorrencias.mjs`, `apps/web/e2e/mocks/stub-api.mjs` (apenas extensão do bloco `TODO(P-43)`), `apps/web/__tests__/stub-m4-pedidos-ocorrencias.test.ts`.
    - **Critério:** unitários cobrem todos os filtros de pedidos, estorno com falha, cancelamento sem motivo (`400`) e pós-envio (`409`), resolução liberar/cancelar e `409 OCORRENCIA_JA_RESOLVIDA`.

19. **`M4-19` (com loop · `gemini-4-neon-high` · `max_loc: 250`):** **Tela `/admin/contas-internas` (`senhaTemporaria` única e proteção do último admin)**
    - **Depende de:** `M4-02` (Leva A7).
    - **Vínculos:** `M4-FE-03`, `UC-ADM-07`, `RN-CON-05`..`07`, `D-50`, `RNF-SEG-01`, `RNF-INT-01`.
    - **Objetivo:** criar `lib/admin-contas.ts`, `app/(admin)/admin/contas-internas/page.tsx`, `actions.ts` (`criarContaInternaAdmin`, `atualizarContaInternaAdmin`, `redefinirSenhaContaInternaAdmin`) e `components/admin/GestorContasInternas.tsx` com criação de conta, edição de papel/status, redefinição de senha e painel/modal acessível que exibe `senhaTemporaria` **uma única vez** com botão de cópia (`aria-live="polite"`, sem salvar em `localStorage`/URL); tratar mensagens de bloqueio de auto-desativação e último Administrador ativo.
    - **Arquivos (lista fechada):** `apps/web/lib/admin-contas.ts`, `apps/web/app/(admin)/admin/contas-internas/page.tsx`, `apps/web/app/(admin)/admin/contas-internas/actions.ts`, `apps/web/components/admin/GestorContasInternas.tsx`, `apps/web/__tests__/admin-contas-internas.test.tsx`.
    - **Critério:** unitários das actions e testes de componente cobrindo exibição única da senha temporária (desaparece ao fechar), cópia acessível e erros de auto-desativação/último admin.

20. **`M4-20` (com loop · `gemini-4-neon-high` · `max_loc: 250`):** **Telas `/admin/pedidos` e `/admin/pedidos/[id]` (Estornos com falha + cancelamento com motivo)**
    - **Depende de:** `M4-02` (Leva A7).
    - **Vínculos:** `M4-FE-03`, `UC-ADM-08`, `RN-LOG-06`, `RN-CAN-02`, `RN-CAN-05`, `D-19`, `D-57`, `RNF-INT-01`.
    - **Objetivo:** criar `lib/admin-pedidos.ts`, `app/(admin)/admin/pedidos/page.tsx` (filtros na URL por status, atrasados `> 2 dias úteis`, ocorrência aberta e destaque visual + textual de **Estornos com falha** `D-57`), `app/(admin)/admin/pedidos/[id]/page.tsx` (**sem `loading.tsx`** por usar `notFound()`, reaproveitando `LinhaDoTempo` e `BadgeStatusPedido`, exibindo detalhes do estorno/falha e ocorrências), `actions.ts` (`cancelarPedidoAdmin`) e `components/admin/FormCancelarPedidoAdmin.tsx` (formulário/modal de cancelamento exigindo motivo obrigatório `RN-CAN-02`, bloqueado em `ENVIADO`/`ENTREGUE`/`CANCELADO`, tratando `409`).
    - **Arquivos (lista fechada):** `apps/web/lib/admin-pedidos.ts`, `apps/web/app/(admin)/admin/pedidos/page.tsx`, `apps/web/app/(admin)/admin/pedidos/[id]/page.tsx`, `apps/web/app/(admin)/admin/pedidos/[id]/actions.ts`, `apps/web/components/admin/FormCancelarPedidoAdmin.tsx`, `apps/web/__tests__/admin-pedidos.test.tsx`.
    - **Critério:** unitários da action (motivo vazio, sucesso, `409`) e testes de componente (filtro estorno com falha, destaque textual+visual, cancelamento com motivo).

21. **`M4-21` (com loop · `gemini-4-neon-high` · `max_loc: 250`):** **Telas `/admin/ocorrencias` e `/admin/ocorrencias/[id]` (resolução + `409` concorrente)**
    - **Depende de:** `M4-02` (Leva A7).
    - **Vínculos:** `M4-FE-03`, `UC-ADM-09`, `RN-LOG-02`..`04`, `RN-CAN-02`, `D-17`, `P-43`, `RNF-INT-01`.
    - **Objetivo:** criar `lib/admin-ocorrencias.ts`, `app/(admin)/admin/ocorrencias/page.tsx` (filtro aberta/resolvida, paginação), `app/(admin)/admin/ocorrencias/[id]/page.tsx` (**sem `loading.tsx`** por usar `notFound()`), `actions.ts` (`resolverOcorrenciaAdmin`) e `components/admin/FormResolverOcorrencia.tsx` com escolha explícita entre **Liberar separação** (`SEPARACAO_LIBERADA` + observação obrigatória) e **Cancelar pedido** (`PEDIDO_CANCELADO` + motivo obrigatório); em `409 OCORRENCIA_JA_RESOLVIDA`, exibir aviso acessível (`role="alert"`) indicando resolução concorrente (com dados do detalhe quando presentes) e revalidar/recarregar a página.
    - **Arquivos (lista fechada):** `apps/web/lib/admin-ocorrencias.ts`, `apps/web/app/(admin)/admin/ocorrencias/page.tsx`, `apps/web/app/(admin)/admin/ocorrencias/[id]/page.tsx`, `apps/web/app/(admin)/admin/ocorrencias/[id]/actions.ts`, `apps/web/components/admin/FormResolverOcorrencia.tsx`, `apps/web/__tests__/admin-ocorrencias.test.tsx`.
    - **Critério:** unitários da action (liberar, cancelar, `409` concorrente) e testes de componente (campos obrigatórios e alerta de `409`).

22. **`M4-22` (sem loop · `gemini-4-hydrogen-high` · `max_loc: 230`):** **Tela `/admin/avaliacoes` (moderação: ocultar com motivo e reexibir)**
    - **Depende de:** `M4-02` (Leva A8).
    - **Vínculos:** `M4-FE-03`, `UC-ADM-10`, `RN-AVA-04`, `RN-AVA-05`, `RNF-INT-01`.
    - **Objetivo:** criar `lib/admin-avaliacoes.ts`, `app/(admin)/admin/avaliacoes/page.tsx`, `actions.ts` (`ocultarAvaliacaoAdmin`, `exibirAvaliacaoAdmin`, revalidando `updateTag('avaliacoes:' + produtoId)` e `revalidatePath('/admin/avaliacoes')`) e `components/admin/ListaModeracaoAvaliacoes.tsx` (filtros por visibilidade/nota, ocultar exigindo motivo obrigatório, reexibir avaliação oculta).
    - **Arquivos (lista fechada):** `apps/web/lib/admin-avaliacoes.ts`, `apps/web/app/(admin)/admin/avaliacoes/page.tsx`, `apps/web/app/(admin)/admin/avaliacoes/actions.ts`, `apps/web/components/admin/ListaModeracaoAvaliacoes.tsx`, `apps/web/__tests__/admin-avaliacoes.test.tsx`.
    - **Critério:** unitários das actions (motivo obrigatório, revalidação de `avaliacoes:<produtoId>`) e componente (visível × oculta com motivo).

### Fase A — E2E Playwright críticos do Painel do Administrador

23. **`M4-23` (com loop · `gemini-4-neon-high` · `max_loc: 240`):** **E2E Admin Catálogo, Upload Multipart e RBAC**
    - **Depende de:** `M4-04`, `M4-05`, `M4-06`, `M4-10`, `M4-11` (Leva A8).
    - **Vínculos:** `M4-FE-01`, `M4-FE-02`, `UC-ADM-01`..`03`, `UC-ADM-11`, `RNF-SEG-12`, `RNF-SEG-20`, `D-35`, `D-38`, `TC-ADM-01`..`05`.
    - **Objetivo:** criar `apps/web/e2e/admin-catalogo.spec.ts` (modo serial + trava de stub + `/__reset`): RBAC barrando Cliente e Operador em `/admin`; Dashboard `/admin` renderizando indicadores `D-28`; criação de Categoria e Produto desativado; tentativa de ativar sem imagem bloqueada; upload multipart WebP válido em `/api/admin/produtos/[id]/imagens` e recusa de SVG e de `Origin` inválido (`403`); ativação bem-sucedida; movimentação de estoque e zero violações `@axe-core/playwright`.
    - **Arquivos (lista fechada):** `apps/web/e2e/admin-catalogo.spec.ts`.
    - **Critério:** spec verde em portas próprias sorteadas com zero violações axe.

24. **`M4-24` (com loop · `gemini-4-neon-high` · `max_loc: 240`):** **E2E Admin Operação: Contas Internas, Cancelamento com Motivo e Ocorrência `409`**
    - **Depende de:** `M4-17`, `M4-18`, `M4-19`, `M4-20`, `M4-21` (Leva A8).
    - **Vínculos:** `M4-FE-03`, `UC-ADM-07`..`09`, `RN-CON-07`, `RN-CAN-02`, `RN-LOG-04`, `D-17`, `D-57`, `P-43`, `D-35`, `D-38`, `TC-ADM-09`..`12`.
    - **Objetivo:** criar `apps/web/e2e/admin-operacao.spec.ts` (modo serial + trava de stub + `/__reset`): criação de conta interna com `senhaTemporaria` exibida uma única vez e bloqueio de auto-desativação; listagem `/admin/pedidos` filtrando **Estornos com falha** (`D-57`) e cancelamento admin exigindo motivo obrigatório; resolução de ocorrência em `/admin/ocorrencias/[id]` e simulação de `409 OCORRENCIA_JA_RESOLVIDA` concorrente (validando o contorno `P-43` através do Prism) exibindo alerta claro e recarregando; zero violações `@axe-core/playwright`.
    - **Arquivos (lista fechada):** `apps/web/e2e/admin-operacao.spec.ts`.
    - **Critério:** spec verde em portas próprias sorteadas com zero violações axe.

---

### Fase B — `M4-FE-04`: Institucional, SEO e Privacidade/LGPD *(iniciar somente após fechamento do Marco 3)*

25. **`M4-25` (com loop · `gemini-4-neon-high` · `max_loc: 230`):** **Stub LGPD (`POST /v1/conta/exportacao` e `POST /v1/conta/exclusao`)**
    - **Depende de:** `M4-01` + fechamento do Marco 3 (Leva B1).
    - **Vínculos:** `M4-FE-04`, `UC-CON-08`, `UC-CON-09`, `RN-LEG-04`..`08`, `D-14`, `D-66`, `RNF-SEG-18`, `TC-LEG-03`, `TC-LEG-04`.
    - **Objetivo:** criar `stub-m4-lgpd.mjs` para as 2 operações LGPD (`PATCH /conta` já trata `consentimentoMarketing` em `stub-api.mjs`): `POST /conta/exportacao` (reconfirma senha `401` se inválida, devolve JSON completo do Cliente sem senha/tokens, trava de 24 h devolvendo a exportação mais recente `D-66`) e `POST /conta/exclusao` (reconfirma senha + aceite, retorna `409 PEDIDOS_NAO_FINALIZADOS` se houver pedido fora de `ENTREGUE`/`CANCELADO`, ou anonimiza dados pessoais liberando e-mail/CPF, remove carrinho/lista de desejos/endereços/notificações/exportações, preserva pedidos e revoga sessões retornando `204`).
    - **Arquivos (lista fechada):** `apps/web/e2e/mocks/stub-m4-lgpd.mjs`, `apps/web/__tests__/stub-m4-lgpd.test.ts`.
    - **Critério:** unitários cobrem senha incorreta (`401`), janela de 24 h mantendo apenas a mais recente, bloqueio com pedido ativo (`409`), anonimização + revogação de sessão (`204`) e RBAC (`403` para não cliente).

26. **`M4-26` (sem loop · `gemini-4-hydrogen-high` · `max_loc: 230`):** **Rodapé institucional Server Component (0 B JS) + `/contato` + `robots.ts` e `sitemap.ts`**
    - **Depende de:** fechamento do Marco 3, incluindo `M3-16` (Leva B1).
    - **Vínculos:** `M4-FE-04`, `RN-LEG-01`, `D-13`, `D-40`, `D-63`, `PROD-04`, `RNF-DES-01`, `RNF-INT-15`, `TC-LEG-01`.
    - **Objetivo:** criar `components/RodapeInstitucional.tsx` como **Server Component puro com 0 B de JS extra** (identificação da loja, CNPJ fictício, endereço/horário de atendimento, e-mail de contato, textos legais CDC/LGPD e link para `/contato`, seguindo `docs/prototipos/home.html` e `DESIGN.md`); integrar em `app/(loja)/layout.tsx` (substituindo o `<footer>` inline) e garantir presença nas rotas de cliente/auth sem adicionar nenhum JS de cliente na Home (conferir tamanho do JS da Home `≤ 185.000 B` gzip no build); criar página estática `app/(loja)/contato/page.tsx` sem formulário (`D-40`, `D-63`); criar `app/robots.ts` e `app/sitemap.ts` (`PROD-04`).
    - **Arquivos (lista fechada):** `apps/web/components/RodapeInstitucional.tsx`, `apps/web/app/(loja)/layout.tsx`, `apps/web/app/(loja)/contato/page.tsx`, `apps/web/app/robots.ts`, `apps/web/app/sitemap.ts`, `apps/web/__tests__/institucional-seo.test.tsx`.
    - **Critério:** unitários de `RodapeInstitucional`, `/contato` (sem `<form>`), `robots()` e `sitemap()`; build verde comprovando 0 B de JS extra na Home.

27. **`M4-27` (com loop · `gemini-4-neon-high` · `max_loc: 240`):** **Aba Privacidade/LGPD em `/conta`** *(**BLOQUEADO ATÉ OK EXPLÍCITO DO DONO** — edita `apps/web/app/(cliente)/conta/**`)*
    - **Depende de:** fechamento do Marco 3 + **OK explícito do dono** (Leva B1).
    - **Vínculos:** `M4-FE-04`, `UC-CON-08`, `UC-CON-09`, `RN-LEG-04`..`08`, `D-14`, `D-66`, `RNF-SEG-17`, `RNF-SEG-18`, `RNF-INT-15`, `TC-LEG-05`.
    - **Objetivo:** criar `lib/schemas/lgpd.ts` (validação de senha e confirmação de exclusão), adicionar em `app/(cliente)/conta/actions.ts` as actions `atualizarConsentimentoMarketing`, `exportarMeusDados` e `excluirMinhaConta` (via `executarAcaoComSessao`, sem `redirect()` no callback; em `204` de exclusão apagar cookies de sessão e redirecionar fora do callback), criar `app/(cliente)/conta/privacidade-lgpd.tsx` (gestão/retirada de consentimento de marketing sem desativar conta `RN-LEG-06`, exportação JSON imediata com senha + aviso de limite 24 h `D-66` + download do arquivo JSON, exclusão com senha + aceite explícito exibindo lista de Pedidos bloqueantes quando `409`) e integrar a aba/seção Privacidade e LGPD em `app/(cliente)/conta/page.tsx` (apenas para `CLIENTE`).
    - **Arquivos (lista fechada):** `apps/web/lib/schemas/lgpd.ts`, `apps/web/app/(cliente)/conta/actions.ts`, `apps/web/app/(cliente)/conta/privacidade-lgpd.tsx`, `apps/web/app/(cliente)/conta/page.tsx`, `apps/web/__tests__/conta-privacidade-lgpd.test.tsx`.
    - **Critério:** unitários das actions (senha incorreta `401`, exportação `200`, bloqueio `409`, exclusão `204` encerrando sessão fora do callback) e componente (consentimento, aviso 24 h, lista de bloqueantes).

28. **`M4-28` (sem loop · `gemini-4-hydrogen-high` · `max_loc: 200`):** **E2E `TC-LEG-01` — Rodapé institucional em todas as telas e `/contato` estática**
    - **Depende de:** `M4-26` (Leva B2).
    - **Vínculos:** `M4-FE-04`, `D-40`, `D-63`, `PROD-04`, `D-35`, `TC-LEG-01`.
    - **Objetivo:** criar `apps/web/e2e/institucional-contato.spec.ts` verificando presença do rodapé institucional (identificação da loja, CNPJ, contato e textos legais) em Home, listagem, PDP e `/contato`, conferindo que `/contato` é estática sem formulário, que `/robots.txt` e `/sitemap.xml` respondem `200` com conteúdo válido e zero violações `@axe-core/playwright`.
    - **Arquivos (lista fechada):** `apps/web/e2e/institucional-contato.spec.ts`.
    - **Critério:** spec verde em portas próprias sorteadas com zero violações axe.

29. **`M4-29` (com loop · `gemini-4-neon-high` · `max_loc: 240`):** **E2E `TC-LEG-05` + Fluxo LGPD (exportação e exclusão)**
    - **Depende de:** `M4-25`, `M4-27` (Leva B2).
    - **Vínculos:** `M4-FE-04`, `UC-CON-08`, `UC-CON-09`, `RN-LEG-04`..`08`, `D-14`, `D-66`, `D-35`, `TC-LEG-05`.
    - **Objetivo:** criar `apps/web/e2e/privacidade-lgpd.spec.ts` (modo serial + trava de stub + `/__reset`): conferir consentimento de marketing desmarcado por padrão no `/cadastro`, ativar e retirar na aba Privacidade de `/conta` sem desativar a conta (`TC-LEG-05`); exportar dados pessoais com senha e conferir JSON sem credenciais + aviso 24 h; testar exclusão bloqueada com pedido ativo (`409`) e exclusão bem-sucedida encerrando a sessão; zero violações `@axe-core/playwright`.
    - **Arquivos (lista fechada):** `apps/web/e2e/privacidade-lgpd.spec.ts`.
    - **Critério:** spec verde em portas próprias sorteadas com zero violações axe.

---

### Fase C — `M4-FE-05`: Fechamento (CSP imposta, Lighthouse e 3 motores)

30. **`M4-30` (com loop · `gemini-4-neon-high` · `max_loc: 230`):** **Promoção de CSP para imposição estrita com nonce (`PROD-03`, `RNF-SEG-19`)**
    - **Depende de:** Fases A e B integradas (Leva C1).
    - **Vínculos:** `M4-FE-05`, `PROD-02`, `PROD-03`, `RNF-SEG-19`, `RNF-MAN-05`.
    - **Objetivo:** remover `Content-Security-Policy-Report-Only` de `apps/web/next.config.ts`; gerar e anexar `Content-Security-Policy` imposta com `nonce-${nonce}` em `apps/web/proxy.ts` (tanto em `requestHeaders` quanto na resposta, nunca expondo `x-nonce` na resposta; `'unsafe-eval'` apenas em `development`; mantendo compatibilidade com script anti-FOUC em `app/layout.tsx`, fontes `next/font`, QR code PIX `img-src 'self' data: blob:` e SSE `connect-src 'self'`); adicionar testes unitários em `apps/web/__tests__/proxy-csp.test.ts` e E2E `apps/web/e2e/csp-cabecalhos.spec.ts` verificando cabeçalho `Content-Security-Policy` (ausência de `Report-Only` e `x-nonce`) e zero eventos `securitypolicyviolation` em `/`, `/login`, `/produtos/[slug]`, `/conta` e `/admin`.
    - **Arquivos (lista fechada):** `apps/web/next.config.ts`, `apps/web/proxy.ts`, `apps/web/__tests__/proxy-csp.test.ts`, `apps/web/e2e/csp-cabecalhos.spec.ts`.
    - **Critério:** unitários, build e `csp-cabecalhos.spec.ts` verdes sem nenhuma violação de CSP no console.

31. **`M4-31` (com loop · `gemini-4-neon-high` · `max_loc: 220`):** **Auditoria Lighthouse mobile (`LCP ≤ 2,5 s`, JS Home `≤ 185.000 B`)**
    - **Depende de:** `M4-30` (Leva C2).
    - **Vínculos:** `M4-FE-05`, `D-36`, `D-37`, `PROD-09`, `RNF-DES-01`, `RNF-INT-01`..`15`.
    - **Objetivo:** executar build de produção (`pnpm --filter web build`) e `pnpm --filter web run lhci:autorun` (5 execuções mobile) sobre `/`, `/categorias/[slug]` e `/produtos/[slug]`, conferindo **LCP ≤ 2,5 s (p75)** e JS gzip da Home **≤ 185.000 B**; aplicar somente ajustes pontuais de carregamento/preload/lazy-loading em `apps/web/` se alguma URL exceder o teto (sem alterar regras de negócio nem contrato) e reportar todas as medições p75 no `worker_done`.
    - **Arquivos (lista fechada):** ajustes pontuais de performance em `apps/web/app/(loja)/**` ou `apps/web/components/**` somente se necessário para cumprir os tetos (registrados no `worker_done`).
    - **Critério:** 5 execuções LHCI em produção com `LCP ≤ 2,5 s` nas 3 rotas e JS Home `≤ 185.000 B` gzip.

32. **`M4-32` (com loop · `gemini-4-neon-high` · `max_loc: 230`):** **Suíte Playwright + `@axe-core/playwright` em Chromium, Firefox e WebKit (`RNF-COM-01`)**
    - **Depende de:** `M4-30` (Leva C2).
    - **Vínculos:** `M4-FE-05`, `D-35`, `D-38`, `PROD-08`, `PROD-11`, `RNF-COM-01`, `RNF-INT-01`, `RNF-MAN-05`.
    - **Objetivo:** adicionar projetos `firefox` e `webkit` em `apps/web/playwright.config.ts` (preservando `mobile`, `desktop` e `holdout-*`), executar a suíte completa Playwright + `@axe-core/playwright` nos 3 motores (`Chromium`, `Firefox`, `WebKit`) contra build de produção + stub/Prism, corrigir eventuais incompatibilidades cross-browser em `apps/web/` (foco, inputs de data/número, portals Base UI no Safari/WebKit e Firefox) e comprovar 100% verde sem violações axe.
    - **Arquivos (lista fechada):** `apps/web/playwright.config.ts` e ajustes pontuais de compatibilidade cross-browser em `apps/web/` (somente o estritamente necessário, dentro de 230 LOC).
    - **Critério:** suíte E2E + axe verde em Chromium, Firefox e WebKit; reportar resumo de execução por motor no `worker_done`.

---

## 4. Métricas e Traços

Uma linha por tarefa em `docs/piloto-loop/metricas-marco4.csv` (mesmo cabeçalho de `metricas-marco3.csv`): `tarefa,modo,modelo,inicio,fim_integracao,lead_time_min,voltas_verify_tarefa,duracao_agente_min,loc,aprovado_primeira,testes_instaveis,obs`. Traços de aprendizado em `docs/piloto-loop/tracos-M4.md`.
