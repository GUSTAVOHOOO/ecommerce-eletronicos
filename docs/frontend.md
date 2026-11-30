# Guia do Front-end e BFF (`apps/web`) — Fase 1

Guia normativo de arquitetura, contrato e operação para o desenvolvimento de `apps/web` (Next.js 16 App Router) atuando como **Backend for Frontend (BFF)** da API REST NestJS (`/v1`, OpenAPI 3.1). Projetado para permitir que o desenvolvedor front-end trabalhe em paralelo e sem bloqueios com o desenvolvedor back-end desde o primeiro dia (`ADR-0001`, `ADR-0002`, `ADR-0004`).

Os termos de domínio seguem rigorosamente o [`GLOSSARY.md`](../GLOSSARY.md). As fundamentações técnicas e de experiência do usuário estão documentadas em [`05-frontend-bff.md`](pesquisa/05-frontend-bff.md) e [`01-ux-telas.md`](pesquisa/01-ux-telas.md). As próximas fases da sequência imediata (Fases 2 e 3, executadas logo após a Fase 1) estão detalhadas em [`pre-implementacao.md`](pre-implementacao.md).

---

## 1. Objetivo, Premissas e Stack Travada (`apps/web`)

### 1.1 Premissas inegociáveis

1. **Fronteira única de API (`ADR-0002`, `AUTH-12`):** o navegador nunca chama a API NestJS diretamente e nunca acessa JWT ou token de renovação. Toda chamada a `/v1` parte do servidor Next.js (`lib/api.ts` com `import 'server-only'`). Não existe `NEXT_PUBLIC_API_URL` (`API-08`).
2. **Contrato antes do código (`ADR-0001`, `ADR-0004`):** `packages/contrato/openapi.yaml` é a fonte única da verdade. Os tipos de requisição e resposta vêm de `openapi-typescript`, e a validação de runtime na borda do BFF usa Zod 4 (`API-04`).
3. **A página decide o que mostrar; a API decide o que é permitido (`AUTH-04`, `AUTH-05`):** toda rota privada e toda Server Action privada verificam sessão e papel na DAL antes de agir, sabendo que a API NestJS revalida tudo por requisição (`D-49`, `RNF-SEG-02`).
4. **Idioma e moeda (`D-37`, `RNF-ADQ-01`, `RNF-ADQ-06`):** somente `pt-BR` e `BRL`. Valores monetários chegam da API em centavos inteiros (`*Centavos`) e são formatados em `lib/formatar.ts`. Datas chegam em ISO 8601 UTC e são exibidas em `America/Sao_Paulo`.
5. **Mobile-first e acessibilidade (`D-35`, `D-37`, [`01-ux-telas.md`](pesquisa/01-ux-telas.md)):** layout desenhado a partir de `360 px`, alvos de toque de `48×48 px` com `8 px` de espaçamento e conformidade **WCAG 2.2 nível AA** validada continuamente com `@axe-core/playwright` e roteiro manual de teclado.

### 1.2 Stack travada (`STACK-01` a `STACK-06`)

| Camada | Tecnologia travada | Configuração obrigatória e regras |
|---|---|---|
| **Framework** | Next.js 16 (App Router) | TypeScript estrito, Tailwind CSS v4, ESLint (`"lint": "eslint"`, sem `next lint`), Turbopack, alias `@/*`, **sem pasta `src/`** (`STACK-01`). |
| **Interface e primitivas** | `shadcn/ui` sobre **Base UI** (`@base-ui/react`) | Inicializado via `npx shadcn@latest init -b base -t next` (`STACK-02`). Visual customizado sobre os tokens do projeto preservando API e acessibilidade Base UI (`DEC-11`). |
| **Formulários e validação** | React Hook Form + `@hookform/resolvers ^3.10+` + **Zod 4** | Mesmo schema Zod 4 em `lib/schemas/` validando no cliente (`zodResolver`) e no servidor (`safeParse`), com `moduleResolution: "bundler"` no `tsconfig.json` (`STACK-03`, `FORM-01`, `FORM-17`). |
| **Contrato HTTP** | `fetch` nativo + tipos de `@loja/contrato` (`openapi-typescript`) | Centralizado em `lib/api.ts` (`API-17`, `DEC-01`) com validação de ambiente na subida via `instrumentation.ts` e `lib/env.ts` (`PROD-01`). |
| **Segurança de servidor** | `server-only` | Obrigatório no topo de `lib/api.ts`, `lib/auth.ts`, `lib/dal.ts` e serviços de `lib/<recurso>.ts` (`AUTH-12`, `STACK-06`). |
| **Testes** | Vitest + Testing Library (`__tests__/`) e Playwright + `@axe-core/playwright` (`e2e/`) | Scripts mínimos no `package.json`: `dev`, `build`, `start`, `lint`, `test`, `test:run`, `e2e` (`STACK-01`, `DEC-06`, `PROD-08`, `PROD-11`, `D-38`). |
| **Orçamento de desempenho (`STACK-06`)** | `@lhci/cli` (`devDependency` exclusiva de `apps/web`, `lighthouserc.cjs`) | Adição formal aprovada via `STACK-06` (`T13`, sem impacto em `apps/api`): roda somente em `verify:main` (nunca em `verify:tarefa`), sobre `next start` na porta `3100` com `upload.target: 'filesystem'` em `apps/web/.lighthouseci/` (sem upload externo), `aggregationMethod: 'median'`, `error` em `resource-summary:script:size` (bytes, `pessimistic`) e `CLS <= 0.1`, e `warn` em `LCP <= 2500 ms` e `TBT <= 200 ms`. |

### 1.3 Tecnologias e padrões explicitamente proibidos

Qualquer biblioteca fora da lista base de `STACK-06` exige decisão formal prévia antes do `pnpm add`. Em particular, são **proibidos** em `apps/web`:

- **Axios (`DEC-01`):** toda chamada HTTP usa `fetch` nativo em `lib/api.ts` para integrar com cache e revalidação do Next.js.
- **TanStack Query e SWR (`DEC-02`, `API-15`):** não há busca de dados via `useEffect` + `fetch` no navegador; leituras acontecem em Server Components.
- **Zustand, Redux e `createContext` para estado global (`DEC-07`):** o dado global é a sessão autenticada, lida no servidor por `verificarSessao()` e repassada por props. A seleção efêmera de comparação de Produtos (até 4 itens, `D-21`) usa URL (`?ids=...`) ou `sessionStorage` apenas para IDs públicos de Produto, nunca credenciais.
- **`cacheComponents`, `partialPrefetching`, `reactCompiler` e flags `experimental.*` (`DEC-10`):** o cache é explícito por chamada `fetch` (ver seção 10.1). Isso inclui manter `experimental.testProxy` desativado em `next.config.ts`: a injeção determinística de falhas HTTP no BFF (`401`, `403`, `404`, `429`, `500` e indisponibilidade) usa o stub *stateful* (`apps/web/e2e/mocks/stub-api.mjs` com `POST /__cenario` e `POST /__reset` em `test.beforeEach`) atrás de `prism proxy --errors`, preservando a validação do contrato OpenAPI 3.1 sem flags experimentais do Next.js.
- **Bibliotecas alternativas de formulário/UI/auth (`STACK-02`, `STACK-03`, `STACK-06`):** proibido instalar `yup`, `formik`, `valibot`, `@radix-ui/*`, `jose`, `next-auth` ou chamar `middleware.ts` em vez de `proxy.ts`.
- **Token no navegador (`AUTH-02`, `AUTH-12`):** proibido `localStorage`/`sessionStorage`/`document.cookie` para sessão, bem como retornar token em props, Server Actions ou logs.

---

## 2. Arquitetura do BFF e Fronteiras de Execução

O Next.js 16 divide a execução no servidor em quatro fronteiras com responsabilidades distintas. Nenhuma responsabilidade pode vazar entre fronteiras.

```mermaid
flowchart LR
    NAV["Navegador (HTML, RSC, EventSource)"]
    PROXY["proxy.ts (Node.js runtime: nonce CSP, checagem otimista de cookie, renovacao proativa)"]
    RSC["Server Components + DAL (server-only, lib/dal.ts, lib/api.ts)"]
    ACT["Server Actions (actions.ts: Origin CSRF nativo, Zod 4, mutacoes, cookies)"]
    RH["Route Handlers (route.ts: SSE proxy, upload multipart, /sessao-expirada, /imagens)"]
    API["API REST NestJS (/v1: Bearer JWT, RBAC, PostgreSQL 18)"]

    NAV -- "GET/POST HTTPS + cookies __Host-" --> PROXY
    PROXY -- "requestHeaders (x-nonce, CSP) + cookies renovados" --> RSC
    PROXY -- "POST Server Action" --> ACT
    PROXY -- "GET SSE / POST upload / GET imagens" --> RH

    RSC -- "fetch direto (Bearer JWT, X-Correlation-Id)" --> API
    ACT -- "fetch direto (Bearer JWT, Idempotency-Key, X-Correlation-Id)" --> API
    RH -- "fetch streaming/direto (Bearer JWT, Last-Event-ID)" --> API

    API -- "JSON / Problem Details RFC 9457 / text-event-stream" --> RSC
    API -- "JSON / Problem Details RFC 9457" --> ACT
    API -- "text-event-stream / binario WebP / JSON" --> RH
```

### 2.1 Papel exato de cada fronteira

O cliente HTTP do BFF limita respostas JSON a 1 MiB e aguarda até 15 segundos. O encaminhamento de IP fica desativado por padrão. Com `BFF_TRUST_INGRESS_CLIENT_IP=true`, o servidor aceita um único IP de `X-Ingress-Client-IP`, que deve ser sobrescrito pelo proxy de entrada controlado. O Next deve receber tráfego externo pelo proxy. A API recebe esse IP em `X-Forwarded-For` com `X-BFF-Proxy-Secret`.

| Fronteira | Pode ler cookies? | Pode gravar/apagar cookies? | Proteção CSRF | Responsabilidade exata em `apps/web` |
|---|---|---|---|---|
| **`proxy.ts`** | Sim (`request.cookies`) | Sim (`response.cookies`) | Manual | 1) Gerar nonce CSP por requisição (`PROD-03`); 2) checagem otimista de presença de cookie em rotas privadas (`AUTH-01`), redirecionando sem cookie para `/login?retorno=...`; 3) renovação proativa de sessão quando o JWT de acesso está ausente/expirado e existe `__Host-renovacao`. **Nunca** é autoridade final de autenticação nem de papel. |
| **Server Components + DAL (`lib/dal.ts`, `lib/api.ts`, `lib/<recurso>.ts`)** | Sim (`await cookies()`) | **Não** (proibido durante renderização/streaming) | Somente leitura (`GET`) | Executar `verificarSessao()`/`exigirPapel()` memoizado com `cache()` (`AUTH-04`), buscar dados diretamente na API NestJS via `lib/api.ts` (`API-05`, `API-17`), validar respostas com Zod (`API-04`), filtrar escopo no servidor (`AUTH-07`) e entregar DTOs mínimos aos Client Components (`AUTH-12`). |
| **Server Actions (`actions.ts`)** | Sim (`await cookies()`) | Sim (`await cookies()`) | **Nativa** (`POST` + `Origin` vs `Host`) | Toda mutação de estado JSON/formulário (`AUTH-14`), login/logout/cadastro (`AUTH-08`, `AUTH-09`), validação de sessão/papel na linha 1 (`AUTH-05`), validação Zod 4 (`FORM-17`), geração/envio de `Idempotency-Key` (`ADR-0007`) e revalidação (`updateTag`/`revalidateTag`/`revalidatePath`) antes de `redirect()`. |
| **Route Handlers (`route.ts`)** | Sim (`await cookies()`) | Sim (`cookies()` / `Set-Cookie`) | **Manual obrigatória** em `POST` | Restrito exclusivamente a quatro casos técnicos: 1) `/sessao-expirada` (`AUTH-13`); 2) proxy SSE `/api/notificacoes/stream` (`ADR-0006`); 3) upload `multipart/form-data` `/api/admin/produtos/[id]/imagens` (`RN-CAT-06`); 4) proxy de imagens WebP `/imagens/[arquivo]` (`D-22`). |

### 2.2 Regra crítica: Server Components nunca chamam Route Handlers locais

Server Components devem chamar diretamente os módulos de `lib/<recurso>.ts` (que usam `lib/api.ts` apontando para a API NestJS). **É proibido** um Server Component executar `fetch('/api/...')` contra um Route Handler do próprio Next.js:

- introduz salto HTTP desnecessário em runtime e perde propagação natural de cookies e contexto;
- quebra o pré-render durante `next build` porque o servidor Next.js não está escutando na porta;
- duplica lógica de autenticação fora da DAL (`lib/dal.ts`).

De forma complementar, `layout.tsx` **não** executa bloqueio de acesso (`AUTH-10`): o layout pode ler dados do Usuário para exibir nome e menu, mas cada `page.tsx` privada chama `verificarSessao()` ou `exigirPapel()` em sua primeira linha (`AUTH-04`).

---

## 3. Estrutura de Pastas de `apps/web`

Estrutura alinhada a `STACK-05` e `DEC-08` (português sem acentos em rotas, pastas e identificadores de domínio; inglês apenas nas convenções impostas pelo framework e bibliotecas).

```text
apps/web/
├── proxy.ts                              # Nonce CSP (PROD-03), checagem otimista de cookie (AUTH-01) e renovacao proativa
├── instrumentation.ts                    # Valida lib/env.ts na subida do servidor (PROD-01) e captura onRequestError (PROD-05)
├── next.config.ts                        # headers() de seguranca (PROD-02); SEM cacheComponents/reactCompiler/experimental (DEC-10)
├── components.json                       # Configuracao shadcn/ui com base "base" (STACK-02)
├── tsconfig.json                         # strict, moduleResolution: "bundler", noUncheckedIndexedAccess: true, alias @/*
├── app/
│   ├── layout.tsx                        # <html lang="pt-BR">, next/font, metadata base, wrapper .root (isolation: isolate)
│   ├── globals.css                       # Tailwind v4, @import "shadcn/tailwind.css", body { position: relative; }, tokens
│   ├── not-found.tsx                     # 404 global em pt-BR
│   ├── error.tsx                         # Erro recuperavel com botao "Tentar de novo" (API-11)
│   ├── global-error.tsx                  # Erro fatal de layout raiz (PROD-05)
│   ├── robots.ts                         # Bloqueia indexacao de /checkout, /pedidos, /conta, /enderecos, /lista-desejos, /avaliacoes, /notificacoes, /admin, /operacao, /api (PROD-04)
│   ├── sitemap.ts                        # Sitemap dinamico de Home, Categorias e Produtos ativos (PROD-04)
│   ├── sessao-expirada/
│   │   └── route.ts                      # GET: apaga cookies de sessao, valida origin e redireciona a /login?expirou=1 (AUTH-13)
│   ├── acesso-negado/
│   │   └── page.tsx                      # Tela 403 amigavel sem experimental.authInterrupts (AUTH-06)
│   ├── imagens/
│   │   └── [arquivo]/
│   │       └── route.ts                  # GET: repassa GET /v1/imagens/{arquivo} com Cache-Control imutavel (D-22)
│   ├── api/
│   │   ├── notificacoes/
│   │   │   └── stream/
│   │   │       └── route.ts              # GET: proxy SSE (ADR-0006, Last-Event-ID, AbortSignal, heartbeat)
│   │   └── admin/
│   │       └── produtos/
│   │           └── [id]/
│   │               └── imagens/
│   │                   └── route.ts      # POST: upload multipart streaming ate 5 MB com checagem manual de Origin (RN-CAT-06)
│   ├── (loja)/                           # Area publica + Visitante/Cliente (cabecalho, busca, sino se logado, rodape legal)
│   │   ├── layout.tsx
│   │   ├── page.tsx                      # Home (vitrines, Promocoes, Categorias)
│   │   ├── loading.tsx
│   │   ├── busca/                        # Busca full-text, filtros e ordenacao na URL (UC-CAT-01)
│   │   ├── categorias/
│   │   │   └── [slug]/                   # Listagem por Categoria/Subcategoria com facetas (UC-CAT-01)
│   │   ├── produtos/
│   │   │   └── [slug]/                   # PDP: galeria, Frete por CEP, Especificacoes, Avaliacoes (UC-CAT-02)
│   │   ├── comparar/                     # Comparacao de 2 a 4 Produtos da mesma Categoria (UC-CAT-03)
│   │   ├── carrinho/                     # Pagina dedicada de Carrinho + actions.ts (UC-CAR-01)
│   │   └── contato/                      # Pagina estatica de contato e textos legais (D-40, RF-LEG-01)
│   ├── (auth)/                           # Layout enxuto de autenticacao
│   │   ├── layout.tsx
│   │   ├── login/                        # Entrar + actions.ts (UC-CON-03, uniao de Carrinho D-42)
│   │   ├── cadastro/                     # Cadastrar-se + actions.ts (UC-CON-01)
│   │   ├── verificar-email/              # Confirmacao de token + reenvio + actions.ts (UC-CON-02)
│   │   ├── recuperar-senha/              # Solicitar link e redefinir por token + actions.ts (UC-CON-04)
│   │   └── trocar-senha-obrigatoria/     # Primeiro acesso de conta interna (RN-CON-05, D-51)
│   ├── (cliente)/                        # Area privada do Cliente (checkout encapsulado + conta)
│   │   ├── layout.tsx
│   │   ├── actions.ts                    # sair() (AUTH-09) e acoes de Notificacoes
│   │   ├── checkout/
│   │   │   ├── layout.tsx                # Layout encapsulado sem navegacao global (01-ux-telas.md)
│   │   │   ├── page.tsx                  # Etapas: Endereco/Frete -> Pagamento -> Revisao (UC-COM-01)
│   │   │   ├── actions.ts                # revisarPedido, criarPedido (Idempotency-Key), criarPagamento (Idempotency-Key)
│   │   │   └── [pedidoId]/
│   │   │       └── pagamento/            # Espera PIX em tempo real (SSE + cronometro 30 min), cartao recusado/retentativa, boleto
│   │   ├── pedidos/                      # Meus Pedidos: listagem, [id]/ detalhe + comprovante + cancelar + avaliar (UC-COM-05..07)
│   │   ├── lista-desejos/                # Lista de Desejos + mover para Carrinho (UC-CAR-02)
│   │   ├── enderecos/                    # Enderecos de Entrega + consulta ViaCEP (UC-CON-06)
│   │   ├── avaliacoes/                   # Minhas Avaliacoes + pendentes de Avaliacao (UC-COM-07)
│   │   ├── notificacoes/                 # Central de Notificacoes (UC-COM-08)
│   │   └── conta/                        # Dados pessoais, senha, privacidade, exportacao e exclusao LGPD (UC-CON-07..09)
│   ├── (admin)/                          # Painel do Administrador (exigirPapel('ADMINISTRADOR') em toda page/action)
│   │   ├── layout.tsx
│   │   ├── admin/
│   │   │   ├── page.tsx                  # Painel de indicadores (UC-ADM-11, D-28)
│   │   │   ├── categorias/               # CRUD Categorias e Subcategorias (UC-ADM-01)
│   │   │   ├── produtos/                 # Listagem, novo/, [id]/ (dados, imagens, estoque/, promocoes/) (UC-ADM-02..04)
│   │   │   ├── cupons/                   # CRUD Cupons + [id]/usos (UC-ADM-05)
│   │   │   ├── frete/                    # 10 Regioes de Frete + limites da loja (UC-ADM-06)
│   │   │   ├── contas-internas/          # Contas de Administrador e Operador Logistico (UC-ADM-07)
│   │   │   ├── pedidos/                  # Consulta, filtros, atrasados, [id]/ detalhe + cancelar + Estornos com falha (UC-ADM-08)
│   │   │   ├── ocorrencias/              # Fila e [id]/ resolucao de Ocorrencias (UC-ADM-09)
│   │   │   ├── avaliacoes/               # Moderacao: ocultar com motivo e reexibir (UC-ADM-10)
│   │   │   └── notificacoes/             # Notificacoes do Administrador (UC-COM-08)
│   └── (logistica)/                      # Area do Operador Logistico (exigirPapel('OPERADOR_LOGISTICO'))
│       ├── layout.tsx
│       └── operacao/
│           ├── pedidos/                  # Fila FIFO (Pago, Em Separacao, Enviado, Entregue) + SSE (UC-LOG-01..04)
│           │   └── [id]/                 # Detalhe operacional: separar, Ocorrencia, expedir, confirmar entrega
│           └── notificacoes/             # Notificacoes do Operador Logistico (UC-COM-08)
├── components/
│   ├── ui/                               # Componentes gerados pelo shadcn CLI sobre @base-ui/react (STACK-02, DEC-11)
│   └── ...                               # Componentes compartilhados (Cabecalho, RodapeLegal, SinoNotificacoes, CampoTexto, BadgeStatus)
├── lib/
│   ├── env.ts                            # Validacao Zod de variaveis de ambiente (API_BASE_URL, etc.) — falha ao subir (PROD-01)
│   ├── cookie.ts                         # Nomes e opcoes de cookies (SEM server-only: importado por proxy.ts)
│   ├── api.ts                            # import 'server-only' — cliente HTTP unico (fetch, Bearer, X-Correlation-Id, Idempotency-Key)
│   ├── api-error.ts                      # Classe ApiError (status, codigo, detail, correlationId, erros, extensoes RFC 9457)
│   ├── erros-api.ts                      # Dicionario completo dos 63 codigos RFC 9457 -> campo ou erro geral (API-18)
│   ├── tratar-erro.ts                    # tratarErroDeLeitura() para Server Components (401, 403, 404, relanca 5xx) (API-12)
│   ├── resultado-acao.ts                 # Tipo ResultadoAcao { ok, errors?, erro?, dados? }
│   ├── auth.ts                           # import 'server-only' — criarSessao, renovarSessaoNoServidor, limparSessao
│   ├── dal.ts                            # import 'server-only' — verificarSessao (cache), exigirPapel, obterUsuarioOpcional
│   ├── formatar.ts                       # Centavos -> BRL, datas UTC -> America/Sao_Paulo, mascaras CPF/CEP/telefone
│   ├── schemas/                          # Schemas Zod 4 compartilhados entre formularios cliente e Server Actions (FORM-02)
│   └── <recurso>.ts                      # Servicos server-only por dominio (catalogo.ts, carrinho.ts, pedidos.ts, conta.ts, admin.ts, operacao.ts, notificacoes.ts)
├── __tests__/                            # Testes unitarios e de componente (Vitest + Testing Library) (DEC-06)
└── e2e/                                  # Testes ponta a ponta + acessibilidade (Playwright + @axe-core/playwright) (PROD-11)
```

---

## 4. Árvore Completa de Rotas (App Router)

Todas as rotas seguem o padrão `loading.tsx` + `error.tsx` (com botão "Tentar de novo") para os quatro estados de tela (`API-09`, `API-10`, `API-11`, `ROTA-21`) e leem `params` e `searchParams` com `await` validados por Zod (`ROTA-10`, `ROTA-11`).

| URL | Grupo | Papéis permitidos | UCs atendidos | Renderização / Cache | Arquivos especiais |
|---|---|---|---|---|---|
| `/` | `(loja)` | Visitante, Cliente | `UC-CAT-01` | Dinâmico (nonce CSP) + `fetch` `revalidate: 60` (`tags: ['catalogo']`) | `loading.tsx`, `error.tsx` |
| `/busca` | `(loja)` | Visitante, Cliente | `UC-CAT-01` | Dinâmico (`searchParams` na URL) + `fetch` `revalidate: 30` | `loading.tsx`, `error.tsx`, `_components/` |
| `/categorias/[slug]` | `(loja)` | Visitante, Cliente | `UC-CAT-01` | Dinâmico (`searchParams` facetas/página) + `fetch` `revalidate: 60` | `loading.tsx`, `error.tsx`, `_components/` |
| `/produtos/[slug]` | `(loja)` | Visitante, Cliente | `UC-CAT-02` | Dinâmico + `fetch` `revalidate: 60` (`tags: ['produto:<slug>']`); Estoque/Frete `no-store` | `loading.tsx`, `error.tsx`, `actions.ts` (Frete, Carrinho, Lista de Desejos) |
| `/comparar` | `(loja)` | Visitante, Cliente | `UC-CAT-03` | Dinâmico (`?ids=...`) + `fetch` `no-store` | `loading.tsx`, `error.tsx` |
| `/carrinho` | `(loja)` | Visitante, Cliente | `UC-CAR-01` | Dinâmico + `fetch` `no-store` | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/contato` | `(loja)` | Visitante, Cliente | `UC-CAT-01`, `UC-CAT-02` (`D-40`, `D-63`) | Dinâmico (nonce CSP) sem `fetch` externo | — |
| `/login` | `(auth)` | Visitante | `UC-CON-03`, `UC-CAR-01` (`D-42`) | Dinâmico (`no-store`) | `actions.ts`, `_components/FormLogin.tsx` |
| `/cadastro` | `(auth)` | Visitante | `UC-CON-01`, `UC-CAR-01` | Dinâmico (`no-store`) | `actions.ts`, `_components/FormCadastro.tsx` |
| `/verificar-email` | `(auth)` | Visitante, Cliente | `UC-CON-02` | Dinâmico (`no-store`) | `actions.ts` |
| `/recuperar-senha` | `(auth)` | Visitante | `UC-CON-04` | Dinâmico (`no-store`) | `actions.ts` |
| `/trocar-senha-obrigatoria` | `(auth)` | Administrador, Operador Logístico (com flag) | `UC-CON-03`, `UC-CON-07` (`RN-CON-05`, `D-51`) | Dinâmico (`no-store`) | `actions.ts` |
| `/checkout` | `(cliente)` | Cliente (e-mail verificado) | `UC-COM-01` | Dinâmico (`no-store`) | `layout.tsx` (encapsulado), `loading.tsx`, `error.tsx`, `actions.ts` |
| `/checkout/[pedidoId]/pagamento` | `(cliente)` | Cliente | `UC-COM-02`, `UC-COM-03`, `UC-COM-04` | Dinâmico (`no-store`) + SSE | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/pedidos` | `(cliente)` | Cliente | `UC-COM-05` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx` |
| `/pedidos/[id]` | `(cliente)` | Cliente | `UC-COM-05`, `UC-COM-06`, `UC-COM-07` | Dinâmico (`no-store`) + SSE | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/pedidos/[id]/comprovante` | `(cliente)` | Cliente | `UC-COM-02`, `UC-COM-03`, `UC-COM-05` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx` |
| `/lista-desejos` | `(cliente)` | Cliente | `UC-CAR-02` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/enderecos` | `(cliente)` | Cliente | `UC-CON-06` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/avaliacoes` | `(cliente)` | Cliente | `UC-COM-07` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/notificacoes` | `(cliente)` | Cliente | `UC-COM-08` | Dinâmico (`no-store`) + SSE | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/conta` | `(cliente)` | Cliente | `UC-CON-07`, `UC-CON-08`, `UC-CON-09` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/admin` | `(admin)` | Administrador | `UC-ADM-11` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx` |
| `/admin/categorias` | `(admin)` | Administrador | `UC-ADM-01` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/admin/produtos` | `(admin)` | Administrador | `UC-ADM-02` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/admin/produtos/novo` | `(admin)` | Administrador | `UC-ADM-02` | Dinâmico (`no-store`) | `actions.ts` |
| `/admin/produtos/[id]` | `(admin)` | Administrador | `UC-ADM-02` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/admin/produtos/[id]/estoque` | `(admin)` | Administrador | `UC-ADM-03` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/admin/produtos/[id]/promocoes` | `(admin)` | Administrador | `UC-ADM-04` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/admin/cupons` | `(admin)` | Administrador | `UC-ADM-05` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/admin/cupons/[id]` | `(admin)` | Administrador | `UC-ADM-05` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/admin/frete` | `(admin)` | Administrador | `UC-ADM-06` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/admin/contas-internas` | `(admin)` | Administrador | `UC-ADM-07` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/admin/pedidos` | `(admin)` | Administrador | `UC-ADM-08` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx` |
| `/admin/pedidos/[id]` | `(admin)` | Administrador | `UC-ADM-08` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/admin/ocorrencias` | `(admin)` | Administrador | `UC-ADM-09` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx` |
| `/admin/ocorrencias/[id]` | `(admin)` | Administrador | `UC-ADM-09` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/admin/avaliacoes` | `(admin)` | Administrador | `UC-ADM-10` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/admin/notificacoes` | `(admin)` | Administrador | `UC-COM-08` | Dinâmico (`no-store`) + SSE | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/operacao/pedidos` | `(logistica)` | Operador Logístico | `UC-LOG-01`, `UC-LOG-04` | Dinâmico (`no-store`) + SSE | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/operacao/pedidos/[id]` | `(logistica)` | Operador Logístico | `UC-LOG-01` a `UC-LOG-04` | Dinâmico (`no-store`) | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/operacao/notificacoes` | `(logistica)` | Operador Logístico | `UC-COM-08` | Dinâmico (`no-store`) + SSE | `loading.tsx`, `error.tsx`, `actions.ts` |
| `/sessao-expirada` | Técnica | Qualquer | `UC-CON-03` (`AUTH-13`) | Dinâmico (`route.ts`, `no-store`) | `route.ts` |
| `/acesso-negado` | Técnica | Autenticado | `AUTH-06` | Dinâmico (`no-store`) | `page.tsx` |
| `/api/notificacoes/stream` | Técnica | Cliente, Administrador, Operador Logístico | `UC-COM-02`, `UC-COM-05`, `UC-COM-08`, `UC-SIS-04` | Streaming SSE (`no-cache, no-transform`) | `route.ts` |
| `/api/admin/produtos/[id]/imagens` | Técnica | Administrador | `UC-ADM-02` (`RN-CAT-06`) | Dinâmico (`route.ts`, streaming multipart) | `route.ts` |
| `/imagens/[arquivo]` | Técnica | Público | `UC-CAT-02`, `UC-ADM-02` (`D-22`) | Proxy binário WebP com `Cache-Control: public, max-age=31536000, immutable` | `route.ts` |

---

## 5. Sessão, Cookies `__Host-`, Renovação Concorrente (`D-48`) e Fluxos `401`/`403`

### 5.1 Especificação dos cookies do BFF (`ADR-0010`, `D-03`, `D-05`, `AUTH-02`)

O BFF emite três cookies `HttpOnly`, cada um contendo **apenas** um identificador/token opaco ou JWT — nunca papel, nome ou metadados de autorização:

| Cookie (produção HTTPS) | Conteúdo | `Max-Age` | Atributos obrigatórios (RFC 6265bis) | Finalidade |
|---|---|---|---|---|
| `__Host-acesso` | `accessToken` (JWT de 15 min contendo `sessao_id`) | `900` s (15 min) | `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, **sem `Domain`** | Autenticação `Authorization: Bearer` nas chamadas `lib/api.ts` → `/v1`. |
| `__Host-renovacao` | `refreshToken` (token opaco rotativo de 7 dias) | `604800` s (7 dias) | `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, **sem `Domain`** | Renovação rotativa via `POST /v1/auth/renovacao` e revogação em `POST /v1/auth/logout`. |
| `__Host-carrinho` | `tokenVisitante` (UUID do Carrinho do Visitante, `D-05`) | `2592000` s (30 dias) | `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, **sem `Domain`** | Enviado à API no cabeçalho `X-Carrinho-Id` enquanto Visitante e consumido em `POST /v1/carrinho/uniao` no login/cadastro. |

**Restrições operacionais (RFC 6265bis e OWASP):**

- **Regras do prefixo `__Host-`:** exige obrigatoriamente `Secure`, `Path=/` e ausência de `Domain`. O navegador não remove o prefixo no cabeçalho `Cookie`, logo `lib/cookie.ts` lê sempre o nome completo.
- **Limites de tamanho:** cada cookie deve ficar bem abaixo de `4096` octetos (nome + valor) e o cabeçalho `Cookie` total abaixo de `8192` octetos. Sempre definir `Max-Age` explícito (que prevalece sobre `Expires` e evita dessincronização de relógio).
- **Ressalva de desenvolvimento local no Safari:** Chrome, Firefox e Edge aceitam `Secure` (e portanto `__Host-`) em `http://localhost`, mas o **Safari não suporta a exceção de `Secure` em `http://localhost`**. Em `lib/cookie.ts`, somente quando `process.env.NODE_ENV !== 'production'` e `APP_BASE_URL` começa com `http://`, permite-se alternar explicitamente para nomes sem prefixo (`dev_acesso`, `dev_renovacao`, `dev_carrinho`, `secure: false`) ou rodar HTTPS local — mantendo `TC-CON-05` validado em produção/HTTPS com `__Host-` e `Secure`.
- **Logout resiliente (`TC-CON-10`, `AUTH-09`):** `sair()` chama `POST /v1/auth/logout` com `{ refreshToken }` em `try/finally`, **sempre** apaga `__Host-acesso` e `__Host-renovacao` (mesmo que a API falhe ou dê timeout), emite `Cache-Control: no-store` e redireciona para `/`.

### 5.2 Como resolver a limitação de escrita de cookies em Server Components

No Next.js App Router, `cookies().set()` e `cookies().delete()` são **proibidos** durante a renderização de Server Components (o streaming HTTP já pode ter iniciado cabeçalhos). O projeto resolve isso em três camadas coordenadas:

1. **Renovação proativa em `proxy.ts`:** se a requisição chega a uma rota que usa sessão sem `__Host-acesso` (porque venceu após 15 min) — ou com JWT prestes a expirar — mas **com** `__Host-renovacao`, o `proxy.ts` chama `POST /v1/auth/renovacao` no runtime Node.js antes de entregar a requisição à página:
   - **Sucesso (`200`):** grava o novo par em `response.cookies` e atualiza o cabeçalho `Cookie` da requisição interna encaminhada para a renderização. A DAL lê a sessão renovada nessa mesma requisição.
   - **Janela de tolerância de 10 s (`D-48`, `TC-CON-07`):** se duas abas ou requisições paralelas acionarem `POST /v1/auth/renovacao` com o mesmo `refreshToken` recém-trocado dentro de `10` segundos, a API NestJS devolve o **mesmo par novo** sem revogar a sessão. O BFF grava o par recebido em ambas as respostas. A renovação proativa começa até 60 segundos antes do vencimento do acesso. Fora dos 10 s, a API detecta reuso, revoga a sessão inteira e retorna `401 SESSAO_REVOGADA`.
   - **Falha (`401`):** `proxy.ts` apaga `__Host-acesso` e `__Host-renovacao` na resposta e redireciona para `/login?expirou=1&retorno=<path>`.
2. **Renovação reativa em Server Actions e Route Handlers:** ambos podem gravar cookies. Se `lib/api.ts` receber `401 NAO_AUTENTICADO` dentro de uma Server Action ou Route Handler (por exemplo, o JWT expirou segundos antes do clique ou foi revogado após `D-49`), tenta uma única chamada a `POST /v1/auth/renovacao` com `__Host-renovacao`. Se renovar, atualiza os cookies e repete a operação original; se falhar com `401`, apaga os cookies e redireciona para `/login?expirou=1`.
3. **Verificação imediata por requisição (`D-49`) e `401` em Server Component (`AUTH-13`):** como a API verifica `sessao_id` no banco a cada requisição, uma sessão revogada por outra aba (ex.: troca de senha ou desativação por Administrador) pode devolver `401 SESSAO_REVOGADA` durante a renderização de um Server Component. Como o Server Component não pode apagar cookies, `tratarErroDeLeitura()` e `verificarSessao()` fazem `redirect('/sessao-expirada?retorno=' + encodeURIComponent(rotaAtual))`.

### 5.3 Fluxos `401`, `403` e `TROCA_SENHA_OBRIGATORIA`

- **`/sessao-expirada` (`app/sessao-expirada/route.ts`, `AUTH-13`):** excluída do matcher de autenticação do `proxy.ts`. Apaga `__Host-acesso` e `__Host-renovacao` via `(await cookies()).delete(...)`, valida o parâmetro `retorno` garantindo que seja caminho relativo interno (`new URL(retorno, request.url).origin === request.nextUrl.origin`, bloqueando *open redirect* como `//evil.com`) e redireciona (`303`) para `/login?expirou=1&retorno=<validado>`. A tela `/login` exibe banner "Sua sessão expirou. Entre novamente para continuar."
- **`403 ACESSO_NEGADO` (`AUTH-06`):** `exigirPapel()` e `tratarErroDeLeitura()` redirecionam para `/acesso-negado`. **Não** usar `forbidden()`/`unauthorized()` nem `experimental.authInterrupts: true` (`DEC-10`).
- **`403 TROCA_SENHA_OBRIGATORIA` (`RN-CON-05`, `D-51`, `TC-CON-08`):** tanto `verificarSessao()` (quando `usuario.trocaSenhaObrigatoria === true` em `GET /v1/conta`) quanto qualquer resposta `403 TROCA_SENHA_OBRIGATORIA` da API redirecionam imediatamente para `/trocar-senha-obrigatoria`, bloqueando acesso a `/admin/*` e `/operacao/*` até a troca de senha de no mínimo 12 caracteres via `PUT /v1/conta/senha` (sem `senhaAtual`).
- **`403 EMAIL_NAO_VERIFICADO` (`RN-CON-04`, `RN-PED-01`):** no checkout, exibe aviso explícito com botão para acionar `POST /v1/auth/verificacao-email/reenvio` (respeitando intervalo de 60 s) e redireciona para `/verificar-email?pendente=1`.

### 5.4 Diagrama de sequência: sessão, renovação na janela de 10 s (`D-48`) e queda para `/sessao-expirada`

```mermaid
sequenceDiagram
    autonumber
    participant NAV as Navegador
    participant PROXY as proxy.ts (Next 16)
    participant RSC as Server Component + DAL
    participant RH as /sessao-expirada (Route Handler)
    participant API as API NestJS (/v1)

    NAV->>PROXY: GET /pedidos (Cookie __Host-renovacao=R1, sem __Host-acesso)
    PROXY->>API: POST /v1/auth/renovacao (refreshToken: R1)
    Note over PROXY,API: Aba paralela pode enviar R1 na janela de 10 s (D-48) e receber o mesmo par (A2, R2)

    alt Renovacao aceita (200)
        API-->>PROXY: 200 SessaoSaida (accessToken: A2, refreshToken: R2)
        PROXY->>RSC: Repassa requisicao com A2 em requestHeaders + Set-Cookie __Host-acesso=A2, __Host-renovacao=R2
        RSC->>API: GET /v1/conta + GET /v1/pedidos (Bearer A2, valida sessao_id D-49)
        alt Sessao ativa na API (200)
            API-->>RSC: 200 Usuario + Pedidos
            RSC-->>NAV: 200 HTML + RSC + novos cookies __Host-
        else Sessao revogada no meio do voo (401 SESSAO_REVOGADA)
            API-->>RSC: 401 Problem Details (codigo: SESSAO_REVOGADA)
            RSC-->>NAV: 307 Redirect para /sessao-expirada?retorno=/pedidos
            NAV->>RH: GET /sessao-expirada?retorno=/pedidos
            RH->>RH: Apaga __Host-acesso e __Host-renovacao + valida origin de retorno
            RH-->>NAV: 303 Redirect para /login?expirou=1&retorno=/pedidos
        end
    else Reuso fora de 10 s ou token vencido (401)
        API-->>PROXY: 401 Problem Details (SESSAO_REVOGADA ou TOKEN_RENOVACAO_INVALIDO)
        PROXY-->>NAV: 307 Redirect para /login?expirou=1&retorno=/pedidos (Set-Cookie Max-Age=0)
    end
```

---

## 6. Proxy SSE em Tempo Real (`ADR-0006`, `D-43`, `D-45`, `D-52`, `D-59`)

### 6.1 Contrato técnico de `app/api/notificacoes/stream/route.ts`

O Route Handler de SSE é o único canal em tempo real entre a API NestJS e o navegador, preservando `ADR-0002` (token apenas no servidor). Requisitos obrigatórios:

1. **Allowlist fixa e `redirect: 'error'`:** o destino upstream é exclusivamente `${env.API_BASE_URL}/v1/notificacoes/stream` (constante interna, zero parâmetro de URL controlável pelo cliente) com `redirect: 'error'` para impedir desvio de `Authorization: Bearer`.
2. **Autenticação e renovação prévia:** lê `__Host-acesso` (tentando `POST /v1/auth/renovacao` se ausente e `__Host-renovacao` existir). Sem sessão válida, responde `401` imediatamente em `application/problem+json` (sem abrir stream). Nunca repassa o cabeçalho `Cookie` do navegador à API.
3. **Propagação de `Last-Event-ID` e `X-Correlation-Id`:** lê `request.headers.get('Last-Event-ID')` e repassa literalmente ao upstream para replay dos eventos retidos por 24 horas no outbox (`D-45`, `TC-SIS-08`).
4. **Cancelamento via `AbortSignal`:** passa `signal: request.signal` no `fetch` upstream e encerra o `ReadableStream` em `cancel()`. Ao fechar a aba ou desmontar o componente, a conexão com o NestJS cai imediatamente, liberando o slot de conexão do Usuário (`D-52`).
5. **Cabeçalhos normativos de resposta (`200`):**
   - `Content-Type: text/event-stream; charset=utf-8`
   - `Cache-Control: no-cache, no-transform` (nunca `public`)
   - `Connection: keep-alive`
   - `X-Accel-Buffering: no` (desativa bufferização em proxies reversos)
6. **Heartbeat de keep-alive:** emite comentário SSE `: keep-alive\n\n` a cada `15` segundos enquanto não houver tráfego, evitando queda silenciosa por proxies intermediários.
7. **Respostas não-200 e teto de conexões:** se a API responder `401`, `403` ou `429 LIMITE_CONEXOES_SSE` (limite de **5 conexões SSE simultâneas por Usuário**, `D-52`), o Route Handler retorna o mesmo status sem `text/event-stream`. Pela especificação WHATWG, respostas não-200 movem `EventSource.readyState` para `CLOSED` (`2`) sem reconexão infinita.
8. **Teto HTTP/1.1 de 6 conexões:** em desenvolvimento local (HTTP/1.1), o navegador limita a `6` conexões simultâneas por origem somando todas as abas. Por isso, **abrir no máximo 1 instância `EventSource` por aba** (montada no componente de sino/assinatura do layout autenticado), distribuindo eventos para a tela ativa (PIX, Pedido ou fila) em vez de abrir múltiplos `EventSource` paralelos na mesma aba. Em produção com HTTP/2, o limite negociado sobe para 100 streams, mantendo-se o teto de 5 por Usuário da API (`D-52`).
9. **Emissor falso no modo mock (`ADR-0006`):** como o Stoplight Prism não simula `text/event-stream`, quando `SSE_MOCK_ENABLED=true` em desenvolvimento local, o Route Handler emite eventos sintéticos de `EventoSseSaida` (incluindo `PEDIDO_STATUS_ALTERADO` e `ESTORNO_CONCLUIDO`) em intervalos configuráveis para destravar o desenvolvimento da UI PIX e do sino antes da API ficar pronta.

### 6.2 Comportamento no cliente (`EventSource`)

O componente cliente conecta a `new EventSource('/api/notificacoes/stream')` (same-origin, sem CORS, cookies enviados automaticamente) e deduplica por `sequencia` (`Set` em memória dos últimos IDs processados na sessão de página):

- **Tela de espera PIX (`/checkout/[pedidoId]/pagamento`):**
  - Cronômetro regressivo de `30` minutos calculado sobre `expiraEm` (ISO 8601 UTC da API) ajustado pelo delta entre o relógio do servidor (`Date` do cabeçalho/resposta) e o relógio local, garantindo erro `≤ 1 s` mesmo com relógio do navegador adiantado (`TC-PAG-01`).
  - Ao receber `PEDIDO_STATUS_ALTERADO` para o `pedidoId` atual com `statusNovo === 'PAGO'`, exibe confirmação imediata ("Pagamento aprovado") em `aria-live="polite"`, encerra o cronômetro e oferece/direciona ao comprovante em `≤ 2 s` (`TC-PED-10`).
  - Ao receber `statusNovo === 'CANCELADO'` ou ao zerar o cronômetro (com confirmação via `router.refresh()`), desativa o QR code, informa "Prazo esgotado" e exibe CTA "Refazer Pedido" (`TC-PAG-01`).
- **Meus Pedidos (`/pedidos` e `/pedidos/[id]`):** ao receber `PEDIDO_STATUS_ALTERADO` ou `ESTORNO_CONCLUIDO` (`D-59`), dispara `router.refresh()` para recarregar o Server Component com o Histórico do Pedido e o andamento do Estorno atualizados sem duplicar entradas (`TC-PED-09`, `TC-NOT-03`).
- **Sino de Notificações (Cliente, Administrador e Operador Logístico):** incrementa o contador de não lidas em região `aria-live="polite"` para todos os eventos destinados ao Usuário (`PEDIDO_STATUS_ALTERADO`, `PAGAMENTO_RECUSADO`, `ESTORNO_CONCLUIDO`, `NOVO_PEDIDO_PAGO`, `ESTOQUE_MINIMO`, `OCORRENCIA_ABERTA`) (`TC-NOT-01`, `TC-NOT-03`, `TC-LOG-01`).
- **Fila do Operador Logístico (`/operacao/pedidos`):** ao receber `NOVO_PEDIDO_PAGO`, `PEDIDO_STATUS_ALTERADO` ou `OCORRENCIA_ABERTA`, aciona `router.refresh()` para exibir novos Pedidos pagos na fila FIFO em `≤ 2 s` (`TC-LOG-01`).
- **Tratamento de erro `CLOSED`:** se `es.readyState === EventSource.CLOSED`, não cria novo `EventSource` em loop. Se uma checagem leve ou a próxima ação indicar sessão expirada, segue para `/sessao-expirada`; se for `429 LIMITE_CONEXOES_SSE`, exibe aviso discreto de limite de abas abertas e botão manual "Reconectar".

### 6.3 Diagrama de sequência: proxy SSE, `Last-Event-ID` e `AbortSignal`

```mermaid
sequenceDiagram
    autonumber
    participant NAV as Navegador (EventSource)
    participant RH as /api/notificacoes/stream (Route Handler)
    participant API as API NestJS (/v1/notificacoes/stream)
    participant PG as PostgreSQL (outbox_eventos 24 h)

    NAV->>RH: GET /api/notificacoes/stream (Cookie __Host-acesso)
    RH->>RH: Extrai JWT do cookie + valida allowlist fixa + redirect error
    RH->>API: GET /v1/notificacoes/stream (Bearer jwt, X-Correlation-Id, signal: request.signal)
    API-->>RH: 200 text/event-stream
    RH-->>NAV: 200 text/event-stream (no-cache, no-transform, X-Accel-Buffering: no)

    Note over RH,NAV: A cada 15 s sem evento, RH escreve comentario keep-alive
    API-->>RH: id: 101 / event: ESTORNO_CONCLUIDO / data: {sequencia: 101, pedidoId, notificacaoId}
    RH-->>NAV: Repassa evento id: 101 via ReadableStream
    NAV->>NAV: Atualiza sino (aria-live) e router.refresh() na tela do Pedido

    Note over NAV,RH: Queda temporaria de rede - navegador reconecta automaticamente
    NAV->>RH: GET /api/notificacoes/stream (Cookie __Host-acesso, Last-Event-ID: 101)
    RH->>API: GET /v1/notificacoes/stream (Bearer jwt, Last-Event-ID: 101)
    API->>PG: SELECT outbox_eventos do Usuario WHERE sequencia > 101 (retencao 24 h, D-45)
    PG-->>API: Evento 102
    API-->>RH: id: 102 / event: PEDIDO_STATUS_ALTERADO / data: {sequencia: 102, statusNovo: PAGO}
    RH-->>NAV: Repassa evento id: 102
    NAV->>NAV: Deduplica por sequencia e atualiza tela PIX para Pago

    Note over NAV,API: Usuario fecha a aba ou desmonta componente (eventSource.close())
    NAV-xRH: Fecha conexao TCP
    RH->>API: request.signal aborta fetch upstream (libera slot do limite 5 de D-52)
```

---

## 7. Formulários (RHF + Zod 4 + Server Actions), Idempotência e Upload Multipart (`RN-CAT-06`)

### 7.1 Padrão obrigatório de formulários

Todo formulário transacional (cadastro, entrada, Endereço de Entrega, checkout/cartão, Avaliação, CRUD administrativo e expedição) segue o mesmo fluxo ponta a ponta:

1. **Schema único em `lib/schemas/<dominio>.ts` (`FORM-02`, `FORM-17`):** escrito em Zod 4 usando validadores top-level (`z.email()`, `z.uuid()`, `z.file()`) e parâmetro unificado `error` em português. Valores vindos de inputs numéricos usam coerção explícita (`z.coerce.number()` ou conversão de reais formatados para `*Centavos` inteiros antes do envio, `FORM-13`).
2. **Cliente (`useForm` + `zodResolver` + `Controller`):**
   - `defaultValues` explícito para todos os campos (`FORM-04`), preservando entradas do Usuário em caso de erro de validação ou recusa de cartão (nunca apagar dados já preenchidos, [`01-ux-telas.md`](pesquisa/01-ux-telas.md)).
   - `zodResolver(schema)` importado de `@hookform/resolvers/zod` (exige `@hookform/resolvers ^3.10+` com Zod 4).
   - Inputs HTML nativos usam `register`; componentes controlados do `shadcn/ui` sobre Base UI (`Select`, `Checkbox`, `RadioGroup`, `Switch`) usam `Controller` (`FORM-07`).
   - Cada campo tem `<label htmlFor>`, `aria-invalid={Boolean(error)}`, `aria-describedby` apontando para o erro renderizado com `role="alert"` (`FORM-09`, `FORM-10`, `FORM-22`), além de `inputmode="numeric"` para CEP/CPF/cartão/CVV e `autocomplete` semântico (`postal-code`, `street-address`, `cc-number`, `cc-exp`, `name`).
   - Formulário de cartão aplica validação Luhn local no schema Zod antes de enviar à Server Action (`TC-PAG-02`, `RNF-INT-12`). Os campos do cartão **nunca** vão para logs nem estado persistente (`RN-PAG-09`, `RNF-SEG-15`).
3. **Prevenção de duplo envio (`FORM-08`):** o botão de envio permanece habilitado antes do clique (exibindo erros inline se incompleto) e é desabilitado **apenas durante o envio** via `pending` de `useActionState` (ou `formState.isSubmitting`), exibindo estado de carregamento acessível.
4. **Server Action (`'use server'`):**
   - **Linha 1:** `await verificarSessao()` ou `await exigirPapel(...)` (`AUTH-05`, salvo ações públicas como `entrar` e `cadastrar`).
   - **Linha 2:** `const parsed = schema.safeParse(dados)` (`FORM-17`). Se inválido, retorna `{ ok: false, errors: z.flattenError(parsed.error).fieldErrors }` (`FORM-18`).
   - **Linha 3:** chama `lib/<recurso>.ts` → `lib/api.ts`. Em erro de API, `console.error` (sem senhas/tokens/cartão) e retorna `resultadoDeErro(e)` (`API-13`, `API-18`).
   - **Linha 4:** revalida cache (`updateTag` para read-your-own-writes imediato ou `revalidateTag(tag, 'max')` / `revalidatePath`) **antes** de `redirect()`, e mantém `redirect()` sempre **fora** do `try/catch` (`ROTA-20`).
   - **Segurança de `.bind()`:** nunca passar segredos nem confiar em IDs recebidos via `.bind()` como prova de posse; a API sempre valida posse pelo JWT (`RN-CON-08`).
5. **Retorno de erro no formulário (`FORM-19`):** erros por campo (`resultado.errors`) são aplicados com `setError(campo, { message })`; erro geral (`resultado.erro`) vai para `setError('root', { message })` em banner visível com `role="alert"`.

### 7.2 Idempotência no BFF (`ADR-0007`, `D-16`, `D-44`)

Dois endpoints exigem `Idempotency-Key` (UUID v4) sob pena de `400 IDEMPOTENCY_KEY_AUSENTE`:

- **`POST /v1/pedidos` (`criarPedido`):** o BFF gera a chave UUID v4 no servidor ao concluir `POST /v1/pedidos/revisao` (junto com o `revisaoHash` devolvido pela API) e vincula a chave ao estado da tela de revisão no servidor (ou em cookie/closure assinada do BFF — nunca criada pelo navegador, `ADR-0007`, `D-16`). Se o Cliente clicar novamente, sofrer timeout ou receber `409 IDEMPOTENCIA_EM_ANDAMENTO`, o BFF reaproveita a **mesma** chave para o mesmo corpo. Se o Cliente alterar endereço, Cupom ou forma de pagamento, uma nova chamada a `POST /v1/pedidos/revisao` gera novo `revisaoHash` e **nova** `Idempotency-Key` (evitando `422 IDEMPOTENCIA_CORPO_DIFERENTE`).
- **`POST /v1/pedidos/{pedidoId}/pagamentos` (`criarPagamento`):** o BFF gera uma `Idempotency-Key` (UUID v4) ao abrir o formulário de tentativa de Pagamento e a reutiliza em retentativas da mesma tentativa em caso de timeout de rede/gateway (`TC-PAG-04`). Se a tentativa for recusada (`status: RECUSADO`) e o Cliente iniciar uma **nova** tentativa com outro cartão ou trocar para PIX, o BFF gera uma nova `Idempotency-Key`.

### 7.3 Upload `multipart/form-data` de imagens de Produto (`RN-CAT-06`)

Server Actions impõem limite padrão de `1 MB` no corpo (`experimental.serverActions.bodySizeLimit`), e não aumentamos essa flag experimental (`DEC-10`) para não bufferizar uploads grandes na camada de serialização RSC. Como imagens de Produto aceitam até **5 MB por arquivo** (`JPEG`, `PNG` ou `WebP`, até 8 por Produto, `RN-CAT-05`, `RN-CAT-06`, `RNF-SEG-20`), o upload trafega por um Route Handler dedicado em streaming:

- **Rota BFF:** `POST /api/admin/produtos/[id]/imagens` (`app/api/admin/produtos/[id]/imagens/route.ts`).
- **Passo 1 — Validação manual de CSRF (`Origin`):** Route Handlers não têm a checagem automática de CSRF das Server Actions. O handler compara `request.headers.get('origin')` (ou `referer` como fallback) com a origem esperada da aplicação (`env.APP_BASE_URL`); divergência ou ausência retorna `403 ACESSO_NEGADO` (`RNF-SEG-12`).
- **Passo 2 — Autenticação e autorização:** valida sessão ativa e papel `ADMINISTRADOR` via DAL (`verificarSessao()`/`exigirPapel('ADMINISTRADOR')`), retornando `401` ou `403` antes de ler o corpo.
- **Passo 3 — Validação prévia com Zod 4 (`z.file()`):** no componente cliente (feedback instantâneo) e no servidor quando aplicável, valida `z.file().min(1).max(5_242_880).mime(['image/jpeg', 'image/png', 'image/webp'])`. A verificação definitiva de *magic bytes* e a recodificação para WebP sem EXIF ocorrem na API NestJS (`sharp`, `RNF-SEG-20`).
- **Passo 4 — Encaminhamento streaming `multipart/form-data`:** encaminha o `FormData` (ou stream preservando `Content-Type` com boundary) para `POST ${env.API_BASE_URL}/v1/admin/produtos/${id}/imagens` com `Authorization: Bearer <jwt>` e `X-Correlation-Id`.
- **Passo 5 — Revalidação:** em `201`, chama `revalidateTag('produto:' + id, 'max')` e `revalidateTag('catalogo', 'max')` e retorna o `ImagemProdutoSaida` ao componente de galeria, que executa `router.refresh()`.

---

## 8. Mapa Completo Tela × Caso de Uso × Endpoints OpenAPI 3.1 (98 operações)

Todas as **98 operações** de `packages/contrato/openapi.yaml` (conforme [`docs/contrato/dtos.md`](contrato/dtos.md)) estão mapeadas abaixo para sua tela, camada BFF, estratégia de cache e revalidação.

### 8.1 Autenticação e Conta (operações 1–17)

| # | Método e Rota (`/v1`) | `operationId` | UC | Tela / Rota em `apps/web` | Camada BFF | Cache `fetch` | Revalidação pós-mutação |
|---|---|---|---|---|---|---|---|
| 1 | `POST /v1/auth/cadastro` | `cadastrarCliente` | `UC-CON-01` | `/cadastro` | Server Action | `no-store` | Grava cookies + chama #30 se houver `__Host-carrinho` + `redirect()` |
| 2 | `POST /v1/auth/login` | `autenticarUsuario` | `UC-CON-03` | `/login` | Server Action | `no-store` | Grava cookies + chama #30 (`D-42`) + `redirect()` por papel |
| 3 | `POST /v1/auth/renovacao` | `renovarSessao` | `UC-CON-03` | `proxy.ts` / `lib/auth.ts` | `proxy.ts` / Action / Route Handler | `no-store` | Atualiza `__Host-acesso` e `__Host-renovacao` |
| 4 | `POST /v1/auth/logout` | `encerrarSessao` | `UC-CON-05` | Cabeçalho (todos os papéis) | Server Action (`sair`) | `no-store` | Apaga cookies + `redirect('/')` |
| 5 | `POST /v1/auth/verificacao-email` | `verificarEmail` | `UC-CON-02` | `/verificar-email` | Server Action / Server Component | `no-store` | `revalidatePath('/conta')`, `revalidatePath('/checkout')` |
| 6 | `POST /v1/auth/verificacao-email/reenvio` | `reenviarVerificacaoEmail` | `UC-CON-02` | `/verificar-email`, `/checkout`, `/conta` | Server Action | `no-store` | — (retorna confirmação na UI) |
| 7 | `POST /v1/auth/recuperacao-senha` | `solicitarRecuperacaoSenha` | `UC-CON-04` | `/recuperar-senha` | Server Action | `no-store` | — (mensagem neutra `RN-CON-13`) |
| 8 | `POST /v1/auth/recuperacao-senha/confirmacao` | `redefinirSenhaPorToken` | `UC-CON-04` | `/recuperar-senha?token=...` | Server Action | `no-store` | `redirect('/login?redefinida=1')` |
| 9 | `GET /v1/conta` | `obterMinhaConta` | `UC-CON-07` | DAL `verificarSessao()` e `/conta` | Server Component / DAL (`cache()`) | `no-store` | — |
| 10 | `PATCH /v1/conta` | `atualizarMinhaConta` | `UC-CON-07` | `/conta` | Server Action | `no-store` | `revalidatePath('/conta')` |
| 11 | `PUT /v1/conta/senha` | `alterarMinhaSenha` | `UC-CON-07` | `/conta`, `/trocar-senha-obrigatoria` | Server Action | `no-store` | `revalidatePath('/conta')` ou `redirect()` após 1º acesso |
| 12 | `GET /v1/conta/enderecos` | `listarEnderecosEntrega` | `UC-CON-06` | `/enderecos`, `/checkout` | Server Component | `no-store` | — |
| 13 | `POST /v1/conta/enderecos` | `criarEnderecoEntrega` | `UC-CON-06` | `/enderecos`, `/checkout` | Server Action | `no-store` | `revalidatePath('/enderecos')`, `revalidatePath('/checkout')` |
| 14 | `PATCH /v1/conta/enderecos/{enderecoId}` | `atualizarEnderecoEntrega` | `UC-CON-06` | `/enderecos`, `/checkout` | Server Action | `no-store` | `revalidatePath('/enderecos')`, `revalidatePath('/checkout')` |
| 15 | `DELETE /v1/conta/enderecos/{enderecoId}` | `excluirEnderecoEntrega` | `UC-CON-06` | `/enderecos` | Server Action | `no-store` | `revalidatePath('/enderecos')` |
| 16 | `POST /v1/conta/exportacao` | `exportarDadosPessoais` | `UC-CON-08` | `/conta` (aba Privacidade/LGPD) | Server Action | `no-store` | — (retorna JSON para download pelo Cliente) |
| 17 | `POST /v1/conta/exclusao` | `excluirMinhaConta` | `UC-CON-09` | `/conta` (aba Privacidade/LGPD) | Server Action | `no-store` | Apaga cookies + `redirect('/?contaExcluida=1')` |

### 8.2 Catálogo Público, Frete, CEP, Carrinho e Lista de Desejos (operações 18–33)

| # | Método e Rota (`/v1`) | `operationId` | UC | Tela / Rota em `apps/web` | Camada BFF | Cache `fetch` | Revalidação pós-mutação |
|---|---|---|---|---|---|---|---|
| 18 | `GET /v1/categorias` | `listarCategoriasPublicas` | `UC-CAT-01` | Layout `(loja)`, `/`, `/busca`, `/categorias/[slug]` | Server Component | `revalidate: 300`, `tags: ['categorias']` | — |
| 19 | `GET /v1/produtos` | `buscarProdutos` | `UC-CAT-01` | `/`, `/busca`, `/categorias/[slug]` | Server Component | `revalidate: 60` (Home/Categoria) ou `30` (busca), `tags: ['catalogo']` | — |
| 20 | `GET /v1/produtos/comparacao` | `compararProdutos` | `UC-CAT-03` | `/comparar` | Server Component | `no-store` | — |
| 21 | `GET /v1/produtos/{slug}` | `detalharProduto` | `UC-CAT-02` | `/produtos/[slug]` | Server Component | `revalidate: 60`, `tags: ['catalogo', 'produto:<slug>']` | — |
| 22 | `GET /v1/produtos/{produtoId}/avaliacoes` | `listarAvaliacoesProduto` | `UC-CAT-02` | `/produtos/[slug]` | Server Component | `revalidate: 60`, `tags: ['avaliacoes:<produtoId>']` | — |
| 23 | `GET /v1/imagens/{arquivo}` | `obterImagemProduto` | `UC-CAT-02`, `UC-ADM-02` | `/imagens/[arquivo]` (usado por `next/image`) | Route Handler | `force-cache` + `Cache-Control: public, max-age=31536000, immutable` | — |
| 24 | `POST /v1/frete/calcular` | `calcularFrete` | `UC-CAT-02`, `UC-CAR-01` | `/produtos/[slug]`, `/carrinho` | Server Action | `no-store` | — (retorna cálculo ao formulário) |
| 25 | `GET /v1/cep/{cep}` | `consultarCep` | `UC-CON-06` | `/enderecos`, `/checkout` | Server Action | `revalidate: 86400` (CEP público estável) | — (preenche campos de endereço no cliente) |
| 26 | `GET /v1/carrinho` | `obterCarrinho` | `UC-CAR-01` | Layout `(loja)` (contador), `/carrinho`, `/checkout` | Server Component | `no-store` | — |
| 27 | `POST /v1/carrinho/itens` | `adicionarItemCarrinho` | `UC-CAR-01` | `/produtos/[slug]`, `/lista-desejos`, `/checkout/[pedidoId]/pagamento` (Refazer) | Server Action | `no-store` | Grava `__Host-carrinho` se Visitante + `revalidatePath('/carrinho')` |
| 28 | `PATCH /v1/carrinho/itens/{produtoId}` | `atualizarItemCarrinho` | `UC-CAR-01` | `/carrinho` | Server Action | `no-store` | `revalidatePath('/carrinho')` |
| 29 | `DELETE /v1/carrinho/itens/{produtoId}` | `removerItemCarrinho` | `UC-CAR-01` | `/carrinho` | Server Action | `no-store` | `revalidatePath('/carrinho')` |
| 30 | `POST /v1/carrinho/uniao` | `unirCarrinhos` | `UC-CAR-01`, `UC-CON-01`, `UC-CON-03` | `/login`, `/cadastro` (interno pós-autenticação) | Server Action | `no-store` | Apaga `__Host-carrinho` + `revalidatePath('/carrinho')` |
| 31 | `GET /v1/lista-desejos` | `listarListaDesejos` | `UC-CAR-02` | `/lista-desejos`, `/produtos/[slug]` | Server Component | `no-store` | — |
| 32 | `POST /v1/lista-desejos/itens` | `adicionarItemListaDesejos` | `UC-CAR-02` | `/produtos/[slug]`, `/carrinho` | Server Action | `no-store` | `revalidatePath('/lista-desejos')` |
| 33 | `DELETE /v1/lista-desejos/itens/{produtoId}` | `removerItemListaDesejos` | `UC-CAR-02` | `/lista-desejos`, `/produtos/[slug]` | Server Action | `no-store` | `revalidatePath('/lista-desejos')` |

### 8.3 Pedidos, Pagamentos, Avaliações e Notificações do Cliente/Usuário (operações 34–49)

| # | Método e Rota (`/v1`) | `operationId` | UC | Tela / Rota em `apps/web` | Camada BFF | Cache `fetch` | Revalidação pós-mutação |
|---|---|---|---|---|---|---|---|
| 34 | `POST /v1/pedidos/revisao` | `revisarPedido` | `UC-COM-01` | `/checkout` | Server Action | `no-store` | — (retorna `revisaoHash` + gera `Idempotency-Key` no BFF) |
| 35 | `POST /v1/pedidos` | `criarPedido` | `UC-COM-01` | `/checkout` | Server Action (`Idempotency-Key`) | `no-store` | `revalidatePath('/carrinho')`, `revalidatePath('/pedidos')`, `revalidateTag('catalogo', 'max')` + `redirect('/checkout/[id]/pagamento')` |
| 36 | `GET /v1/pedidos` | `listarMeusPedidos` | `UC-COM-05` | `/pedidos` | Server Component | `no-store` | — |
| 37 | `GET /v1/pedidos/{pedidoId}` | `detalharMeuPedido` | `UC-COM-05` | `/pedidos/[id]`, `/checkout/[pedidoId]/pagamento` | Server Component | `no-store` | — |
| 38 | `POST /v1/pedidos/{pedidoId}/cancelamento` | `cancelarMeuPedido` | `UC-COM-06` | `/pedidos/[id]` | Server Action | `no-store` | `revalidatePath('/pedidos')`, `revalidatePath('/pedidos/' + pedidoId)` |
| 39 | `GET /v1/pedidos/{pedidoId}/comprovante` | `obterComprovantePedido` | `UC-COM-02`, `UC-COM-03`, `UC-COM-05` | `/pedidos/[id]/comprovante` | Server Component | `no-store` | — |
| 40 | `POST /v1/pedidos/{pedidoId}/pagamentos` | `criarPagamento` | `UC-COM-02`, `UC-COM-03`, `UC-COM-04` | `/checkout/[pedidoId]/pagamento`, `/pedidos/[id]` | Server Action (`Idempotency-Key`) | `no-store` | `revalidatePath('/checkout/' + pedidoId + '/pagamento')`, `revalidatePath('/pedidos/' + pedidoId)` |
| 41 | `GET /v1/pedidos/{pedidoId}/pagamentos` | `listarPagamentosPedido` | `UC-COM-02`, `UC-COM-04`, `UC-COM-05` | `/checkout/[pedidoId]/pagamento`, `/pedidos/[id]` | Server Component | `no-store` | — |
| 42 | `GET /v1/pedidos/{pedidoId}/pagamentos/{pagamentoId}` | `detalharPagamento` | `UC-COM-02`, `UC-COM-03`, `UC-COM-04`, `UC-COM-05` | `/checkout/[pedidoId]/pagamento`, `/pedidos/[id]` | Server Component | `no-store` | — |
| 43 | `GET /v1/avaliacoes/minhas` | `listarMinhasAvaliacoes` | `UC-COM-07` | `/avaliacoes` | Server Component | `no-store` | — |
| 44 | `POST /v1/produtos/{produtoId}/avaliacoes` | `criarAvaliacaoProduto` | `UC-COM-07` | `/avaliacoes`, `/pedidos/[id]` | Server Action | `no-store` | `updateTag('avaliacoes:' + produtoId)`, `revalidatePath('/avaliacoes')` |
| 45 | `PATCH /v1/avaliacoes/{avaliacaoId}` | `editarAvaliacaoProduto` | `UC-COM-07` | `/avaliacoes` | Server Action | `no-store` | `updateTag('avaliacoes:' + produtoId)`, `revalidatePath('/avaliacoes')` |
| 46 | `GET /v1/notificacoes` | `listarNotificacoes` | `UC-COM-08` | Sino (todos os papéis), `/notificacoes`, `/admin/notificacoes`, `/operacao/notificacoes` | Server Component | `no-store` | — |
| 47 | `PATCH /v1/notificacoes/{notificacaoId}/leitura` | `marcarNotificacaoLida` | `UC-COM-08` | Sino e telas de Notificações | Server Action | `no-store` | `revalidatePath('/notificacoes')` (e equivalente do papel) |
| 48 | `POST /v1/notificacoes/leitura-todas` | `marcarTodasNotificacoesLidas` | `UC-COM-08` | Sino e telas de Notificações | Server Action | `no-store` | `revalidatePath('/notificacoes')` (e equivalente do papel) |
| 49 | `GET /v1/notificacoes/stream` | `assinarFluxoNotificacoes` | `UC-COM-02`, `UC-COM-05`, `UC-COM-08`, `UC-SIS-04` | `/api/notificacoes/stream` (consumido via `EventSource`) | Route Handler (SSE) | `no-store` (`no-cache, no-transform`) | — (empurra `router.refresh()` no cliente) |

### 8.4 Painel do Administrador (operações 50–91)

| # | Método e Rota (`/v1`) | `operationId` | UC | Tela / Rota em `apps/web` | Camada BFF | Cache `fetch` | Revalidação pós-mutação |
|---|---|---|---|---|---|---|---|
| 50 | `GET /v1/admin/categorias` | `adminListarCategorias` | `UC-ADM-01` | `/admin/categorias`, `/admin/produtos/novo`, `/admin/produtos/[id]` | Server Component | `no-store` | — |
| 51 | `POST /v1/admin/categorias` | `adminCriarCategoria` | `UC-ADM-01` | `/admin/categorias` | Server Action | `no-store` | `updateTag('categorias')`, `revalidatePath('/admin/categorias')` |
| 52 | `PATCH /v1/admin/categorias/{categoriaId}` | `adminAtualizarCategoria` | `UC-ADM-01` | `/admin/categorias` | Server Action | `no-store` | `updateTag('categorias')`, `revalidatePath('/admin/categorias')` |
| 53 | `DELETE /v1/admin/categorias/{categoriaId}` | `adminExcluirCategoria` | `UC-ADM-01` | `/admin/categorias` | Server Action | `no-store` | `updateTag('categorias')`, `revalidatePath('/admin/categorias')` |
| 54 | `GET /v1/admin/produtos` | `adminListarProdutos` | `UC-ADM-02`, `UC-ADM-11` | `/admin/produtos` | Server Component | `no-store` | — |
| 55 | `POST /v1/admin/produtos` | `adminCriarProduto` | `UC-ADM-02` | `/admin/produtos/novo` | Server Action | `no-store` | `revalidatePath('/admin/produtos')` + `redirect('/admin/produtos/' + id)` |
| 56 | `GET /v1/admin/produtos/{produtoId}` | `adminDetalharProduto` | `UC-ADM-02` | `/admin/produtos/[id]`, `/admin/produtos/[id]/estoque`, `/admin/produtos/[id]/promocoes` | Server Component | `no-store` | — |
| 57 | `PATCH /v1/admin/produtos/{produtoId}` | `adminAtualizarProduto` | `UC-ADM-02` | `/admin/produtos/[id]` | Server Action | `no-store` | `updateTag('catalogo')`, `updateTag('produto:' + slug)`, `revalidatePath('/admin/produtos/' + id)` |
| 58 | `POST /v1/admin/produtos/{produtoId}/ativacao` | `adminAtivarProduto` | `UC-ADM-02` | `/admin/produtos`, `/admin/produtos/[id]` | Server Action | `no-store` | `updateTag('catalogo')`, `revalidatePath('/admin/produtos')` |
| 59 | `POST /v1/admin/produtos/{produtoId}/desativacao` | `adminDesativarProduto` | `UC-ADM-02` | `/admin/produtos`, `/admin/produtos/[id]` | Server Action | `no-store` | `updateTag('catalogo')`, `updateTag('produto:' + slug)`, `revalidatePath('/admin/produtos')` |
| 60 | `POST /v1/admin/produtos/{produtoId}/imagens` | `adminEnviarImagemProduto` | `UC-ADM-02` | `/admin/produtos/[id]` via `/api/admin/produtos/[id]/imagens` | Route Handler (multipart) | `no-store` | `revalidateTag('catalogo', 'max')`, `revalidatePath('/admin/produtos/' + id)` |
| 61 | `PATCH /v1/admin/produtos/{produtoId}/imagens` | `adminReordenarImagensProduto` | `UC-ADM-02` | `/admin/produtos/[id]` | Server Action | `no-store` | `updateTag('catalogo')`, `revalidatePath('/admin/produtos/' + id)` |
| 62 | `DELETE /v1/admin/produtos/{produtoId}/imagens/{imagemId}` | `adminRemoverImagemProduto` | `UC-ADM-02` | `/admin/produtos/[id]` | Server Action | `no-store` | `updateTag('catalogo')`, `revalidatePath('/admin/produtos/' + id)` |
| 63 | `GET /v1/admin/produtos/{produtoId}/movimentacoes-estoque` | `adminListarMovimentacoesEstoque` | `UC-ADM-03` | `/admin/produtos/[id]/estoque` | Server Component | `no-store` | — |
| 64 | `POST /v1/admin/produtos/{produtoId}/movimentacoes-estoque` | `adminRegistrarMovimentacaoEstoque` | `UC-ADM-03` | `/admin/produtos/[id]/estoque` | Server Action | `no-store` | `updateTag('catalogo')`, `revalidatePath('/admin/produtos/' + id + '/estoque')` |
| 65 | `GET /v1/admin/produtos/{produtoId}/promocoes` | `adminListarPromocoesProduto` | `UC-ADM-04` | `/admin/produtos/[id]/promocoes` | Server Component | `no-store` | — |
| 66 | `POST /v1/admin/produtos/{produtoId}/promocoes` | `adminCriarPromocao` | `UC-ADM-04` | `/admin/produtos/[id]/promocoes` | Server Action | `no-store` | `updateTag('catalogo')`, `revalidatePath('/admin/produtos/' + id + '/promocoes')` |
| 67 | `POST /v1/admin/promocoes/{promocaoId}/encerramento` | `adminEncerrarPromocao` | `UC-ADM-04` | `/admin/produtos/[id]/promocoes` | Server Action | `no-store` | `updateTag('catalogo')`, `revalidatePath('/admin/produtos/' + id + '/promocoes')` |
| 68 | `DELETE /v1/admin/promocoes/{promocaoId}` | `adminExcluirPromocaoFutura` | `UC-ADM-04` | `/admin/produtos/[id]/promocoes` | Server Action | `no-store` | `revalidatePath('/admin/produtos/' + id + '/promocoes')` |
| 69 | `GET /v1/admin/cupons` | `adminListarCupons` | `UC-ADM-05` | `/admin/cupons` | Server Component | `no-store` | — |
| 70 | `POST /v1/admin/cupons` | `adminCriarCupom` | `UC-ADM-05` | `/admin/cupons` | Server Action | `no-store` | `revalidatePath('/admin/cupons')` |
| 71 | `GET /v1/admin/cupons/{cupomId}` | `adminDetalharCupom` | `UC-ADM-05` | `/admin/cupons/[id]` | Server Component | `no-store` | — |
| 72 | `PATCH /v1/admin/cupons/{cupomId}` | `adminAtualizarCupom` | `UC-ADM-05` | `/admin/cupons/[id]` | Server Action | `no-store` | `revalidatePath('/admin/cupons')`, `revalidatePath('/admin/cupons/' + id)` |
| 73 | `GET /v1/admin/cupons/{cupomId}/usos` | `adminListarUsosCupom` | `UC-ADM-05` | `/admin/cupons/[id]` | Server Component | `no-store` | — |
| 74 | `GET /v1/admin/frete/regioes` | `adminListarRegioesFrete` | `UC-ADM-06` | `/admin/frete` | Server Component | `no-store` | — |
| 75 | `PUT /v1/admin/frete/regioes/{digitoCep}` | `adminAtualizarRegiaoFrete` | `UC-ADM-06` | `/admin/frete` | Server Action | `no-store` | `revalidatePath('/admin/frete')` |
| 76 | `GET /v1/admin/configuracoes` | `adminObterConfiguracoes` | `UC-ADM-06` | `/admin/frete` | Server Component | `no-store` | — |
| 77 | `PUT /v1/admin/configuracoes` | `adminAtualizarConfiguracoes` | `UC-ADM-06` | `/admin/frete` | Server Action | `no-store` | `revalidatePath('/admin/frete')` |
| 78 | `GET /v1/admin/contas-internas` | `adminListarContasInternas` | `UC-ADM-07` | `/admin/contas-internas` | Server Component | `no-store` | — |
| 79 | `POST /v1/admin/contas-internas` | `adminCriarContaInterna` | `UC-ADM-07` | `/admin/contas-internas` | Server Action | `no-store` | `revalidatePath('/admin/contas-internas')` + exibe `senhaTemporaria` uma única vez |
| 80 | `PATCH /v1/admin/contas-internas/{usuarioId}` | `adminAtualizarContaInterna` | `UC-ADM-07` | `/admin/contas-internas` | Server Action | `no-store` | `revalidatePath('/admin/contas-internas')` + exibe `senhaTemporaria` se reativada |
| 81 | `POST /v1/admin/contas-internas/{usuarioId}/redefinicao-senha` | `adminRedefinirSenhaContaInterna` | `UC-ADM-07` | `/admin/contas-internas` | Server Action | `no-store` | `revalidatePath('/admin/contas-internas')` + exibe `senhaTemporaria` uma única vez |
| 82 | `GET /v1/admin/pedidos` | `adminListarPedidos` | `UC-ADM-08` | `/admin/pedidos` | Server Component | `no-store` | — |
| 83 | `GET /v1/admin/pedidos/{pedidoId}` | `adminDetalharPedido` | `UC-ADM-08` | `/admin/pedidos/[id]` | Server Component | `no-store` | — |
| 84 | `POST /v1/admin/pedidos/{pedidoId}/cancelamento` | `adminCancelarPedido` | `UC-ADM-08` | `/admin/pedidos/[id]` | Server Action | `no-store` | `revalidatePath('/admin/pedidos')`, `revalidatePath('/admin/pedidos/' + id)` |
| 85 | `GET /v1/admin/ocorrencias` | `adminListarOcorrencias` | `UC-ADM-09` | `/admin/ocorrencias` | Server Component | `no-store` | — |
| 86 | `GET /v1/admin/ocorrencias/{ocorrenciaId}` | `adminDetalharOcorrencia` | `UC-ADM-09` | `/admin/ocorrencias/[id]` | Server Component | `no-store` | — |
| 87 | `POST /v1/admin/ocorrencias/{ocorrenciaId}/resolucao` | `adminResolverOcorrencia` | `UC-ADM-09` | `/admin/ocorrencias/[id]` | Server Action | `no-store` | `revalidatePath('/admin/ocorrencias')`, `revalidatePath('/admin/ocorrencias/' + id)` |
| 88 | `GET /v1/admin/avaliacoes` | `adminListarAvaliacoes` | `UC-ADM-10` | `/admin/avaliacoes` | Server Component | `no-store` | — |
| 89 | `POST /v1/admin/avaliacoes/{avaliacaoId}/ocultacao` | `adminOcultarAvaliacao` | `UC-ADM-10` | `/admin/avaliacoes` | Server Action | `no-store` | `updateTag('avaliacoes:' + produtoId)`, `revalidatePath('/admin/avaliacoes')` |
| 90 | `POST /v1/admin/avaliacoes/{avaliacaoId}/exibicao` | `adminExibirAvaliacao` | `UC-ADM-10` | `/admin/avaliacoes` | Server Action | `no-store` | `updateTag('avaliacoes:' + produtoId)`, `revalidatePath('/admin/avaliacoes')` |
| 91 | `GET /v1/admin/painel` | `adminObterPainel` | `UC-ADM-11` | `/admin` | Server Component | `no-store` | — |

### 8.5 Operação Logística e Webhook (operações 92–98)

| # | Método e Rota (`/v1`) | `operationId` | UC | Tela / Rota em `apps/web` | Camada BFF | Cache `fetch` | Revalidação pós-mutação |
|---|---|---|---|---|---|---|---|
| 92 | `GET /v1/operacao/pedidos` | `operacaoListarPedidos` | `UC-LOG-01`, `UC-LOG-04` | `/operacao/pedidos` | Server Component | `no-store` | — |
| 93 | `GET /v1/operacao/pedidos/{pedidoId}` | `operacaoDetalharPedido` | `UC-LOG-01` a `UC-LOG-04` | `/operacao/pedidos/[id]` | Server Component | `no-store` | — |
| 94 | `POST /v1/operacao/pedidos/{pedidoId}/separacao` | `operacaoIniciarSeparacao` | `UC-LOG-01` | `/operacao/pedidos`, `/operacao/pedidos/[id]` | Server Action | `no-store` | `revalidatePath('/operacao/pedidos')`, `revalidatePath('/operacao/pedidos/' + id)` |
| 95 | `POST /v1/operacao/pedidos/{pedidoId}/ocorrencias` | `operacaoRegistrarOcorrencia` | `UC-LOG-02` | `/operacao/pedidos/[id]` | Server Action | `no-store` | `revalidatePath('/operacao/pedidos')`, `revalidatePath('/operacao/pedidos/' + id)` |
| 96 | `POST /v1/operacao/pedidos/{pedidoId}/expedicao` | `operacaoExpedirPedido` | `UC-LOG-03` | `/operacao/pedidos/[id]` | Server Action | `no-store` | `revalidatePath('/operacao/pedidos')`, `revalidatePath('/operacao/pedidos/' + id)` |
| 97 | `POST /v1/operacao/pedidos/{pedidoId}/entrega` | `operacaoConfirmarEntrega` | `UC-LOG-04` | `/operacao/pedidos`, `/operacao/pedidos/[id]` | Server Action | `no-store` | `revalidatePath('/operacao/pedidos')`, `revalidatePath('/operacao/pedidos/' + id)` |
| 98 | `POST /v1/webhooks/pagamentos` | `receberWebhookPagamento` | `UC-SIS-01`, `UC-SIS-03` | — (não exposto em `apps/web`) | **Somente Back-end / Webhook** (HMAC-SHA256) | — | Efeitos refletidos no front via SSE (#49) |

> **Processos de sistema sem rota HTTP própria:** `UC-SIS-02` (expiração de Prazo de Pagamento por job a cada 1 min, `ADR-0009`), `UC-SIS-03` (Estorno disparado internamente no cancelamento ou webhook tardio, `ADR-0007`, `D-46`, `D-57`) e `UC-SIS-04` (relay do outbox a cada 1 s em lotes de 50, `D-60`) não têm endpoint próprio; seus reflexos chegam ao front-end pelas rotas de leitura (#37, #46, #83) e pelo fluxo SSE (#49).

---

## 9. Contrato de Erros (RFC 9457) e Reação da UI

Toda resposta `4xx` ou `5xx` da API vem em `Content-Type: application/problem+json` com o schema `Problema` (`type`, `title`, `status`, `detail`, `instance`, `correlationId`, `codigo`, `erros[]` e campos extras específicos). Apenas `lib/api.ts`, `lib/api-error.ts` e `lib/erros-api.ts` conhecem esse formato (`API-18`). Nunca comparar strings de `detail` nem exibir `e.message` técnico ou stack trace (`API-13`).

### 9.1 Roteamento por status HTTP (`API-12`)

| Status HTTP | Significado | Comportamento em leitura (Server Component) | Comportamento em escrita (Server Action / Route Handler) |
|---|---|---|---|
| **`400`** | Entrada malformada ou contrato quebrado | Relança para `error.tsx` + `console.error` com `correlationId` | Mapeia `erros[]` para `setError(campo)` se presentes; caso contrário erro geral `root` + `console.error` |
| **`401`** | Sem sessão, JWT vencido ou sessão revogada | `redirect('/sessao-expirada?retorno=...')` (`AUTH-13`) | Em `/login` e reconfirmação de senha: `setError('root', ...)` genérico (`AUTH-08`); demais rotas: tenta 1 renovação e, falhando, limpa cookies e `redirect('/login?expirou=1')` |
| **`403`** | Papel insuficiente ou pré-condição de acesso | `TROCA_SENHA_OBRIGATORIA` → `/trocar-senha-obrigatoria`; `EMAIL_NAO_VERIFICADO` → `/verificar-email?pendente=1`; demais → `redirect('/acesso-negado')` (`AUTH-06`) | Mesmo redirecionamento por código; `AVALIACAO_NAO_PERMITIDA` → banner contextual na tela |
| **`404`** | Recurso inexistente ou de outro dono (`RN-CON-08`) | `notFound()` (ou tela "Produto indisponível" com sugestões em `/produtos/[slug]`) | `setError('root', 'Este registro não está mais disponível.')` + `router.refresh()` |
| **`409`** | Conflito de domínio / concorrência | Relança ou exibe estado atualizado conforme `codigo` | Trata pelo `codigo` em `lib/erros-api.ts` (ex.: exibe novos valores, atualiza Carrinho/fila ou erro em campo) |
| **`410`** | Token de verificação ou recuperação expirado/usado | Exibe tela de link expirado com botão de solicitar novo link | Banner com ação direta ("Enviar novo link") |
| **`413`** | Arquivo acima de 5 MB (`RN-CAT-06`) | — | Erro inline no componente de upload ("A imagem excede o limite de 5 MB.") |
| **`422`** | Regra de negócio de validação violada | — | Mapeia pelo `codigo` para `setError(campo)` ou `errors.root` (mantendo todos os dados digitados) |
| **`429`** | Limite de taxa ou bloqueio temporário (`D-52`) | Banner de espera respeitando `Retry-After` (sem retentativa automática) | `setError('root', ...)` exibindo espera em segundos/minutos; **nunca** repetir em laço |
| **`5xx` / rede / timeout** | Falha da API, rede ou ViaCEP (`503`) | `SERVICO_CEP_INDISPONIVEL` não quebra tela; demais relançam para `error.tsx` com "Tentar de novo" (`API-11`) | `console.error` com `correlationId` + mensagem humana geral em `errors.root` (`API-13`) |

### 9.2 Mapeamento completo dos 63 códigos de erro de domínio (`lib/erros-api.ts`)

| # | `codigo` | Status | Ação exata na UI de `apps/web` |
|---|---|---|---|
| 1 | `VALIDACAO_ENTRADA` | `400` | Aplica cada `{ campo, mensagem }` de `erros[]` via `setError(campo)`; se `erros` vazio, exibe mensagem geral em `root` e loga `correlationId`. |
| 2 | `IDEMPOTENCY_KEY_AUSENTE` | `400` | Bug interno do BFF: loga com `correlationId` e exibe mensagem geral em `root` pedindo para tentar novamente. |
| 3 | `ARQUIVO_IMAGEM_INVALIDO` | `400` | Erro inline no upload: "Formato inválido. Envie uma imagem JPEG, PNG ou WebP válida." |
| 4 | `WEBHOOK_TIMESTAMP_EXPIRADO` | `400` | Exclusivo de webhook back-end (não ocorre em `apps/web`); fallback para mensagem geral se visto. |
| 5 | `NAO_AUTENTICADO` | `401` | Em leitura: `redirect('/sessao-expirada')`. Em escrita: tenta 1 renovação; falhando, apaga cookies e vai a `/login?expirou=1`. |
| 6 | `CREDENCIAIS_INVALIDAS` | `401` | Em `/login`: `setError('root', 'E-mail ou senha incorretos.')` preservando e-mail (`AUTH-08`). Em troca de senha/LGPD: `setError('senhaAtual', 'Senha atual incorreta.')`. |
| 7 | `TOKEN_RENOVACAO_INVALIDO` | `401` | Apaga cookies de sessão e redireciona para `/login?expirou=1`. |
| 8 | `SESSAO_REVOGADA` | `401` | Apaga cookies de sessão (via `/sessao-expirada` se em RSC) e redireciona para `/login?expirou=1`. |
| 9 | `WEBHOOK_ASSINATURA_INVALIDA` | `401` | Exclusivo de webhook back-end (não ocorre em `apps/web`); fallback para mensagem geral se visto. |
| 10 | `ACESSO_NEGADO` | `403` | `redirect('/acesso-negado')` (`AUTH-06`). |
| 11 | `EMAIL_NAO_VERIFICADO` | `403` | Banner bloqueando checkout com botão "Reenviar e-mail de verificação" e link para `/verificar-email?pendente=1`. |
| 12 | `TROCA_SENHA_OBRIGATORIA` | `403` | `redirect('/trocar-senha-obrigatoria')` (`RN-CON-05`, `D-51`). |
| 13 | `AVALIACAO_NAO_PERMITIDA` | `403` | Banner na tela de Avaliação: "Você só pode avaliar Produtos de Pedidos já entregues." |
| 14 | `RECURSO_NAO_ENCONTRADO` | `404` | Em leitura: `notFound()`. Em escrita: banner `root` "Registro não encontrado" + `router.refresh()`. |
| 15 | `PRODUTO_INDISPONIVEL` | `404`/`409` | Em `/produtos/[slug]` (`404`): tela "Produto indisponível" com sugestões da mesma Subcategoria (`TC-CAT-04`). No Carrinho (`409`): banner + recarga do Carrinho destacando o item indisponível. |
| 16 | `TOKEN_EXPIRADO_OU_USADO` | `410` | Em `/verificar-email` ou `/recuperar-senha`: exibe aviso de link expirado/usado com botão para gerar novo link. |
| 17 | `ARQUIVO_MUITO_GRANDE` | `413` | Erro inline no upload: "O arquivo excede o tamanho máximo de 5 MB." |
| 18 | `ESTOQUE_INSUFICIENTE` | `409` | No checkout: exibe lista `itensSemEstoque` (solicitado vs disponível) com botão "Ajustar no Carrinho" (`TC-PED-11`). No Carrinho/Estoque: banner com quantidade disponível e recarga. |
| 19 | `VALORES_ALTERADOS` | `409` | Na revisão do checkout: renderiza banner com `novosValores` (`alteracoes[]`), recarrega `revisaoHash` e `Idempotency-Key` novos e pede confirmação explícita (`RN-PED-06`, `D-25`). |
| 20 | `LIMITE_PEDIDOS_PENDENTES` | `409` | Banner no checkout exibindo `limite` e lista clicável de `pedidosPendentes` em `Aguardando Pagamento` para pagar ou cancelar (`TC-PED-02`). |
| 21 | `IDEMPOTENCIA_EM_ANDAMENTO` | `409` | Banner informativo "Sua solicitação ainda está sendo processada" + botão para consultar/reconfirmar mantendo a mesma `Idempotency-Key`. |
| 22 | `TRANSICAO_INVALIDA` | `409` | Banner informando que o Status do Pedido mudou (ex.: já enviado ou assumido por outro Operador Logístico) + `router.refresh()` (`TC-CAN-02`, `TC-LOG-02`). |
| 23 | `PRAZO_PAGAMENTO_EXPIRADO` | `409` | Atualiza tela de Pagamento para "Prazo esgotado", desativa formulário/QR code e oferece "Refazer Pedido" (`TC-PAG-01`). |
| 24 | `PAGAMENTO_PENDENTE_EXISTENTE` | `409` | Recarrega pagamentos do Pedido (`router.refresh()`) e exibe o PIX ou boleto já ativo sem gerar duplicata (`TC-PAG-01`). |
| 25 | `FORMA_PAGAMENTO_NAO_PERMITIDA` | `409` | Banner no bloco de Pagamento explicando que não é possível trocar para/de boleto após a criação do Pedido (`RN-PAG-04`). |
| 26 | `PEDIDO_COM_OCORRENCIA_ABERTA` | `409` | Banner na tela do Operador Logístico explicando que a separação/expedição está travada até resolução pelo Administrador + `router.refresh()`. |
| 27 | `OCORRENCIA_JA_ABERTA` | `409` | Banner informando que já existe Ocorrência aberta neste Pedido + `router.refresh()`. |
| 28 | `OCORRENCIA_JA_RESOLVIDA` | `409` | Banner no painel do Administrador exibindo `resolucao` e `resolvidaEm` já registrados + `router.refresh()` (`TC-ADM-12`). |
| 29 | `CARRINHO_VAZIO` | `409` | Redireciona para `/carrinho` com aviso de que não há itens ativos para finalizar. |
| 30 | `LIMITE_QUANTIDADE_PRODUTO` | `409` | Erro inline no seletor de quantidade informando o limite máximo de unidades por Produto por Pedido (`RN-PED-03`). |
| 31 | `ITEM_JA_NA_LISTA_DESEJOS` | `409` | Aviso discreto ("Este Produto já está na sua Lista de Desejos.") mantendo o botão marcado. |
| 32 | `LIMITE_LISTA_DESEJOS_ATINGIDO` | `409` | Banner na página/Lista de Desejos: "Sua Lista de Desejos atingiu o limite de 100 Produtos. Remova um item para salvar outro." |
| 33 | `LIMITE_ENDERECOS_ATINGIDO` | `409` | Banner em `/enderecos` e `/checkout`: "Você já cadastrou o máximo de 5 Endereços de Entrega. Exclua um para adicionar outro." |
| 34 | `PEDIDOS_NAO_FINALIZADOS` | `409` | Modal de exclusão de conta lista `pedidosPendentes` (número e Status do Pedido) explicando que só é possível excluir após entrega ou cancelamento (`TC-LEG-04`). |
| 35 | `EMAIL_JA_VERIFICADO` | `409` | Banner positivo "Seu e-mail já está verificado." com link para continuar comprando. |
| 36 | `EMAIL_JA_CADASTRADO` | `409` | No formulário de contas internas: `setError('email', 'Este e-mail já está em uso por outro Usuário.')`. |
| 37 | `AUTO_DESATIVACAO_PROIBIDA` | `409` | Banner em `/admin/contas-internas`: "Você não pode desativar a própria conta." (`RN-CON-07`). |
| 38 | `ULTIMO_ADMINISTRADOR_ATIVO` | `409` | Banner em `/admin/contas-internas`: "Não é possível desativar ou alterar o papel do último Administrador ativo." (`RN-CON-07`). |
| 39 | `AVALIACAO_JA_EXISTE` | `409` | Banner com link direto para editar a Avaliação existente em `/avaliacoes` (`RN-AVA-02`). |
| 40 | `CATEGORIA_DUPLICADA` | `409` | `setError('nome', 'Já existe uma Categoria ou Subcategoria com este nome neste nível.')` (`D-65`). |
| 41 | `CATEGORIA_NAO_VAZIA` | `409` | Banner exibindo `totalSubcategorias` e `totalProdutos` (incluindo Produtos Desativados) que impedem a exclusão (`TC-ADM-01`). |
| 42 | `PRODUTO_SEM_IMAGEM` | `409` | Banner em `/admin/produtos/[id]`: "Envie pelo menos 1 imagem antes de ativar este Produto." com foco na galeria (`RN-CAT-05`). |
| 43 | `LIMITE_IMAGENS_ATINGIDO` | `409` | Aviso inline na galeria: "Limite de 8 imagens por Produto atingido. Remova uma antes de enviar outra." |
| 44 | `ULTIMA_IMAGEM_PRODUTO_ATIVO` | `409` | Aviso inline na galeria: "Desative o Produto antes de remover a última imagem." (`RN-CAT-05`). |
| 45 | `PROMOCAO_SOBREPOSTA` | `409` | Banner exibindo datas e preço da `promocaoConflitante` para o Administrador ajustar o período (`TC-ADM-06`). |
| 46 | `PROMOCAO_NAO_VIGENTE` | `409` | Banner informando que a Promoção não está vigente + `router.refresh()`. |
| 47 | `PROMOCAO_JA_INICIADA` | `409` | Banner informando que Promoções já iniciadas não podem ser excluídas (use "Encerrar") + `router.refresh()`. |
| 48 | `CUPOM_DUPLICADO` | `409` | `setError('codigo', 'Já existe um Cupom com este código.')`. |
| 49 | `CUPOM_JA_UTILIZADO` | `409` | Banner no formulário de Cupom destacando que tipo, valor, teto e regras não podem ser alterados após o primeiro uso (`RN-PRC-15`). |
| 50 | `IDEMPOTENCIA_CORPO_DIFERENTE` | `422` | BFF recarrega revisão gerando nova `Idempotency-Key` e exibe aviso para o Cliente revisar e confirmar novamente. |
| 51 | `CUPOM_INVALIDO` | `422` | `setError('cupomCodigo', detail)` exibindo o motivo exato devolvido pela API (vencido, esgotado, valor mínimo, já usado, sem itens elegíveis) (`TC-CAR-04`). |
| 52 | `PARCELAMENTO_INVALIDO` | `422` | `setError('parcelas', detail)` mantendo método selecionado e recarregando opções válidas de parcelas (`RN-PAG-02`). |
| 53 | `SENHA_VAZADA` | `422` | Use o `detail` do Problem Details em `setError('senha', ...)` ou `setError('novaSenha', ...)`. A API informa se o problema é o comprimento ou uma ocorrência na lista de vazamentos (`RN-CON-03`). |
| 54 | `CADASTRO_NAO_CONCLUIDO` | `422` | `setError('root', 'Não foi possível concluir o cadastro com os dados informados.')` sem apontar se colidiu e-mail ou CPF (`RN-CON-13`, `TC-CON-02`). |
| 55 | `CATEGORIAS_DIFERENTES` | `422` | Banner em `/comparar`: "Só é possível comparar Produtos da mesma Categoria." oferecendo limpar seleção (`RN-CAT-11`). |
| 56 | `HIERARQUIA_CATEGORIA_INVALIDA` | `422` | `setError('categoriaPaiId', ...)` ou `setError('categoriaId', ...)` explicando o limite de 2 níveis e vínculo obrigatório a Subcategoria (`RN-CAT-01`, `RN-CAT-02`). |
| 57 | `PRECO_PROMOCIONAL_INVALIDO` | `422` | `setError('precoPromocionalCentavos', ...)` ou `setError('fimEm', ...)` conforme `erros[]` (`RN-PRC-01`). |
| 58 | `FAIXAS_FRETE_INVALIDAS` | `422` | Exibe `erros[]` na tabela de faixas de peso destacando buraco, sobreposição, início diferente de 0 g ou última faixa fechada (`RN-FRT-07`). |
| 59 | `LOGIN_BLOQUEADO` | `429` | `setError('root', 'Muitas tentativas. Aguarde 15 minutos antes de tentar novamente.')` sem confirmar se o e-mail existe (`RN-CON-10`, `RN-CON-13`). |
| 60 | `LIMITE_REQUISICOES_EXCEDIDO` | `429` | Banner/erro `root` pedindo para aguardar usando `Retry-After` (ex.: 60 s no reenvio de e-mail); sem retentativa automática (`D-52`). |
| 61 | `LIMITE_CONEXOES_SSE` | `429` | Aviso discreto no sino: "Limite de 5 abas conectadas em tempo real atingido. Feche outra aba e clique em Reconectar." (`D-52`). |
| 62 | `ERRO_INTERNO` | `500` | Loga `correlationId` no servidor; em leitura aciona `error.tsx` com "Tentar de novo", em escrita exibe mensagem humana geral em `root` (`API-13`). |
| 63 | `SERVICO_CEP_INDISPONIVEL` | `503` | Não bloqueia o formulário de Endereço de Entrega: exibe aviso discreto "Não foi possível consultar o CEP agora. Preencha o endereço manualmente." e libera todos os campos (`D-24`, `TC-CON-11`). |

---

## 10. Cache Explícito, Segurança HTTP/CSP, Acessibilidade WCAG 2.2 AA e Testes

### 10.1 Política de cache explícito por domínio (`API-06`, `DEC-10`)

> **Atenção ao template do Next 16.4 (`DEC-10`):** ao criar `apps/web` com `create-next-app`, **apague imediatamente** `cacheComponents: true` e `partialPrefetching: true` de `next.config.ts`. Com `cacheComponents` ligado, as opções `cache` e `next: { revalidate, tags }` do `fetch` deixam de valer.

Nenhuma chamada `fetch` em `lib/api.ts` pode omitir opção explícita de cache. Valores de `revalidate` devem ser literais numéricos (ex.: `60`, nunca `60 * 1`).

| Domínio | Opção de `fetch` | `tags` | Invalidação |
|---|---|---|---|
| **Árvore de Categorias públicas** (`GET /v1/categorias`) | `next: { revalidate: 300, tags: ['categorias'] }` | `categorias` | `updateTag('categorias')` nas mutações de `UC-ADM-01` |
| **Vitrines Home e Listagem de Categoria** (`GET /v1/produtos`) | `next: { revalidate: 60, tags: ['catalogo'] }` | `catalogo` | `updateTag('catalogo')` nas mutações de Produto, Estoque e Promoção; `revalidateTag('catalogo', 'max')` em upload e criação de Pedido |
| **Busca com termo livre** (`GET /v1/produtos?busca=...`) | `next: { revalidate: 30, tags: ['catalogo'] }` | `catalogo` | Mesma invalidação de `catalogo` |
| **Detalhe do Produto** (`GET /v1/produtos/{slug}`) | `next: { revalidate: 60, tags: ['catalogo', 'produto:<slug>'] }` | `catalogo`, `produto:<slug>` | `updateTag('produto:<slug>')` em edição/desativação |
| **Avaliações públicas do Produto** | `next: { revalidate: 60, tags: ['avaliacoes:<produtoId>'] }` | `avaliacoes:<produtoId>` | `updateTag('avaliacoes:<produtoId>')` ao criar, editar, ocultar ou reexibir Avaliação |
| **Consulta de CEP** (`GET /v1/cep/{cep}`) | `next: { revalidate: 86400 }` | — | Expiração natural de 24 h |
| **Imagens WebP** (`/imagens/[arquivo]`) | `cache: 'force-cache'` + `immutable` (nome UUID imutável, `D-22`) | — | Nunca sobrescrito (cada upload gera novo UUID) |
| **Qualquer dado autenticado, Carrinho, Estoque em checkout, Pedidos, Pagamentos, Notificações, Painel do Administrador e Operação Logística** | `cache: 'no-store'` | — | Sempre fresco por requisição (`API-06`) |

### 10.2 Segurança HTTP (`PROD-02`) e CSP com nonce (`PROD-03`)

**1. `next.config.ts` (`PROD-02`, `DEC-10`):** define cabeçalhos globais em `headers()` para `/:path*`:
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Frame-Options: DENY`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `Strict-Transport-Security: max-age=63072000; includeSubDomains` **somente** quando servido sobre HTTPS em produção.

**2. `proxy.ts` (`PROD-03`, `AUTH-01`):** gera nonce criptográfico por requisição (`Buffer.from(crypto.randomUUID()).toString('base64')`) e injeta `x-nonce` e `Content-Security-Policy` exclusivamente em `requestHeaders` (`NextResponse.next({ request: { headers: requestHeaders } })`) — nunca expondo `x-nonce` nos cabeçalhos de resposta ao navegador — além de gravar a diretiva `Content-Security-Policy` na resposta:
- Diretivas base: `default-src 'self'`, `script-src 'self' 'nonce-<valor>' 'strict-dynamic'` (adicionando `'unsafe-eval'` **apenas** quando `NODE_ENV === 'development'`), `style-src 'self' 'nonce-<valor>'`, `img-src 'self' data: blob:`, `font-src 'self'`, `connect-src 'self'` (navegador só fala com o BFF, inclusive SSE), `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`.
- **Implantação gradual (`PROD-03`):** ativar inicialmente como `Content-Security-Policy-Report-Only`, validar zero violações em todas as rotas (incluindo login, formulários, fontes e QR code PIX) e então alternar para imposição (`Content-Security-Policy`).
- **Matcher otimizado:** excluir `_next/static`, `_next/image`, `favicon.ico`, `/imagens/:path*`, `/sessao-expirada` (da checagem de cookie) e requisições com cabeçalhos `next-router-prefetch` ou `purpose: prefetch`, evitando geração inútil de nonces e respeitando a regra de que o Next continua aplicando `proxy.ts` em `_next/data`.

### 10.3 Requisitos CSS Base UI e Acessibilidade WCAG 2.2 AA (`CSS-*`, `PROD-08`, `D-35`)

- **Regras CSS obrigatórias do Base UI (`app/globals.css` e `app/layout.tsx`):**
  1. Envolver o conteúdo raiz de `app/layout.tsx` em `<div className="root">{children}</div>` com `.root { isolation: isolate; }` para criar contexto de empilhamento isolado e impedir que `z-index` da página sobreponha `Dialog`, `Popover`, `Select` e `Drawer` renderizados em portals.
  2. Declarar `body { position: relative; }` para que backdrops com `position: absolute` cubram integralmente a viewport visual após rolagem no Safari iOS `26+`.
- **Ergonomia tátil e mobile-first (`D-37`, [`01-ux-telas.md`](pesquisa/01-ux-telas.md)):**
  - Alvos interativos (botões, links de ação, controles de quantidade, checkboxes, estrelas de Avaliação) com área mínima de **`48×48 px`** e espaçamento mínimo de **`8 px`** entre alvos adjacentes.
  - Design mobile-first testado a partir de **`360 px`** sem rolagem horizontal, sem dropdowns longos para UF/validade e sem gestos ocultos (*swipe* obrigatório) para remover itens.
- **Contraste, foco e regiões dinâmicas (`CSS-12`, `CSS-14`, `PROD-08`):**
  - Contraste mínimo **4,5:1** para texto normal e **3:1** para texto grande/componentes (WCAG 2.2 AA). Nunca usar cor como único indicador de Status do Pedido ou erro: combinar cor + ícone + rótulo textual.
  - Foco visível em todo elemento focável (`focus-visible:ring-2`, nunca `outline-none` sem substituto).
  - Uso obrigatório de `aria-live="polite"` para: contador de resultados de busca, mudanças de subtotal no Carrinho, cópia de *Pix Copia e Cola*/linha digitável, confirmação de Pagamento PIX via SSE e contador do sino de Notificações (`TC-NOT-01`); `role="alert"` (`aria-live="assertive"`) para erros de formulário e banners críticos.
  - Estrelas de Avaliação implementadas com `<fieldset>`/`<legend>` e `<input type="radio">` navegáveis por teclado.
  - Zero *dark patterns*: consentimento de marketing sempre desmarcado por padrão (`TC-LEG-05`, `RN-LEG-06`), preço à vista em destaque (`TC-LEG-02`), cancelamento acessível em até 2 cliques (`TC-CAN-01`) e Frete visível desde a PDP e Carrinho.
- **Desempenho (`D-36`, `PROD-09`):** LCP `≤ 2,5 s` (p75) em `/`, `/categorias/[slug]` e `/produtos/[slug]`, medido em `pnpm build && pnpm start` com `next/image` (usando `larguraPx`/`alturaPx` retornados pela API para CLS zero e `priority`/preload na imagem principal) e `next/font`.

### 10.4 Pirâmide de testes em `apps/web` (`DEC-06`, `PROD-08`, `PROD-11`, `D-38`)

| Nível | Ferramenta e pasta | O que cobre |
|---|---|---|
| **Unitário e componente** | Vitest + Testing Library (`__tests__/`) | `lib/formatar.ts` (centavos BRL, datas `America/Sao_Paulo`, parcelas), `lib/schemas/*` (Zod 4, CPF, Luhn, `z.file()`), `lib/erros-api.ts` (`resultadoDeErro` para os 63 códigos), `lib/tratar-erro.ts`, componentes de formulário (erros inline, `aria-invalid`, preservação de dados). |
| **Ponta a ponta + WCAG 2.2 AA** | Playwright + `@axe-core/playwright` (`e2e/`) rodando sobre `pnpm build && pnpm start` contra stub+Prism (`e2e:stub`) ou API real + PostgreSQL descartável | **Fluxos críticos obrigatórios (`D-38`):** `TC-PED-10` (compra completa com PIX + SSE + axe), `TC-PAG-03` (cartão recusado e nova tentativa), `TC-CAN-01` (cancelamento pelo Cliente com Estorno), `TC-PED-11` (disputa simultânea pela última unidade). **Injeção de falhas BFF sem `experimental.testProxy` (`DEC-10`):** `e2e/erros-bff.spec.ts` exercita `401`, `403`, `404` (`not-found.tsx`), `429`, `500` e indisponibilidade (`error.tsx` com `"Tentar de novo"`) via `POST /__cenario` + `POST /__reset` em `beforeEach` no stub atrás de `prism proxy --errors`. **Demais TCs Playwright de [`docs/requisitos/casos-de-teste.md`](requisitos/casos-de-teste.md):** `TC-CAT-02`, `TC-CAT-03`, `TC-CAT-04`, `TC-CAT-06`, `TC-CAR-03`, `TC-CAR-05`, `TC-CON-05`, `TC-CON-08`, `TC-PED-09`, `TC-PAG-01`, `TC-NOT-01`, `TC-LOG-01`, `TC-LEG-01`, `TC-LEG-02`, `TC-LEG-05`. |
| **Varredura de acessibilidade** | `new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()` | Asserção `expect(results.violations).toEqual([])` nas telas abertas **e** após abrir gavetas, modais e menus (`locator.waitFor()`). Evitar `.exclude()` amplo; anexar JSON em `testInfo.attach()` em CI e complementar com roteiro manual de teclado (`Tab`/`Shift+Tab`/`Esc`) em `375 px`/`360 px`. |

---

## 11. Fluxo Diário de Trabalho Front × Back (2 Devs)

O monorepo pnpm (`ADR-0004`) organiza `apps/web`, `apps/api` e `packages/contrato` para que o dev front-end e o dev back-end avancem em paralelo sem espera mútua.

### 11.1 Consumo de tipos do contrato (`packages/contrato`)

1. O arquivo `packages/contrato/openapi.yaml` gera declarações TypeScript sem custo de runtime via `openapi-typescript` (Node.js `20+`), exportando `paths` e `components` em `@loja/contrato`.
2. `apps/web/tsconfig.json` mantém `noUncheckedIndexedAccess: true` e `moduleResolution: "bundler"`, garantindo checagem estrita em coleções, respostas paginadas e campos opcionais.
3. `lib/api.ts` usa os tipos gerados de `@loja/contrato` sobre o `fetch` nativo do Next.js (sem `openapi-fetch` nem Axios, preservando `next: { revalidate, tags }` e `cache: 'no-store'`) e valida respostas críticas em runtime com Zod 4 (`API-04`).

### 11.2 Desenvolvimento paralelo com `prism mock` (antes de a rota existir na API)

Enquanto um endpoint ainda não foi implementado em `apps/api`, o dev front-end roda o Stoplight Prism localmente ou via Docker Compose (`ADR-0001`):

```bash
# Local (porta padrao 4010)
pnpm --filter @loja/contrato exec prism mock openapi.yaml -p 4010

# Com geracao dinamica de dados realistas
pnpm --filter @loja/contrato exec prism mock openapi.yaml -p 4010 -d

# Dentro de Docker (flag -h 0.0.0.0 OBRIGATORIA)
prism mock /contrato/openapi.yaml -h 0.0.0.0 -p 4010
```

**Dois alertas obrigatórios do Prism para `apps/web`:**

1. **Bind de rede em Docker (`-h 0.0.0.0`):** por padrão, o Prism escuta em `127.0.0.1` e fica inacessível fora do contêiner sem `-h 0.0.0.0`.
2. **Prefixo `/v1` ignorado:** o Prism ignora o prefixo de caminho de `servers[].url` (`/v1`) ao montar as rotas do mock. Portanto, `lib/env.ts` / `lib/api.ts` devem compor as chamadas de forma que apontar `API_BASE_URL=http://localhost:4010` (mock) ou `API_BASE_URL=http://localhost:3001/v1` (API NestJS real) resolva todas as rotas sem alterar código de serviço (mantenha o prefixo `/v1` na `API_BASE_URL` da API real e os caminhos relativos sem prefixo duplicado, ou normalize a base em `lib/api.ts`).
3. **Testando cenários de erro e borda no mock:** envie `Prefer: example=<nome>` ou `Prefer: code=409` nos testes locais para exercitar `VALORES_ALTERADOS`, `ESTOQUE_INSUFICIENTE`, `LOGIN_BLOQUEADO` e `SERVICO_CEP_INDISPONIVEL` em `application/problem+json`. Para SSE, habilite `SSE_MOCK_ENABLED=true` no `.env.local` (`ADR-0006`).

### 11.3 Integração incremental com `prism proxy --errors`

Quando o dev back-end começar a entregar os módulos em `apps/api` (ex.: porta `3001`), os dois devs conectam `apps/web` ao **Validation Proxy** do Prism:

```bash
pnpm --filter @loja/contrato exec prism proxy openapi.yaml http://localhost:3001/v1 -p 4010 --errors
```

- O Prism encaminha cada requisição do BFF para a API NestJS real e **falha explicitamente (`--errors`)** se houver qualquer divergência de contrato tanto no envio do front quanto na resposta do back.
- **Fallback automático em `501 Not Implemented`:** rotas ainda em construção na API podem devolver `501`; o Prism intercepta e responde automaticamente usando o mock do `openapi.yaml`, permitindo integração tela a tela sem travar o restante da aplicação.
- O proxy pode rodar também na suíte Playwright em CI apenas trocando `API_BASE_URL`; **nunca** entra em produção.

### 11.4 Ritual para propor alterações no `openapi.yaml` (`ADR-0001`, `ADR-0004`)

1. Descobriu um campo ausente, filtro novo ou código de erro novo ao implementar uma tela? **Não** ajuste o código esperando "combinar depois".
2. Abra um PR alterando `packages/contrato/openapi.yaml` e `docs/contrato/dtos.md`, rode a validação do contrato (Redocly) e regenere os tipos com `openapi-typescript`.
3. O GitHub Actions (`D-29`) valida o OpenAPI e roda `tsc` em `apps/web` e `apps/api`, apontando imediatamente qualquer impacto nos dois lados.
4. O PR em `packages/contrato` **só entra com aprovação dos dois devs** (`ADR-0004`). Após o merge, ambos atualizam a branch e seguem em paralelo com contrato 100% sincronizado.

---

## 12. Como rodar o front

Execute os comandos abaixo a partir da raiz do monorepo (`pnpm --filter web ...`).

### 12.1 Com a API real (`apps/api`, mantida pelo Caio)

1. Garanta que o back-end (`apps/api` em `http://localhost:3001/v1`, PostgreSQL 18 e Mailpit) esteja rodando conforme [`docs/guia-desenvolvimento.md`](guia-desenvolvimento.md).
2. Configure `apps/web/.env` a partir de `apps/web/.env.example` (mantendo `API_BASE_URL=http://localhost:3001/v1` e `APP_BASE_URL=http://localhost:3000`).
3. Suba o servidor de desenvolvimento:

```bash
pnpm --filter web dev
```

O front fica disponível em `http://localhost:3000` com recarregamento automático.

### 12.2 Com stub local (sem precisar da API real)

Para navegar pelas páginas do front sem ligar `apps/api` nem PostgreSQL, use o comando único:

```bash
pnpm --filter web run front:stub
```

- Sobe o stub *stateful* do Marco 1 (`127.0.0.1:4011`) atrás de `prism proxy --errors` (`127.0.0.1:4010`) — ou reaproveita o stub caso `:4010/categorias` já esteja respondendo `200`.
- Executa `pnpm build` apenas quando `apps/web/.next/BUILD_ID` ainda não existe (use `pnpm --filter web run front:stub -- --build` para forçar novo build e `-- --porta 3200` para escolher outra porta).
- Inicia `next start` em `http://127.0.0.1:3000` (ou na porta escolhida), imprime as URLs principais e encerra os processos iniciados ao pressionar `Ctrl+C`.
- **Login de teste do stub (`cliente.a`):** `cliente.a@loja-eletronicos.local` / `ClienteADev2026!` (Ana Oliveira).
- **Aviso:** os dados do stub são fictícios, ficam apenas em memória e **somem ao desligar**.

### 12.3 Testes e verificação do loop

```bash
# Verificação rápida durante uma tarefa (~12–15 s: tipos, lint incremental e testes unitários relacionados)
pnpm --filter web run verify:tarefa

# Verificação completa antes de integrar (~3 min: lint, typecheck, unitários, build, E2E com stub+Prism, Lighthouse CI e holdouts)
pnpm --filter web run verify:main
```

Siga imediatamente para [`pre-implementacao.md`](pre-implementacao.md) para executar as próximas fases da sequência (Fase 2: bootstrap do monorepo e vertical slice; Fase 3: entrega iterativa por módulos e aceite), logo após a conclusão desta Fase 1.
