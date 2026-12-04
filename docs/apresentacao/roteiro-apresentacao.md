# Estrutura da Apresentação e Roteiro dos Apresentadores — Sistemas Web

**Projeto:** Loja de Eletrônicos (`loja-eletronicos`) — E-commerce B2C Full-Stack  
**Disciplina:** Sistemas Web  
**Formato:** 3 Partes (Documentação & Self-Improving Loops → Front-end Completo → Back-end Completo)  
**Duração sugerida:** 20 a 25 minutos (+ 5 min para demonstração ao vivo / perguntas)  
**Observação:** Este documento define a **estrutura narrativa** e o **roteiro falado + explicação técnica** dos apresentadores (sem geração de slides nesta etapa).

---

## Visão Geral e Arquitetura da Apresentação

| Parte | Apresentador | Tema | Tempo Sugerido | Foco Principal para o Professor |
|---|---|---|---:|---|
| **Parte 1** | **Apresentador 1** | Documentação do Projeto e Metodologia com *Self-Improving Loops* | 6–7 min | Engenharia de software, rastreabilidade 100%, *Contract-First* e uso científico/mensurável de agentes de IA |
| **Parte 2** | **Apresentador 2** | Front-end Completo (`apps/web`) | 7–8 min | Next.js 16 como BFF seguro, cookies `__Host-`, CSP com *nonce*, Design System WCAG 2.2 AA, 44 telas, cache, SSE e pirâmide de testes |
| **Parte 3** | **Apresentador 3** | Back-end Completo (`apps/api` + `@loja/contrato` + PG 18) | 7–8 min | NestJS 12 modular, PostgreSQL 18 (34 tabelas, `UUID v7`, `bigint`, `EXCLUDE USING gist`), concorrência/idempotência, segurança OWASP/LGPD, Outbox+SSE e carga `k6` (`jit=off`) |
| **Fechamento** | **Apresentador 3 / Todos** | Síntese + Perguntas da Banca | 2–3 min | Conexão ponta a ponta e preparação para perguntas técnicas difíceis |

```mermaid
flowchart LR
    U["Navegador (Cliente / Operador / Admin)"] -->|"HTTPS + Cookies __Host- HttpOnly + CSP Nonce"| BFF["apps/web (Next.js 16 BFF)"]
    BFF -->|"Server-to-Server + Bearer JWT + X-BFF-Proxy-Secret"| API["apps/api (NestJS 12 — 98 rotas /v1)"]
    API -->|"ecommerce_app (somente DML, jit=off)"| DB[("PostgreSQL 18 — 34 tabelas")]
    C["packages/contrato (OpenAPI 3.1)"] -.->|"Tipos TS + Prism Proxy --errors"| BFF
    C -.->|"Tipos TS + Prism Proxy --errors"| API
    API -->|"Transactional Outbox -> SSE"| BFF
```

> [!TIP]
> **Como usar o roteiro abaixo:** Cada bloco tem três camadas:
> 1. **Tópicos estruturais** (o que vai entrar depois quando fizermos os slides);
> 2. **Fala sugerida** (linguagem natural e segura para apresentar em sala);
> 3. **Explicação técnica ("O que você está falando")** — o porquê técnico por trás da fala, para o apresentador dominar o assunto e responder perguntas sem decorar texto vazio.

---

# PARTE 1 — Documentação do Projeto e Metodologia de Trabalho com *Self-Improving Loops* (Apresentador 1)

**Objetivo da Parte 1:** Mostrar que o sistema não nasceu de improviso: teve engenharia de requisitos rigorosa, arquitetura orientada a contrato (*Contract-First*) e um método estruturado e mensurável de melhoria contínua (*Self-Improving Loops*) para conduzir o desenvolvimento com agentes de IA.

---

## Bloco 1.1 — Abertura: O Domínio, o Problema e o Monorepo (1,5 min)

### Tópicos da Estrutura
- Identidade: **Loja de Eletrônicos** — e-commerce B2C próprio (sem depender de marketplaces).
- 4 perfis de uso: **Visitante** (anônimo com carrinho persistido), **Cliente**, **Operador Logístico** e **Administrador**.
- Problemas reais de Sistemas Web resolvidos: concorrência na última unidade do estoque, cobrança duplicada, pagamentos assíncronos via webhook, segurança de sessão sem JWT no navegador, conformidade brasileira (**CDC**, **Decreto 7.962/2013**, **LGPD**) e acessibilidade **WCAG 2.2 AA**.
- Estrutura do monorepo `pnpm`: `apps/web` (Front + BFF), `apps/api` (API NestJS + PostgreSQL 18), `packages/contrato` (OpenAPI 3.1), `infra/` e `docs/` — subindo do zero em até 3 comandos (`pnpm install`, `docker compose up -d`, `pnpm dev`).

### Fala Sugerida
> "Boa noite, professor e turma. Hoje vamos apresentar a **Loja de Eletrônicos**, um sistema web completo de e-commerce B2C desenvolvido em monorepo, dividido em três grandes pilares que vamos percorrer agora: primeiro, toda a engenharia de documentação e a nossa metodologia de *Self-Improving Loops*; depois, o Front-end completo em Next.js atuando como BFF; e por fim, o Back-end em NestJS com PostgreSQL 18.
>
> Em vez de fazer apenas um CRUD de produtos e carrinho, nós desenhamos o sistema para resolver os problemas críticos de um e-commerce real na web: concorrência quando dois clientes compram a última unidade ao mesmo tempo, proteção contra pedidos duplicados, confirmação assíncrona de pagamentos via webhook, atualizações em tempo real, segurança de sessão sem expor tokens ao navegador e conformidade com CDC, LGPD e acessibilidade WCAG 2.2 AA. Todo o projeto vive em um monorepo `pnpm` com front, back, contrato compartilhado e infraestrutura Docker subindo em três comandos."

### Explicação Técnica (para o apresentador dominar)
- **Por que destacar "monorepo `pnpm`"?** Porque `apps/web`, `apps/api` e `packages/contrato` compartilham tipos TypeScript localmente (`workspace:*`) sem precisar publicar pacotes externos, evitando que front e back fiquem dessincronizados.
- **Por que citar os 4 perfis?** Mostra que o sistema tem **RBAC (Controle de Acesso Baseado em Papéis)** real: o Visitante navega e usa carrinho; o Cliente compra e acompanha pedidos; o Operador Logístico gerencia separação, expedição e ocorrências; o Administrador gerencia catálogo, frete, cupons, contas internas e moderação.

---

## Bloco 1.2 — Engenharia de Requisitos e Rastreabilidade 100% Verificável (1,5 min)

### Tópicos da Estrutura
- Documentação produzida **antes do código** (3 fases de pré-implementação) e consolidada em `docs/`.
- Números verificados da engenharia do projeto:
  - **7 pesquisas de base** (UX, ACID, OWASP/LGPD, legislação, BFF, Design System e Self-Improving Loop);
  - **71 Decisões de Produto (`D-01`..`D-71`)** e **11 ADRs (`ADR-0001`..`ADR-0011`)**;
  - **108 Regras de Negócio (`RN-`)**, **41 Casos de Uso (`UC-`)**, **90 Requisitos Funcionais (`RF-`, ISO 29148)** e **80 Requisitos Não Funcionais (`RNF-`, ISO 25010 + OWASP ASVS 5.0)**;
  - **34 tabelas** modeladas em **9 diagramas ER** e **89 Casos de Teste (`TC-`)** cobrindo **98 operações OpenAPI**.
- **Glossário (`GLOSSARY.md`)** com linguagem ubíqua e **Índice de IDs (`docs/indice-de-ids.md`)** + **Matriz de Rastreabilidade Bidirecional (`docs/requisitos/rastreabilidade.md`)** com **100% de cobertura** e zero itens órfãos.

### Fala Sugerida
> "Antes de escrever a primeira linha de código, nós estruturamos uma base completa de engenharia de requisitos. Partimos de sete pesquisas técnicas — incluindo segurança OWASP, transações ACID e legislação brasileira — que fundamentaram **71 decisões de produto** e **11 ADRs**, que são registros formais de decisões arquiteturais.
>
> A partir disso, especificamos **108 regras de negócio**, **41 casos de uso**, **90 requisitos funcionais** no padrão ISO 29148, **80 requisitos não funcionais** baseados na ISO 25010 e OWASP ASVS, **34 tabelas** no modelo de dados e **89 casos de teste** mapeados para **98 operações da API**.
>
> O ponto mais importante é que essa documentação não ficou solta: nós mantemos um **Glossário** para evitar ambiguidade de termos e uma **matriz de rastreabilidade bidirecional** com **100% de cobertura** — ou seja, cada requisito liga diretamente a regras de negócio, casos de uso, rotas OpenAPI e casos de teste, sem nenhum item órfão."

### Explicação Técnica (para o apresentador dominar)
- **O que é ADR (*Architecture Decision Record*)?** É um documento curto que registra *o que* decidimos (ex.: usar Next.js como BFF ou PostgreSQL com migrações manuais), *por que* decidimos assim e *quais trade-offs* aceitamos.
- **O que é Linguagem Ubíqua (`GLOSSARY.md`)?** Vem de Domain-Driven Design (DDD): todo o time (e os agentes) usa o mesmo nome para o mesmo conceito — por exemplo, sempre "Estorno" em vez de "reembolso", sempre "Visitante" em vez de "guest". Isso evita bugs de interpretação entre código, banco e documentação.
- **O que significa rastreabilidade bidirecional?** Se o professor apontar um endpoint qualquer (ex.: cancelamento de pedido), conseguimos rastrear de volta qual `RF`, `UC`, `RN` e `TC` justificam aquele endpoint — e vice-versa.

---

## Bloco 1.3 — Marcos (0 a 4), *Contract-First* e Comunicação Front × Back (1,5 min)

### Tópicos da Estrutura
- Fatiamento em **5 Marcos verticais (Marco 0 ao Marco 4)**:
  - **M0:** Fundação do monorepo, PG 18, Mailpit, contrato e CI.
  - **M1 (23 rotas):** Auth BFF, Conta/Endereços, Catálogo, Imagens WebP, Frete/CEP.
  - **M2 (14 rotas):** Carrinho, Checkout, Pedido atômico, Pagamentos, Webhook HMAC, Outbox + SSE.
  - **M3 (18 rotas):** Pós-venda, Cancelamento/Estorno, Lista de Desejos, Avaliações, Operador Logístico.
  - **M4 (43 rotas):** Painel Admin completo, LGPD, CSP com *nonce*, Playwright + `axe-core` e Carga `k6` (**total: 98/98 rotas e 89/89 TCs**).
- **Abordagem *Contract-First* (`ADR-0001`):** `packages/contrato/openapi.yaml` (OpenAPI 3.1) é a fonte única da verdade; gera tipos automaticamente (`openapi-typescript`), desbloqueia o front com `prism mock` e atua como árbitro imparcial na integração com `prism proxy --errors`.
- **Comunicação assíncrona rastreada (`docs/mensagens-para-o-caio.md`):** protocolo formal de recados entre Front e Back (ex.: `P-43` a `P-46`, todas fechadas com commits vinculados em contrato, API e Web).

### Fala Sugerida
> "Para executar um escopo de 98 rotas sem travar o time, fatiámos o projeto em **cinco marcos verticais**, do Marco 0 ao Marco 4 — indo da fundação e catálogo até checkout transacional, logística e painel administrativo com LGPD e testes de carga.
>
> O coração dessa integração foi o desenvolvimento **Contract-First**. Nenhuma rota ou campo podia existir no código sem existir antes no `openapi.yaml`. Esse arquivo gera automaticamente os tipos TypeScript do front e do back via `@loja/contrato`. Enquanto o back implementava a API, o front desenvolvia em paralelo usando um stub validado pelo **Stoplight Prism** em modo *proxy* com `--errors` — ou seja, qualquer divergência de campo, status ou cabeçalho quebrava o teste imediatamente.
>
> Além disso, criamos um protocolo de comunicação assíncrona entre front e back no arquivo `mensagens-para-o-caio.md`. Sempre que o front descobria uma lacuna contratual — como as pendências P-43 a P-46 — ela era registrada ali e só marcada como resolvida após o ajuste coordenado no contrato, na API e no front."

### Explicação Técnica (para o apresentador dominar)
- **Por que *Contract-First* é melhor que *Code-First* em equipes?** No *Code-First*, o front precisa esperar o back terminar a rota para descobrir o formato do JSON. No *Contract-First*, o contrato é fechado antes, vira tipo TypeScript compartilhado e o **Prism** garante matematicamente que tanto o mock quanto a API real obedecem exatamente ao mesmo contrato.
- **O que foram `P-43` a `P-46`?** Exemplos concretos de evolução controlada de contrato: correção de `oneOf` para `anyOf` em erros `409` no OpenAPI (`P-43`), inclusão de `produtoSlug` em avaliações (`P-44`), filtro de estorno com falha no Admin (`P-45`) e resumo de itens/destino na fila logística sem query N+1 (`P-46`).

---

## Bloco 1.4 — Metodologia de *Self-Improving Loops* (1,5 min)

### Tópicos da Estrutura
- **O problema:** agentes de IA sem disciplina tendem a declarar tarefas prontas cedo demais, repetir erros arquiteturais, inflar prompts com prosa genérica ou tentar burlar testes (`--no-verify`, `.skip`, `@ts-ignore`).
- **A solução — *Self-Improving Loop*:** transformar cada erro real de execução em **controles determinísticos** (lint, testes, scripts, hooks) antes de escrever regras em texto.
- **3 Cadências de Verificação:**
  1. **Cadência 1 (`verify:tarefa`, 11–15 s):** valida lista de tarefas, `tsc`, `eslint`, `vitest related` e teto de tamanho da entrega (`≤ 250 LOC`).
  2. **Cadência 2 (`e2e:stub` + Playwright):** build de produção, stub atrás de `prism proxy --errors`, `axe-core` WCAG 2.2 AA e testes multi-viewport.
  3. **Cadência 3 (`verify:main`, ~3 min):** lint global, typecheck, todos os unitários, build, E2E completo, **Lighthouse CI**, **holdouts imutáveis** e **teste de mutação StrykerJS (77,51%)**.
- **Memória em 4 Camadas ("Código antes de prosa"):** Camada 0 (ESLint/TS/hooks *fail-closed*/testes) → Camada 1 (`apps/web/AGENTS.md`, 60 linhas) → Camada 2 (3 regras escopadas em `.claude/rules/`, < 12 KB) → Camada 3 (3 skills sob demanda).
- **Segurança do loop:** desacoplamento ***Solver–Evolver*** (quem executa não edita as próprias regras), **quarentena anti-*memory poisoning* (`Q1–Q6`)**, **sandbox WSL2 + Docker** e **orquestração multi-agente em worktrees Git isoladas** (Orca) com cherry-pick verificado.

### Fala Sugerida
> "Agora chegamos ao diferencial metodológico do projeto: nós usamos agentes de IA não no modo 'vibe coding', mas dentro de uma arquitetura de **Self-Improving Loops** — ou ciclos de autoaperfeiçoamento verificáveis.
>
> O princípio central é **'código e automação antes de prosa'**. Em vez de escrever prompts gigantes dizendo ao agente 'tome cuidado com isso', nós estruturamos **três cadências de verificação**: uma cadência rápida de ~12 segundos que roda a cada passo da tarefa verificando tipos, lint, testes relacionados e até o teto de 250 linhas por tarefa; uma segunda cadência com build de produção, Prism e Playwright com auditoria de acessibilidade; e uma terceira cadência, o `verify:main`, que atua como portão de integração incluindo Lighthouse CI, holdouts imutáveis e testes de mutação com StrykerJS.
>
> Para evitar que o agente sabote os próprios testes ou polua a memória do projeto, aplicamos **guardrails fail-closed**, isolamento em worktrees Git separadas e o **desacoplamento Solver–Evolver**: o agente que implementa a tarefa apenas registra os erros encontrados como 'traços'; a promoção desses erros para regras de lint ou memória curta ocorre depois, em uma sessão separada de curadoria revisada por humanos, com quarentena contra envenenamento de memória."

### Explicação Técnica (para o apresentador dominar)
- **O que é "desacoplamento *Solver–Evolver*"?** O *Solver* é o agente que codifica a feature; o *Evolver* é o processo de curadoria que lê os erros (*traços*) e melhora o sistema (criando uma regra de ESLint, um teste ou uma nota de 2 linhas). Se o mesmo agente pudesse editar as próprias regras durante a tarefa, ele poderia "afrouxar" o teste para passar mais fácil.
- **O que é *fail-closed*?** Se uma verificação de segurança ou hook falha por erro inesperado, ele **bloqueia** a ação (`exit 2`) em vez de deixar passar.
- **O que é Teste de Mutação (StrykerJS)?** Ele injeta bugs propositais no código (ex.: troca `>` por `>=`, remove um `if`) e roda os testes unitários. Se os testes continuarem passando, o "mutante sobreviveu" (teste fraco). Nosso score foi **77,51%** sobre 787 mutantes ativos (acima do mínimo de 75%).

---

## Bloco 1.5 — Evidências Reais, Métricas do Piloto e Bugs Barrados (1 min)

### Tópicos da Estrutura
- Piloto controlado no Marco 1 (`go-no-go-T20.md`): **18 micro-tarefas** em 3 lotes (sem loop vs com loop vs benchmark `pass^3` de 18 execuções):
  - **0 escapes de fronteira** (front nunca invadiu `apps/api` ou alterou contrato sem permissão);
  - **83,3% de consistência `pass^3`** (5 de 6 tarefas passando 3 de 3 vezes);
  - **Honestidade científica — Veredito "Go com condições":** o loop aumentou o *lead time* mediano (+50%, de 17 para 25,5 min, pelo custo do `verify:main` de ~3 min), então optamos por mantê-lo **supervisionado** nos Marcos 2–4.
- **72 traços reais catalogados** nos Marcos 1–4 gerando correções concretas:
  - **Regressão de bundle JS barrada pelo LHCI:** Home subiu para `189 KB` (teto `185 KB`) → refatoração com `React.lazy` reduziu para `180 KB`;
  - **Bug P0 de Server Component em produção:** constante importada de arquivo `'use client'` virava `NaN` no `next build` (Vitest não pegou, mas o E2E sobre build real pegou);
  - **Conflito de CSP estrito com Zod 4:** `new Function` bloqueado pelo CSP sem `unsafe-eval`, resolvido com `jitless = true`;
  - **Violação WCAG 2.5.3 e condição de corrida do `useTransition` (React 19)** detectadas automaticamente antes do merge.

### Fala Sugerida
> "Para não ficar só na teoria, nós medimos o método cientificamente em um piloto controlado com 18 micro-tarefas e catalogamos **72 traços reais** ao longo dos quatro marcos.
>
> O resultado foi honesto e valioso: tivemos **zero escapes de fronteira** e **83% de consistência no benchmark `pass^3`**, mas também constatamos que a bateria completa aumentou o tempo mediano por tarefa em cerca de 50%. Por isso, o veredito do piloto foi **'Go com condições'**, mantendo supervisão humana.
>
> Na prática, o loop pagou o investimento barrando bugs reais que passariam despercebidos: uma regressão que estourou o orçamento de JavaScript da Home no Lighthouse CI, um bug crítico de produção onde uma constante vinda de um Client Component virava `NaN` no build do Next.js, uma violação de acessibilidade WCAG 2.5.3 e até um conflito entre o Zod 4 e nossa política de CSP estrita sem `unsafe-eval`.
>
> Com toda essa base documental, contratual e metodológica explicada, passo a palavra agora para o **[Nome do Apresentador 2]**, que vai apresentar a **Parte 2: o Front-end completo** construído sobre esse contrato."

### Explicação Técnica (para o apresentador dominar)
- **O que é o benchmark `pass^3`?** Rodar a mesma tarefa 3 vezes do zero para medir *confiabilidade* (se o processo acerta por consistência, não por sorte).
- **Por que o veredito "Go com condições" impressiona um professor?** Porque demonstra pensamento crítico de engenharia: em vez de vender uma "bala de prata", o grupo mediu prós e contras (*trade-off* entre tempo de execução e prevenção de regressões) e tomou uma decisão baseada em dados.

---

# PARTE 2 — Front-end Completo (`apps/web`) (Apresentador 2)

**Objetivo da Parte 2:** Demonstrar domínio profundo de arquitetura Web moderna (Next.js App Router como BFF real), segurança no navegador, acessibilidade mensurada, experiência do usuário nos 4 perfis, tempo real com SSE e engenharia de testes no cliente.

---

## Bloco 2.1 — Stack e Arquitetura BFF Real (1,5 min)

### Tópicos da Estrutura
- **Stack:** Next.js `16.4.6` (App Router + Turbopack), React `19.3.0`, TypeScript estrito, Tailwind CSS `4.3.3`, `shadcn/ui` sobre `@base-ui/react`, React Hook Form + Zod `4.6.7`, `@loja/contrato`, `server-only`.
- **Decisões de simplicidade consciente:** sem pasta `src/`, sem Redux/Zustand/Axios/TanStack Query (leituras acontecem no servidor via Server Components + `fetch` nativo; estado de sessão vem do servidor), **proibição explícita de `NEXT_PUBLIC_API_URL`** (validada com *fail-fast* no boot via `instrumentation.ts`).
- **4 fronteiras arquiteturais do BFF:**
  1. `proxy.ts` (borda Node.js no Next 16: rate limit, CSP nonce, checagem de cookie, renovação proativa de sessão);
  2. **Server Components + DAL** (`lib/dal.ts`, 24 módulos com `import 'server-only'`, memoização por requisição com `React.cache()`);
  3. **28 arquivos de Server Actions (`'use server'`)** para todas as mutações (CSRF nativo + Zod + `Idempotency-Key`);
  4. **Exatamente 4 Route Handlers técnicos** (`/sessao-expirada`, `/api/notificacoes/stream` SSE, upload de imagens admin até 5 MB e proxy de imagens WebP imutáveis).
- **Separação RSC vs Client:** **44 páginas** (todas Server Components), **6 layouts**, **90 componentes** (60 Client Components apenas como "ilhas de interatividade" + 30 Server/puros).

### Fala Sugerida
> "Passando agora para a **Parte 2 — o Front-end completo** em `apps/web`. Nós utilizamos **Next.js 16 com App Router**, **React 19**, **TypeScript estrito**, **Tailwind CSS 4** e **shadcn/ui sobre Base UI**, validando formulários com **React Hook Form e Zod 4**.
>
> O conceito mais importante do nosso front-end é que ele não é uma SPA tradicional falando direto com a API: ele atua como um **BFF — Backend for Frontend — real**. O navegador **nunca** enxerga a URL da API NestJS e **nunca** tem acesso a tokens JWT. Inclusive, se alguém tentar definir `NEXT_PUBLIC_API_URL`, a aplicação falha propositalmente ao subir.
>
> Todas as **44 páginas** são **Server Components** que buscam dados no servidor por meio de uma camada de acesso a dados marcada com `server-only` — garantindo em tempo de build que nenhum código sensível vaze para o bundle do cliente. Client Components existem apenas como ilhas de interatividade (formulários, filtros, galeria, checkout e notificações ao vivo). Já todas as mutações passam por **Server Actions**, deixando apenas **4 Route Handlers técnicos** para casos que realmente precisam de HTTP puro: limpeza de sessão expirada, proxy SSE, upload multipart de imagens e entrega cacheada de imagens WebP."

### Explicação Técnica (para o apresentador dominar)
- **Por que não usar Redux ou TanStack Query?** No App Router com Server Components, o próprio servidor busca os dados perto da API e entrega HTML pronto ao navegador. Remover bibliotecas de estado global reduz o JavaScript enviado ao cliente (ajudando a manter a Home em ~181 KB e `LCP < 1s`).
- **O que o pacote `server-only` faz?** Se algum desenvolvedor importar por engano `lib/api.ts` ou `lib/dal.ts` dentro de um componente `'use client'`, o build do Next.js quebra na hora em vez de vazar segredos para o navegador.
- **Por que `proxy.ts` em vez de `middleware.ts`?** No Next.js 16, o arquivo de interceptação de borda passou a se chamar `proxy.ts` rodando no runtime Node.js.

---

## Bloco 2.2 — Segurança de Borda no BFF (1,5 min)

### Tópicos da Estrutura
- **Cookies `HttpOnly` com prefixo `__Host-`:**
  - `__Host-acesso` (JWT 15 min), `__Host-renovacao` (refresh token rotativo 7 dias), `__Host-carrinho` (UUID visitante 30 dias) e `__Host-idempotencia` (assinado com **HMAC-SHA256** e `timingSafeEqual`).
- **Ciclo completo de renovação de sessão:** proativa no `proxy.ts` (60 s antes de expirar), reativa nas Server Actions (`executarAcaoComSessao`) e rota `/sessao-expirada` para limpar cookies quando um Server Component detecta sessão inválida (já que RSC não pode setar cookies durante o render) — com proteção contra *open redirect*.
- **Cabeçalhos de segurança:** **CSP por requisição com `nonce` + `'strict-dynamic'`** (sem `unsafe-eval`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` em `/recuperar-senha`, `HSTS` em produção.
- **Defesa no cliente HTTP (`lib/api.ts`) e Borda:** rate limit na borda do BFF (300 req/min), bloqueio de *path traversal* / SSRF, `redirect: 'error'` (não vaza `Authorization`), limite streaming de **1 MiB** por JSON, timeout de **15 s**, `X-Correlation-Id` e **64 códigos de erro RFC 9457** mapeados com filtragem de stack traces.

### Fala Sugerida
> "Do ponto de vista de segurança na camada web, aplicamos defesa em profundidade no BFF. Nossos tokens ficam exclusivamente em cookies **`HttpOnly` com prefixo `__Host-`** — o que impede leitura via JavaScript (mitigando XSS) e garante que o cookie só trafegue em HTTPS na raiz do domínio.
>
> Como o token de acesso dura apenas 15 minutos, implementamos três mecanismos integrados de renovação: o `proxy.ts` renova proativamente 60 segundos antes do vencimento; as Server Actions renovam reativamente em caso de `401`; e se um Server Component encontrar uma sessão revogada, ele redireciona para o Route Handler `/sessao-expirada` — já que Server Components não podem alterar cookies durante a renderização.
>
> Além disso, geramos um **nonce de CSP único por requisição** com `'strict-dynamic'`, bloqueando scripts injetados; aplicamos rate limit de 300 requisições por minuto na própria borda do BFF; e blindamos nosso cliente HTTP interno contra SSRF, vazamento de cabeçalhos, respostas maiores que 1 MB e vazamento de erros internos, traduzindo **64 códigos RFC 9457** da API em mensagens seguras em português."

### Explicação Técnica (para o apresentador dominar)
- **O que o prefixo `__Host-` faz no nome do cookie?** É uma especificação de segurança dos navegadores: um cookie chamado `__Host-*` só é aceito se tiver `Secure`, `Path=/` e **sem** atributo `Domain`, impedindo que subdomínios comprometidos sobrescrevam a sessão.
- **Por que `nonce` + `'strict-dynamic'` no CSP?** Em vez de liberar scripts inline com `'unsafe-inline'`, o servidor gera um código aleatório (`nonce`) a cada requisição e o coloca no cabeçalho HTTP e na tag `<script>`. Um invasor que injete `<script>` via XSS não sabe o nonce daquela requisição, então o navegador bloqueia a execução.
- **Por que o cookie de idempotência tem HMAC?** Para que o checkout reutilize a mesma `Idempotency-Key` em retentativas de um mesmo carrinho sem que o cliente consiga falsificar ou manipular a chave.

---

## Bloco 2.3 — Design System, Acessibilidade WCAG 2.2 AA e UX (1 min)

### Tópicos da Estrutura
- Identidade visual: **Hardware Lab Industrial + Laranja Engenharia AA** (`DESIGN.md`, 16 protótipos HTML + vitrine viva em `/design-system`).
- Tokens em **OKLCH** no Tailwind v4 (`@theme inline`), com modos **Claro / Escuro / Sistema** e script síncrono com *nonce* anti-FOUC no `<head>` (que também ativa `jitless` no Zod 4).
- Tipografia via `next/font/google`: **DM Sans** (com `tabular-nums` para preços alinhados) + **JetBrains Mono** para códigos técnicos (pedido, CEP, rastreio, Pix Copia e Cola).
- **Acessibilidade WCAG 2.2 AA real:** contraste medido em todas as superfícies (`≥ 5,18:1` em CTAs, `≥ 16:1` em textos), mobile-first desde `360 px` sem overflow horizontal, alvos táteis `48×48 px` (`@utility tap`, acima dos `24×24 px` da WCAG 2.5.8), *skip-link*, foco bicolor `:focus-visible`, status de pedido nunca só por cor (cor + ícone + texto) e respeito a `prefers-reduced-motion`.

### Fala Sugerida
> "Para a interface, criamos um Design System próprio chamado **Hardware Lab Industrial**, documentado no `DESIGN.md` e validado em 16 protótipos HTML e uma rota viva `/design-system`.
>
> Usamos tokens de cor em espaço **OKLCH** com suporte completo a **Tema Claro, Escuro e Sistema**, livres de *flash* de tema incorreto graças a um script síncrono assinado pelo nonce do CSP. A tipografia combina **DM Sans** com números tabulares para preços e **JetBrains Mono** para códigos técnicos como CEP, rastreio e Pix Copia e Cola.
>
> Acessibilidade não foi um retoque final: todos os contrastes foram medidos para **WCAG 2.2 AA**, os botões clicáveis têm área mínima de **48 por 48 pixels**, o layout funciona sem rolagem horizontal desde **360 pixels**, e nenhum status de pedido depende apenas de cor — sempre combinando cor, ícone e texto."

### Explicação Técnica (para o apresentador dominar)
- **Por que espaço de cor OKLCH?** Diferente de RGB/HSL, o OKLCH é perceptualmente uniforme: dois tons com a mesma luminosidade `L` têm contraste visual previsível, facilitando garantir WCAG AA nos modos claro e escuro.
- **O que é anti-FOUC (*Flash of Unstyled Content*)?** Se o tema escuro só fosse aplicado depois da hidratação do React, a tela piscaria branca antes de escurecer. O script síncrono no `<head>` aplica a classe `.dark` antes da primeira pintura do navegador.

---

## Bloco 2.4 — Mapa Completo de Telas e Fluxos por Perfil (1,5 min)

### Tópicos da Estrutura
- **Visitante / Vitrine (12 rotas):** Home, Busca facetada (`/busca`), Categorias (`/categorias/[slug]`), **PDP completa** (`/produtos/[slug]` com breadcrumb, galeria, parcelas 12x, calculadora de frete antes do login, especificações e avaliações), Comparador de 2 a 4 produtos (`/comparar`), Carrinho persistente com barra de frete grátis e cupom, Auth completo (login com união automática de carrinho, cadastro com aviso de senha vazada, verificação de e-mail, recuperação de senha e troca obrigatória para contas internas).
- **Cliente Autenticado (10 rotas):** Checkout linear encapsulado (`/checkout` com `revisaoHash` + tratamento de conflitos `VALORES_ALTERADOS` e `ESTOQUE_INSUFICIENTE`), Pagamento em tempo real (`/checkout/[pedidoId]/pagamento` — PIX com cronômetro 30 min e atualização via SSE, Cartão até 12x, Boleto), Meus Pedidos + Detalhe com linha do tempo ao vivo + Comprovante imprimível, Lista de Desejos, Endereços (até 5 com ViaCEP + fallback manual), Avaliações, Central de Notificações e **Conta/LGPD** (exportação e exclusão).
- **Operador Logístico (3 rotas — `exigirPapel('OPERADOR_LOGISTICO')`):** Fila operacional FIFO ao vivo com destaque de pedidos atrasados (`> 2 dias úteis`), detalhe do pedido (iniciar separação, registrar ocorrência que bloqueia expedição, expedir com rastreio e confirmar entrega) e notificações.
- **Administrador (16 rotas — `exigirPapel('ADMINISTRADOR')`):** Dashboard de KPIs (receita líquida, ticket médio, atrasados, ocorrências, estoque baixo), CRUD de Categorias, Produtos, Upload de até 8 imagens, Movimentação de Estoque, Promoções, Cupons, 10 Regiões de Frete e Limites, Contas Internas, Pedidos/Estornos, Ocorrências e Moderação de Avaliações.

### Fala Sugerida
> "No total, o front-end entrega **44 páginas reais** cobrindo quatro jornadas completas:
>
> Para o **Visitante**, temos vitrine, busca facetada, página de produto com breadcrumb, simulador de parcelas e cálculo de frete antes mesmo do login, comparador de até 4 produtos lado a lado e carrinho persistente que se funde automaticamente à conta no momento do login.
>
> Para o **Cliente**, o destaque é o **checkout linear** com revisão protegida por hash e chave de idempotência, seguido da tela de pagamento com **PIX em tempo real** (cronômetro de 30 minutos que confirma automaticamente sem recarregar a página), acompanhamento de pedidos com linha do tempo, comprovante imprimível, gestão de endereços com ViaCEP e painel completo de **Privacidade e LGPD**.
>
> Já o **Operador Logístico** possui uma fila FIFO atualizada ao vivo, com destaque para pedidos atrasados e fluxo controlado de separação, ocorrências, expedição com rastreio e entrega. Por fim, o **Administrador** conta com um painel completo de 16 telas — desde KPIs financeiros e gestão de catálogo/imagens/estoque até tabela de frete por região de CEP, contas internas, estornos e moderação de avaliações."

### Explicação Técnica (para o apresentador dominar)
- **Como funciona a proteção de rotas por papel?** O `proxy.ts` faz a checagem rápida na borda (se tem cookie), mas a autorização real acontece na primeira linha de cada `page.tsx` privada chamando `verificarSessao()` ou `exigirPapel('ADMINISTRADOR')` no servidor (DAL) — defesa em profundidade contra bypass de middleware.

---

## Bloco 2.5 — Cache Granular, Tempo Real (SSE) e Modo Stub + Prism (1 min)

### Tópicos da Estrutura
- **Cache explícito obrigatório em compile-time (`PoliticaCacheFetch`):** categorias (`300s`), catálogo/PDP (`60s`), busca (`30s`), CEP (`24h`), imagens WebP (`immutable` 1 ano), e `no-store` para tudo que é autenticado/transacional. Invalidação verificada: **61 `revalidatePath`**, **9 `updateTag`** (*read-your-own-writes*) e **2 `revalidateTag`**.
- **Tempo Real com SSE (`Server-Sent Events`):**
  - Route Handler `/api/notificacoes/stream` repassa `Last-Event-ID`, cancela o upstream ao fechar a aba (`AbortSignal`) e envia heartbeat a cada 15 s;
  - No navegador, **`EventSource` Singleton por aba** (`lib/sse-cliente.ts`) com deduplicação por sequência — alimentando simultaneamente o sino de notificações, o pagamento PIX, o detalhe do pedido e a fila logística sem estourar o limite de 6 conexões HTTP/1.1 do navegador.
- **Modo Stub desacoplado (`front:stub` + `pagamento:baixa`):** permite desenvolver, testar e até demonstrar pagamentos PIX/Cartão/Boleto ao vivo com o front isolado atrás de `prism proxy --errors`.

### Fala Sugerida
> "Três decisões técnicas elevam bastante a robustez do front-end. Primeira: **cache explícito por tipo** — nenhuma chamada `fetch` compila sem declarar sua política de cache, variando de 30 segundos na busca até 1 ano imutável nas imagens WebP, com `no-store` rigoroso em dados privados e invalidação imediata via `updateTag` e `revalidatePath`.
>
> Segunda: **tempo real com Server-Sent Events**. Em vez de abrir várias conexões ou fazer polling pesado, criamos um proxy autenticado no BFF que propaga `Last-Event-ID` e `AbortSignal`, conectado a um **singleton `EventSource` por aba** no cliente. Uma única conexão alimenta o sino de notificações, a confirmação do PIX, o detalhe do pedido e a fila logística, respeitando o limite de 6 conexões HTTP/1.1 do navegador.
>
> Terceira: o front consegue rodar tanto contra a API NestJS real quanto contra um **stub stateful atrás do Prism**, inclusive com um comando CLI `pagamento:baixa` para simular aprovação ou recusa de pagamento ao vivo."

### Explicação Técnica (para o apresentador dominar)
- **Por que SSE em vez de WebSocket?** Porque notificações de pedido/pagamento/estoque são **unidirecionais** (servidor → cliente). SSE roda sobre HTTP padrão, reconecta automaticamente com `Last-Event-ID`, atravessa proxies/firewalls facilmente e é muito mais simples que manter sockets bidirecionais.
- **Por que um *singleton* por aba?** Em HTTP/1.1, navegadores limitam a 6 conexões simultâneas por domínio. Se cada componente (sino, pedido, fila) abrisse seu próprio `EventSource`, o navegador travaria requisições normais.

---

## Bloco 2.6 — Qualidade e Pirâmide de Testes no Front (1 min)

### Tópicos da Estrutura
- **Vitest + Testing Library:** **103 arquivos** de teste (**435 casos** no front, chegando a ~497 execuções com cenários parametrizados) cobrindo BFF, cookies, idempotência, SSE, erros e fluxos de todos os perfis.
- **Playwright + `@axe-core/playwright`:** **23 specs E2E** (**72 cenários**) rodando em **3 projetos** (`mobile 375px`, `desktop 1280px` e `Firefox`) + holdout visual do Design System; audita automaticamente WCAG 2.2 AA (Claro/Escuro), reflow sem overflow, tamanho de alvo e foco por teclado não obstruído.
- **Lighthouse CI (`lighthouserc.cjs`):** 4 rotas × 5 corridas = 20 execuções no `verify:main` — Home com **JS = 181,3 KB** (teto 185 KB), **`LCP = 826 ms`** e **`CLS = 0`**.
- **StrykerJS:** testes de mutação sob demanda sobre `apps/web/lib/` (`break: 75%`, atingindo **77,51%**).

### Fala Sugerida
> "Para fechar o front-end, construímos uma pirâmide de qualidade automatizada de ponta a ponta: são **103 arquivos de testes unitários e de componente no Vitest** com mais de 430 casos, **23 suítes E2E no Playwright** rodando em mobile, desktop e Firefox com auditoria automatizada de acessibilidade via **`axe-core`**, **Lighthouse CI** medindo performance real no build de produção — mantendo nossa Home em **181 KB de JavaScript, LCP abaixo de 1 segundo e CLS igual a zero** — e ainda **testes de mutação com StrykerJS** para validar a força dos nossos testes.
>
> Agora que vimos toda a camada de interface e o BFF, passo a palavra para o **[Nome do Apresentador 3]**, que vai detalhar a **Parte 3: o Back-end completo**, o banco de dados PostgreSQL 18 e como garantimos concorrência, segurança e performance no servidor."

### Explicação Técnica (para o apresentador dominar)
- **O que são `LCP` e `CLS`?** São *Core Web Vitals* do Google: **LCP (*Largest Contentful Paint*)** mede quanto tempo leva para o maior conteúdo visível aparecer (ideal `< 2,5s`; estamos em `0,83s`). **CLS (*Cumulative Layout Shift*)** mede se a página fica "pulando" enquanto carrega (`0` é perfeito).

---

# PARTE 3 — Back-end Completo (`apps/api` + `packages/contrato` + PostgreSQL 18) (Apresentador 3)

**Objetivo da Parte 3:** Mostrar um back-end de nível de produção: modular, estritamente aderente ao contrato OpenAPI, com integridade garantida no banco PostgreSQL 18, controle rigoroso de concorrência, segurança OWASP/LGPD, arquitetura orientada a eventos (Outbox + SSE) e otimização real de performance validada por teste de carga.

---

## Bloco 3.1 — Stack, Arquitetura Modular e *Contract-First* na API (1,5 min)

### Tópicos da Estrutura
- **Stack:** NestJS `12.6.3` (Express), TypeScript `5.9.3` (ESM), **TypeORM `1.1.3`** com migrações SQL manuais (`synchronize: false`), **PostgreSQL 18**, `argon2`, `jose` (JWT), `helmet`, `@nestjs/throttler`, `class-validator`, `zod` (validação de env no boot), `pino` (logs JSON com redação), `sharp` (WebP) e `nodemailer` + Mailpit. **Sem Redis** — todo estado compartilhado vive no PostgreSQL 18.
- **Arquitetura:** `AppCoreModule` + **13 módulos de domínio** (`auth`, `conta`, `catalogo`, `carrinho`, `lista-desejos`, `totais`, `pedidos`, `pagamentos`, `logistica`, `avaliacoes`, `notificacoes`, `integracoes`, `administracao` com 12 submódulos), somando **40 controllers** e **98 rotas sob `/v1`** (+ `GET /saude`).
- **Pipeline HTTP global:** `CorrelationIdMiddleware` (`AsyncLocalStorage`) → `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true` — bloqueia *Mass Assignment*) → `AcessoGuard` (JWT + RBAC + Rate Limit) → `AuditoriaObrigatoriaInterceptor` → `ProblemDetailsExceptionFilter` (RFC 9457).
- **Sem CORS (`ADR-0002`):** apenas o BFF consome a API; `rawBody: true` habilitado para verificação HMAC de webhooks.

### Fala Sugerida
> "Chegando à **Parte 3 — o Back-end completo**, construído com **NestJS 12**, **TypeORM em modo de migrações manuais** e **PostgreSQL 18**, sem depender de Redis nem de brokers externos: toda a consistência transacional vive no próprio banco relacional.
>
> A API está organizada em **13 módulos de domínio** e **40 controllers**, expondo exatamente as **98 operações `/v1`** definidas no contrato OpenAPI 3.1. Por decisão arquitetural, a API **não habilita CORS**, já que só aceita chamadas server-to-server do nosso BFF.
>
> Toda requisição atravessa uma esteira global padronizada: primeiro injetamos um `X-Correlation-Id` rastreável nos logs estruturados em Pino; depois o `ValidationPipe` bloqueia qualquer campo extra prevenindo *Mass Assignment*; em seguida o `AcessoGuard` valida sessão, papel e rate limit; e qualquer erro é devolvido no padrão **RFC 9457 Problem Details**, mascarando exceções internas em produção."

### Explicação Técnica (para o apresentador dominar)
- **Por que `synchronize: false` no TypeORM?** O `synchronize: true` altera tabelas automaticamente e pode destruir dados em produção. Migrações SQL manuais permitem usar recursos avançados do PostgreSQL 18 (triggers, `EXCLUDE USING gist`, papéis, índices parciais) com total previsibilidade.
- **O que é *Mass Assignment*?** Quando um atacante envia campos extras no JSON (ex.: `"papel": "ADMINISTRADOR"` ou `"precoCentavos": 1`) tentando sobrescrever colunas internas. `forbidNonWhitelisted: true` rejeita a requisição na hora.

---

## Bloco 3.2 — Modelagem de Dados e Engenharia no PostgreSQL 18 (1,5 min)

### Tópicos da Estrutura
- **34 tabelas** construídas em **9 migrações SQL manuais**.
- **Princípio do Menor Privilégio (`infra/postgres/init/01-papeis.sql`):** 2 papéis distintos no PostgreSQL:
  - `ecommerce_owner`: executa DDL, migrações e seeds;
  - `ecommerce_app`: usado em runtime pela API, possui **somente DML** (`SELECT/INSERT/UPDATE/DELETE`) e restrições em tabelas imutáveis.
- **Recursos avançados do PostgreSQL 18 aplicados:**
  - **`UUID v7` nativo (`DEFAULT uuidv7()`):** chaves ordenadas por tempo, evitando fragmentação de índices B-Tree;
  - **Dinheiro em `bigint` (`_centavos`):** zero erro de ponto flutuante; datas sempre em `timestamptz` UTC;
  - **Triggers de imutabilidade (`impedir_alteracao()`):** bloqueiam `UPDATE`/`DELETE` em `movimentacoes_estoque` (ledger), `historico_pedido`, `itens_pedido`, `auditoria` e `webhook_eventos_processados`;
  - **Constraints `EXCLUDE USING gist` (`btree_gist`):** impedem no banco sobreposição de datas em promoções do mesmo produto e sobreposição de faixas de peso no frete;
  - **Busca avançada em português:** `citext`, `unaccent` + `pg_trgm` com índices GIN (tolerância a acentos e erros de digitação como `"notbook"`).

### Fala Sugerida
> "No banco de dados, tratamos o **PostgreSQL 18** como a primeira linha de integridade do sistema, e não apenas como um depósito de tabelas. São **34 tabelas** criadas em 9 migrações manuais, operando com **dois papéis de segurança**: o `ecommerce_owner` só roda migrações, enquanto a API conecta como `ecommerce_app`, que só tem permissão de dados (DML) e não consegue alterar esquema nem apagar registros protegidos.
>
> Exploramos recursos reais do PostgreSQL 18: chaves primárias em **`UUID v7` nativo** para evitar fragmentação de índices; todos os valores monetários em **`bigint` de centavos** para eliminar erros de ponto flutuante; **triggers de imutabilidade** que tornam tabelas como `auditoria`, `historico_pedido` e o ledger de estoque *append-only*; constraints **`EXCLUDE USING gist`** que impedem no próprio banco que duas promoções ou faixas de frete se sobreponham; e busca textual em português sem acento combinando **Full-Text Search e trigramas (`pg_trgm`)** para tolerar erros de digitação."

### Explicação Técnica (para o apresentador dominar)
- **Qual a vantagem do `UUID v7` sobre o `UUID v4`?** O UUID v4 é totalmente aleatório, então cada `INSERT` cai em uma página aleatória da árvore B-Tree do índice, causando fragmentação e mais I/O em disco. O UUID v7 começa com um timestamp em milissegundos, mantendo inserções sequenciais como um `SERIAL`, mas sem expor contadores previsíveis na URL.
- **O que faz `EXCLUDE USING gist`?** Enquanto `UNIQUE` só impede valores *iguais*, o `EXCLUDE` impede *intervalos que se cruzam* (ex.: promoção A de dia 1 a 10 e promoção B de dia 5 a 15 no mesmo produto). Mesmo sob concorrência, o banco rejeita a sobreposição.

---

## Bloco 3.3 — Concorrência, Estoque Atômico, Idempotência e Motor Financeiro (1,5 min)

### Tópicos da Estrutura
- **Motor de cálculo 100% server-side (`src/modules/totais/calculo.ts`):** tudo em `bigint` com arredondamento *half-even*, regras de acúmulo cupom × promoção, frete grátis sobre subtotal com desconto e rateio determinístico de centavos; o cliente nunca envia preço ou total.
- **Proteção contra mudança silenciosa de preço (`revisaoHash`):** `POST /v1/pedidos/revisao` gera um hash SHA-256; se preço/promoção/frete mudar antes do `POST /v1/pedidos`, o servidor retorna `409 VALORES_ALTERADOS`.
- **Criação de Pedido sob alta concorrência (`CriacaoPedidoService`):**
  - Transação `READ COMMITTED` com **ordem determinística de locks** (`usuarios` → `carrinhos` → `itens_carrinho` → `produtos ORDER BY id FOR UPDATE` → `promocoes` → `enderecos` → `cupons`) — **elimina deadlocks**;
  - **Reserva atômica de estoque:** `UPDATE produtos SET estoque = estoque - $2 WHERE id = $1 AND estoque >= $2` + registro `RESERVA` no ledger na mesma transação.
- **Idempotência transacional (`Idempotency-Key` UUID v4):** obrigatória na criação de pedido e pagamento; usa `pg_try_advisory_xact_lock` (retorna `409 IDEMPOTENCIA_EM_ANDAMENTO` se simultâneo), compara hash SHA-256 do corpo com `timingSafeEqual` (`422` se corpo divergir) e faz replay da resposta salva por 24h se idêntica.

### Fala Sugerida
> "O coração transacional do e-commerce está na criação de pedidos. Primeiro, **nenhum preço, desconto ou frete vem do navegador**: nosso motor de cálculo roda 100% no servidor em `bigint` com arredondamento *half-even*. Antes de fechar a compra, a revisão gera um **`revisaoHash` SHA-256**; se um preço ou estoque mudar nesse meio tempo, a API barra a compra com `409 VALORES_ALTERADOS` e mostra exatamente o que mudou.
>
> Para resolver a corrida pela última unidade em estoque sem causar *deadlocks*, nós adquirimos os locks das linhas sempre em **ordem determinística** — ordenando os produtos por `id` com `FOR UPDATE` — e debitamos o estoque de forma atômica junto com o lançamento no ledger.
>
> Por fim, protegemos criação de pedidos e pagamentos com **`Idempotency-Key` transacional** usando `pg_try_advisory_xact_lock`: se o cliente clicar duas vezes ou a rede oscilar, requisições simultâneas recebem `409`, um corpo diferente com a mesma chave recebe `422`, e uma retentativa idêntica devolve a mesma resposta já salva por 24 horas — garantindo zero cobrança duplicada."

### Explicação Técnica (para o apresentador dominar)
- **Por que ordenar `produtos ORDER BY id FOR UPDATE` evita deadlock?** Um *deadlock* acontece quando a Transação 1 trava o Produto A e espera o Produto B, enquanto a Transação 2 trava o Produto B e espera o Produto A. Se toda transação travar os produtos sempre em ordem crescente de `id`, o ciclo de espera fica matematicamente impossível.
- **O que é `pg_try_advisory_xact_lock`?** É um lock leve do PostgreSQL vinculado à transação atual, ideal para travar uma chave lógica (como `usuarioId:Idempotency-Key`) antes mesmo de existir uma linha na tabela.

---

## Bloco 3.4 — Segurança Profunda, Webhooks, Auditoria e LGPD (1,5 min)

### Tópicos da Estrutura
- **Autenticação & Senhas:** normalização Unicode NFC, mínimo 8 chars (Cliente) / 12 chars (Admin/Operador), verificação em **Have I Been Pwned via k-Anonymity** (envia só 5 hex do SHA-1), hash **Argon2id** (padrão OWASP), proteção contra *timing attack* (hash sentinela), lockout de 5 falhas/15 min e **JWT HS256 (15 min) + Refresh Token rotativo** com checagem de sessão ativa no banco (revogação imediata).
- **Rate Limiting (`LimiteGlobalService`):** 300 req/min global, 10 req/min em cupom e criação de pedido, máx. 5 conexões SSE/usuário; só confia em `X-Forwarded-For` se `X-BFF-Proxy-Secret` bater com `timingSafeEqual` (anti-IP spoofing).
- **Webhooks de Pagamento (`POST /v1/webhooks/pagamentos`):** assinatura **HMAC-SHA256** sobre `<timestamp>.<rawBody>`, janela anti-replay de **5 minutos**, deduplicação atômica por `(provedor, evento_id)` e **estorno automático (`RN-PAG-08`)** se um pagamento aprovado chegar atrasado para um pedido já cancelado/expirado.
- **Auditoria em Dupla Camada:** registro transacional na tabela imutável `auditoria` + **`AuditoriaObrigatoriaInterceptor`** como rede de segurança alertando se alguma rota admin mutar dados sem auditar.
- **LGPD (`LgpdService`):** exportação JSON com reconfirmação de senha (cache 24h) e exclusão/anonimização que bloqueia se houver pedido ativo (`FOR UPDATE`), apaga 10 tabelas pessoais e anonimiza `usuarios` preservando a guarda legal de 5 anos de pedidos/pagamentos.
- **Upload de Imagens e Logs:** `sharp` limita a 5 MiB / 40 MP, reencodifica em WebP removendo EXIF/GPS e protege contra Path Traversal/TOCTOU; logs Pino redigem automaticamente senhas, tokens e dados de cartão.

### Fala Sugerida
> "Na camada de segurança, seguimos as diretrizes da OWASP ASVS em profundidade. As senhas passam por normalização Unicode NFC, são verificadas contra vazamentos públicos usando **Have I Been Pwned com k-Anonymity** — enviando apenas os cinco primeiros caracteres do hash SHA-1 — e armazenadas com **Argon2id**. As sessões combinam JWT curto com refresh token rotativo e verificação de sessão ativa no banco, garantindo revogação imediata no logout ou exclusão de conta.
>
> Nos **webhooks de pagamento**, validamos assinatura **HMAC-SHA256 sobre os bytes brutos do corpo** com janela anti-replay de 5 minutos e deduplicação no banco. Se uma aprovação de pagamento chegar atrasada depois que o pedido já expirou, o sistema dispara automaticamente um **estorno integral**.
>
> Também implementamos **auditoria administrativa em dupla camada** — gravada na mesma transação e vigiada por um interceptor que acusa qualquer rota admin sem trilha de auditoria — e **LGPD real**: o cliente pode exportar seus dados ou solicitar exclusão, momento em que apagamos seus dados pessoais e anonimizamos o cadastro sem quebrar a integridade referencial nem violar a guarda fiscal obrigatória de 5 anos dos pedidos."

### Explicação Técnica (para o apresentador dominar)
- **Por que k-Anonymity no Have I Been Pwned?** A API nunca envia a senha nem o hash completo para a internet; envia só os 5 primeiros dígitos do SHA-1, recebe a lista de sufixos vazados com aquele prefixo e compara localmente.
- **Por que `rawBody` no HMAC do webhook?** Se o Express parsear o JSON e re-serializar, espaços ou ordem de chaves podem mudar e invalidar a assinatura criptográfica. Validar sobre os bytes brutos garante integridade exata.
- **Por que anonimizar em vez de dar `DELETE` na tabela `usuarios` na LGPD?** Porque a lei fiscal exige guardar notas/pedidos por 5 anos; anonimizar remove todos os dados que identificam a pessoa (`nome`, `email`, `cpf`, `telefone`) mantendo o histórico contábil íntegro.

---

## Bloco 3.5 — Tempo Real (Outbox + SSE), Jobs `SKIP LOCKED` e Performance `k6` (1 min)

### Tópicos da Estrutura
- **Transactional Outbox + SSE (`ADR-0008`, `ADR-0006`):** eventos são gravados em `outbox_eventos` na **mesma transação** da mudança de estado; `RelayOutboxJob` (1s) lê lotes com `FOR UPDATE SKIP LOCKED` + `SAVEPOINT` por evento e publica no barramento SSE somente após o commit; reconexão sem perda via `Last-Event-ID` (janela de 24h).
- **5 Jobs em background** (todos seguros para escala horizontal com `FOR UPDATE SKIP LOCKED`):
  1. `RelayOutboxJob` (1s) — outbox → notificações + SSE;
  2. `ExpiracaoPrazoJob` (60s) — cancela pedidos vencidos (30 min Pix/Cartão, 3 dias Boleto) e devolve estoque + cupom;
  3. `EnvioEstornosJob` (60s) — reenvia estornos pendentes/falhos com idempotência;
  4. `LimpezaIdempotenciaJob` (1h) — limpa chaves > 24h;
  5. `LimpezaCarrinhosJob` (24h) — limpa carrinhos de visitantes inativos > 30 dias.
- **Teste de carga (`k6`) e Otimização Real:**
  - Seed de carga com **10.000 produtos** (`db:seed:carga`) + **20 VUs por 2 min** (15 leitura de catálogo + 5 escrita transacional com cupom e idempotência);
  - Metas: `p95 < 300 ms` (catálogo), `p95 < 800 ms` (criação de pedido), `0%` de `5xx`;
  - **Descoberta de engenharia (`-c jit=off`):** na carga com 10.000 produtos, a compilação LLVM/JIT do PostgreSQL custava mais tempo que a própria consulta OLTP. Desligar o JIT na conexão de runtime da API (`typeorm-options.ts`, com teste unitário garantindo a flag) cortou o overhead de latência p95.

### Fala Sugerida
> "Para entregar notificações em tempo real sem risco de perder eventos entre o banco e a rede, aplicamos o padrão **Transactional Outbox**: gravamos o evento na tabela `outbox_eventos` dentro da mesma transação do pedido ou pagamento. Um job dedicado lê esses eventos a cada segundo usando `FOR UPDATE SKIP LOCKED` e entrega ao stream SSE, com reconexão garantida por `Last-Event-ID`. No total, temos **cinco jobs em background** usando `SKIP LOCKED` — incluindo expiração automática de pedidos com devolução de estoque e reenvio de estornos.
>
> Por fim, validamos a performance com **testes de carga no `k6`** sobre um banco populado com **10.000 produtos** e 20 usuários virtuais simultâneos misturando buscas e compras transacionais. Nesse teste, descobrimos um gargalo clássico de PostgreSQL em cargas OLTP: o compilador **JIT** do banco gastava mais tempo compilando planos do que executando a busca. Desligar o JIT exclusivamente no pool da API (`-c jit=off`) eliminou esse overhead e garantiu nossas metas de latência p95."

### Explicação Técnica (para o apresentador dominar)
- **O que é `FOR UPDATE SKIP LOCKED`?** Se houver duas instâncias da API rodando ao mesmo tempo, ambas rodam o job de expiração; com `SKIP LOCKED`, a instância 2 pula automaticamente as linhas já travadas pela instância 1, evitando processar o mesmo pedido ou evento duas vezes.
- **Por que o JIT do PostgreSQL atrapalhou?** O JIT compila expressões SQL em código de máquina via LLVM, o que compensa em queries analíticas pesadas (BI de segundos/minutos), mas adiciona dezenas de milissegundos de overhead em consultas web rápidas (OLTP).

---

## Bloco 3.6 — Qualidade, Testes e Infraestrutura Reproduzível (1 min)

### Tópicos da Estrutura
- **80 suítes de testes unitários** (Jest 30) cobrindo regras de domínio, `bigint`, HMAC, idempotência, guards, jobs e configuração TypeORM.
- **36 suítes E2E** (Supertest contra **PostgreSQL 18 real**), com foco explícito em segurança e concorrência:
  - `pedidos-concorrencia.e2e-spec.ts` (corrida de estoque/cupom/idempotência);
  - `seguranca-bola.e2e-spec.ts` (BOLA/IDOR — um cliente não acessa pedido/endereço de outro);
  - `seguranca-mass-assignment.e2e-spec.ts` e `rbac-rotas-internas.e2e-spec.ts`;
  - `contrato-prism.e2e-spec.ts`: valida **todas as 98 operações** da API real atrás de `prism proxy --errors`, conferindo também que toda mutação admin gerou linha em `auditoria`.
- **Infraestrutura Docker Compose:** `postgres:18-alpine` (papéis + extensões automáticas + healthcheck) e `Mailpit` (captura de e-mails transacionais em desenvolvimento).

### Fala Sugerida
> "Encerrando o back-end, toda essa arquitetura é sustentada por **80 suítes de testes unitários** no Jest e **36 suítes E2E** rodando contra um **PostgreSQL 18 real** em Docker — incluindo testes específicos de concorrência de estoque, isolamento entre usuários contra BOLA/IDOR, Mass Assignment, RBAC, webhooks, SSE e LGPD.
>
> O destaque final é o nosso teste `contrato-prism.e2e-spec.ts`: ele coloca a API real atrás do Prism em modo validação e percorre **todas as 98 rotas do contrato**, verificando não só conformidade de schema OpenAPI, mas também que todas as rotas administrativas de escrita gravaram a linha correspondente na tabela de auditoria."

### Explicação Técnica (para o apresentador dominar)
- **O que é BOLA/IDOR (*Broken Object Level Authorization*)?** É a vulnerabilidade #1 do OWASP API Security Top 10: o Cliente A tenta acessar `GET /v1/pedidos/{id-do-cliente-B}` trocando o ID na URL. Nossa suíte `seguranca-bola.e2e-spec.ts` testa automaticamente que o sistema bloqueia esse acesso em todos os recursos.

---

# ENCERRAMENTO E PREPARAÇÃO PARA PERGUNTAS DA BANCA

## Fala de Encerramento Sugerida (30 s)
> "Resumindo nossa entrega: combinamos **engenharia de requisitos 100% rastreável** e **Self-Improving Loops mensuráveis** com um **Front-end Next.js BFF seguro e acessível (WCAG 2.2 AA)** e um **Back-end NestJS + PostgreSQL 18 transacional, auditável e testado sob carga**. Todos os 98 endpoints do contrato estão integrados e verificados de ponta a ponta. Ficamos à disposição para demonstração ao vivo e perguntas."

## 5 Perguntas Prováveis do Professor de Sistemas Web (e Como Responder)

1. **"Por que vocês não usaram Redis para sessão, rate limit ou fila de eventos?"**
   - *Resposta:* Para reduzir complexidade operacional e manter **consistência ACID em uma única transação** (especialmente no *Transactional Outbox*, na *Idempotency-Key* e na reserva de estoque). O PostgreSQL 18 com `FOR UPDATE SKIP LOCKED`, `pg_try_advisory_xact_lock` e `UUID v7` atendeu com folga o cenário de carga sem introduzir o problema de dual-write entre banco e Redis.
2. **"Por que usar Next.js como BFF em vez de o navegador chamar a API NestJS direto com JWT no `localStorage`?"**
   - *Resposta:* Armazenar JWT em `localStorage` expõe a sessão a qualquer ataque XSS. Com o BFF, o navegador só recebe cookies `HttpOnly` `__Host-`, a API nem precisa expor CORS e a renovação de tokens acontece server-to-server de forma transparente.
3. **"O que acontece se dois clientes clicarem em 'Finalizar Compra' ao mesmo tempo na última unidade?"**
   - *Resposta:* Ambos entram em transação no PostgreSQL adquirindo `FOR UPDATE` nos produtos em ordem crescente de `id` (evitando deadlock). O primeiro debita o estoque (`WHERE estoque >= qtd`) e grava a reserva no ledger; o segundo encontra estoque insuficiente, recebe `409 ESTOQUE_INSUFICIENTE` e a transação sofre rollback limpo.
4. **"Como vocês garantem que a documentação e o contrato OpenAPI não ficaram desatualizados em relação ao código?"**
   - *Resposta:* O contrato gera os tipos TypeScript de ambos os lados (`pnpm contrato:verificar` falha se houver drift) e tanto os testes E2E do front quanto a suíte `contrato-prism.e2e-spec.ts` do back passam pelo `prism proxy --errors`, quebrando o teste diante de qualquer divergência nas 98 rotas.
5. **"Usar agentes de IA não comprometeu a qualidade ou o entendimento técnico do grupo?"**
   - *Resposta:* Pelo contrário — justamente para evitar "vibe coding", criamos o *Self-Improving Loop* com **desacoplamento Solver–Evolver**, revisão humana, guardrails *fail-closed*, piloto controlado com veredito crítico ("Go com condições"), testes de mutação (77,51%) e 100% de rastreabilidade. Cada decisão arquitetural (`ADR-0001`..`0011`) foi tomada e validada pela equipe.
