# Auditoria de Aderência à Documentação — Catálogo (MT-10 a MT-18)

> **Escopo:** auditoria somente leitura das micro-tarefas `MT-10` a `MT-18` do Marco 1 (`M1-FE-05` e `M1-FE-06`: layout `(loja)`, Home, `CardProduto`, `/busca`, `/categorias/[slug]`, `/imagens/[arquivo]`, PDP `/produtos/[slug]` e comparador `/comparar`).
> **Base:** `docs/piloto-loop/baseline-marco1.md` (§3), `docs/casos-de-uso/01-catalogo-e-carrinho.md`, `docs/regras-de-negocio.md`, `docs/decisoes.md`, `docs/requisitos/nao-funcionais.md`, `docs/frontend.md`, `DESIGN.md`, `packages/contrato/openapi.yaml` e protótipos em `docs/prototipos/`.

---

## Resumo

Foram auditadas **67 verificações** cobrindo todas as 9 micro-tarefas (`MT-10` a `MT-18`): os **66 vínculos** declarados em `docs/piloto-loop/baseline-marco1.md` (§3) mais **1 verificação explícita de política de cache** (`PoliticaCacheFetch` / `docs/frontend.md` §10.1, exigida no escopo de `MT-12`). Resultado: **32 CONFORME**, **15 PARCIAL**, **3 DIVERGENTE**, **9 NÃO VERIFICÁVEL** (dependem da API real ou de execução Lighthouse) e **8 NÃO APLICÁVEL** (vínculos copiados na MT errada).

**Achados mais graves:** (1) divergência sistemática de tags/TTL de cache em 5 chamadas do catálogo (`tags: ['produtos']` em vez de `['catalogo']`, `revalidate: 60` em vez de `30` em `/busca`, e `tags: ['produtos', 'produto:<slug>']` em vez de `['avaliacoes:<produtoId>']` nas avaliações da PDP), o que quebrará a invalidação de cache nas mutações; (2) ausência do botão **"Comparar"** na PDP (`/produtos/[slug]`), descumprindo `UC-CAT-03` passo 1 e o escopo de `MT-18`; (3) copy na Home (`apps/web/app/(loja)/page.tsx:91`) prometendo *"filtrar especificações"*, contradizendo `D-20` e `RN-CAT-10`; (4) termos em inglês (`"Design System"` / `"Tokens"`) expostos no cabeçalho público de toda a loja (`CabecalhoVitrine.tsx:47, 63`), violando `RNF-ADQ-05`; e (5) extensões de `UC-CAT-01` (`2a`, `3a`, `5a`) incompletas em `/busca` e `/categorias/[slug]`.

**Veredito — os agentes seguiram a documentação?** **Sim, majoritariamente — sobretudo `DESIGN.md`, `openapi.yaml`, os protótipos HTML e as regras curtas em `.claude/skills/frontend-web/`.** Onde erraram de forma recorrente, o problema foi tanto de leitura parcial das extensões de casos de uso quanto de **defeitos reais na própria documentação** (tabela de cache enterrada num `docs/frontend.md` de ~100 KB, IDs inexistentes em `docs/`, vínculos trocados em `baseline-marco1.md` e contradições entre protótipos e `openapi.yaml`).

---

## Tabela de Conformidade por MT

### MT-10 — Layout `(loja)` e barra de busca com redirecionamento por Categoria (`c6bc67b`)

| MT | ID da regra | O que a regra pede (curto) | Status | Evidência código | Evidência doc |
|---|---|---|---|---|---|
| MT-10 | `UC-CAT-01` | Buscar por texto, navegar por Categoria/Subcategoria no menu e abrir `/categorias/[slug]` em nome exato de Categoria (`1a`). | **PARCIAL** | `apps/web/components/BarraBusca.tsx:17-30` (redireciona nome exato de Categoria e Subcategoria); `apps/web/components/CabecalhoVitrine.tsx:80-92` (menu do cabeçalho só lista Categorias nível 1, sem Subcategorias). | `docs/casos-de-uso/01-catalogo-e-carrinho.md:17, 25` |
| MT-10 | `RN-CAT-01` | Categorias têm no máximo 2 níveis (Categoria e Subcategoria). | **CONFORME** | `apps/web/components/BarraBusca.tsx:10-15` (tipagem estrita de 2 níveis); `apps/web/app/(loja)/layout.tsx:10-15` (consome `GET /categorias` com `revalidate: 300, tags: ['categorias']`). | `docs/regras-de-negocio.md:16`; `docs/frontend.md:676` |
| MT-10 | `ROTA-14` | Busca, filtros e paginação vivem na URL (`searchParams`), não em `useState` (sobrevivem ao F5). | **PARCIAL** | `apps/web/components/BarraBusca.tsx:41-47` envia para `/busca?q=...`, mas mantém `useState(valorInicial)` com padrão `''` sem ler `useSearchParams()`; `CabecalhoVitrine.tsx:79` não passa `valorInicial`, limpando o campo no F5. | `.claude/skills/frontend-web/references/rotas/url-e-filtros.md:3-23` *(ausente em `docs/`)* |
| MT-10 | `RNF-ADQ-05` | Interface 100% em `pt-BR` (`lang="pt-BR"`), preços em BRL, zero textos em outro idioma nas telas críticas. | **DIVERGENTE** | `apps/web/app/layout.tsx:45` declara `lang="pt-BR"` e `CabecalhoVitrine.tsx:94` formata `R$ 299,00`, mas `apps/web/components/CabecalhoVitrine.tsx:47, 63` exibe `"Design System"` (desktop) e `"Tokens"` (mobile) em todas as rotas de `(loja)`. | `docs/requisitos/nao-funcionais.md:48` |
| MT-10 | `docs/prototipos/home.html` | Cabeçalho com busca, navegação, tema, atalhos e rodapé institucional/legal. | **PARCIAL** | `apps/web/app/(loja)/layout.tsx:31-53` e `BarraBusca.tsx:50-56` reproduzem rodapé (`Volt Eletrônicos Ltda.`, CNPJ, CDC 90/7 dias) e placeholder; faltam botão `"Limpar busca"`, menu drawer mobile, link `"Comparar"` com contador no topo e sobra link interno `"Design System"`. | `docs/prototipos/home.html:16-120, 614-650` |

### MT-11 — Componente `CardProduto` (`DESIGN.md` §6) e `loading.tsx`/`error.tsx` (`38c151d`, `41494ba`)

| MT | ID da regra | O que a regra pede (curto) | Status | Evidência código | Evidência doc |
|---|---|---|---|---|---|
| MT-11 | `UC-CAT-01` | Permitir abrir a página do Produto a partir do card da listagem. | **CONFORME** | `apps/web/components/CardProduto.tsx:67-69` (`<Link href="/produtos/[slug]">`). | `docs/casos-de-uso/01-catalogo-e-carrinho.md:21` |
| MT-11 | `RN-CAT-08` | Produto Desativado não aparece na listagem e não pode ser adicionado ao Carrinho. | **CONFORME** | `apps/web/components/CardProduto.tsx:33, 38, 51-52, 81` e `apps/web/components/AcoesCardProduto.tsx:53-59` aplicam selo `Indisponível`/`Esgotado`, `opacity-60` e botão desabilitado quando `produtoDesativado` ou `!emEstoque`. | `docs/regras-de-negocio.md:23` |
| MT-11 | `RN-CAT-10` | Filtros e ordenações da busca (sem filtro por Especificação). | **NÃO APLICÁVEL** | MT-11 implementa apenas `CardProduto`, `loading.tsx` e `error.tsx`; filtros pertencem a `MT-13`/`MT-14`. | `docs/regras-de-negocio.md:25`; `docs/piloto-loop/baseline-marco1.md:158` |
| MT-11 | `RN-PRC-03` | Exibir preço promocional vigente quando houver Promoção, senão o preço normal. | **CONFORME** | `apps/web/components/CardProduto.tsx:34-37, 53-55, 74-79` exibe `precoAtualCentavos` em destaque e `precoOriginalCentavos` riscado + `-XX% Promoção` quando `emPromocao`. | `docs/regras-de-negocio.md:34` |
| MT-11 | `RNF-DES-01` | LCP ≤ 2,5 s (p75) em perfil móvel via Lighthouse. | **NÃO VERIFICÁVEL** | `CardProduto.tsx:44` usa `next/image` com dimensões fixas e `41494ba` manteve `CardProduto` como Server Component, mas a métrica LCP exige execução do Lighthouse em build de produção. | `docs/requisitos/nao-funcionais.md:60` |
| MT-11 | `RNF-INT-14` | Listagens usam paginação explícita, sem rolagem infinita. | **NÃO APLICÁVEL** | Não há listagem nem paginação em MT-11 (pertence a `MT-13`/`MT-14`). | `docs/requisitos/nao-funcionais.md:102`; `docs/piloto-loop/baseline-marco1.md:158` |
| MT-11 | `DESIGN.md §6` | Anatomia, props, variantes, estados e acessibilidade de `CardProduto` (§6.1) + `loading.tsx`/`error.tsx` (§7.3). | **CONFORME** | `apps/web/components/CardProduto.tsx:11-95`, `AcoesCardProduto.tsx:14-69`, `app/(loja)/loading.tsx:1-19`, `app/(loja)/error.tsx:1-34` (props idênticas, `aria-pressed`, `aria-live="polite"`, `retry ?? reset`, sem vazar stack trace). Ressalva menor: variante `listaDesejos` sem data de adição (Marco 2) e grades chamadoras usam `<div>` em vez de `<ul><li>`. | `DESIGN.md:620-670, 948-958` |
| MT-11 | `docs/prototipos/listagem.html` | Card de produto, skeleton de carregamento e banner de erro com `Tentar de novo` e referência de diagnóstico. | **CONFORME** | `apps/web/app/(loja)/loading.tsx:3-16` (`role="status" aria-busy="true"`), `apps/web/app/(loja)/error.tsx:21-32` (`"Referência de diagnóstico:"`, `"Tentar de novo"`), `CardProduto.tsx:40-93`. | `docs/prototipos/listagem.html:186-208, 240-248` |

### MT-12 — Home (`/`) integrada ao catálogo da API no grupo `(loja)` (`b58810b`, `41494ba`)

| MT | ID da regra | O que a regra pede (curto) | Status | Evidência código | Evidência doc |
|---|---|---|---|---|---|
| MT-12 | `UC-CAT-01` | Ponto de entrada para categorias, subcategorias, busca e abertura de Produtos. | **CONFORME** | `apps/web/app/(loja)/page.tsx:62-68, 95-110, 124-127` liga categorias/subcategorias para `/categorias/[slug]` e cards para `/produtos/[slug]`. | `docs/casos-de-uso/01-catalogo-e-carrinho.md:17, 21` |
| MT-12 | `RN-CAT-01` | Categorias em no máximo 2 níveis (Categoria e Subcategoria). | **CONFORME** | `apps/web/app/(loja)/page.tsx:97-109` renderiza Categoria pai e subcategorias planas. | `docs/regras-de-negocio.md:16` |
| MT-12 | `D-20` | Busca full-text/trigram e 5 filtros fixos; **Especificações não viram filtro no MVP**. | **DIVERGENTE** | `apps/web/app/(loja)/page.tsx:91` exibe *"Navegue por categoria e subcategoria para **filtrar especificações**."*, contradizendo `D-20`/`RN-CAT-10` (no protótipo era *"encontrar Especificações"*). | `docs/decisoes.md:33`; `docs/regras-de-negocio.md:25`; `docs/prototipos/home.html:258` |
| MT-12 | `RNF-DES-01` | LCP ≤ 2,5 s (p75) na Home em perfil móvel (Lighthouse). | **NÃO VERIFICÁVEL** | Server Component enxuto com `BarraComparacaoSlot` isolado (`41494ba`), porém LCP requer execução do Lighthouse. | `docs/requisitos/nao-funcionais.md:60` |
| MT-12 | `docs/prototipos/home.html` | Hero com imagem/destaque, faixa de 4 condições, categorias, seção de promoções e grade de produtos. | **PARCIAL** | `apps/web/app/(loja)/page.tsx:14-19, 37-140` cobre hero textual, 4 condições (texto quase verbatim), categorias e grade; **faltam** imagem no hero, botão `"Comparar <Categoria>"` no hero e seção dedicada de Promoções (esta última limitada pela ausência de filtro `emPromocao` no `openapi.yaml`). Também engole erro de `/produtos` via `Promise.allSettled` (`L22-28`) sem botão `"Tentar de novo"`. | `docs/prototipos/home.html:190-610`; `DESIGN.md:956` |
| MT-12 | `PoliticaCacheFetch` *(escopo / `docs/frontend.md` §10.1)* | `GET /v1/categorias` com `revalidate: 300, tags: ['categorias']` e `GET /v1/produtos` com `revalidate: 60, tags: ['catalogo']`. | **DIVERGENTE** | `apps/web/app/(loja)/page.tsx:24` usa `tags: ['produtos']` em vez de `tags: ['catalogo']` (mesmo erro repetido em `busca/page.tsx:38, 43`, `categorias/[slug]/page.tsx:80` e `produtos/[slug]/page.tsx:26, 44`). | `docs/piloto-loop/baseline-marco1.md:169, 173`; `docs/frontend.md:210, 477, 677` |

### MT-13 — Página `/busca` com filtros facetados em URL, ordenação e paginação explícita (`5dd4872`)

| MT | ID da regra | O que a regra pede (curto) | Status | Evidência código | Evidência doc |
|---|---|---|---|---|---|
| MT-13 | `UC-CAT-01` | Busca com filtros na URL, ordenação, paginação e extensões `2a` (sugestões + Categorias principais), `3a` (mostrar filtros ativos e remover um a um) e `5a` (página além do total → última válida). | **PARCIAL** | Fluxo principal ok em `apps/web/app/(loja)/busca/page.tsx:23-61` e `FiltrosCatalogo.tsx:13-80`. **Faltam:** Categorias principais no vazio (`2a`, `busca/page.tsx:62-68`), chips de filtros ativos removíveis um a um (`3a`, só há `"Limpar filtros e ver catálogo"`, `L67`), fallback de `page` além do total (`5a`), `aria-live="polite"` no contador (`L53`); e cache usa `revalidate: 60, tags: ['produtos']` (`L38, 43`) em vez de `revalidate: 30, tags: ['catalogo']`. | `docs/casos-de-uso/01-catalogo-e-carrinho.md:15-28`; `docs/frontend.md:211, 678, 710` |
| MT-13 | `RN-CAT-01` | Categorias em no máximo 2 níveis no filtro. | **CONFORME** | `apps/web/components/FiltrosCatalogo.tsx:55` e `apps/web/app/(loja)/busca/page.tsx:42` operam estritamente em 2 níveis (`Categoria › Subcategoria`). | `docs/regras-de-negocio.md:16` |
| MT-13 | `RN-CAT-08` | Produto Desativado não aparece na busca. | **NÃO VERIFICÁVEL** | Filtragem de produtos ativos ocorre na API (`GET /v1/produtos`); o front apenas renderiza `busca.itens`. | `docs/regras-de-negocio.md:23` |
| MT-13 | `RN-CAT-10` | Exatamente 5 filtros (Categoria, marca, preço, nota média, em estoque), 5 ordenações e zero filtro por Especificação. | **CONFORME** | `apps/web/components/FiltrosCatalogo.tsx:10, 51-76` e `apps/web/app/(loja)/busca/page.tsx:15, 30` expõem exatamente os 5 filtros e 5 ordenações do enum `OrdenacaoBuscaProdutos`, sem Especificações. | `docs/regras-de-negocio.md:25`; `packages/contrato/openapi.yaml:706-754, 4436-4445` |
| MT-13 | `D-20` | Mesmos 5 filtros/ordenações sem Especificações (full-text/`pg_trgm` na API). | **CONFORME** | No escopo do front, `FiltrosCatalogo.tsx:10, 51-76` e `busca/page.tsx:30` cumprem integralmente; busca full-text/`pg_trgm` depende do back-end. | `docs/decisoes.md:33` |
| MT-13 | `D-30` | Paginação por `page` (≥ 1) e `size` (1..50) com `total` na resposta. | **CONFORME** | `apps/web/app/(loja)/busca/page.tsx:20, 29-30, 53` e `PaginacaoExplicita.tsx:24` validam `page >= 1`, `size` até `50` (padrão `12`) e exibem `total`. Obs. menor: `paramsUrl` em `busca/page.tsx:48` não preserva `size` customizado nos links de página. | `docs/decisoes.md:43`; `docs/contrato/dtos.md:10, 414-415` |
| MT-13 | `RNF-INT-14` | Paginação explícita (sem rolagem infinita), botão Voltar preserva página, rodapé alcançável. | **CONFORME** | `apps/web/components/PaginacaoExplicita.tsx:22-30` (`Anterior`, números, `Próxima` via `<Link>`), `FiltrosCatalogo.tsx:23-24` (reseta `page=1` via `router.push`), zero `IntersectionObserver`/scroll infinito. | `docs/requisitos/nao-funcionais.md:102` |
| MT-13 | `RNF-ADQ-05` | Interface em `pt-BR` e preços em BRL. | **CONFORME** | Arquivos de MT-13 (`busca/page.tsx`, `FiltrosCatalogo.tsx`, `PaginacaoExplicita.tsx`) 100% em `pt-BR` e preços em BRL via `CardProduto`. *(Cabeçalho herdado de MT-10 mantém a divergência já contabilizada em MT-10.)* | `docs/requisitos/nao-funcionais.md:48` |
| MT-13 | `docs/prototipos/listagem.html` | Breadcrumb, drawer de filtros mobile, chips removíveis, ordenação, paginação e estados vazios distintos (`2a`/`3a`). | **PARCIAL** | Faltam breadcrumb, drawer de filtros mobile (`FiltrosCatalogo` empilha acima dos cards no mobile), chips de filtros ativos removíveis e bloco de Categorias principais no estado vazio de busca. Marca virou `<Input>` + `<datalist>` por limitação do `openapi.yaml` (string única vs checkboxes do protótipo). | `docs/prototipos/listagem.html:114-160, 210-237, 266-277, 318-340` |

### MT-14 — Página `/categorias/[slug]` com filtros facetados, paginação e `404` (`9168413`)

| MT | ID da regra | O que a regra pede (curto) | Status | Evidência código | Evidência doc |
|---|---|---|---|---|---|
| MT-14 | `UC-CAT-01` | Listagem por Categoria/Subcategoria com filtros na URL, paginação e extensões `3a`/`5a`. | **PARCIAL** | `apps/web/app/(loja)/categorias/[slug]/page.tsx:59-127` traz `generateMetadata`, breadcrumbs, subcategorias, filtros e `notFound()` (`L61, 67`). Faltam chips removíveis um a um (`3a`, `L119`), fallback de `page` além do total (`5a`), `aria-live="polite"` no contador (`L100`); e cache usa `tags: ['produtos', 'categoria:<slug>']` (`L80`) em vez de `['catalogo']`. | `docs/casos-de-uso/01-catalogo-e-carrinho.md:17-28`; `docs/frontend.md:677, 710` |
| MT-14 | `RN-CAT-01` | Máximo de 2 níveis (Categoria e Subcategoria). | **CONFORME** | `apps/web/app/(loja)/categorias/[slug]/page.tsx:19-21, 34-41, 90-105` trata Categoria pai (`pai: null`) e Subcategoria (`pai: CategoriaPublica`) com trilha de até 2 níveis. | `docs/regras-de-negocio.md:16` |
| MT-14 | `RN-CAT-08` | Produto Desativado não aparece na listagem. | **NÃO VERIFICÁVEL** | Filtragem de produtos ativos ocorre na API (`GET /v1/produtos`). | `docs/regras-de-negocio.md:23` |
| MT-14 | `RN-CAT-10` | Filtros permitidos (sem Especificações) e 5 ordenações. | **CONFORME** | `apps/web/app/(loja)/categorias/[slug]/page.tsx:71, 79, 108` reutiliza `FiltrosCatalogo` com `ocultarCategoria` e `caminhoBase` da rota. | `docs/regras-de-negocio.md:25` |
| MT-14 | `D-20` | Filtros/ordenações do MVP sem filtro por Especificações. | **CONFORME** | `apps/web/app/(loja)/categorias/[slug]/page.tsx:79, 108`. | `docs/decisoes.md:33` |
| MT-14 | `D-30` | Paginação por `page` e `size` (1..50) com total. | **CONFORME** | `apps/web/app/(loja)/categorias/[slug]/page.tsx:26, 72, 79, 86, 112` (inclusive preserva `size` customizado em `paramsUrl`, melhor que `/busca`). | `docs/decisoes.md:43` |
| MT-14 | `ROTA-14` | Filtros e paginação na URL (`searchParams`), nunca em `useState`, preservando `[slug]`. | **CONFORME** | `apps/web/app/(loja)/categorias/[slug]/page.tsx:60-72, 84, 108, 112` lê `await searchParams`; `FiltrosCatalogo` escreve via `router.push` mantendo `/categorias/[slug]`; `PaginacaoExplicita` gera `<Link>` preservando parâmetros. | `.claude/skills/frontend-web/references/rotas/url-e-filtros.md:3-23` |
| MT-14 | `docs/prototipos/listagem.html` | Breadcrumb, subcategorias, drawer mobile de filtros e chips ativos removíveis. | **PARCIAL** | Breadcrumb (`L90-97`) e subcategorias (`L101-105`) implementados; faltam drawer mobile de filtros e barra de chips removíveis individualmente. | `docs/prototipos/listagem.html:114-160, 266-277` |

### MT-15 — Route Handler `/imagens/[arquivo]/route.ts` com `Cache-Control: immutable` (`d40933f`)

| MT | ID da regra | O que a regra pede (curto) | Status | Evidência código | Evidência doc |
|---|---|---|---|---|---|
| MT-15 | `UC-CAT-02` | Entregar imagens WebP de Produto com segurança pelo proxy Next `/imagens/[arquivo]`. | **CONFORME** | `apps/web/app/imagens/[arquivo]/route.ts:5-50` + `apps/web/lib/api.ts:347-353` valida `<uuid>.webp` (bloqueia `..`, barras e extensões inválidas → `400`), faz proxy via BFF com `cache: 'force-cache'`, responde `Content-Type: image/webp`, `Cache-Control: public, max-age=31536000, immutable`, `X-Content-Type-Options: nosniff` e preserva stream binário; `apps/web/proxy.ts:104` exclui `imagens/` do matcher. | `docs/casos-de-uso/01-catalogo-e-carrinho.md:65`; `docs/frontend.md:256, 682, 697`; `packages/contrato/openapi.yaml:920-955` |
| MT-15 | `D-07` | Parcelamento em até 12x sem juros (mín. R$ 50,00), sem desconto no PIX. | **NÃO APLICÁVEL** | Erro de vinculação em `baseline-marco1.md:202` (não se aplica ao proxy de imagens; faltou vincular `D-22`). | `docs/decisoes.md:15` |
| MT-15 | `D-13` | Obrigações legais da loja (identificação, preço à vista, garantia 90 dias, arrependimento 7 dias). | **NÃO APLICÁVEL** | Erro de vinculação em `baseline-marco1.md:202` (não se aplica ao proxy de imagens; faltou vincular `D-22`). | `docs/decisoes.md:21` |
| MT-15 | `RNF-DES-07` | 100% das imagens servidas em `/imagens/...` são WebP (gerado pelo `sharp` no back). | **CONFORME** | `apps/web/app/imagens/[arquivo]/route.ts:5-6, 18, 26, 32-33` aceita somente `<uuid>.webp`, envia `Accept: image/webp` e entrega `Content-Type: image/webp` com cache `immutable`. *(A recodificação real com `sharp` depende da API.)* | `docs/requisitos/nao-funcionais.md:66`; `docs/decisoes.md:35` |

### MT-16 — PDP `/produtos/[slug]` — núcleo comercial, galeria com zoom (até 8 WebP) e estoque (`c1c3b76`)

| MT | ID da regra | O que a regra pede (curto) | Status | Evidência código | Evidência doc |
|---|---|---|---|---|---|
| MT-16 | `UC-CAT-02` | Exibir galeria, preço à vista, promoção com período, parcelas, estoque, garantias, estados `1a` (indisponível + similares), `2a` (esgotado + Lista de Desejos), `5/5a` (quantidade) e `5b` (Desejos/Comparar). | **PARCIAL** | Passo 2 (galeria, preço, promoção com datas `America/Sao_Paulo`, garantias, nota) conforme em `apps/web/app/(loja)/produtos/[slug]/page.tsx:58-72`. **Faltam:** produtos similares em `produtos/[slug]/not-found.tsx:5-14` (`1a`, bloqueado também pelo `openapi.yaml`), Lista de Desejos em `Esgotado` (`2a`, Marco 2), seletor de quantidade (`5/5a`, Marco 2) e botão `"Comparar"` (`5b`); cache em `page.tsx:26` usa `tags: ['produtos', 'produto:<slug>']` em vez de `['catalogo', 'produto:<slug>']`. | `docs/casos-de-uso/01-catalogo-e-carrinho.md:54-78`; `docs/frontend.md:679` |
| MT-16 | `RN-CAT-08` | Produto Desativado não pode ser adicionado ao Carrinho (retorna `404` → página indisponível). | **CONFORME** | `apps/web/app/(loja)/produtos/[slug]/page.tsx:41, 46, 53, 70`, `lib/tratar-erro.ts:12` e `produtos/[slug]/not-found.tsx:8-11` acionam `notFound()` em `404` e desabilitam ação de compra em `Esgotado` / `Produto indisponível`. | `docs/regras-de-negocio.md:23` |
| MT-16 | `RN-CAT-09` | Garantia contratual em meses é opcional; quando informada, aparece junto da garantia legal de 90 dias. | **CONFORME** | `apps/web/app/(loja)/produtos/[slug]/page.tsx:72` exibe sempre `garantiaLegalDias` (90 dias) e, se `garantiaContratualMeses !== null`, exibe meses de garantia contratual (com singular/plural correto). | `docs/regras-de-negocio.md:24` |
| MT-16 | `RN-CAT-11` | Comparação aceita de 2 a 4 Produtos da mesma Categoria. | **NÃO APLICÁVEL** | Erro de vinculação em `baseline-marco1.md:212` (regra pertence a `MT-18`; ausência do botão `"Comparar"` na PDP está registrada em `UC-CAT-02` e `MT-18`). | `docs/regras-de-negocio.md:26` |
| MT-16 | `RN-PAG-02` | Até 12x sem juros, parcela mínima R$ 50,00 **(configurável)**, PIX/boleto à vista. | **PARCIAL** | `apps/web/components/TabelaParcelas.tsx:4, 7-26` limita até 12x e respeita R$ 50,00 padrão, mas **hardcoda `o.valorParcelaCentavos >= 5000` (`L19`) sobre as opções vindas da API** (quebrando a configurabilidade se o Admin reduzir o mínimo) e exibe tabela `"Ver tabela de parcelas"` com apenas `1x` para preços entre R$ 50,00 e R$ 99,99. | `docs/regras-de-negocio.md:117` |
| MT-16 | `RN-PAG-10` | Mostrar preço à vista em destaque, número de parcelas, valor de cada uma e total; nunca só em parcelas. | **PARCIAL** | `produtos/[slug]/page.tsx:66` destaca preço à vista e `TabelaParcelas.tsx:25` exibe parcelas + `(total ...)`; porém, na tabela `<details>` (`TabelaParcelas.tsx:26`), cada linha omite o total e **ignora `op.valorPrimeiraParcelaCentavos`** (`RN-PRC-12` / `DESIGN.md:934`). | `docs/regras-de-negocio.md:125`; `DESIGN.md:934`; `packages/contrato/openapi.yaml:5379-5403` |
| MT-16 | `RN-LEG-02` | Preço à vista aparece em destaque junto ao Produto. | **CONFORME** | `apps/web/app/(loja)/produtos/[slug]/page.tsx:66-67` (`text-3xl font-bold` + `"à vista no PIX, boleto ou cartão de crédito"`). | `docs/regras-de-negocio.md:191` |
| MT-16 | `RN-LEG-03` | Exibir política de arrependimento de 7 dias e garantia legal de 90 dias. | **CONFORME** | Garantia legal de 90 dias na PDP (`produtos/[slug]/page.tsx:72`) e arrependimento de 7 dias no rodapé do layout `(loja)` (`app/(loja)/layout.tsx:41`). *(Obs.: `pdp.html:361-376` traz também bloco próprio de arrependimento no corpo da PDP.)* | `docs/regras-de-negocio.md:192` |
| MT-16 | `D-07` | Até 12x sem juros, parcela mínima R$ 50,00, sem desconto no PIX. | **CONFORME** | `TabelaParcelas.tsx:4-26` e `produtos/[slug]/page.tsx:66-68` (sem desconto fictício no PIX). | `docs/decisoes.md:15` |
| MT-16 | `D-22` | Até 8 imagens WebP servidas pelo Next em `/imagens/...`. | **CONFORME** | `apps/web/components/GaleriaProduto.tsx:15-19, 40-59` ordena principal primeiro, limita `.slice(0, 8)`, resolve `/imagens/...`, usa `larguraPx`/`alturaPx`, `priority` na 1ª imagem e lightbox Base UI `Dialog` fiel a `DESIGN.md` §6.2. | `docs/decisoes.md:35`; `DESIGN.md:672-707` |
| MT-16 | `docs/prototipos/pdp.html` | Galeria com zoom, bloco comercial, quantidade, ações secundárias (Desejos/Comparar), políticas e estados indisponível/esgotado. | **PARCIAL** | Galeria, bloco de preço/promoção/parcelas e garantias seguem de perto `pdp.html` e `DESIGN.md` §6.2 (e evitam corretamente o termo proibido `"SKU"` de `pdp.html:161`). Faltam seletor de quantidade, botões `"Lista de Desejos"` e `"Comparar"`, bloco dedicado de arrependimento 7 dias, similares em `not-found.tsx` e link de categoria no breadcrumb (`page.tsx:56` aponta para `/busca` porque o DTO não traz `categoriaSlug`). | `docs/prototipos/pdp.html:140-310, 361-377, 423-436` |

### MT-17 — PDP `/produtos/[slug]` — frete sem login, especificações e avaliações paginadas (`7769c0d`)

| MT | ID da regra | O que a regra pede (curto) | Status | Evidência código | Evidência doc |
|---|---|---|---|---|---|
| MT-17 | `UC-CAT-02` | Calcular Frete por CEP para 1 unidade (com validação de 8 dígitos `3a`), exibir Especificações e Avaliações visíveis. | **CONFORME** | `CalculadoraFreteCep.tsx:18-39`, `produtos/[slug]/actions.ts:9-25`, `EspecificacoesProduto.tsx:9-23`, `AvaliacoesProduto.tsx:11-32` e `produtos/[slug]/page.tsx:42-45, 71, 76-77`. *(Ressalva grave de cache em `page.tsx:44`: usa `tags: ['produtos', 'produto:<slug>']` em vez de `['avaliacoes:<produtoId>']` de `docs/frontend.md:680`.)* | `docs/casos-de-uso/01-catalogo-e-carrinho.md:65-74`; `docs/frontend.md:480, 680` |
| MT-17 | `RN-FRT-01` | 10 Regiões de Frete (uma para cada 1º dígito do CEP, 0–9). | **NÃO VERIFICÁVEL** | Cálculo ocorre no back-end (`POST /v1/frete/calcular`); front valida `regiaoFreteDigito` no retorno (`actions.ts:10`). | `docs/regras-de-negocio.md:52` |
| MT-17 | `RN-FRT-02` | Tabela de faixas de peso e prazo em dias úteis por Região (editável pelo Admin). | **NÃO VERIFICÁVEL** | Cálculo ocorre na API; front exibe `valorCentavos` e `prazoEntregaDiasUteis` (`CalculadoraFreteCep.tsx:37`). | `docs/regras-de-negocio.md:53` |
| MT-17 | `RN-FRT-03` | Peso do Pedido = soma de peso × quantidade; frete cai na faixa de peso da Região. | **NÃO VERIFICÁVEL** | Front envia `{ produtoId, quantidade: 1 }` (`actions.ts:18`) e exibe peso unitário formatado (`g`/`kg`, `CalculadoraFreteCep.tsx:15, 33`); cálculo é da API. | `docs/regras-de-negocio.md:54`; `DESIGN.md:939` |
| MT-17 | `RN-FRT-04` | Frete grátis quando subtotal com desconto passa de R$ 299,00 (configurável); prazo não muda. | **NÃO VERIFICÁVEL** | Regra calculada na API; front exibe `"Frete grátis"`, `prazoEntregaDiasUteis` e `faltaParaFreteGratisCentavos` (`CalculadoraFreteCep.tsx:37`). | `docs/regras-de-negocio.md:55` |
| MT-17 | `RN-FRT-05` | Região de Frete calculada localmente pelo sistema a partir do CEP, sem consulta externa. | **CONFORME** | `apps/web/app/(loja)/produtos/[slug]/actions.ts:18` chama exclusivamente `POST /frete/calcular` (não chama `/cep/{cep}` / ViaCEP). | `docs/regras-de-negocio.md:56`; `packages/contrato/openapi.yaml:957-994` |
| MT-17 | `RN-AVA-04` | Avaliação oculta pelo Admin não aparece e não entra na nota média. | **NÃO VERIFICÁVEL** | Filtragem de `oculta = false` e recálculo de `notaMedia` ocorrem no back-end (`GET /v1/produtos/{produtoId}/avaliacoes`). | `docs/regras-de-negocio.md:156` |
| MT-17 | `RNF-INT-09` | Frete por CEP pode ser calculado na PDP antes do login. | **CONFORME** | `produtos/[slug]/actions.ts:18` executa `POST /frete/calcular` sem cookie/token de sessão (`cache: 'no-store'`), e `CalculadoraFreteCep.tsx:33` informa *"Simule antes do login"*. | `docs/requisitos/nao-funcionais.md:97` |
| MT-17 | `RNF-DES-07` | Imagens servidas em `/imagens/...` em formato WebP. | **NÃO APLICÁVEL** | MT-17 não trata de imagens (vínculo deslocado em `baseline-marco1.md:222`). | `docs/requisitos/nao-funcionais.md:66` |
| MT-17 | `docs/prototipos/pdp.html` | Simulador de frete, especificações expandidas (desktop) / acordeão (mobile) e avaliações paginadas com filtro/distribuição. | **PARCIAL** | Frete (`CalculadoraFreteCep.tsx`), acordeão mobile/expandido desktop (`EspecificacoesProduto.tsx:15-18`) e paginação explícita de avaliações (`AvaliacoesProduto.tsx:21-28`) estão bem aderentes. Faltam link `"Comparar estas Especificações..."` (`pdp.html:356`), máscara automática durante digitação do CEP e distribuição/filtros por nota nas avaliações (inviabilizados pelo `openapi.yaml:846-873`). | `docs/prototipos/pdp.html:260-277, 328-360, 380-420` |

### MT-18 — Comparador `/comparar` (2 a 4 produtos da mesma Categoria no navegador) (`316ddab`, `41494ba`)

| MT | ID da regra | O que a regra pede (curto) | Status | Evidência código | Evidência doc |
|---|---|---|---|---|---|
| MT-18 | `UC-CAT-03` | Marcar `"Comparar"` na listagem **ou na PDP**, guardar no navegador, mostrar barra, bloquear 5º item (`1b`), perguntar nova comparação em outra Categoria (`1a`), desabilitar com 1 item (`3a`), remover desativados com aviso (`4a`) e destacar diferenças. | **PARCIAL** | `lib/comparador-store.ts:1-47`, `BarraComparacao.tsx:11-56`, `comparar/page.tsx:15-28`, `TabelaComparativa.tsx:21-87` e `AcoesCardProduto.tsx:39-66` implementam **todos os fluxos e extensões (`1a`, `1b`, `3a`, `4a`)** com alto rigor; **porém falta o botão `"Comparar"` na PDP** (`apps/web/app/(loja)/produtos/[slug]/page.tsx`), exigido em `UC-CAT-03` passo 1 e no escopo de MT-18. | `docs/casos-de-uso/01-catalogo-e-carrinho.md:106-129`; `docs/piloto-loop/baseline-marco1.md:233` |
| MT-18 | `RN-CAT-08` | Produto Desativado é retirado da tabela com aviso e não entra no Carrinho. | **CONFORME** | `comparar/page.tsx:22`, `TabelaComparativa.tsx:27, 55` e `comparador-store.ts:41` removem `indisponiveis` do `localStorage` e exibem banner `warning`. | `docs/regras-de-negocio.md:23` |
| MT-18 | `D-21` | Comparação de até 4 Produtos da mesma Categoria pelas Especificações; seleção só no navegador. | **CONFORME** | `apps/web/lib/comparador-store.ts:5-27` persiste apenas em `localStorage`; `comparar/page.tsx:21` apenas consulta `GET /produtos/comparacao?ids=...` (`cache: 'no-store'`). | `docs/decisoes.md:34`; `docs/frontend.md:214, 478` |
| MT-18 | `D-22` | Conversão/proxy de até 8 imagens WebP em `/imagens/...`. | **NÃO APLICÁVEL** | Erro de vinculação em `baseline-marco1.md:232` (faltou vincular `RN-CAT-11` e `DESIGN.md` §6.3). | `docs/decisoes.md:35` |
| MT-18 | `RNF-INT-09` | Frete e total aparecem antes da revisão do Pedido. | **NÃO APLICÁVEL** | Erro de vinculação em `baseline-marco1.md:232` (sem relação com `/comparar`). | `docs/requisitos/nao-funcionais.md:97` |
| MT-18 | `docs/prototipos/comparar.html` | Cabeçalho, filtro `"Mostrar apenas diferenças"`, legenda, tabela com destaque textual `"Diferente"`, avisos e estado `< 2` itens. | **PARCIAL** | `TabelaComparativa.tsx:45-85` segue quase literalmente `comparar.html` e `DESIGN.md` §6.3 (`Diferente`, `Não informado`, `sticky` na 1ª coluna, `<caption>`, `aria-live`, estado `< 2` itens). Faltam breadcrumb, legenda superior de diferenças, linha `Peso (Frete)` e botão `"Adicionar ao Carrinho"` por coluna (Marco 2); além disso, `TabelaComparativa.tsx:16` produz `"1 meses"` para garantia contratual de 1 mês. | `docs/prototipos/comparar.html:93-168, 326, 401`; `DESIGN.md:709-760` |

---

## Divergências que importam

1. **Tags de cache e TTL incompatíveis com a política de invalidação (`MT-12`, `MT-13`, `MT-14`, `MT-16`, `MT-17`)**
   - **O que está no código:**
     - `apps/web/app/(loja)/page.tsx:24`: `next: { revalidate: 60, tags: ['produtos'] }`
     - `apps/web/app/(loja)/busca/page.tsx:38, 43`: `next: { revalidate: 60, tags: ['produtos'] }`
     - `apps/web/app/(loja)/categorias/[slug]/page.tsx:80`: `next: { revalidate: 60, tags: ['produtos', \`categoria:${slug}\`] }`
     - `apps/web/app/(loja)/produtos/[slug]/page.tsx:26`: `next: { revalidate: 60, tags: ['produtos', \`produto:${slug}\`] }`
     - `apps/web/app/(loja)/produtos/[slug]/page.tsx:44` (avaliações): `next: { revalidate: 60, tags: ['produtos', \`produto:${slug}\`] }`
   - **O que deveria ser (`docs/frontend.md:210-213, 477-480, 677-680`):**
     - Home e Categorias: `tags: ['catalogo']` (com `revalidate: 60`).
     - Busca (`/busca`): `revalidate: 30` e `tags: ['catalogo']`.
     - Detalhe do Produto: `tags: ['catalogo', 'produto:<slug>']`.
     - Avaliações do Produto: `tags: ['avaliacoes:<produtoId>']`.
   - **Impacto real:** no Marco 3/4, mutações de Admin (editar/desativar Produto, Estoque, Promoção) e criação/ocultação de Avaliações chamarão `updateTag('catalogo')` e `updateTag('avaliacoes:' + produtoId)` — que **não invalidarão nenhuma dessas 5 consultas**.

2. **Ausência do botão `"Comparar"` na PDP `/produtos/[slug]` (`MT-16` / `MT-18`)**
   - **O que está no código:** `apps/web/app/(loja)/produtos/[slug]/page.tsx` não possui ação para adicionar o Produto à comparação (apenas `CardProduto` possui).
   - **O que deveria ser (`UC-CAT-03` passo 1, `UC-CAT-02` extensão `5b`, `baseline-marco1.md:233`, `pdp.html:254-257`):** o Visitante/Cliente deve poder marcar `"Comparar"` diretamente na PDP, respeitando os mesmos limites (2 a 4 itens, mesma Categoria) via `lib/comparador-store.ts`.

3. **Copy da Home contradiz regra explícita de escopo (`MT-12`, `D-20` / `RN-CAT-10`)**
   - **O que está no código:** `apps/web/app/(loja)/page.tsx:91` diz *"Navegue por categoria e subcategoria para **filtrar especificações**."*
   - **O que deveria ser (`D-20`, `RN-CAT-10`, `home.html:258`):** Especificações **não** viram filtro no MVP; o texto deveria ser *"encontrar Especificações"* ou *"filtrar produtos"*.

4. **Link interno e textos em inglês no cabeçalho público da loja (`MT-10`, `RNF-ADQ-05`)**
   - **O que está no código:** `apps/web/components/CabecalhoVitrine.tsx:41-48, 59-64` exibe `"Design System"` (desktop) e `"Tokens"` (mobile), levando a `/design-system` em todas as rotas de `(loja)`.
   - **O que deveria ser (`RNF-ADQ-05`, `home.html:40-65`):** zero termos em inglês nas telas dos fluxos críticos e remoção do atalho interno `/design-system` da vitrine pública.

5. **Extensões de `UC-CAT-01` e acessibilidade ausentes em `/busca` e `/categorias/[slug]` (`MT-13`, `MT-14`)**
   - **O que está no código:**
     - Estado vazio de busca (`busca/page.tsx:62-68`) não exibe as **Categorias principais** (`UC-CAT-01 2a`, `listagem.html:229-236`), embora `categorias` já esteja carregado em memória.
     - Estado vazio por filtros (`busca/page.tsx:67`, `categorias/[slug]/page.tsx:119`) oferece apenas um botão global `"Limpar filtros"`, sem **chips de filtros ativos removíveis um a um** (`UC-CAT-01 3a`, `listagem.html:159-160`).
     - Pedir `page` além do total de páginas (`UC-CAT-01 5a`) não recupera a última página válida; se a API devolver `itens: []` com `total > 0`, a tela exibe `"Nenhum produto encontrado"` sem paginação.
     - O contador `"Exibindo X de Y produtos encontrados"` (`busca/page.tsx:53`, `categorias/[slug]/page.tsx:100`) não tem `aria-live="polite"`, exigido por `docs/frontend.md:710`.

6. **Barra de busca do cabeçalho não reflete a URL (`MT-10`, `ROTA-14`)**
   - **O que está no código:** `apps/web/components/BarraBusca.tsx:41` inicializa `useState('')` sem ler `useSearchParams()`.
   - **O que deveria ser (`ROTA-14`):** sincronizar o campo de busca com `?q=` da URL (dentro de `<Suspense>`, `ROTA-15`) para que o termo não desapareça após `F5` ou ao abrir link compartilhado.

7. **Regras de parcelamento em `TabelaParcelas` (`MT-16`, `RN-PAG-02`, `RN-PAG-10`, `RN-PRC-12`)**
   - **O que está no código:** `apps/web/components/TabelaParcelas.tsx:19, 26` filtra as opções da API com `MIN_PARCELA = 5000` hardcoded (quebrando a configurabilidade de `RN-PAG-02` caso o Admin altere o mínimo), abre o bloco `"Ver tabela de parcelas"` contendo somente `1x` para preços entre R$ 50,00 e R$ 99,99, e nas linhas da lista ignora `valorPrimeiraParcelaCentavos` (`RN-PRC-12` / `DESIGN.md:934`) e omite o total por linha (`RN-PAG-10`).
   - **O que deveria ser:** confiar nas `opcoesParcelamento` calculadas pela API (usando `MIN_PARCELA = 5000` só no fallback local), omitir a tabela recolhível quando só houver `1x`, e sinalizar a 1ª parcela quando `valorPrimeiraParcelaCentavos !== valorParcelaCentavos` (ou exibir total por opção).

8. **Home suprime o fluxo de recuperação `error.tsx` (`MT-12`, `API-11` / `DESIGN.md` §7.3)**
   - **O que está no código:** `apps/web/app/(loja)/page.tsx:22-28, 131-137` captura rejeição de `/produtos` com `Promise.allSettled` e mostra `"Catálogo temporariamente indisponível"` sem botão `"Tentar de novo"` (apenas `"Ir para a busca"`).
   - **O que deveria ser (`DESIGN.md:956`):** relançar o erro para `app/(loja)/error.tsx` (que já possui `retry()`) ou oferecer botão de nova tentativa funcional.

---

## Problemas da documentação

1. **IDs de regras citados em `docs/` não existem em `docs/`** (`ROTA-10`, `ROTA-11`, `ROTA-12`, `ROTA-14`, `API-04`, `API-06`, `API-07`, `API-18`, `FORM-17..19`, `PROD-06`)
   - **Onde:** citados em `docs/piloto-loop/baseline-marco1.md:148, 188`, `docs/plano-de-implementacao.md:239`, `docs/pre-implementacao.md:94`, `docs/frontend.md:206, 422, 668` e `DESIGN.md:600`, mas **só estão definidos em `.claude/skills/frontend-web/references/...`**.
   - **Sugestão:** criar um índice/glossário canônico dessas regras em `docs/regras-frontend.md` (ou uma tabela-resumo no topo de `docs/frontend.md`) e referenciá-lo a partir de `baseline-marco1.md`, para não depender de pasta específica do Claude Code.

2. **Vínculos de regras trocados ou omitidos em `docs/piloto-loop/baseline-marco1.md` §3**
   - **Onde:**
     - `MT-11` (`L158`): cita `RN-CAT-10` e `RNF-INT-14` (são de `MT-13`/`MT-14`).
     - `MT-15` (`L202`): cita `D-07` (parcelas) e `D-13` (legal) e **omite `D-22`** (proxy WebP `/imagens/...`) e `RNF-SEG-19`.
     - `MT-16` (`L212`): cita `RN-CAT-11` (comparador, pertence a `MT-18`).
     - `MT-17` (`L222`): cita `RNF-DES-07` (imagens WebP, pertence a `MT-15`/`MT-16`).
     - `MT-18` (`L232`): cita `D-22` (imagens) e `RNF-INT-09` (frete antes do login) e **omite `RN-CAT-11` e `DESIGN.md` §6.3**.
   - **Sugestão:** revisar a coluna `Vínculos` de `MT-10`..`MT-18` contra cada regra real antes de reutilizar o protocolo nos Marcos 2–4; vínculos errados desperdiçam contexto do agente e escondem regras essenciais (`D-22`, `RN-CAT-11`, `DESIGN.md` §6.3).

3. **Contradições entre `baseline-marco1.md` / `01-catalogo-e-carrinho.md` e `packages/contrato/openapi.yaml`**
   - **Onde:**
     - `baseline-marco1.md:189` (`MT-14`): diz *"acionamento de `notFound()` quando a API retornar `404` para a categoria"*, mas `openapi.yaml:669-691` **não possui `GET /v1/categorias/{slug}`** — só `GET /v1/categorias` com a árvore completa.
     - `baseline-marco1.md:223` (`MT-17`): pede que o simulador de frete trate *"CEP inválido e erro 503"*, mas `RN-FRT-05` (`docs/regras-de-negocio.md:56`) e `openapi.yaml:957-994` definem `POST /v1/frete/calcular` como cálculo local sem ViaCEP e sem resposta `503`. O texto induziu o agente a codificar tratamento para `503 SERVICO_CEP_INDISPONIVEL` em `produtos/[slug]/actions.ts:22`.
     - `docs/casos-de-uso/01-catalogo-e-carrinho.md:72` (`UC-CAT-02 1a`) e `docs/prototipos/pdp.html:289-310`: exigem mostrar *"Produtos parecidos da mesma Subcategoria"* quando o Produto está desativado/inexistente, mas `openapi.yaml:839-844` retorna apenas `Problema` em `404` (sem `subcategoriaId` nem similares).
     - `packages/contrato/openapi.yaml:5563-5572` (`ProdutoDetalheSaida`): traz `categoriaNome` e `subcategoriaNome`, mas **não traz `categoriaSlug` nem `subcategoriaSlug`**, impedindo breadcrumb funcional para `/categorias/[slug]` na PDP sem uma 2ª chamada a `/categorias`.
   - **Sugestão:** alinhar `baseline-marco1.md` ao contrato real e registrar explicitamente em `openapi.yaml` (ou `UC-CAT-02 1a`) se `404` da PDP realmente devolverá sugestões ou se cairá em lista genérica, além de avaliar inclusão de `categoriaSlug`/`subcategoriaSlug` em `ProdutoDetalheSaida`.

4. **Contradições entre protótipos HTML e `openapi.yaml` / `DESIGN.md`**
   - **Onde:**
     - `docs/prototipos/pdp.html:161` exibe `"SKU: VLT-NB-X16-512"`, contrariando `DESIGN.md:946` (*"Nunca usar em textos de UI: ... SKU"*) e o contrato (não há campo `sku`).
     - `docs/prototipos/listagem.html:318-340` mostra filtro de Marca com checkboxes multi-seleção, mas `openapi.yaml:718-723` aceita apenas uma `marca: string`.
     - `docs/prototipos/pdp.html:387-409` exibe gráfico de distribuição de notas e filtro por estrelas nas Avaliações, mas `openapi.yaml:846-873` só aceita `page`/`size` e não devolve histograma.
     - `docs/prototipos/pdp.html:203-210` exibe *"Outras configurações (Produtos independentes)"* e `docs/prototipos/home.html:339-483` exibe seção dedicada de Promoções vigentes, ambos sem suporte em `openapi.yaml`.
     - `docs/prototipos/pdp.html:142` usa `aspect-[4/3]` na galeria vs `DESIGN.md:676` (`aspect-square`).
   - **Sugestão:** adicionar uma nota de escopo/contrato no topo de cada protótipo (ou ajustar os protótipos ao `openapi.yaml` + `GLOSSARY.md`), removendo `"SKU"` e sinalizando elementos que dependem de evoluções do contrato.

5. **Documento monolítico grande demais causando erro sistemático (`docs/frontend.md`, ~100 KB / 817 linhas)**
   - **Onde:** `docs/frontend.md:674-683` concentra a tabela oficial de cache e `tags`, mas está no fim de um arquivo de 100 KB; já `.claude/skills/frontend-web/references/dados-api/leitura-e-cache.md:23` traz apenas 1 exemplo (`tags: ['categorias']`).
   - **Sugestão:** quebrar `docs/frontend.md` em documentos curtos por assunto (ou mover a tabela de `tags`/TTL para um arquivo pequeno de referência e replicá-la em `apps/web/AGENTS.md` / `lib/api.ts` como constantes tipadas `TAGS_CACHE`).

6. **Fronteira Marco 1 × Marco 2 indefinida nas ações de Carrinho e Lista de Desejos**
   - **Onde:** `baseline-marco1.md` §3 (`MT-10`, `MT-11`, `MT-16`, `MT-18`) não diz se botões do Marco 2 (`Adicionar ao Carrinho`, quantidade, `Lista de Desejos`) devem ser omitidos, exibidos desabilitados ou como stubs sem ação.
   - **Sugestão:** definir uma convenção explícita por marco (ex.: *"ações de Marcos futuros não são renderizadas ou recebem `disabled` com rótulo padrão"*) para evitar inconsistências entre telas.

7. **Módulos transversais prescritos em `DESIGN.md` sem micro-tarefa dona**
   - **Onde:** `DESIGN.md:929` exige `lib/formatar.ts` e `DESIGN.md:955` exige `components/EstadoVazio.tsx`, mas nenhuma MT de `baseline-marco1.md` os alocou. Resultado: `Intl.NumberFormat('pt-BR', ...)` foi duplicado em 6 arquivos (`CardProduto.tsx`, `app/(loja)/page.tsx`, `produtos/[slug]/page.tsx`, `TabelaParcelas.tsx`, `CalculadoraFreteCep.tsx`, `TabelaComparativa.tsx`) e o estado vazio foi reescrito inline 4 vezes.
   - **Sugestão:** incluir uma MT fundacional ou atribuir explicitamente `lib/formatar.ts` e `components/EstadoVazio.tsx` a `MT-11` (junto com `CardProduto`, `loading.tsx` e `error.tsx`).

---

## Como saber se o agente leu

### Sinais claros de que o agente **leu e aplicou** a documentação

- **Comentários com IDs de regra no código:** o código referencia diretamente regras de `.claude/skills/frontend-web/` e `docs/` em comentários inline — ex.: `// [ROTA-10]`, `// [ROTA-11]`, `// [ROTA-12]` (`busca/page.tsx:24, 28`, `categorias/[slug]/page.tsx:44, 60-61, 67, 71`, `produtos/[slug]/page.tsx:29, 36-37`), `// [ROTA-14]` (`FiltrosCatalogo.tsx:24`), `// [API-04]` / `[API-07]` / `[API-18]` (`busca/page.tsx:38`, `produtos/[slug]/actions.ts:19, 21`), `// [FORM-17]..[19]` (`actions.ts:15-16`, `CalculadoraFreteCep.tsx:26`), `// [PROD-06]` (`produtos/[slug]/page.tsx:39`), `// [D-21] [RN-CAT-11] [UC-CAT-03]` (`comparador-store.ts:1`, `comparar/page.tsx:1`).
- **Contratos e anatomia copiados de `DESIGN.md` §6:**
  - `CardProdutoProps` (`CardProduto.tsx:11-26`), `GaleriaProdutoProps` (`GaleriaProduto.tsx:10-11`), `ProdutoComparavel` (`TabelaComparativa.tsx:18`) seguem quase campo por campo as interfaces sugeridas em `DESIGN.md:644-669, 693-706, 733-759`, inclusive variantes `grade`/`listaDesejos` e `pdp`/`compacta`.
  - `GaleriaProduto.tsx:36-55` reproduz literalmente `role="region" aria-roledescription="Galeria de imagens" aria-label="Imagens de ..."`, `Dialog` do `@base-ui/react/dialog`, navegação `ArrowLeft`/`ArrowRight`/`Home`/`End`, `"Ampliar imagem"`, `"Zoom +"`, `"Zoom -"`, `"Imagem anterior"`, `"Próxima imagem"`, `"Fechar"` e fallback `ImageOff` + `"Imagem indisponível"` (`DESIGN.md:676-689`).
  - `TabelaComparativa.tsx:50-82` reproduz `"Mostrar apenas diferenças"`, `"Limpar comparação"`, `"Diferente"`, `"Não informado"`, `"Todas as Especificações listadas são idênticas."`, `"Explorar Catálogo"` e primeira coluna `sticky left-0` (`DESIGN.md:713-729`).
- **Textos copiados verbatim dos protótipos HTML:**
  - `app/(loja)/layout.tsx:34-36`: `"Volt Eletrônicos Ltda."`, `"CNPJ 12.345.678/0001-99"`, `"atendimento@volteletronicos.exemplo"` (`home.html`).
  - `BarraBusca.tsx:52`: `placeholder="Buscar notebooks, fones, monitores..."` (`home.html:27`).
  - `app/(loja)/page.tsx:14-19`: os 4 cards de `CONDICOES_LOJA` (`home.html:234-250`).
  - `app/(loja)/error.tsx:25`: `"Referência de diagnóstico:"` (`listagem.html:243`).
  - `produtos/[slug]/page.tsx:67, 72` e `TabelaParcelas.tsx:25-26`: `"à vista no PIX, boleto ou cartão de crédito"`, `"Ver tabela de parcelas (até 12x sem juros, parcela mín. R$ 50,00)"`, `"Garantia legal: 90 dias (CDC art. 26, II)"` (`pdp.html:183-187, 280-282`).
  - `EspecificacoesProduto.tsx:19`: `aria-label="Tabela de Especificações do Produto"` (`pdp.html:334`).
  - `CalculadoraFreteCep.tsx:34`: `id="cep-frete"`, `inputMode="numeric"`, `autoComplete="postal-code"`, `maxLength={9}`, `placeholder="00000-000"` (`pdp.html:265`, `DESIGN.md:936`).
- **Aderência forte ao contrato OpenAPI (`@loja/contrato`) e glossário:** uso dos nomes exatos de DTOs (`BuscaProdutosSaida`, `ProdutoDetalheSaida`, `CalculoFreteSaida`, `OrdenacaoBuscaProdutos`), tratamento de `CATEGORIAS_DIFERENTES` via `resultadoDeErro` (`lib/erros-api.ts:110`, `comparar/page.tsx:24`) e decisão acertada de **não copiar** `"SKU"` de `pdp.html:161`.

### Sinais claros de onde o agente **não leu** (ou seguiu apenas resumos)

- **Efeito "exemplo único da skill" nas tags de cache:** todos os agentes acertaram `revalidate: 300, tags: ['categorias']` — exatamente o único exemplo em `.claude/skills/frontend-web/references/dados-api/leitura-e-cache.md:23` —, mas **nenhum** usou `tags: ['catalogo']`, `revalidate: 30` em `/busca` ou `tags: ['avaliacoes:<produtoId>']` de `docs/frontend.md:677-680`, inventando `tags: ['produtos']` em MT-12 e copiando-o em MT-13, MT-14, MT-16 e MT-17.
- **Leitura superficial das extensões dos Casos de Uso:** os agentes cumpriram muito bem os critérios objetivos curtos de `baseline-marco1.md`, mas deixaram de lado detalhes presentes apenas nas extensões de `01-catalogo-e-carrinho.md` (`UC-CAT-01 2a`, `3a`, `5a` e o botão `"Comparar"` na PDP em `UC-CAT-03` passo 1).
- **Obediência literal a imprecisão do `baseline-marco1.md`:** `produtos/[slug]/actions.ts:22` trata `503 SERVICO_CEP_INDISPONIVEL` no endpoint `POST /frete/calcular` porque `baseline-marco1.md:223` pediu *"erro 503"*, mesmo o `openapi.yaml` e `RN-FRT-05` dizendo que esse endpoint não faz consulta externa.
- **Partes ignoradas de `DESIGN.md` §7 e `docs/frontend.md` §10.3:** `lib/formatar.ts`, `EstadoVazio.tsx`, `<ul><li>` em torno dos cards, `aria-live="polite"` no contador de resultados e limpeza do link interno `"Design System"`/`"Tokens"` no cabeçalho herdado do Marco 0.
