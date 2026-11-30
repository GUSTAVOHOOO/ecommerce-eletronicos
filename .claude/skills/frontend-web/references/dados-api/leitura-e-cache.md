# Leitura de dados e cache

### API-05: Buscar dados em Server Components, sem useEffect
**Fonte:** [SLIDE] APIS p. 10 ("No App Router, o lugar padrão para buscar dados é o servidor"), p. 11 ("Sem useEffect e useState. A página espera os dados e já chega pronta"), p. 9 ("prefira fetch nos Server Components"); ROTAS p. 13
**Regra:** A `page.tsx` (async) chama a camada de serviço. Nenhum `useEffect` para buscar dados.
**✅ Certo:**
```tsx
export default async function SetoresPage() {
  const setores = await listarSetores() // [API-05]
  return <ListaSetores setores={setores} />
}
```
**❌ Errado:**
```tsx
'use client'
useEffect(() => { fetch('/api/setores').then((r) => r.json()).then(setSetores) }, [])
```
**Como verificar:** `rg -n "useEffect" app components` deve retornar vazio ou só usos sem busca de dados.

### API-06: Cache explícito em todo fetch
**Fonte:** [SLIDE] APIS p. 12 (tabela de opções; "Nota de versão: no Next.js 14 o fetch guardava as respostas por padrão; a partir do 15, não guarda. Deixe a opção sempre explícita"), p. 23 + [DECISÃO] valores em `docs/frontend-cache.md`
**Regra:** Todo `fetch` em `lib/api.ts` declara `PoliticaCacheFetch` explícita (`cache` ou `next.revalidate` com literal numérico). A fonte única da verdade para `tags`, TTLs (`revalidate`) e invalidações (`updateTag`/`revalidateTag`/`revalidatePath`) por operação é [`docs/frontend-cache.md`](../../../../../docs/frontend-cache.md) — nunca invente nomes de tags ou TTLs a partir de um único exemplo. Dado autenticado ou dinâmico (conta, carrinho, checkout, pedidos, pagamentos, notificações, admin, operação) usa sempre `cache: 'no-store'`; dado público cacheável usa a tag e o `revalidate` exatos da tabela de `docs/frontend-cache.md` (ex.: `categorias` com `300`, `catalogo` com `60` em Home/Categoria e `30` em `/busca`, `produto:<slug>` com `60`, `avaliacoes:<produtoId>` com `60`, CEP com `86400`).
**✅ Certo:**
```ts
// [API-06] Valores exatos de docs/frontend-cache.md (nunca invente 'produtos' nem mude o TTL)
next: { revalidate: 300, tags: ['categorias'] }
next: { revalidate: 30, tags: ['catalogo'] } // /busca
next: { revalidate: 60, tags: ['avaliacoes:' + produtoId] } // avaliações na PDP
cache: 'no-store' // dados autenticados, carrinho, pedidos, comparação, frete
```
**❌ Errado:** `await fetch(url)` sem opção; cache de rota autenticada; inventar `tags: ['produtos']`, usar `revalidate: 60` em `/busca` ou omitir `revalidate: 86400` em `/cep/{cep}`.
**Como verificar:** `rg -n -A3 "fetch\(" lib | rg "cache:|revalidate"` confere cada chamada e confronte tags/TTLs com `docs/frontend-cache.md`.
**Nota de versão:** o Next 16 tem o modelo opcional "Cache Components" (`cacheComponents: true`, `'use cache'`). O projeto não o liga (DEC-10); vale a tabela de `docs/frontend-cache.md`.

### API-07: Promise.all para buscas independentes
**Fonte:** [SLIDE] APIS p. 13 ("Requisições em paralelo com Promise.all"; "Só se forem independentes"), p. 23
**Regra:** Quando a página precisa de duas buscas que não dependem uma da outra, dispare as duas juntas.
**✅ Certo:**
```ts
const [ocorrencia, setores] = await Promise.all([buscarOcorrencia(id), listarSetores()]) // [API-07]
```
**❌ Errado:**
```ts
const ocorrencia = await buscarOcorrencia(id)
const setores = await listarSetores() // espera a primeira à toa
```
**Como verificar:** páginas com dois ou mais `await listar|await buscar` seguidos e independentes devem usar `Promise.all` (`rg -n -A2 "= await (listar|buscar)" app`).

### API-15: Não buscar dados no cliente (decisão do projeto)
**Fonte:** [SLIDE] APIS p. 10 ("O cliente entra quando a busca depende de interação do usuário"), p. 15 ("Por que não só useEffect: condição de corrida, sem cache e sem retry") + [DECISÃO] DEC-02
**Regra:** O projeto não tem busca disparada pelo cliente. Filtros mudam a URL (ROTA-14) e a página
busca de novo no servidor. Se um dia for preciso buscar no cliente, a decisão tem que ser
registrada (TanStack Query, como o slide sugere), em vez de `useEffect` + `fetch`.
**✅ Certo:** filtro → `router.push('?status=aberta')` → `page.tsx` refaz a busca.
**❌ Errado:** `useEffect(() => { fetch(...) }, [status])` com spinner controlado por `useState`.
**Como verificar:** `rg -n "useEffect|@tanstack|swr" app components` deve retornar vazio.
