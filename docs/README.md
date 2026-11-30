# Documentação — Loja de Eletrônicos

Índice completo da documentação de modelagem, arquitetura, requisitos, contrato da API, guia do Front-end/BFF e roadmap de pré-implementação da Loja de Eletrônicos. Todos os documentos usam o vocabulário definido em [`../GLOSSARY.md`](../GLOSSARY.md).

## Ordem de leitura recomendada

1. **Glossário** ([`../GLOSSARY.md`](../GLOSSARY.md)) — termos oficiais do domínio e palavras a evitar.
2. **Decisões de produto** ([`decisoes.md`](decisoes.md)) — registro das decisões `D-01` a `D-71` tomadas nas rodadas de grilling.
3. **ADRs** ([`adr/`](adr/)) — decisões de arquitetura `ADR-0001` a `ADR-0011`.
4. **Regras de negócio** ([`regras-de-negocio.md`](regras-de-negocio.md)) — políticas, cálculos e restrições `RN-xxx-nn` independentes de tela ou endpoint.
5. **Casos de uso** ([`casos-de-uso/README.md`](casos-de-uso/README.md)) — fluxos interativos e automáticos `UC-xxx-nn` com fluxogramas por ator.
6. **Fluxos do sistema** ([`fluxos/README.md`](fluxos/README.md)) — arquitetura de componentes, máquinas de estado e diagramas de sequência.
7. **Modelo de dados** ([`modelo-de-dados.md`](modelo-de-dados.md)) — esquema PostgreSQL, diagramas ER, restrições de banco e consultas críticas.
8. **Requisitos e rastreabilidade** ([`requisitos/`](requisitos/)) — requisitos funcionais (`RF`), não funcionais (`RNF`), casos de teste (`TC`) e matriz de rastreabilidade.
9. **Contrato da API** ([`contrato/dtos.md`](contrato/dtos.md) e [`../packages/contrato/openapi.yaml`](../packages/contrato/openapi.yaml)) — especificação OpenAPI 3.1 (fonte da verdade), DTOs e catálogo de erros.
10. **Guia do Front-end e BFF** ([`frontend.md`](frontend.md)) — arquitetura do Next.js 16 App Router como BFF, rotas por papel, cliente HTTP único, sessão em cookies `__Host-`, SSE, formulários e testes (Fase 1 concluída).
11. **Roadmap de pré-implementação** ([`pre-implementacao.md`](pre-implementacao.md)) — sequência imediata em 3 Fases (Fases 1, 2 e 3 concluídas) cobrindo Design System, protótipos, guia de ambiente/gateway simulado, fatiamento semanal Front × Back e fundação do monorepo.
12. **Design System** ([`../DESIGN.md`](../DESIGN.md)) — identidade visual Hardware Lab Industrial, tokens OKLCH claro/escuro com contraste medido, tipografia, movimento, `shadcn/ui` sobre `Base UI` e os 6 componentes de domínio (Fase 2).
13. **Protótipos de tela** ([`prototipos/index.html`](prototipos/index.html)) — 13 páginas navegáveis das 8 jornadas prioritárias, validadas com Playwright em 360, 375, 768, 1024 e 1280 px e navegáveis também dentro do portal HTML (Fase 2).
14. **Plano de implementação** ([`plano-de-implementacao.md`](plano-de-implementacao.md)) — 5 Marcos semanais Front × Back com as 98 operações e os 89 casos de teste distribuídos (Fase 3).
15. **Guia de desenvolvimento** ([`guia-desenvolvimento.md`](guia-desenvolvimento.md)) — setup local, `.env.example`, papéis do PostgreSQL 18, Seed, Gateway Simulado, PR, `CODEOWNERS` e CI (Fase 2).
16. **Pesquisas de base** ([`pesquisa/`](pesquisa/)) — referências externas de UX, back-end, segurança, operação, legislação, front-end/BFF ([`pesquisa/05-frontend-bff.md`](pesquisa/05-frontend-bff.md)) e design system ([`pesquisa/06-design-system-referencias.md`](pesquisa/06-design-system-referencias.md)).
17. **Pendências** ([`pendencias.md`](pendencias.md)) — registro consolidado das pendências `P-01` a `P-31`, todas decididas na rodada 4 de `decisoes.md`.

## Como os documentos se relacionam

```mermaid
flowchart TD
    PESQ["Pesquisas de base (docs/pesquisa/)"] --> DEC["Decisões do grilling (docs/decisoes.md)"]
    GLOS["Glossário (GLOSSARY.md)"] -. "vocabulário comum" .-> DEC
    GLOS -. "vocabulário comum" .-> RN
    DEC --> ADR["ADRs 0001 a 0011 (docs/adr/)"]
    DEC --> RN["Regras de Negócio (docs/regras-de-negocio.md)"]
    ADR --> RN
    RN --> UC["Casos de Uso (docs/casos-de-uso/)"]
    ADR --> FLX["Fluxos e Estados (docs/fluxos/)"]
    UC --> FLX
    RN --> MD["Modelo de Dados (docs/modelo-de-dados.md)"]
    ADR --> MD
    UC --> RF["Requisitos Funcionais e Não Funcionais (docs/requisitos/)"]
    RN --> RF
    ADR --> RF
    RF --> TC["Casos de Teste (docs/requisitos/casos-de-teste.md)"]
    MD --> OA["Contrato OpenAPI 3.1 e DTOs (openapi.yaml e docs/contrato/dtos.md)"]
    FLX --> OA
    RF --> OA
    RN --> RAST["Rastreabilidade (docs/requisitos/rastreabilidade.md)"]
    UC --> RAST
    RF --> RAST
    TC --> RAST
    OA --> RAST
    PESQ --> FE["Guia do Front-end e BFF (docs/frontend.md)"]
    ADR --> FE
    FLX --> FE
    RF --> FE
    OA --> FE
    FE --> PRE["Roadmap de Pré-Implementação (docs/pre-implementacao.md)"]
    PESQ --> DS["Design System (DESIGN.md)"]
    FE --> DS
    DS --> PROTO["Protótipos de Tela (docs/prototipos/)"]
    UC --> PROTO
    PRE --> GUIA["Guia de Desenvolvimento (docs/guia-desenvolvimento.md)"]
    ADR --> GUIA
    MD --> GUIA
    OA --> PRE
    MD --> PRE
    TC --> PRE
    FLX -. "pontos em aberto" .-> PEND["Pendências (docs/pendencias.md)"]
    MD -. "pontos em aberto" .-> PEND
    RF -. "pontos em aberto" .-> PEND
    UC -. "pontos em aberto" .-> PEND
```

---

## Índice de documentos

### Fundamentos e decisões

| Documento | Descrição |
|---|---|
| [`../GLOSSARY.md`](../GLOSSARY.md) | Vocabulário oficial do domínio (papéis, catálogo, compra, pós-venda e Estoque) e lista de termos a evitar. |
| [`indice-de-ids.md`](indice-de-ids.md) | Índice curto de todos os prefixos de ID (`D`, `ADR`, `RN`, `UC`, `RF`, `RNF`, `TC`, `M*-BE/FE`, `MT`, `TR`, `T` e catálogo de `frontend-web`), onde cada família é definida e IDs removidos. |
| [`decisoes.md`](decisoes.md) | Registro consolidado das 71 decisões de produto (`D-01` a `D-71`) tomadas nas quatro rodadas de grilling. |
| [`regras-de-negocio.md`](regras-de-negocio.md) | Catálogo das 108 regras de negócio (`RN-CAT` a `RN-LEG`), tabela de transições de Status e itens fora do escopo. |
| [`pendencias.md`](pendencias.md) | Registro consolidado das pendências `P-01` a `P-31`, todas decididas na rodada 4 de `decisoes.md`. |

### Decisões de Arquitetura (ADRs)

| Documento | Descrição |
|---|---|
| [`adr/0001-contrato-openapi-primeiro.md`](adr/0001-contrato-openapi-primeiro.md) | Adota OpenAPI 3.1 escrito antes do código como fonte da verdade da API, com mock via Prism. |
| [`adr/0002-next-como-bff-com-cookie.md`](adr/0002-next-como-bff-com-cookie.md) | Define o Next.js como único cliente da API (BFF), guardando tokens em cookie `HttpOnly` sem expô-los ao navegador. |
| [`adr/0003-gateway-de-pagamento-simulado.md`](adr/0003-gateway-de-pagamento-simulado.md) | Define o gateway de pagamento simulado interno atrás de uma interface para PIX, cartão e boleto sem guardar dados sensíveis. |
| [`adr/0004-monorepo-pnpm-com-pacote-de-contrato.md`](adr/0004-monorepo-pnpm-com-pacote-de-contrato.md) | Organiza front, back e `packages/contrato` em monorepo com pnpm workspaces e tipos gerados do contrato. |
| [`adr/0005-estoque-reservado-na-criacao-do-pedido.md`](adr/0005-estoque-reservado-na-criacao-do-pedido.md) | Determina a Reserva de Estoque atômica na criação do Pedido com coluna de Estoque e tabela imutável de Movimentações. |
| [`adr/0006-tempo-real-por-sse-repassado-pelo-next.md`](adr/0006-tempo-real-por-sse-repassado-pelo-next.md) | Escolhe Server-Sent Events (SSE) repassados por Route Handler do Next para Status do Pedido e Notificações em tempo real. |
| [`adr/0007-idempotency-key-nos-posts-criticos.md`](adr/0007-idempotency-key-nos-posts-criticos.md) | Exige `Idempotency-Key` no PostgreSQL em criar Pedido e criar Pagamento, usando o id do Estorno como chave junto ao gateway. |
| [`adr/0008-outbox-transacional-e-webhooks-de-pagamento.md`](adr/0008-outbox-transacional-e-webhooks-de-pagamento.md) | Define webhooks assinados com HMAC-SHA256 e publicação confiável de eventos e Notificações via outbox transacional. |
| [`adr/0009-expiracao-por-job-no-proprio-nestjs.md`](adr/0009-expiracao-por-job-no-proprio-nestjs.md) | Agenda a expiração do Prazo de Pagamento no próprio NestJS com `FOR UPDATE SKIP LOCKED`, sem fila externa. |
| [`adr/0010-senha-e-sessao.md`](adr/0010-senha-e-sessao.md) | Fixa política de senhas com Argon2id, JWT de acesso de 15 min, renovação rotativa de 7 dias e cookies `__Host-` com `SameSite=Lax`. |
| [`adr/0011-typeorm-com-migracoes-manuais.md`](adr/0011-typeorm-com-migracoes-manuais.md) | Escolhe TypeORM com `synchronize` desligado, migrações manuais versionadas e SQL parametrizado em operações críticas. |

### Casos de uso

| Documento | Descrição |
|---|---|
| [`casos-de-uso/README.md`](casos-de-uso/README.md) | Índice dos 41 casos de uso, modelo de escrita, atores, diagrama geral e jornada completa de compra. |
| [`casos-de-uso/01-catalogo-e-carrinho.md`](casos-de-uso/01-catalogo-e-carrinho.md) | Busca, detalhe e comparação de Produtos, gerenciamento do Carrinho e Lista de Desejos (`UC-CAT-01` a `UC-CAR-02`). |
| [`casos-de-uso/02-conta.md`](casos-de-uso/02-conta.md) | Cadastro, verificação de e-mail, acesso, recuperação de senha, Endereços de Entrega, dados pessoais e direitos LGPD (`UC-CON-01` a `UC-CON-09`). |
| [`casos-de-uso/03-compra-e-pos-venda.md`](casos-de-uso/03-compra-e-pos-venda.md) | Finalização de compra, Pagamento (PIX, cartão e boleto), acompanhamento, cancelamento, Avaliação e Notificações (`UC-COM-01` a `UC-COM-08`). |
| [`casos-de-uso/04-administracao.md`](casos-de-uso/04-administracao.md) | Painel do Administrador: catálogo, Estoque, Promoções, Cupons, Frete, contas internas, Pedidos, Ocorrências, Avaliações e indicadores (`UC-ADM-01` a `UC-ADM-11`). |
| [`casos-de-uso/05-logistica.md`](casos-de-uso/05-logistica.md) | Operação do Operador Logístico: separação, registro de Ocorrência, expedição e confirmação de entrega (`UC-LOG-01` a `UC-LOG-04`). |
| [`casos-de-uso/06-sistema.md`](casos-de-uso/06-sistema.md) | Processos automáticos: confirmação por webhook, expiração de prazo, Estorno e publicação do outbox (`UC-SIS-01` a `UC-SIS-04`). |

### Fluxos e modelo de dados

| Documento | Descrição |
|---|---|
| [`fluxos/README.md`](fluxos/README.md) | Índice dos diagramas de arquitetura, máquinas de estado e sequências entre componentes. |
| [`fluxos/01-arquitetura.md`](fluxos/01-arquitetura.md) | Mapa de componentes e protocolos (Navegador, Next, API, PostgreSQL, disco, ViaCEP e Mailpit) e requisição autenticada comum. |
| [`fluxos/02-estados.md`](fluxos/02-estados.md) | Máquinas de estado de Pedido, Pagamento, Estorno, Ocorrência, conta de Usuário, Cupom e Produto. |
| [`fluxos/03-sequencias-compra.md`](fluxos/03-sequencias-compra.md) | Sequências de criação de Pedido com idempotência, PIX, cartão, boleto, disputa pela última unidade e cancelamento com Estorno. |
| [`fluxos/04-sequencias-sistema.md`](fluxos/04-sequencias-sistema.md) | Sequências do job de expiração, relay/SSE, autenticação e renovação, cadastro/recuperação, união de Carrinhos, upload de imagens, Ocorrência e exclusão LGPD. |
| [`modelo-de-dados.md`](modelo-de-dados.md) | Esquema relacional completo em PostgreSQL: convenções, 9 diagramas ER, dicionário de tabelas, consultas críticas e divisão banco × aplicação. |

### Requisitos, testes e rastreabilidade

| Documento | Descrição |
|---|---|
| [`requisitos/funcionais.md`](requisitos/funcionais.md) | Especificação dos 90 requisitos funcionais (`RF-CAT` a `RF-LEG`) no formato ISO/IEC/IEEE 29148 com prioridade MoSCoW e verificação. |
| [`requisitos/nao-funcionais.md`](requisitos/nao-funcionais.md) | Especificação dos requisitos não funcionais (`RNF-ADQ` a `RNF-FLX`) pela ISO/IEC 25010:2023 e OWASP ASVS 5.0.0, com métricas e escopo de MVP. |
| [`requisitos/casos-de-teste.md`](requisitos/casos-de-teste.md) | Catálogo dos 89 casos de teste de aceitação (`TC-CAT` a `TC-SEG`) cobrindo fluxos críticos Playwright, concorrência, segurança e contrato. |
| [`requisitos/rastreabilidade.md`](requisitos/rastreabilidade.md) | Matrizes bidirecionais ligando todas as 108 RN, 41 UC, 90 RF, RNF, 89 TC e 98 operações do `openapi.yaml`, com relatório de cobertura. |

### Contrato da API

| Documento | Descrição |
|---|---|
| [`../packages/contrato/openapi.yaml`](../packages/contrato/openapi.yaml) | Especificação OpenAPI 3.1 completa com as 98 rotas `/v1`, schemas, cabeçalhos, papéis (`x-papeis`) e respostas Problem Details. |
| [`contrato/dtos.md`](contrato/dtos.md) | Catálogo legível das 98 rotas, DTOs de entrada e saída com equivalentes `class-validator`, códigos de erro e sequências exemplares. |

### Arquitetura de Front-end e Pré-implementação

| Documento | Descrição |
|---|---|
| [`frontend.md`](frontend.md) | Guia normativo do Front-end e BFF (Next.js 16 App Router): stack, rotas por papel, cliente único `lib/api.ts`, sessão por cookies `__Host-`, SSE, proxy `/imagens/...`, formulários RHF + Zod e testes (Fase 1 concluída). |
| [`pre-implementacao.md`](pre-implementacao.md) | Roadmap de pré-implementação em 3 Fases (Fases 1, 2 e 3 concluídas) para os 2 desenvolvedores: Design System, protótipos de tela, guia de ambiente/gateway simulado, fatiamento semanal Front × Back e Marco 0 do monorepo. |
| [`../DESIGN.md`](../DESIGN.md) | Design System da loja: identidade Hardware Lab Industrial, tokens OKLCH claro/escuro com contraste WCAG 2.2 AA medido, `globals.css` para Tailwind CSS v4, tipografia DM Sans + `tabular-nums`, movimento Snappy Linear, receitas de `shadcn/ui` sobre `Base UI` e os 6 componentes de domínio. |
| [`prototipos/index.html`](prototipos/index.html) | Índice dos 13 protótipos navegáveis (HTML + Tailwind CSS v4 local, tema claro/escuro) das 8 jornadas prioritárias, com o validador Playwright `prototipos/validar_prototipos.py`. |
| [`plano-de-implementacao.md`](plano-de-implementacao.md) | Plano sincronizado Front × Back em 5 Marcos semanais (Marco 0 a Marco 4): backlog em fatias verticais, as 98 operações do `openapi.yaml` e os 89 casos de teste distribuídos por Marco, gates com `prism proxy --errors`, DoR/DoD e riscos (Fase 3). |
| [`guia-desenvolvimento.md`](guia-desenvolvimento.md) | Guia operacional: subida em 3 comandos, `.env.example` de `apps/web` e `apps/api`, papéis do PostgreSQL 18, Seed padrão e de carga, tabela determinística do Gateway Simulado, PR, `CODEOWNERS` e CI. |

### Pesquisas de base

| Documento | Descrição |
|---|---|
| [`pesquisa/01-ux-telas.md`](pesquisa/01-ux-telas.md) | Pesquisa de UX, inventário de telas, acessibilidade WCAG 2.2 AA e anti-padrões para e-commerce de eletrônicos no Brasil. |
| [`pesquisa/02-backend-api.md`](pesquisa/02-backend-api.md) | Pesquisa de arquitetura back-end: idempotência, concorrência ACID, cálculo monetário em centavos, outbox e modelo de dados de referência. |
| [`pesquisa/03-seguranca.md`](pesquisa/03-seguranca.md) | Pesquisa de controles de segurança: OWASP API Top 10, ASVS 5.0.0, NIST SP 800-63B-4, PCI DSS, LGPD e checklist `RNF-SEG`. |
| [`pesquisa/04-operacao-requisitos.md`](pesquisa/04-operacao-requisitos.md) | Pesquisa de back-office, logística, cancelamento/estorno, legislação brasileira (CDC, Decreto 7.962) e normas de documentação de requisitos. |
| [`pesquisa/05-frontend-bff.md`](pesquisa/05-frontend-bff.md) | Pesquisa de Front-end e BFF (Hyperresearch): Next.js 16 App Router como BFF, cookies `__Host-`, proteção CSRF, SSE em Route Handlers, CSP com *nonce*, acessibilidade WCAG 2.2 AA e desempenho LCP. |
| [`pesquisa/06-design-system-referencias.md`](pesquisa/06-design-system-referencias.md) | Pesquisa de design system (Hyperresearch V8, 36 fontes) + extração ao vivo de 14 sites com Playwright e Scrapling, e o registro da escolha final da identidade visual (Mix & Match). |

### Código do Marco 0 e regras de engenharia

| Documento | Descrição |
|---|---|
| [`../apps/api/README.md`](../apps/api/README.md) | Back-end NestJS + TypeORM: scripts, variáveis de ambiente, migrações, módulos de `D-68` e o que cada Marco implementa. |
| [`../apps/web/README.md`](../apps/web/README.md) | Front-end e BFF Next.js 16: scripts, `lib/env.ts`, `lib/api.ts`, vitrine `/design-system` e testes Vitest/Playwright + axe. |
| [`../packages/contrato/README.md`](../packages/contrato/README.md) | Pacote `@loja/contrato`: lint Redocly, geração de tipos, `prism mock` e `prism proxy --errors`. |
| [`../.github/pull_request_template.md`](../.github/pull_request_template.md) | Template de Pull Request com checklist obrigatório (`ADR-0004`). |
| [`../.claude/skills/frontend-web/SKILL.md`](../.claude/skills/frontend-web/SKILL.md) | Regras verificadas de Front-end (`STACK`, `DEC`, `ROTA`, `API`, `AUTH`, `FORM`, `CSS`, `PROD`) e referências, citadas por `frontend.md` e `DESIGN.md`. |
| [`../.claude/skills/backend-api/SKILL.md`](../.claude/skills/backend-api/SKILL.md) | Regras verificadas de Back-end e APIs REST (camadas, contrato HTTP, validação, erros, banco, transações, autenticação) e referências NestJS/TypeORM. |

O portal [`documentacao-completa.html`](documentacao-completa.html) reúne todos os documentos acima em uma única página navegável, com busca e o explorador do `openapi.yaml`.
