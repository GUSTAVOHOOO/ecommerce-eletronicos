# Política de Cache do Front-end (`apps/web`)

Fonte única da verdade para a política de cache `fetch` (`PoliticaCacheFetch` em `apps/web/lib/api.ts`), `tags`, TTLs (`revalidate`) e invalidações por mutação no BFF Next.js 16 (`API-06`, `API-14`, `DEC-10`).

## Regras obrigatórias

- **Sem `cacheComponents` (`DEC-10`):** mantenha `cacheComponents`, `partialPrefetching` e `reactCompiler` desativados em `apps/web/next.config.ts`. Com `cacheComponents` ligado, `cache` e `next: { revalidate, tags }` do `fetch` deixam de valer.
- **Cache explícito em toda chamada (`API-06`):** `lib/api.ts` exige `PoliticaCacheFetch` em toda requisição (`{ cache: 'no-store' }`, `{ cache: 'force-cache', next?: { tags } }` ou `{ next: { revalidate, tags } }`). Nunca omita a opção.
- **Literais numéricos:** informe `revalidate` sempre como literal numérico (ex.: `60`, nunca `60 * 1`).
- **Invalidação antes de `redirect()` (`ROTA-20`):** em Server Actions, chame `updateTag(...)` (*read-your-own-writes* imediato), `revalidateTag(tag, 'max')` ou `revalidatePath(...)` **antes** de `redirect()`, mantendo `redirect()` fora de `try/catch`.
- **Use os nomes exatos de tags abaixo:** não invente tags como `'produtos'` — a tag canônica do catálogo é `'catalogo'`; `/busca` usa `revalidate: 30` (não `60`); avaliações na PDP usam `'avaliacoes:<produtoId>'` (não `'produto:<slug>'`); e consulta de CEP usa `revalidate: 86400` (não `'no-store'`).

## Tabela de cache e invalidação por consulta

| Consulta (operação do contrato) | Tags | Revalidate | Invalidada por (mutação) |
|---|---|---|---|
| **Árvore de Categorias públicas** — `GET /v1/categorias` (`listarCategoriasPublicas`) | `['categorias']` | `300` | `updateTag('categorias')` em `UC-ADM-01` (`adminCriarCategoria`, `adminAtualizarCategoria`, `adminExcluirCategoria`) |
| **Vitrines Home e Listagem de Categoria** (`/`, `/categorias/[slug]`) — `GET /v1/produtos` (`buscarProdutos`) | `['catalogo']` | `60` | `updateTag('catalogo')` em Produto (`adminAtualizarProduto`, `adminAtivarProduto`, `adminDesativarProduto`, `adminReordenarImagensProduto`, `adminRemoverImagemProduto`), Estoque (`adminRegistrarMovimentacaoEstoque`) e Promoção (`adminCriarPromocao`, `adminEncerrarPromocao`); `revalidateTag('catalogo', 'max')` em upload de imagem (`adminEnviarImagemProduto`) e criação de Pedido (`criarPedido`) |
| **Busca com termo livre** (`/busca`) — `GET /v1/produtos?busca=...` (`buscarProdutos`) | `['catalogo']` | `30` | Mesma invalidação da tag `catalogo` acima |
| **Detalhe do Produto** (`/produtos/[slug]`) — `GET /v1/produtos/{slug}` (`detalharProduto`) | `['catalogo', 'produto:<slug>']` | `60` | `updateTag('produto:<slug>')` em edição/desativação (`adminAtualizarProduto`, `adminDesativarProduto`) e todas as invalidações da tag `catalogo` |
| **Avaliações públicas do Produto** (`/produtos/[slug]`) — `GET /v1/produtos/{produtoId}/avaliacoes` (`listarAvaliacoesProduto`) | `['avaliacoes:<produtoId>']` | `60` | `updateTag('avaliacoes:<produtoId>')` ao criar (`criarAvaliacaoProduto`), editar (`editarAvaliacaoProduto`), ocultar (`adminOcultarAvaliacao`) ou reexibir (`adminExibirAvaliacao`) Avaliação |
| **Consulta de CEP** (`/enderecos`, `/checkout`) — `GET /v1/cep/{cep}` (`consultarCep`) | — | `86400` | Expiração natural de 24 h (CEP público estável) |
| **Imagens WebP** (`/imagens/[arquivo]`) — `GET /v1/imagens/{arquivo}` (`obterImagemProduto`) | — | `cache: 'force-cache'` + `Cache-Control: public, max-age=31536000, immutable` (`D-22`) | Nunca sobrescrito (nome UUID imutável por upload) |
| **Comparação de Produtos** (`/comparar`) — `GET /v1/produtos/comparacao` (`compararProdutos`) | — | `cache: 'no-store'` | — (sempre fresco por requisição) |
| **Simulação de frete** (`/produtos/[slug]`, `/carrinho`) — `POST /v1/frete/calcular` (`calcularFrete`) | — | `cache: 'no-store'` | — (sempre fresco por requisição) |
| **Conta e Endereços** (`/conta`, `/enderecos`, `/checkout`) — `GET /v1/conta` (`obterMinhaConta`), `GET /v1/conta/enderecos` (`listarEnderecosEntrega`) | — | `cache: 'no-store'` | `revalidatePath('/conta')` em `verificarEmail`, `atualizarMinhaConta`, `alterarMinhaSenha`; `revalidatePath('/enderecos')` e `revalidatePath('/checkout')` em `criarEnderecoEntrega` e `atualizarEnderecoEntrega`; `revalidatePath('/enderecos')` em `excluirEnderecoEntrega`; `revalidatePath('/checkout')` em `verificarEmail` |
| **Carrinho (Marco 2)** (`/carrinho`, `/checkout`, contador no layout `(loja)`) — `GET /v1/carrinho` (`obterCarrinho`) | — | `cache: 'no-store'` | `revalidatePath('/carrinho')` em `adicionarItemCarrinho`, `atualizarItemCarrinho`, `removerItemCarrinho`, `unirCarrinhos` e `criarPedido` |
| **Lista de Desejos (Marco 2)** (`/lista-desejos`, `/produtos/[slug]`) — `GET /v1/lista-desejos` (`listarListaDesejos`) | — | `cache: 'no-store'` | `revalidatePath('/lista-desejos')` em `adicionarItemListaDesejos` e `removerItemListaDesejos` |
| **Pedidos, Pagamentos e Estoque em checkout (Marco 2)** (`/checkout`, `/checkout/[pedidoId]/pagamento`, `/pedidos`, `/pedidos/[id]`, `/pedidos/[id]/comprovante`) — `listarMeusPedidos`, `detalharMeuPedido`, `obterComprovantePedido`, `listarPagamentosPedido`, `detalharPagamento`, `revisarPedido` | — | `cache: 'no-store'` | `criarPedido` (`revalidatePath('/carrinho')`, `revalidatePath('/pedidos')`, `revalidateTag('catalogo', 'max')`), `cancelarMeuPedido` (`revalidatePath('/pedidos')`, `revalidatePath('/pedidos/' + pedidoId)`), `criarPagamento` (`revalidatePath('/checkout/' + pedidoId + '/pagamento')`, `revalidatePath('/pedidos/' + pedidoId)`) |
| **Demais dados autenticados** (Avaliações do cliente, Notificações/SSE, Painel do Administrador e Operação Logística — `listarMinhasAvaliacoes`, `listarNotificacoes`, `assinarFluxoNotificacoes`, `admin*`, `operacao*`) | — | `cache: 'no-store'` (SSE: `no-cache, no-transform`) | Sempre fresco por requisição (`API-06`); `revalidatePath(...)` nas rotas afetadas conforme [`docs/frontend.md`](frontend.md) §8.3–8.5 |
