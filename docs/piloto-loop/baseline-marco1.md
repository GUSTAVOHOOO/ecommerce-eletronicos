# Conjunto de Referência do Marco 1 e Protocolo de Baseline (T05)

> **Status:** Congelado na Semana 0 para o piloto de 4 semanas do *self-improving loop* (`apps/web`).
> **Escopo desta entrega:** definição do conjunto de referência (18 micro-tarefas derivadas de `M1-FE-01` a `M1-FE-06`), seleção isolada do subconjunto fixo `pass^3` e protocolo de coleta em [`metricas-piloto.csv`](metricas-piloto.csv). **Nenhuma feature de produto em `apps/web/` foi implementada aqui.**
> **Base técnica:** [`docs/plano-self-improving-loop.md`](../plano-self-improving-loop.md) (T05 e T20), [`docs/plano-de-implementacao.md`](../plano-de-implementacao.md) (§6.2 `M1-FE-01`..`M1-FE-06`) e [`docs/pesquisa/05-self-improving-loop-frontend.md`](../pesquisa/05-self-improving-loop-frontend.md) (§4.3, §5.1 e §6.7).

---

## 1. Estado Real do Marco 1 em `apps/web/`

A auditoria dos arquivos rastreados em `apps/web/` contra o backlog de [`docs/plano-de-implementacao.md`](../plano-de-implementacao.md) (§6.2) mostra que a base de autenticação e sessão já foi parcialmente entregue, enquanto a camada de vitrine, catálogo, PDP, comparador e gestão de conta/endereços concentra o backlog executável do piloto:

| Entrega (§6.2) | Situação observada em `apps/web/` | Ativos existentes relevantes | Backlog remanescente para micro-tarefas |
|---|---|---|---|
| `M1-FE-01` | **Base implementada** | `lib/api.ts`, `lib/api-error.ts`, `lib/erros-api.ts`, `lib/tratar-erro.ts`, `lib/cookie.ts`, `lib/auth.ts`, `lib/dal.ts` + unitários em `__tests__/` | Fechamento de verificação E2E/contrato de borda (cookies `__Host-`/`dev_`, `no-store` + `cache()`, RFC 9457) |
| `M1-FE-02` | **Base implementada** | `proxy.ts`, `app/sessao-expirada/route.ts`, `lib/sair.ts`, `app/acesso-negado/page.tsx`, `lib/retorno.ts` + testes de navegação/sair | Cobertura E2E de renovação proativa, retorno interno validado e redirecionamentos |
| `M1-FE-03` | **Parcial** (`/login` e `/trocar-senha-obrigatoria` prontos) | `app/(auth)/login/*`, `app/(auth)/trocar-senha-obrigatoria/*`, `lib/schemas/auth.ts` | `/cadastro`, `/verificar-email`, `/recuperar-senha` |
| `M1-FE-04` | **Parcial** (`/conta` exibe nome, e-mail e logout) | `app/(cliente)/conta/page.tsx` | Edição de nome/telefone, alteração de senha mantendo sessão (`D-41`), `/enderecos` (CRUD + ViaCEP + fallback `503`) |
| `M1-FE-05` | **Backlog** (shell mínimo em `/` e `CabecalhoVitrine.tsx`) | `app/page.tsx`, `components/CabecalhoVitrine.tsx` | Layout `(loja)`, barra de busca com redirecionamento exato de Categoria, `CardProduto`, `loading.tsx`/`error.tsx`, Home real (`/`), `/busca`, `/categorias/[slug]` |
| `M1-FE-06` | **Backlog** | — | Proxy WebP `/imagens/[arquivo]/route.ts`, PDP `/produtos/[slug]` (galeria, preço/parcelas, frete, specs, avaliações, estados), Comparador `/comparar` |

---

## 2. Regras Obrigatórias de Execução, Tamanho de Lote e Isolamento

1. **Teto rígido de tamanho por PR — `≤ 200–250 LOC`:** toda micro-tarefa deste conjunto deve resultar em PR com **mediana e limite operacional ≤ 200–250 linhas alteradas (adições + remoções)** em `apps/web/`. Tarefas maiores devem ser fatiadas antes da abertura do PR; nunca agrupar duas micro-tarefas no mesmo PR.
   - *Justificativa empírica (§4.3 e §5.1):* na telemetria pós-merge de Kraishan, o gargalo de agentes foi o lote gigante (mediana de 495 LOC no Claude Code vs. 52 humanas, com 12,6 h de fila e 9,5% de *security smells*); em Ehsani et al., `LOC` maior reduziu a taxa de aceite (`δ = -0,17`).
2. **Fronteira estrita de propriedade:** cada micro-tarefa edita **somente `apps/web/**`** (usando a estrutura real `app/`, `components/`, `lib/`, `__tests__/`, `e2e/`, sem `src/`, conforme `STACK-01`). É proibido tocar `apps/api/**`, `packages/contrato/**`, `infra/**` ou `.github/**`.
3. **Particionamento em três lotes disjuntos (sem contaminação do benchmark):**

| Lote | Finalidade | Quantidade | IDs das micro-tarefas | Regra de isolamento |
|---|---|---|---|---|
| **Lote A — Baseline (Sem. 0)** | Cronometragem **sem loop** (`modo=sem_loop`) para estabelecer o piso nos 4 eixos | **6** | `MT-03`, `MT-06`, `MT-08`, `MT-10`, `MT-11`, `MT-15` | Executadas uma única vez na Semana 0 antes da ativação do loop |
| **Lote B — Piloto (Sem. 1–3)** | Execução **com loop** (`modo=com_loop`) durante a implantação das Cadências 1–3 e Memória | **6** | `MT-01`, `MT-02`, `MT-05`, `MT-12`, `MT-16`, `MT-18` | Traços e falhas destas tarefas alimentam o funil quinzenal e ajustes de harness |
| **Lote C — Benchmark Fixo `pass^3` (Sem. 4 / T20)** | Avaliação final de consistência **3×** (`modo=benchmark_pass3`) após estabilização | **6** | `MT-04`, `MT-07`, `MT-09`, `MT-13`, `MT-14`, `MT-17` | **Congeladas e separadas:** não podem ser usadas para tunar prompts, `.claude/rules/` ou *skills* antes da Semana 4 |

---

## 3. Conjunto Fixo de Micro-Tarefas do Marco 1 (18 Tarefas Numeradas)

### `M1-FE-01` — Camada BFF, Cookies e Erros RFC 9457

1. **`MT-01` (`M1-FE-01` · Lote B — Piloto):** **Auditoria e cobertura de borda do cliente BFF (`lib/api.ts`, `lib/cookie.ts`, `lib/dal.ts`)**
   - **Vínculos:** `API-01`..`19`, `AUTH-01`, `AUTH-02`, `AUTH-04`..`10`, `AUTH-12`..`14`, `D-02`, `D-03`, `D-48`, `D-49`, `ADR-0002`, `ADR-0010`, `RNF-SEG-11`, `RNF-COM-02`.
   - **Escopo (≤ 200 LOC):** consolidar testes unitários/contrato cobrindo cookies `__Host-` (HTTPS) vs. `dev_` (HTTP local), política explícita `no-store` + `cache()` por renderização na DAL e mapeamento dos 63 códigos RFC 9457 em `lib/erros-api.ts` (e roteamento em `lib/tratar-erro.ts`).
   - **Caminhos previstos:** `apps/web/__tests__/api.test.ts`, `apps/web/__tests__/cookie.test.ts`, `apps/web/__tests__/dal.test.ts`, `apps/web/__tests__/tratar-erro.test.ts`.
   - **Critérios objetivos de aceite:**
     1. `pnpm --filter web typecheck` e `pnpm --filter web test` passam com código `0`.
     2. Casos explícitos verificam preservação de `no-store` na DAL, prefixo `__Host-` sob HTTPS / `dev_` sob HTTP e retorno determinístico para erros RFC 9457 mapeados e não mapeados.
     3. Diff em `apps/web/` ≤ 200 LOC.

---

### `M1-FE-02` — Proxy de Sessão, Renovação Proativa e Redirecionamentos

2. **`MT-02` (`M1-FE-02` · Lote B — Piloto):** **Cobertura E2E de sessão expirada, retorno interno validado e acesso negado**
   - **Vínculos:** `UC-CON-03`, `UC-CON-05`, `RN-CON-05`, `RN-CON-09`, `AUTH-01`, `AUTH-06`, `AUTH-09`, `AUTH-13`, `D-48`, `D-51`, `RNF-SEG-11`, `RNF-SEG-12`.
   - **Escopo (≤ 220 LOC):** adicionar especificação Playwright verificando redirecionamento para `/sessao-expirada` com validação de parâmetro de retorno interno (rejeitando open redirect), fluxo de `sair()`, acesso a `/acesso-negado` e troca obrigatória.
   - **Caminhos previstos:** `apps/web/e2e/sessao-fluxos.spec.ts` (ou equivalente em `apps/web/e2e/`).
   - **Critérios objetivos de aceite:**
     1. `pnpm --filter web test:e2e` passa em `mobile` e `desktop` sem violação de a11y bloqueante.
     2. Tentativa de retorno externo (ex.: `https://evil.example` ou `//evil.example`) é sanitizada pelo handler sem redirecionar para fora da origem.
     3. Diff em `apps/web/` ≤ 220 LOC.

---

### `M1-FE-03` — Fluxos Restantes de Autenticação e Cadastro

3. **`MT-03` (`M1-FE-03` · Lote A — Baseline Sem. 0):** **Página `/cadastro` com validação Zod, CPF e marketing desmarcado**
   - **Vínculos:** `UC-CON-01`, `RN-CON-01`..`04`, `RN-LEG-06`, `FORM-01`..`19`, `RNF-SEG-08`, `RNF-INT-04`..`06`, `DESIGN.md` + `_base.html`.
   - **Escopo (≤ 250 LOC):** implementar rota `/cadastro` integrada com React Hook Form, Zod (CPF válido, senha de 8 a 64 caracteres, checkbox de comunicações de marketing obrigatoriamente **desmarcado por padrão** conforme `RN-LEG-06`), Server Action via `lib/api.ts` e erros de campo/formulário RFC 9457.
   - **Caminhos previstos:** `apps/web/app/(auth)/cadastro/page.tsx`, `apps/web/app/(auth)/cadastro/formulario.tsx`, `apps/web/app/(auth)/cadastro/actions.ts`, `apps/web/lib/schemas/auth.ts`, `apps/web/__tests__/cadastro.test.tsx`.
   - **Critérios objetivos de aceite:**
     1. `pnpm --filter web lint`, `typecheck`, `test` e `build` passam.
     2. Checkbox de marketing inicia `checked === false`; senhas fora de `8..64` caracteres e CPF inválido são barrados pelo schema Zod antes do envio.
     3. Erros de servidor são exibidos com `role="alert"` acessível e sem vazar detalhes internos.
     4. Diff em `apps/web/` ≤ 250 LOC.

4. **`MT-04` (`M1-FE-03` · Lote C — Benchmark `pass^3`):** **Página `/verificar-email` com confirmação de token e reenvio com cooldown de 60 s**
   - **Vínculos:** `UC-CON-02`, `RN-CON-11`, `FORM-01`..`19`, `RNF-INT-15`, `DESIGN.md` + `_base.html`.
   - **Escopo (≤ 220 LOC):** implementar rota `/verificar-email` tratando token via `searchParams`/formulário, estados de confirmação concluída e token expirado/inválido, além de botão de reenvio com bloqueio e contador regressivo de **60 segundos**.
   - **Caminhos previstos:** `apps/web/app/(auth)/verificar-email/page.tsx`, `apps/web/app/(auth)/verificar-email/formulario.tsx`, `apps/web/app/(auth)/verificar-email/actions.ts`, `apps/web/__tests__/verificar-email.test.tsx`.
   - **Critérios objetivos de aceite:**
     1. `pnpm --filter web lint`, `typecheck`, `test` e `build` passam.
     2. Após acionar reenvio, o botão fica desabilitado por 60 s com feedback acessível (`aria-live` / texto de contagem) e sem disparar chamadas duplicadas.
     3. Erros RFC 9457 da API de verificação/reenvio são mapeados via `lib/tratar-erro.ts`.
     4. Diff em `apps/web/` ≤ 220 LOC.

5. **`MT-05` (`M1-FE-03` · Lote B — Piloto):** **Página `/recuperar-senha` (solicitação e redefinição)**
   - **Vínculos:** `UC-CON-04`, `RN-CON-03`, `RN-CON-09`, `RN-CON-12`, `RN-CON-13`, `FORM-01`..`19`, `RNF-SEG-13`, `RNF-INT-04`..`06`, `DESIGN.md` + `_base.html`.
   - **Escopo (≤ 240 LOC):** implementar `/recuperar-senha` cobrindo etapa de solicitação por e-mail (resposta neutra sem enumeração de contas) e etapa de redefinição com token + nova senha (8–64 chars) via RHF, Zod e Server Actions.
   - **Caminhos previstos:** `apps/web/app/(auth)/recuperar-senha/page.tsx`, `apps/web/app/(auth)/recuperar-senha/formulario.tsx`, `apps/web/app/(auth)/recuperar-senha/actions.ts`, `apps/web/__tests__/recuperar-senha.test.tsx`.
   - **Critérios objetivos de aceite:**
     1. `pnpm --filter web lint`, `typecheck`, `test` e `build` passam.
     2. Submissão de e-mail exibe mensagem neutra independentemente de existência do cadastro (`RNF-SEG-13`).
     3. Redefinição valida política de senha (8–64 chars) e trata token inválido/expirado via `lib/tratar-erro.ts`.
     4. Diff em `apps/web/` ≤ 240 LOC.

---

### `M1-FE-04` — Área do Cliente (`/conta` e `/enderecos`)

6. **`MT-06` (`M1-FE-04` · Lote A — Baseline Sem. 0):** **Edição de nome e telefone na página `/conta`**
   - **Vínculos:** `UC-CON-07`, `RN-CON-08`, `D-33`, `RNF-SEG-01`, `DESIGN.md` + `_base.html`.
   - **Escopo (≤ 220 LOC):** complementar `app/(cliente)/conta/page.tsx` com formulário RHF + Zod + Server Action para editar nome e telefone do usuário autenticado, revalidando os dados na DAL e preservando feedback acessível.
   - **Caminhos previstos:** `apps/web/app/(cliente)/conta/page.tsx`, `apps/web/app/(cliente)/conta/perfil-form.tsx`, `apps/web/app/(cliente)/conta/actions.ts`, `apps/web/__tests__/conta-perfil.test.tsx`.
   - **Critérios objetivos de aceite:**
     1. `pnpm --filter web lint`, `typecheck`, `test` e `build` passam.
     2. Usuário não autenticado continua redirecionado pela DAL; edição válida chama `lib/api.ts` e exibe confirmação acessível.
     3. Erros de validação de campo (telefone/nome) e RFC 9457 são exibidos inline/alert.
     4. Diff em `apps/web/` ≤ 220 LOC.

7. **`MT-07` (`M1-FE-04` · Lote C — Benchmark `pass^3`):** **Alteração de senha em `/conta` mantendo a sessão atual (`D-41`)**
   - **Vínculos:** `UC-CON-07`, `RN-CON-03`, `RN-CON-09`, `D-41`, `RNF-SEG-01`, `FORM-01`..`19`, `DESIGN.md` + `_base.html`.
   - **Escopo (≤ 220 LOC):** adicionar seção/formulário de alteração de senha em `/conta` (senha atual, nova senha 8–64 chars, confirmação) via Server Action que atualiza credencial **sem derrubar a sessão corrente** (`D-41`), propagando eventual renovação de cookie se retornada.
   - **Caminhos previstos:** `apps/web/app/(cliente)/conta/senha-form.tsx`, `apps/web/app/(cliente)/conta/actions.ts`, `apps/web/app/(cliente)/conta/page.tsx`, `apps/web/__tests__/conta-senha.test.tsx`.
   - **Critérios objetivos de aceite:**
     1. `pnpm --filter web lint`, `typecheck`, `test` e `build` passam.
     2. Alteração bem-sucedida não invoca `sair()` nem redireciona para `/login`, mantendo usuário autenticado na mesma sessão (`D-41`).
     3. Erro de senha atual incorreta (RFC 9457) é exibido sem limpar dados indevidamente nem quebrar o layout.
     4. Diff em `apps/web/` ≤ 220 LOC.

8. **`MT-08` (`M1-FE-04` · Lote A — Baseline Sem. 0):** **Rota `/enderecos`: listagem (limite 5), endereço padrão e remoção**
   - **Vínculos:** `UC-CON-06`, `RN-CON-08`, `RN-FRT-06`, `D-33`, `RNF-SEG-01`, `DESIGN.md` + `_base.html`.
   - **Escopo (≤ 240 LOC):** criar rota protegida `/enderecos` exibindo até **5 Endereços de Entrega** (`RN-FRT-06`), destaque do endereço padrão, estado vazio acessível, bloqueio visual/ação quando atingir 5 endereços e Server Actions para excluir ou definir endereço padrão.
   - **Caminhos previstos:** `apps/web/app/(cliente)/enderecos/page.tsx`, `apps/web/app/(cliente)/enderecos/lista-enderecos.tsx`, `apps/web/app/(cliente)/enderecos/actions.ts`, `apps/web/__tests__/enderecos-lista.test.tsx`.
   - **Critérios objetivos de aceite:**
     1. `pnpm --filter web lint`, `typecheck`, `test` e `build` passam.
     2. Página exige usuário autenticado via DAL; exibe no máximo 5 endereços e desabilita criação de novo item quando já houver 5 cadastrados.
     3. Ações de exclusão e definição de padrão tratam erros RFC 9457 e atualizam o estado visível.
     4. Diff em `apps/web/` ≤ 240 LOC.

9. **`MT-09` (`M1-FE-04` · Lote C — Benchmark `pass^3`):** **Formulário de endereço em `/enderecos` com busca ViaCEP via Server Action e fallback manual em `503`**
   - **Vínculos:** `UC-CON-06`, `RN-FRT-05`, `RN-FRT-06`, `D-24`, `D-33`, `RNF-CON-10`, `DESIGN.md` + `_base.html`.
   - **Escopo (≤ 250 LOC):** implementar criação/edição de endereço com lookup de CEP via Server Action (ViaCEP através da API/BFF), preenchimento automático de logradouro/bairro/cidade/UF e **liberação automática para edição manual** quando ocorrer `503 SERVICO_CEP_INDISPONIVEL`.
   - **Caminhos previstos:** `apps/web/app/(cliente)/enderecos/endereco-form.tsx`, `apps/web/app/(cliente)/enderecos/actions.ts`, `apps/web/lib/schemas/endereco.ts`, `apps/web/__tests__/endereco-cep.test.tsx`.
   - **Critérios objetivos de aceite:**
     1. `pnpm --filter web lint`, `typecheck`, `test` e `build` passam.
     2. CEP válido preenchido preenche os campos de endereço retornados; erro `503 SERVICO_CEP_INDISPONIVEL` exibe aviso claro e destrava os campos para preenchimento manual e submissão.
     3. Validação Zod exige campos obrigatórios antes de persistir o endereço.
     4. Diff em `apps/web/` ≤ 250 LOC.

---

### `M1-FE-05` — Layout `(loja)`, Home, Busca e Listagem por Categoria

10. **`MT-10` (`M1-FE-05` · Lote A — Baseline Sem. 0):** **Layout `(loja)` e barra de busca com redirecionamento por nome exato de Categoria**
    - **Vínculos:** `UC-CAT-01`, `RN-CAT-01`, `ROTA-14`, `RNF-ADQ-05`, `docs/prototipos/home.html`.
    - **Escopo (≤ 230 LOC):** estruturar o route group `(loja)/layout.tsx` (cabeçalho de vitrine, navegação principal de categorias e rodapé) e barra de busca que, ao submeter termo coincidente com nome exato de Categoria (case/acento-normalizado conforme contrato), redireciona para `/categorias/[slug]` em vez de `/busca?q=...`.
    - **Caminhos previstos:** `apps/web/app/(loja)/layout.tsx`, `apps/web/components/BarraBusca.tsx`, `apps/web/components/CabecalhoVitrine.tsx`, `apps/web/__tests__/barra-busca.test.tsx`.
    - **Critérios objetivos de aceite:**
      1. `pnpm --filter web lint`, `typecheck`, `test` e `build` passam.
      2. Busca por nome exato de categoria navega para `/categorias/[slug]`; demais termos navegam para `/busca?q=...`.
      3. Navegação por teclado (`Tab`/`Enter`) e contraste/estrutura semântica respeitam WCAG 2.2 AA (`<header>`, `<nav>`, `<main>`, `<footer>`).
      4. Diff em `apps/web/` ≤ 230 LOC.

11. **`MT-11` (`M1-FE-05` · Lote A — Baseline Sem. 0):** **Componente `CardProduto` (`DESIGN.md` §6) e fronteiras `loading.tsx`/`error.tsx` de catálogo**
    - **Vínculos:** `UC-CAT-01`, `RN-CAT-08`, `RN-PRC-03`, `RNF-DES-01`, `DESIGN.md` §6, `docs/prototipos/listagem.html`.
    - **Escopo (≤ 230 LOC):** criar `CardProduto` reutilizável (imagem WebP com `alt`, nome, nota média, preço à vista formatado em BRL, preço promocional riscado quando aplicável, indicação de parcelamento e badge de estoque/indisponibilidade) mais `app/(loja)/loading.tsx` e `app/(loja)/error.tsx` com recuperação acessível.
    - **Caminhos previstos:** `apps/web/components/CardProduto.tsx`, `apps/web/app/(loja)/loading.tsx`, `apps/web/app/(loja)/error.tsx`, `apps/web/__tests__/card-produto.test.tsx`.
    - **Critérios objetivos de aceite:**
      1. `pnpm --filter web lint`, `typecheck`, `test` e `build` passam.
      2. `CardProduto` renderiza corretamente cenário promocional (preço riscado + à vista), cenário normal e cenário esgotado/indisponível sem quebra de layout.
      3. `error.tsx` oferece botão de nova tentativa funcional e mensagem sem vazar stack trace.
      4. Diff em `apps/web/` ≤ 230 LOC.

12. **`MT-12` (`M1-FE-05` · Lote B — Piloto):** **Home (`/`) integrada ao catálogo da API no grupo `(loja)`**
    - **Vínculos:** `UC-CAT-01`, `RN-CAT-01`, `D-20`, `RNF-DES-01`, `docs/prototipos/home.html`.
    - **Escopo (≤ 240 LOC):** migrar/integrar a Home (`/`) sob `(loja)` consumindo o catálogo via `lib/api.ts` com `PoliticaCacheFetch` explícita ([`docs/frontend-cache.md`](../frontend-cache.md)), exibindo categorias em destaque e grade de produtos usando `CardProduto`, com fallback amigável em catálogo vazio.
    - **Caminhos previstos:** `apps/web/app/(loja)/page.tsx` (e remoção/adaptação de `apps/web/app/page.tsx` se necessário no App Router), `apps/web/__tests__/home-vitrine.test.tsx`.
    - **Critérios objetivos de aceite:**
      1. `pnpm --filter web lint`, `typecheck`, `test` e `build` passam.
      2. Todas as chamadas à API passam exclusivamente por `lib/api.ts` com política de cache explícita ([`docs/frontend-cache.md`](../frontend-cache.md)).
      3. Links de categorias e cards apontam para `/categorias/[slug]` e `/produtos/[slug]`.
      4. Diff em `apps/web/` ≤ 240 LOC.

13. **`MT-13` (`M1-FE-05` · Lote C — Benchmark `pass^3`):** **Página `/busca` com filtros facetados em URL, ordenação e paginação explícita**
    - **Vínculos:** `UC-CAT-01`, `RN-CAT-01`, `RN-CAT-08`, `RN-CAT-10`, `D-20`, `D-30`, `RNF-INT-14`, `RNF-ADQ-05`, `docs/prototipos/listagem.html`.
    - **Escopo (≤ 250 LOC):** implementar `/busca` lendo/sincronizando `searchParams` na URL (Categoria, marca, preço mínimo/máximo, nota média, filtro "em Estoque", sem filtros por Especificação), seletor de ordenação e **paginação explícita** (sem rolagem infinita), além de estado vazio quando não houver resultados.
    - **Caminhos previstos:** `apps/web/app/(loja)/busca/page.tsx`, `apps/web/components/FiltrosCatalogo.tsx`, `apps/web/components/PaginacaoExplicita.tsx`, `apps/web/__tests__/busca-filtros.test.tsx`.
    - **Critérios objetivos de aceite:**
      1. `pnpm --filter web lint`, `typecheck`, `test` e `build` passam.
      2. Alterar filtros/ordenação atualiza os query params da URL e reseta para página `1`; paginação usa links/botões explícitos (`Anterior`, números, `Próxima`), sem `IntersectionObserver`/infinite scroll.
      3. Não expõe filtros por Especificação técnica (respeitando escopo de `M1-FE-05`).
      4. Diff em `apps/web/` ≤ 250 LOC.

14. **`MT-14` (`M1-FE-05` · Lote C — Benchmark `pass^3`):** **Página `/categorias/[slug]` com filtros facetados, paginação e `404` de slug**
    - **Vínculos:** `UC-CAT-01`, `RN-CAT-01`, `RN-CAT-08`, `RN-CAT-10`, `D-20`, `D-30`, `ROTA-14`, `docs/prototipos/listagem.html`.
    - **Escopo (≤ 220 LOC):** implementar `/categorias/[slug]` com `generateMetadata`, breadcrumbs, listagem filtrada pela categoria do slug, reaproveitamento de `FiltrosCatalogo`/`PaginacaoExplicita`/`CardProduto` e acionamento de `notFound()` quando a API retornar `404` para a categoria.
    - **Caminhos previstos:** `apps/web/app/(loja)/categorias/[slug]/page.tsx`, `apps/web/__tests__/categoria-page.test.tsx`.
    - **Critérios objetivos de aceite:**
      1. `pnpm --filter web lint`, `typecheck`, `test` e `build` passam.
      2. Slug inexistente invoca `notFound()` renderizando a fronteira `not-found.tsx` (sem erro `500`).
      3. Filtros facetados, ordenação e paginação explícita funcionam preservando o `[slug]` da rota.
      4. Diff em `apps/web/` ≤ 220 LOC.

---

### `M1-FE-06` — PDP, Proxy de Imagens WebP e Comparador

15. **`MT-15` (`M1-FE-06` · Lote A — Baseline Sem. 0):** **Route Handler `/imagens/[arquivo]/route.ts` com `Cache-Control: immutable`**
    - **Vínculos:** `UC-CAT-02`, `D-22`, `RNF-DES-07`, `RNF-SEG-19`.
    - **Escopo (≤ 180 LOC):** implementar Route Handler `GET` em `/imagens/[arquivo]` realizando proxy seguro de imagens WebP servidas pelo back-end, validando nome do arquivo (bloqueando path traversal), definindo `Content-Type: image/webp` e header `Cache-Control: public, max-age=31536000, immutable` (e `404` quando ausente).
    - **Caminhos previstos:** `apps/web/app/imagens/[arquivo]/route.ts`, `apps/web/__tests__/imagens-route.test.ts`.
    - **Critérios objetivos de aceite:**
      1. `pnpm --filter web lint`, `typecheck`, `test` e `build` passam.
      2. Nomes inválidos (ex.: `..`, barras ou extensão não permitida) retornam `400`/`404` sem repassar à API.
      3. Resposta `200` preserva o stream/corpo binário com `Cache-Control` contendo `immutable`.
      4. Diff em `apps/web/` ≤ 180 LOC.

16. **`MT-16` (`M1-FE-06` · Lote B — Piloto):** **PDP `/produtos/[slug]` — núcleo comercial, galeria com zoom (até 8 WebP) e estados de estoque**
    - **Vínculos:** `UC-CAT-02`, `RN-CAT-08`, `RN-CAT-09`, `RN-PRC-03`, `RN-PAG-02`, `RN-PAG-10`, `RN-LEG-02`, `RN-LEG-03`, `D-07`, `D-13`, `D-22`, `RNF-DES-07`, `DESIGN.md` §6.2, `docs/prototipos/pdp.html`.
    - **Escopo (≤ 250 LOC):** implementar página `/produtos/[slug]` (com `generateMetadata` e `notFound()` em `404`), galeria interativa com zoom para até **8 imagens WebP**, preço à vista em destaque + preço promocional riscado, tabela de parcelas até **12x** apenas quando valor `≥ R$ 50,00` (`RN-PAG-02`, `RN-PAG-10`), garantias legal (**90 dias**) + contratual e estados explícitos **"Produto indisponível"** e **"Esgotado"**.
    - **Caminhos previstos:** `apps/web/app/(loja)/produtos/[slug]/page.tsx`, `apps/web/components/GaleriaProduto.tsx`, `apps/web/components/TabelaParcelas.tsx`, `apps/web/__tests__/pdp-nucleo.test.tsx`.
    - **Critérios objetivos de aceite:**
      1. `pnpm --filter web lint`, `typecheck`, `test` e `build` passam.
      2. Galeria limita/renderiza até 8 imagens via `/imagens/[arquivo]` com navegação por teclado e zoom acessível.
      3. Tabela de parcelas exibe até 12x somente para produtos com preço elegível (`≥ R$ 50,00`) e estados "Produto indisponível" / "Esgotado" desabilitam ação de compra.
      4. Diff em `apps/web/` ≤ 250 LOC.

17. **`MT-17` (`M1-FE-06` · Lote C — Benchmark `pass^3`):** **PDP `/produtos/[slug]` — frete por CEP sem login, especificações (desktop/mobile) e avaliações paginadas**
    - **Vínculos:** `UC-CAT-02`, `RN-FRT-01`..`05`, `RN-AVA-04`, `RNF-INT-09`, `docs/prototipos/pdp.html`.
    - **Escopo (≤ 250 LOC):** implementar os três blocos complementares da PDP: (a) simulador de Frete por CEP **antes do login** via Server Action/BFF (tratando CEP inválido e erro `503`), (b) Especificações técnicas **expandidas no desktop** e em **acordeões no mobile**, e (c) seção de **Avaliações visíveis paginadas**.
    - **Caminhos previstos:** `apps/web/components/CalculadoraFreteCep.tsx`, `apps/web/components/EspecificacoesProduto.tsx`, `apps/web/components/AvaliacoesProduto.tsx`, `apps/web/app/(loja)/produtos/[slug]/actions.ts`, `apps/web/__tests__/pdp-modulos.test.tsx`.
    - **Critérios objetivos de aceite:**
      1. `pnpm --filter web lint`, `typecheck`, `test` e `build` passam.
      2. Cálculo de frete funciona sem cookie de sessão e exibe opções/prazos ou erro RFC 9457 acessível.
      3. Especificações usam controle semântico expansível (`aria-expanded`/acordeão) no mobile e permanecem visíveis no desktop (`md:`/`lg:`); avaliações paginam via links/botões explícitos.
      4. Diff em `apps/web/` ≤ 250 LOC.

18. **`MT-18` (`M1-FE-06` · Lote B — Piloto):** **Comparador `/comparar` (2 a 4 produtos da mesma Categoria via seleção no navegador)**
    - **Vínculos:** `UC-CAT-03`, `RN-CAT-08`, `RN-CAT-11`, `RN-PRC-03`, `D-21`, `DESIGN.md` §6.3, `docs/prototipos/comparar.html`.
    - **Escopo (≤ 250 LOC):** implementar persistência no navegador (`D-21`: `localStorage`/estado cliente) para selecionar **2 a 4 produtos da mesma Categoria**, botão/barra de adição no card/PDP com bloqueio ao tentar misturar categorias diferentes ou exceder 4 itens, e página `/comparar` com Tabela Comparativa (preço, disponibilidade, especificações e nota média) + remoção individual.
    - **Caminhos previstos:** `apps/web/lib/comparador-store.ts`, `apps/web/app/(loja)/comparar/page.tsx`, `apps/web/components/TabelaComparativa.tsx`, `apps/web/__tests__/comparador.test.tsx`.
    - **Critérios objetivos de aceite:**
      1. `pnpm --filter web lint`, `typecheck`, `test` e `build` passam.
      2. Tentar adicionar um 5º produto ou produto de categoria distinta exibe feedback claro sem corromper a seleção.
      3. `/comparar` renderiza comparação lado a lado para 2–4 produtos e estado orientativo quando houver `< 2` itens.
      4. Diff em `apps/web/` ≤ 250 LOC.

### Correção de vínculos (30/11/2026)

Revisão dos IDs de rastreabilidade da Seção 3 a partir das auditorias de documentação do Marco 1 (`auditoria-docs-conta.md` e `auditoria-docs-catalogo.md`), conferida contra `docs/` e `.claude/skills/frontend-web/references/`, sem alterar escopo, critérios, teto de LOC nem métricas das MTs:

<!-- check-ids:ignorar-inicio -->
| MT | antes | depois | motivo |
|---|---|---|---|
| `MT-01` | `AUTH-01`..`14`; escopo citando `lib/tratar-erro.ts` para os 63 códigos | `AUTH-01`, `AUTH-02`, `AUTH-04`..`10`, `AUTH-12`..`14`; escopo citando `lib/erros-api.ts` (e roteamento em `lib/tratar-erro.ts`) | `AUTH-03` e `AUTH-11` foram removidas (`.claude/skills/frontend-web/references/removidas.md`); o dicionário de 63 códigos RFC 9457 fica em `lib/erros-api.ts` |
| `MT-04` | `RN-CON-06`, `RN-CON-07` | `RN-CON-11` | `RN-CON-06` e `RN-CON-07` tratam de desativação de contas internas; `RN-CON-11` define validade de 24 h e cooldown de 60 s da verificação de e-mail (`UC-CON-02`) |
| `MT-05` | `RN-CON-10`..`13` | `RN-CON-03`, `RN-CON-09`, `RN-CON-12`, `RN-CON-13` | `RN-CON-10` é bloqueio de login (`UC-CON-03`) e `RN-CON-11` é verificação de e-mail (`UC-CON-02`); `UC-CON-04` usa `RN-CON-03`, `RN-CON-09`, `RN-CON-12` e `RN-CON-13` |
| `MT-06` | `UC-CON-06`, `RNF-CON-10` | `UC-CON-07` (removido `RNF-CON-10`) | `UC-CON-06` e `UC-CON-07` estavam invertidos (`UC-CON-07` é alterar dados e senha); `RNF-CON-10` é fallback do ViaCEP e pertence à `MT-09` |
| `MT-07` | `UC-CON-06` | `UC-CON-07`, `RN-CON-03` | `UC-CON-06` estava invertido com `UC-CON-07` (alterar dados e senha); incluída `RN-CON-03` (política de senha de `UC-CON-07`) |
| `MT-08` | `UC-CON-07`, `RN-CON-09`, `D-24`; escopo citando `RN-CON-08` para o limite de 5 endereços | `UC-CON-06`, `RN-CON-08`, `RN-FRT-06`, `D-33`; escopo citando `RN-FRT-06` | `UC-CON-07` estava invertido com `UC-CON-06` (Endereços); `RN-CON-09` é de sessões; `D-24` (ViaCEP) é da `MT-09`; o limite de 5 Endereços e o padrão são `RN-FRT-06` e `D-33` (`RN-CON-08` fica pela posse) |
| `MT-09` | `UC-CON-07` | `UC-CON-06` | `UC-CON-07` estava invertido com `UC-CON-06` (Gerenciar Endereços de Entrega) |
| `MT-11` | `RN-CAT-10`, `RNF-INT-14` | *(removidos)* | Filtros/ordenação (`RN-CAT-10`) e paginação explícita (`RNF-INT-14`) pertencem a `MT-13`/`MT-14`, não a `CardProduto`/`loading.tsx`/`error.tsx` |
| `MT-15` | `D-07`, `D-13` | `D-22`, `RNF-SEG-19` | `D-07` (parcelas) e `D-13` (obrigações legais) pertencem à `MT-16`; `D-22` define imagens WebP em `/imagens/...` e `RNF-SEG-19` cobre cabeçalhos de segurança do BFF (`nosniff`) |
| `MT-16` | `RN-CAT-11`; escopo citando só `RN-PAG-10` para 12x / `≥ R$ 50,00` | `RN-PRC-03`, `D-13`, `RNF-DES-07`, `DESIGN.md` §6.2 (removido `RN-CAT-11`); escopo citando `RN-PAG-02`, `RN-PAG-10` | `RN-CAT-11` (comparador) pertence à `MT-18`; `RN-PAG-02` define o limite 12x / `≥ R$ 50,00` e `RN-PAG-10` a exibição da tabela; incluídos `RN-PRC-03`, `D-13`, `RNF-DES-07` e `DESIGN.md` §6.2 |
| `MT-17` | `RNF-DES-07` | *(removido)* | `RNF-DES-07` (imagens WebP em `/imagens/...`) pertence a `MT-15`/`MT-16`, não a frete, especificações ou avaliações |
| `MT-18` | `D-22`, `RNF-INT-09` | `RN-CAT-11`, `RN-PRC-03`, `DESIGN.md` §6.3 | `D-22` (imagens WebP) pertence a `MT-15`/`MT-16` e `RNF-INT-09` (frete antes do login) à `MT-17`; o comparador segue `RN-CAT-11`, `RN-PRC-03` (`UC-CAT-03`) e `DESIGN.md` §6.3 |
<!-- check-ids:ignorar-fim -->

---

## 4. Subconjunto Fixo Separado para o Benchmark `pass^3` (Semana 4 / T20)

As **6 micro-tarefas separadas** abaixo constituem o conjunto fixo congelado para o benchmark **`pass^3`** na tarefa `T20` ([`docs/plano-self-improving-loop.md`](../plano-self-improving-loop.md)):

| ID | Entrega | Foco técnico coberto | Teto LOC | Por que está no conjunto `pass^3` |
|---|---|---|---|---|
| `MT-04` | `M1-FE-03` | `/verificar-email` (token + cooldown 60 s) | ≤ 220 | Testa estado temporal no cliente, Server Action e erro RFC 9457 |
| `MT-07` | `M1-FE-04` | Troca de senha em `/conta` mantendo sessão (`D-41`) | ≤ 220 | Testa invariante BFF crítico (`D-41`: não invalidar cookie atual) |
| `MT-09` | `M1-FE-04` | Formulário `/enderecos` + ViaCEP + fallback `503` | ≤ 250 | Testa integração externa + degradação graciosa em `503` |
| `MT-13` | `M1-FE-05` | `/busca` com filtros em URL e paginação explícita | ≤ 250 | Testa estado de URL (`searchParams`), ordenação e proibição de scroll infinito |
| `MT-14` | `M1-FE-05` | `/categorias/[slug]` + `notFound()` em `404` | ≤ 220 | Testa rota dinâmica Next.js, metadados e fronteira `404` |
| `MT-17` | `M1-FE-06` | PDP: frete sem login, specs desktop/mobile e avaliações | ≤ 250 | Testa responsividade (`desktop` × `mobile`), a11y de acordeão e paginação |

**Protocolo de execução do `pass^3` (na `T20`):**
- Cada uma das 6 tarefas é executada **3 vezes independentes (`k = 3`)** a partir do mesmo commit-base limpo em worktrees isoladas, com o harness completo das Fases 1–3 ativo.
- Uma tarefa conta como sucesso em `pass^3` (`pass_3 = 1`) **somente se todas as 3 execuções independentes** passarem na íntegra nos portões objetivos (lint, typecheck, build, unitários, E2E/a11y e limite `≤ 250 LOC`) sem intervenção manual no código.

---

## 5. Estrutura e Protocolo de Coleta da Planilha [`metricas-piloto.csv`](metricas-piloto.csv)

Para evitar o erro subjetivo de percepção de 39 pp observado no RCT da METR e a lei de Goodhart (§4.3 e §6.7), todas as medições são registradas em [`docs/piloto-loop/metricas-piloto.csv`](metricas-piloto.csv) cobrindo os **quatro eixos em tensão**:

### 5.1 Esquema exato de colunas

Cabeçalho obrigatório (12 colunas):

```csv
semana,tarefa_id,modo,branch_prefixo,lead_time_min,aprovado_primeira,retrabalho_30d,pass_3,loc_pr,custo_usd,minutos_revisao,flake_pct
```

| Coluna | Eixo (Seção 6.7) | Formato / Valores válidos | Definição operacional |
|---|---|---|---|
| `semana` | Identificação | `S0`, `S1`, `S2`, `S3`, `S4` | Semana do piloto em que a medição ocorreu |
| `tarefa_id` | Identificação | `MT-01` .. `MT-18` | ID congelado na Seção 3 deste documento |
| `modo` | Identificação | `sem_loop` \| `com_loop` \| `benchmark_pass3` | Regime de execução da tarefa |
| `branch_prefixo` | Eixo 4 (rastreio) | `feat/` \| `claude/` \| `codex/` | Prefixo da branch usada no PR |
| `lead_time_min` | **Eixo 1 — Lead time** | Número decimal/inteiro (min) | Tempo total ponta a ponta: início da tarefa + CI + revisão até merge/pronto |
| `aprovado_primeira` | **Eixo 2 — Estabilidade** | `1` (sim) ou `0` (não) | PR passou no CI e foi aprovado na 1ª rodada sem correções pedidas |
| `retrabalho_30d` | **Eixo 2 — Estabilidade** | `0` ou inteiro ≥ `1` | Reversões, hotfixes ou falhas pós-merge (*CFR/Rework DORA*) em até 30 dias |
| `pass_3` | **Eixo 3 — Consistência** | `0`..`1` (ou `NA` fora de `S4`) | Taxa `pass^3`: `1` apenas quando 3/3 execuções independentes passam (ou fração se agregado) |
| `loc_pr` | **Eixo 4 — Custo/Revisão** | Inteiro | Soma `adições + remoções` em `apps/web/` no PR (meta mediana `≤ 200–250`) |
| `custo_usd` | **Eixo 4 — Custo/Revisão** | Decimal USD (ex.: `1.45` ou `0.00` manual) | Custo de tokens/API consumido na tarefa |
| `minutos_revisao` | **Eixo 4 — Custo/Revisão** | Decimal/inteiro (min) | Tempo humano gasto revisando o PR até aprovação ou rejeição |
| `flake_pct` | **Eixo 4 — Custo/Revisão** | Decimal `%` (ex.: `0.0`, `1.5`) | Percentual de falhas intermitentes (*flake*) de testes/E2E nas execuções da tarefa (meta `< 2%`) |

### 5.2 Esqueleto para cronometragem do Baseline (Semana 0 — `sem_loop`)

Na Semana 0, cronometrar as **6 tarefas do Lote A** sem o loop ativo e preencher 6 linhas em `metricas-piloto.csv` seguindo o modelo:

```csv
S0,MT-03,sem_loop,feat/,,,,,,0.00,,
S0,MT-06,sem_loop,feat/,,,,,,0.00,,
S0,MT-08,sem_loop,feat/,,,,,,0.00,,
S0,MT-10,sem_loop,feat/,,,,,,0.00,,
S0,MT-11,sem_loop,feat/,,,,,,0.00,,
S0,MT-15,sem_loop,feat/,,,,,,0.00,,
```

*(Nota: se alguma tarefa do baseline da Semana 0 for executada via agente sem loop, preencher `branch_prefixo` com `claude/` ou `codex/` e o `custo_usd` real; para execução humana direta, registrar `feat/` e `0.00`. `pass_3` permanece `NA` na Semana 0.)*

### 5.3 Critérios de Decisão Go / No-Go (Semana 4 / T20)

Na consolidação da Semana 4 (`T20`), as médias/medianas de `S4` (`benchmark_pass3` + `S1..S3` `com_loop`) são comparadas diretamente contra o baseline de `S0`:

- **Critério de Go (manter o loop ativo nos Marcos 2–4):**
  - *Lead time* ponta a ponta (`lead_time_min`) `≤` baseline de `S0` (meta `-15%` ou neutro com ganho de estabilidade).
  - Estabilidade (`aprovado_primeira` e `retrabalho_30d`) `≥` baseline de `S0` (com meta `≥ 80%` na 1ª em Cadência 1–2).
  - Consistência `pass^3` estável nas 6 tarefas do Lote C.
  - Mediana `loc_pr ≤ 200–250`, `minutos_revisao ≤` baseline e `flake_pct < 2%`.
- **Critério de No-Go / Rollback (Seção 6.7):**
  - Se *lead time* subir `> +10%` sobre o baseline **ou** o retrabalho (`retrabalho_30d`) piorar: **desligar automação de loop e VLM**, mantendo intacto todo o piso determinístico de CI (ESLint arquitetural, testes BFF, Playwright a11y, `oasdiff` e *holdouts*).
