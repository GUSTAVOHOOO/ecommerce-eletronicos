# Roadmap de Pré-Implementação

Plano estruturado em **3 Fases** que conecta a documentação base concluída ao início da codificação em paralelo pela equipe de **2 desenvolvedores** (1 Front-end em Next.js 16 App Router como BFF e 1 Back-end em NestJS + PostgreSQL 18). Todos os termos seguem o [`../GLOSSARY.md`](../GLOSSARY.md).

## Visão geral das 3 Fases

A documentação base do projeto — glossário, 71 decisões ([`decisoes.md`](decisoes.md)), 11 ADRs ([`adr/`](adr/)), 108 regras de negócio ([`regras-de-negocio.md`](regras-de-negocio.md)), 41 casos de uso ([`casos-de-uso/`](casos-de-uso/)), fluxos ([`fluxos/`](fluxos/)), modelo de dados ([`modelo-de-dados.md`](modelo-de-dados.md)), requisitos e 89 casos de teste ([`requisitos/`](requisitos/)) e contrato OpenAPI 3.1 com 98 rotas ([`../packages/contrato/openapi.yaml`](../packages/contrato/openapi.yaml)) — está fechada. O roadmap abaixo elimina riscos de arquitetura, UX, ambiente e integração antes da implementação de regras de negócio.

| Fase | Escopo | Status | Entregáveis |
|---|---|---|---|
| **Fase 1** | Guia do Front-end e BFF | **Concluída** | [`pesquisa/05-frontend-bff.md`](pesquisa/05-frontend-bff.md) e [`frontend.md`](frontend.md) |
| **Fase 2** | Design System, Protótipos de Tela e Guia de Ambiente | **Concluída** | [`../DESIGN.md`](../DESIGN.md), [`prototipos/`](prototipos/index.html), [`guia-desenvolvimento.md`](guia-desenvolvimento.md) e [`pesquisa/06-design-system-referencias.md`](pesquisa/06-design-system-referencias.md) |
| **Fase 3** | Plano de Sprints em Fatias Verticais e Fundação do Monorepo | **Concluída** | [`plano-de-implementacao.md`](plano-de-implementacao.md) e Marco 0 do código (`pnpm`, Docker Compose, `packages/contrato`, esqueletos de `apps/api` e `apps/web`) |

```mermaid
flowchart TD
    BASE["Documentação Base Concluída (Glossário, 71 Decisões, 11 ADRs, 108 RN, 41 UC, Modelo de Dados, Requisitos e OpenAPI 3.1)"]
    F1["Fase 1 - Concluída: Guia do Front-end e BFF (docs/pesquisa/05-frontend-bff.md e docs/frontend.md)"]
    F2["Fase 2 - Concluída: Design System (DESIGN.md), 13 Protótipos (docs/prototipos/) e Guia de Ambiente (docs/guia-desenvolvimento.md)"]
    F3["Fase 3 - Concluída: Plano de Sprints (docs/plano-de-implementacao.md) e Fundação do Monorepo (Marco 0)"]
    DEV_FE["Dev Front-end (Next.js 16 BFF + Prism Mock)"]
    DEV_BE["Dev Back-end (NestJS + TypeORM + PostgreSQL 18)"]
    GATE["Integração Semanal por Marco (packages/contrato + prism proxy --errors)"]

    BASE --> F1
    F1 --> F2
    F2 --> F3
    F3 --> DEV_FE
    F3 --> DEV_BE
    DEV_FE --> GATE
    DEV_BE --> GATE
```

---

## Fase 1 — Guia do Front-end e BFF (Concluída)

**Objetivo:** fechar o desenho técnico completo da camada Next.js 16 App Router como BFF (`ADR-0002`, `STACK-01`), alinhado à skill `frontend-web`, às 98 operações do `packages/contrato/openapi.yaml` (`ADR-0001`) e às referências externas levantadas com Hyperresearch.

### Entregáveis produzidos

| Entregável | Conteúdo consolidado |
|---|---|
| [`pesquisa/05-frontend-bff.md`](pesquisa/05-frontend-bff.md) | Pesquisa de base via Hyperresearch sobre Next.js 16 App Router como BFF, sessão por cookies `__Host-` (`HttpOnly`, `Secure`, `SameSite=Lax`, `ADR-0010`), validação CSRF em Server Actions e Route Handlers (`RNF-SEG-12`), repasse de SSE (`ADR-0006`), cabeçalhos de segurança e CSP com *nonce* (`RNF-SEG-19`, `PROD-02`, `PROD-03`) e metas de desempenho/acessibilidade (`RNF-DES-01`, `RNF-INT-01`). |
| [`frontend.md`](frontend.md) | Guia normativo de arquitetura do Front-end e BFF: stack fechada (`STACK-01` a `STACK-06`, `DEC-01` a `DEC-12`, sem `cacheComponents`, `DEC-10`), árvore de pastas e mapa de rotas por papel (`Visitante`, `Cliente`, `Operador Logístico`, `Administrador`), cliente HTTP único `lib/api.ts` com validação Zod (`API-01` a `API-19`), fluxo de autenticação/renovação rotativa e cookies `__Host-` (`AUTH-01` a `AUTH-14`, `D-02`, `D-03`, `D-48`, `D-49`), Server Actions com `Idempotency-Key` (`ADR-0007`, `D-16`), repasse de SSE e emissor simulado (`ADR-0006`, `RNF-COM-04`), rota `/imagens/...` (`D-22`), padrão de formulários RHF + Zod (`FORM-01` a `FORM-19`) e estratégia de testes (Vitest, Playwright e axe, `D-35`, `D-38`). |

### O que fica destravado para os 2 desenvolvedores

- **Para o Dev Front-end:**
  - Fronteira exata entre Server Components, Server Actions, Route Handlers (restritos a SSE, proxy de imagens e callbacks necessários) e Client Components folha (`ROTA-08`, `AUTH-14`).
  - Contrato de consumo desacoplado da API via tipos gerados de `packages/contrato` + mock do Prism (`ADR-0001`, `RNF-COM-04`) e emissor SSE simulado enquanto o back-end ainda não expõe o stream real (`ADR-0006`).
  - Destino determinístico de cada status HTTP e código de Problem Details RFC 9457 (`401` → `/sessao-expirada`, `403` → `/acesso-negado`, `404` → `notFound()`, `409`/`422` → erro por campo ou erro geral, `429` → espera sem retentativa automática, `5xx` → `error.tsx` com retry; `API-02`, `API-18`, `AUTH-06`, `AUTH-13`, `RNF-COM-02`).
  - Ciclo completo da `Idempotency-Key` gerada no BFF ao abrir a tela de revisão de Pedido (`ADR-0007`, `D-16`) e fluxo de união de Carrinhos no login (`D-05`, `D-42`, `RN-CAR-04`, `RN-CAR-05`).
- **Para o Dev Back-end:**
  - Garantia contratual de que a API NestJS nunca atende o navegador diretamente nem configura CORS (`ADR-0002`, `RNF-SEG-19`), recebendo exclusivamente `Authorization: Bearer` com JWT validado por `sessao_id` (`D-49`), `X-Correlation-Id` (`D-39`, `RNF-MAN-07`), `Idempotency-Key` (`ADR-0007`), `Last-Event-ID` no SSE (`ADR-0008`, `D-45`) e `X-Forwarded-For` confiável apenas quando originado do BFF (`RNF-SEG-14`).
  - Alinhamento prévio sobre a janela de tolerância de 10 s na renovação concorrente de sessão (`D-48`, `RNF-SEG-10`), o `revisaoHash` de detecção de mudança de valores no checkout (`409 VALORES_ALTERADOS`, `D-25`, `RN-PED-06`) e a entrega de imagens WebP consumidas pelo BFF em `/imagens/...` (`D-22`).

---

## Fase 2 — Design System, Protótipos de Tela e Guia de Ambiente (Concluída)

**Sequência:** executada imediatamente após a conclusão da Fase 1.

**Objetivo:** eliminar decisões ad hoc de interface, validação visual e configuração de ambiente antes de iniciar o código de negócio.

**Entradas obrigatórias:** [`frontend.md`](frontend.md), [`pesquisa/01-ux-telas.md`](pesquisa/01-ux-telas.md), [`pesquisa/05-frontend-bff.md`](pesquisa/05-frontend-bff.md), [`requisitos/nao-funcionais.md`](requisitos/nao-funcionais.md) (`RNF-INT-01` a `RNF-INT-15`, `RNF-FLX-01`, `RNF-SEG-15`, `RNF-SEG-21`), [`adr/0003-gateway-de-pagamento-simulado.md`](adr/0003-gateway-de-pagamento-simulado.md), [`adr/0004-monorepo-pnpm-com-pacote-de-contrato.md`](adr/0004-monorepo-pnpm-com-pacote-de-contrato.md), [`adr/0011-typeorm-com-migracoes-manuais.md`](adr/0011-typeorm-com-migracoes-manuais.md) e [`../packages/contrato/openapi.yaml`](../packages/contrato/openapi.yaml).

### 2.1 Escolha e Especificação do Design System (`DESIGN.md`)

Especificação única na raiz do repositório (`DESIGN.md`) definindo a identidade visual e as regras de composição de interface para a loja de eletrônicos no Brasil:

- **Direção visual:** estética técnica, limpa e de alta legibilidade, priorizando hierarquia clara de preço à vista em BRL (`D-13`, `RNF-ADQ-05`), clareza de Especificações técnicas de eletrônicos, confiança no checkout e eficiência operacional nas áreas do Operador Logístico e do Administrador.
- **Tokens semânticos de cor (claro e escuro):** definição de superfícies, bordas, texto primário/secundário, ação primária, sucesso, aviso, erro e estados de foco em tema claro e tema escuro, ambos garantindo contraste WCAG 2.2 AA (≥ 4,5:1 para texto normal e ≥ 3:1 para texto grande e componentes interativos; `D-35`, `RNF-INT-01`). Toda indicação por cor exige rótulo textual ou ícone acompanhado de texto (`CSS-12`), e o foco de teclado permanece sempre visível (`CSS-14`). *Nota:* embora `DEC-13` da skill base ilustre um exemplo de tema único, o `DESIGN.md` deste projeto fixa tokens semânticos para ambos os temas (claro e escuro) na mesma escala.
- **Tipografia, espaçamento e elevação:** combinação de fonte sans-serif para leitura e dígitos tabulares (`tabular-nums`) para preços em BRL, parcelas, códigos de Pedido, CEP, Código de Rastreio e contador do PIX; escala rígida de espaçamento Tailwind (`CSS-01`, `CSS-04`), garantindo alvos de toque mínimos de `48 × 48 px` com `8 px` de separação (`RNF-INT-03`), e escala discreta de bordas e elevação.
- **Estilização de `shadcn/ui` sobre `Base UI` (`STACK-02`, `DEC-11`):** personalização exclusivamente das classes Tailwind e tokens em `components/ui/`, preservando integralmente a API pública (`variant`: `default`, `outline`, `secondary`, `ghost`, `destructive`, `link`; `size`), o comportamento de teclado, ARIA e posicionamento do `@base-ui/react`. Rota interna de vitrine do design system prevista para validação contínua (`DEC-12`).
- **Especificação dos componentes de domínio** (criados em `components/`, fora de `components/ui/`, conforme `DEC-11`):

| Componente de domínio | Requisitos visuais, funcionais e de acessibilidade | Referências |
|---|---|---|
| **Card de Produto** | Imagem WebP com proporção fixa (sem salto de layout), nome, marca, preço à vista em destaque, preço original riscado quando em Promoção, parcelamento até 12x sem juros (parcela mínima R$ 50,00), nota média de Avaliações, selo explícito de Produto indisponível, ações de Lista de Desejos e seleção para comparação. | `D-07`, `D-13`, `D-21`, `D-22`, `D-34`, `RNF-DES-01`, `RNF-ADQ-05` |
| **Galeria e Zoom de Produto** | Até 8 imagens WebP servidas por `/imagens/...`, miniaturas navegáveis por teclado, ampliação acessível sem bloquear rolagem em mobile e dimensões reservadas para manter LCP ≤ 2,5 s. | `D-22`, `RN-CAT-05`, `RNF-DES-01`, `RNF-INT-01` |
| **Tabela Comparativa** | Até 4 Produtos da mesma Categoria lado a lado agrupados por Especificação, cabeçalho fixo com botão de remoção individual, destaque visual + textual de diferenças e rolagem horizontal contida no componente em mobile. | `D-21`, `UC-CAT-03`, `RNF-INT-02`, `CSS-12` |
| **Linha do Tempo do Histórico do Pedido** | Sequência cronológica das transições de Status do Pedido (`RN-PED-08`) com data/hora em `America/Sao_Paulo`, autor e observação; atualização ao vivo via SSE anunciada em região `aria-live`. | `ADR-0006`, `RN-PED-08`, `RNF-ADQ-06`, `RNF-INT-07` |
| **Painel PIX e Boleto** | QR Code + código copia-e-cola com confirmação acessível de cópia, contador regressivo calculado pelo `expiresAt` da API (nunca pelo relógio local), linha digitável do boleto e aviso claro do Prazo de Pagamento (30 min no PIX/cartão, 3 dias no boleto, sem renovação). | `D-08`, `RN-PAG-03`, `UC-COM-02`, `UC-COM-04`, `RNF-INT-07`, `RNF-INT-11` |
| **Cards de Fila do Operador Logístico** | Resumo do Pedido (`Pago` ou `Em Separação`), lista de Produtos e quantidades, marcador visual + textual para Pedidos Pagos há mais de 2 dias úteis sem envio, e ações diretas para iniciar separação, registrar Ocorrência, informar Transportadora + Código de Rastreio e confirmar entrega. | `D-17`, `D-18`, `D-28`, `D-62`, `UC-LOG-01` a `UC-LOG-04` |

### 2.2 Protótipos de Tela do Sistema (`docs/prototipos/`)

Protótipos navegáveis estáticos em HTML + Tailwind aplicando os tokens de `DESIGN.md`, validados pelos 2 desenvolvedores em mobile (`375 px`, testando também o piso de `360 px` exigido por `RNF-INT-02`) e desktop (`1280 px`) antes da implementação em React.

| Jornada prioritária | Escopo do protótipo | Casos de uso e requisitos-chave |
|---|---|---|
| **1. Home e Busca** | Vitrine inicial, barra de busca com tolerância a acentos/erros (`D-20`), navegação por Categoria/Subcategoria e rodapé institucional com identificação da loja e link para contato estático (`D-40`, `D-63`). | `UC-CAT-01`, `RF-LEG-01`, `RNF-DES-01` |
| **2. Listagem facetada** | Filtros de Categoria, marca, faixa de preço, nota média e "em Estoque" refletidos na URL (`ROTA-14`), ordenação, paginação explícita (sem rolagem infinita) e estados vazio/carregando/erro (`API-09` a `API-11`). | `UC-CAT-01`, `D-20`, `D-30`, `RNF-INT-14` |
| **3. PDP e Comparador** | Galeria/zoom, preço à vista e parcelamento, cálculo de Frete por CEP antes do login (`RNF-INT-09`), Especificações, Avaliações com paginação e drawer/página de comparação de até 4 Produtos. | `UC-CAT-02`, `UC-CAT-03`, `D-21`, `D-22`, `RNF-INT-09` |
| **4. Carrinho e Cupom** | Alteração de quantidade e remoção em 1 ação (`RNF-INT-13`), aplicação/remoção de Cupom, cálculo de Frete por CEP, barra de progresso para Frete grátis (`D-11`) e faixa de avisos de união de Carrinho ou mudança de preço (`D-05`, `D-25`, `D-42`). | `UC-CAR-01`, `D-06`, `RN-CAR-04`, `RN-CAR-05` |
| **5. Checkout linear (4 etapas)** | Etapa 1: Identificação/Login com redirecionamento contextual (`D-42`, `RNF-INT-10`); Etapa 2: Endereço de Entrega com busca ViaCEP e fallback manual (`D-24`, `RNF-CON-10`); Etapa 3: Pagamento PIX, Cartão (grupos de 4 dígitos, validação Luhn e tabela de parcelas `RNF-INT-12`) ou Boleto; Etapa 4: Revisão obrigatória antes de confirmar (`D-13`, `RN-PED-05`, tratamento de `409 VALORES_ALTERADOS`, botão nunca desabilitado antes do preenchimento `RNF-INT-08`) + tela de confirmação. | `UC-COM-01` a `UC-COM-04`, `D-07`, `D-08`, `D-16`, `RNF-INT-04` a `RNF-INT-12` |
| **6. Meus Pedidos e Notificações SSE** | Listagem de Pedidos por Status do Pedido, detalhe com Linha do Tempo do Histórico do Pedido ao vivo, comprovante, cancelamento permitido em no máximo 2 cliques (`RNF-INT-15`), formulário de Avaliação (`D-12`) e central de Notificações com marcação de lida (`D-27`, `D-59`). | `UC-COM-05` a `UC-COM-08`, `D-09`, `ADR-0006` |
| **7. Fila do Operador Logístico** | Fila priorizada de Pedidos `Pago` e `Em Separação`, detalhamento para separação, modal de registro de Ocorrência (`D-17`), formulário de expedição com lista fixa de Transportadoras + Código de Rastreio (`D-18`, aviso de imutabilidade `D-62`) e confirmação de entrega. | `UC-LOG-01` a `UC-LOG-04`, `RN-LOG-01` |
| **8. Painel do Administrador** | Dashboard de indicadores (`D-28`: receita dia/mês, Pedidos por Status, ticket médio, Produtos abaixo do Estoque Mínimo, Pedidos Pagos há > 2 dias úteis sem envio), gestão de catálogo/Estoque/Promoções/Cupons/Regiões de Frete, resolução de Ocorrências, visão de Estornos com falha (`D-57`), moderação de Avaliações e contas internas (`D-19`, `D-50`). | `UC-ADM-01` a `UC-ADM-11`, `D-10`, `D-11` |

### 2.3 Guia de Setup Local, Seed e Gateway Simulado (`docs/guia-desenvolvimento.md`)

Documento operacional único para subir o ambiente e testar todos os fluxos de forma reproduzível (`RNF-FLX-01`, `RNF-FLX-02`):

1. **Catálogo de variáveis de ambiente (`.env.example` de `apps/web` e `apps/api`):**
   - `apps/web/.env.example`: `API_BASE_URL` (uso exclusivo no servidor, proibindo `NEXT_PUBLIC_API_URL`, `API-08`), `APP_BASE_URL`, `COOKIE_SECRET`, `BFF_PROXY_SHARED_SECRET` (autenticação do cabeçalho `X-Forwarded-For` confiável, `RNF-SEG-14`), `SSE_MOCK_ENABLED` (para modo Prism mock, `ADR-0006`) e eventuais variáveis públicas não sensíveis (`NEXT_PUBLIC_APP_NAME`). Nenhum segredo em `NEXT_PUBLIC_*` (`RNF-SEG-23`).
   - `apps/api/.env.example`: `NODE_ENV`, `PORT`, `DATABASE_URL_MIGRATIONS` (papel dono do esquema, DDL), `DATABASE_URL_API` (papel de execução da API, apenas DML), `JWT_SECRET` (≥ 256 bits, `RNF-SEG-09`), `WEBHOOK_HMAC_SECRET` (`RNF-SEG-16`), `BFF_PROXY_SHARED_SECRET`, `APP_BASE_URL` (montagem segura de links de verificação/recuperação sem confiar em `Host`, `RNF-SEG-13`), `SMTP_HOST`, `SMTP_PORT` (Mailpit), `STORAGE_DIR` (disco local fora de pasta pública, `RNF-SEG-20`), `VIACEP_BASE_URL`, `SEED_ADMIN_EMAIL` e `SEED_ADMIN_TEMP_PASSWORD` (`D-19`, `D-51`).
   - Ambos os aplicativos validam todas as variáveis obrigatórias na inicialização e encerram com código diferente de zero indicando o nome da variável faltante (`PROD-01`, `RNF-FLX-02`, `RNF-SEG-23`).

2. **Inicialização dos dois papéis do PostgreSQL 18 (`D-64`, `D-70`, `RNF-SEG-21`, `ADR-0011`):**
   - Script SQL montado em `/docker-entrypoint-initdb.d/` do contêiner PostgreSQL 18 criando:
     - **Papel dono do esquema (`ecommerce_owner`):** dono do banco e do esquema `public`, usado exclusivamente pelo comando de migrações TypeORM (DDL).
     - **Papel da API (`ecommerce_app`):** sem `SUPERUSER`, sem `CREATEDB`, sem permissão de DDL; recebe `USAGE` no esquema e apenas permissões de DML (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) configuradas por `ALTER DEFAULT PRIVILEGES`, exceto em `movimentacoes_estoque`, onde o banco recusa `UPDATE` e `DELETE` (`RNF-CON-03`).

3. **Massa de dados padrão do Seed (`D-19`, `D-51`, `RNF-FLX-01`, `D-11`, `D-36`):**
   - **Usuários:** 1 Administrador inicial criado via variáveis de ambiente com troca de senha obrigatória no primeiro acesso (`D-19`, `D-51`, `RN-CON-05`), 1 Operador Logístico de exemplo e 2 Clientes verificados (para validação de posse de recurso Cliente A × Cliente B, `RNF-SEG-01`) com Endereços de Entrega cadastrados.
   - **Configurações e Frete:** parâmetros configuráveis iniciais (máximo de 5 unidades do mesmo Produto por Pedido, 3 Pedidos em Aguardando Pagamento por Cliente, Frete grátis acima de R$ 299,00; `D-10`, `D-11`) e as 10 Regiões de Frete (CEPs `0` a `9`) com faixas de peso e prazos em dias úteis.
   - **Catálogo e regras promocionais:** Categorias e Subcategorias de eletrônicos, Produtos de exemplo com Especificações, imagens WebP e Estoque positivo (incluindo Produto com 1 unidade para testar disputa de última unidade `RNF-CON-01` e Produto no Estoque Mínimo para testar Notificação ao Administrador `D-27`), Promoções ativas e Cupons cobrindo todos os cenários de cálculo (`RNF-ADQ-03`).
   - **Seed opcional de carga:** script separado gerando 10.000 Produtos para os testes de busca (`RNF-ADQ-07`) e desempenho k6 (`D-36`, `D-69`, `RNF-DES-02`, `RNF-DES-03`).

4. **Tabela de entradas determinísticas do Gateway Simulado (`ADR-0003`, `ADR-0008`, `D-46`, `D-57`, `RNF-SEG-15`):**
   - O simulador valida o algoritmo de Luhn no número de cartão de teste, descarta número completo e CVV sem jamais persistir nem registrar em log (`RNF-SEG-15`, armazenando apenas bandeira e 4 últimos dígitos) e dispara webhooks assinados com `X-Webhook-Signature` (HMAC-SHA256 de `<timestamp>.<rawBody>`) e `X-Webhook-Timestamp` para `POST /v1/webhooks/pagamentos`.
   - O guia define a tabela fechada de entradas determinísticas a implementar na Fase 3:

| Evento de webhook (`TipoEventoWebhook`) | Meio de Pagamento | Entrada / gatilho determinístico | Efeito esperado no domínio |
|---|---|---|---|
| `PAGAMENTO_APROVADO` | Cartão de crédito | Número de cartão de teste Luhn-válido designado para aprovação (ex.: prefixo/final de aprovação documentado no guia) | Pagamento passa a `Aprovado`, Pedido vai a `Pago`, grava Histórico do Pedido e evento no outbox (`UC-SIS-01`, `D-27`). |
| `PAGAMENTO_APROVADO` | PIX / Boleto | Gatilho interno de desenvolvimento do simulador (endpoint/CLI de dev) confirmando o `pagamentoId` | Mesmo efeito acima, respeitando idempotência `(provedor, eventoId)` (`RNF-CON-07`) e Estorno automático se Pedido já estiver Cancelado ou Pago (`D-15`, `D-54`, `D-55`). |
| `PAGAMENTO_RECUSADO` | Cartão de crédito | Número de cartão de teste Luhn-válido designado para recusa | Pagamento vai a `Recusado`, Pedido permanece em `Aguardando Pagamento` dentro do Prazo de Pagamento restante (`D-08`) e Cliente recebe Notificação (`D-27`). |
| `PAGAMENTO_EXPIRADO` | PIX / Boleto | Gatilho interno de expiração do simulador ou vencimento do Prazo de Pagamento tratado pelo job (`ADR-0009`) | Pagamento passa a `Expirado`; quando via job de expiração, cancela o Pedido e devolve Estoque na mesma transação (`D-56`, `UC-SIS-02`). |
| `ESTORNO_CONCLUIDO` | PIX / Cartão / Boleto | Comportamento padrão após cancelamento de Pedido Pago/Em Separação ou confirmação tardia/duplicada (`D-46`) | Estorno passa de `Solicitado` para `Concluído` via webhook e gera Notificação ao Cliente (`D-59`, `RN-NOT-01`, `UC-SIS-03`). |
| `ESTORNO_FALHOU` | PIX / Cartão / Boleto | Valor sentinela em centavos ou sinalização no gatilho interno de dev para falhar a primeira tentativa de Estorno | Estorno vai a `Falhou`, entra na fila do job de reintento a cada 1 minuto com `FOR UPDATE SKIP LOCKED` e aparece em destaque no detalhe do Pedido no Painel do Administrador (`D-57`, `UC-ADM-08`). |

5. **Convenções de PR, branches e commits entre os 2 devs (`ADR-0004`, `RNF-MAN-03`, `RNF-MAN-04`):**
   - Branch `main` protegida com CI obrigatório verde (lint, testes unitários/ponta a ponta, validação OpenAPI 3.1 e conferência de tipos sincronizados em `packages/contrato`, `RNF-MAN-01`, `RNF-MAN-04`).
   - Branches de curta duração por fatia vertical (`feat/<modulo>-<resumo>`, `fix/<modulo>-<resumo>`, `chore/<resumo>`) e Conventional Commits em português.
   - `CODEOWNERS` exigindo aprovação explícita de ambos os desenvolvedores em qualquer alteração dentro de `packages/contrato/` (`ADR-0004`, `RNF-MAN-03`).

### Entregáveis produzidos na Fase 2

| Entregável | Conteúdo e evidência de verificação |
|---|---|
| [`pesquisa/06-design-system-referencias.md`](pesquisa/06-design-system-referencias.md) | Versão limpa do relatório Hyperresearch V8 (36 fontes primárias, 170 claims) + extração ao vivo com Playwright e Scrapling em 14 sites, e o registro da escolha final do usuário (Mix & Match) por eixo. |
| [`../DESIGN.md`](../DESIGN.md) | Identidade Hardware Lab Industrial (canvas `#f4f4f4`, Laranja Engenharia AA `#c2410c` / `#fb923c`), DM Sans + `tabular-nums`, Hairline Geist 8–12 px, Snappy Linear 110–160 ms, tema claro padrão + escuro; tokens OKLCH com contraste medido, `globals.css` pronto para Tailwind CSS v4, receitas de `shadcn/ui` sobre `Base UI` e especificação dos 6 componentes de domínio. Ajuste de acessibilidade: laranja como texto usa `#9a3412` (o `#c2410c` dá 4,34:1 sobre `#ebebeb`). |
| [`prototipos/`](prototipos/index.html) | 13 páginas HTML + Tailwind CSS v4 local cobrindo as 8 jornadas, com alternador Claro/Escuro/Sistema e links entre jornadas. Validação automática `prototipos/validar_prototipos.py` (Playwright Chromium headless) em 360, 375, 768, 1024 e 1280 px × tema claro e escuro: **130/130 combinações sem falhas** (0 erros de console, 0 rolagem horizontal, alvos ≥ 48 × 48 px em mobile, contraste WCAG 2.2 AA em todo texto visível). Os protótipos também ficam navegáveis dentro do portal [`documentacao-completa.html`](documentacao-completa.html), na seção Protótipos de Tela. |
| [`guia-desenvolvimento.md`](guia-desenvolvimento.md) | Subida em 3 comandos, `.env.example` de `apps/web` e `apps/api` com esquemas Zod, `01-papeis.sql` dos 2 papéis do PostgreSQL 18, `docker-compose.yml`, Seed padrão e de carga (10.000 Produtos), tabela determinística do Gateway Simulado (cartões de teste com Luhn verificado), HMAC-SHA256, convenções de PR, `CODEOWNERS` e CI. A seção 8 fixa 8 alinhamentos entre documentos (`API_BASE_URL`, `@loja/contrato`, `expiraEm` e outros). |

### Critérios de saída da Fase 2

- [x] `DESIGN.md` entregue com tokens claro/escuro validados para contraste WCAG 2.2 AA e especificação dos 6 componentes de domínio (aprovação formal dos 2 devs no gate do Marco 0).
- [x] Todos os 8 fluxos de `docs/prototipos/` validados em `360 px`, `375 px` e `1280 px`, sem rolagem horizontal, com alvos ≥ `48 × 48 px` e sem padrões enganosos (`RNF-INT-01` a `RNF-INT-15`).
- [x] `docs/guia-desenvolvimento.md` entregue com `.env.example` completo de `apps/web` e `apps/api`, papéis do PostgreSQL 18 (`D-70`), especificação do seed (`D-19`, `D-51`), tabela determinística do Gateway Simulado (`ADR-0003`) e regras de PR/CODEOWNERS (`ADR-0004`).

---

## Fase 3 — Plano de Sprints em Fatias Verticais e Fundação do Monorepo (Concluída)

**Sequência:** executada imediatamente após a conclusão da Fase 2.

**Objetivo:** organizar a execução semanal sincronizada entre Front-end e Back-end e entregar o Marco 0 do repositório pronto para desenvolvimento paralelo contínuo.

**Entradas obrigatórias:** entregáveis concluídos das Fases 1 e 2, [`../packages/contrato/openapi.yaml`](../packages/contrato/openapi.yaml), [`modelo-de-dados.md`](modelo-de-dados.md) e [`requisitos/casos-de-teste.md`](requisitos/casos-de-teste.md).

### 3.1 Plano de Implementação Sincronizado Front × Back (`docs/plano-de-implementacao.md`)

Fatiamento semanal em **5 Marcos integrados**, onde o Front-end desenvolve durante a semana contra o `prism mock` (`ADR-0001`, `RNF-COM-04`) e cada marco se encerra com um **gate de integração conjunta usando `prism proxy --errors`** apontando para a API NestJS real (`RNF-MAN-02`), garantindo conformidade estrita com o `openapi.yaml`:

| Marco | Entregas do Dev Front-end (`apps/web`) | Entregas do Dev Back-end (`apps/api`) | Gate de integração semanal |
|---|---|---|---|
| **Marco 0 — Fundação** | Esqueleto Next.js 16 + `shadcn init -b base -t next` (`STACK-02`), remoção de `cacheComponents` (`DEC-10`), `lib/env.ts` (`PROD-01`), `headers()` de segurança (`PROD-02`), tokens do `DESIGN.md`, vitrine interna (`DEC-12`), Vitest e Playwright base. | Monorepo `pnpm` (`ADR-0004`), `docker-compose.yml` (PostgreSQL 18 com 2 papéis `D-70` + Mailpit), scripts de `packages/contrato`, esqueleto NestJS + TypeORM (`synchronize: false`, `ADR-0011`), validação `.env`, logs JSON com `X-Correlation-Id` (`D-39`) e Problem Details RFC 9457 (`RNF-COM-02`). | Clone limpo sobe Compose, `packages/contrato` gera tipos e sobe `prism mock`, CI verde no GitHub Actions (`RNF-MAN-04`) e healthcheck das 2 aplicações com `X-Correlation-Id`. |
| **Marco 1 — Auth BFF + Catálogo** | `lib/api.ts` + Zod (`API-01` a `API-19`), cookies `__Host-` + `verificarSessao()` + `/sessao-expirada` + `/acesso-negado` (`AUTH-01` a `AUTH-14`), cadastro/verificação/login/recuperação, Minha Conta + Endereços de Entrega, Home, Listagem facetada, PDP + cálculo de Frete + Comparador (`D-21`), proxy `/imagens/...` (`D-22`). | Módulos `Auth` (`ADR-0010`, Argon2id, JWT 15 min com `sessao_id` `D-49`, renovação rotativa 7 dias com tolerância 10 s `D-48`), `Conta` (Endereços + ViaCEP `D-24`), `Catálogo` (Categorias, Produtos, busca full-text + `pg_trgm` `D-20`, upload WebP via `sharp` `RNF-SEG-20`), `Integrações` (Mailpit `D-04`) e seed inicial (`D-19`, `D-51`). | `prism proxy --errors` nas rotas de Auth, Conta e Catálogo; teste real do primeiro login do Administrador com troca obrigatória de senha (`D-51`); verificação de posse Cliente A × B (`RNF-SEG-01`). |
| **Marco 2 — Carrinho + Checkout + Pagamento/Webhook/SSE** | Carrinho + Cupom + avisos de união e mudança de preço (`D-05`, `D-25`, `D-42`, `RNF-INT-13`), Checkout linear em 4 etapas gerando `Idempotency-Key` na revisão (`D-16`), cartão com Luhn e parcelas até 12x (`RNF-INT-12`), painel PIX (`expiresAt` `RNF-INT-11`) e boleto, Route Handler SSE (`ADR-0006`) com `Last-Event-ID` (`D-45`) e `aria-live` (`RNF-INT-07`). | Carrinho persistente e união no login (`D-05`), motor de cálculo em centavos (`RNF-ADQ-01` a `03`), Cupons e Frete (`D-06`, `D-11`), revisão (`revisaoHash` / `409 VALORES_ALTERADOS`), criação de Pedido com Reserva de Estoque atômica (`ADR-0005`), `Idempotency-Key` via `pg_try_advisory_xact_lock` (`ADR-0007`, `D-44`), Gateway Simulado + webhook HMAC-SHA256 (`ADR-0003`, `ADR-0008`), outbox + relay 1 s (`D-60`), SSE e job de expiração (`ADR-0009`, `D-56`). | `prism proxy --errors` em Carrinho, Pedidos e Pagamentos; testes de concorrência (última unidade `RNF-CON-01` e ordem de travamento sem deadlock `RNF-CON-02`); PIX/Cartão/Boleto + webhook + atualização SSE na tela em ≤ 2 s (`RNF-DES-04`). |
| **Marco 3 — Pós-venda + Logística + Estorno** | Meus Pedidos, Linha do Tempo do Histórico do Pedido em tempo real, cancelamento em até 2 cliques (`RNF-INT-15`), comprovante, Avaliações (`D-12`), Lista de Desejos (`D-34`), central de Notificações (`D-27`, `D-59`) e área completa do Operador Logístico (`UC-LOG-01` a `UC-LOG-04`). | Cancelamento Cliente/Administrador com devolução de Estoque e Cupom + Estorno via webhook (`D-09`, `D-46`, `D-54`, `D-55`), job de reintento de Estorno com falha (`D-57`), módulo `Logística` (separação, Ocorrência `D-17`, expedição com Transportadora + Código de Rastreio imutável `D-18`/`D-62`, entrega), `Notificações`, Avaliações e Lista de Desejos. | `prism proxy --errors` em Pós-venda, Logística e Notificações; matriz das 36 transições de Status (`RNF-ADQ-04`); validação ponta a ponta de `ESTORNO_CONCLUIDO` (com Notificação) e `ESTORNO_FALHOU` (com reintento). |
| **Marco 4 — Painel do Administrador + LGPD + E2E Playwright + Carga k6** | Painel do Administrador (`UC-ADM-01` a `UC-ADM-11`, indicadores `D-28` e Estornos com falha `D-57`), telas de direitos LGPD (`UC-CON-08`, `UC-CON-09`) e páginas institucionais/contato (`D-40`, `D-63`), CSP imposta (`RNF-SEG-19`, `PROD-03`), Lighthouse LCP ≤ 2,5 s (`RNF-DES-01`), suíte Playwright nos 4 fluxos críticos (`D-38`) + axe WCAG 2.2 AA (`D-35`, `RNF-INT-01`). | Módulo `Administração` completo (catálogo, Movimentações de Estoque, Promoções, Cupons, Regiões de Frete, limites `D-10`/`D-11`, Ocorrências, moderação de Avaliações, contas internas `D-19`/`D-50`, indicadores `D-28`), LGPD (exportação JSON mais recente `D-66`, consentimento `RNF-SEG-17`, anonimização com retenção de 5 anos `D-14`/`RNF-SEG-18`), auditoria `RNF-SEG-01` a `24`, seed de 10 mil Produtos e teste de carga k6 (`D-36`, `D-69`). | `prism proxy --errors` nas 98 rotas; suíte Playwright + axe verde em Chromium/Firefox/WebKit; k6 (20 usuários virtuais durante 2 minutos, p95 ≤ 300 ms leitura e ≤ 800 ms criação de Pedido, `RNF-DES-02`, `RNF-DES-03`); verificação de clone limpo em até 3 comandos (`RNF-FLX-01`). |

### 3.2 Fundação Técnica (Marco 0 do Código)

Escopo técnico fechado do Marco 0 que inaugura o código do repositório:

- **Monorepo `pnpm` (`ADR-0004`):** `pnpm-workspace.yaml` apontando para `apps/*` e `packages/*`, sem Turborepo; scripts raiz para subir dependências, gerar contrato, validar lint/testes e rodar em paralelo; `.github/CODEOWNERS` protegendo `packages/contrato/` (`RNF-MAN-03`) e pipeline inicial no GitHub Actions com `pnpm install --frozen-lockfile`, `pnpm audit --audit-level=high`, validação do OpenAPI e verificação de tipos gerados (`RNF-MAN-01`, `RNF-MAN-04`, `RNF-SEG-23`).
- **`docker-compose.yml` (`D-29`, `D-64`, `D-70`):**
  - Serviço `postgres` usando **PostgreSQL 18** (`DEFAULT uuidv7()` disponível nas migrações) com script de inicialização criando o papel dono do esquema (migrações DDL) e o papel da API (somente DML).
  - Serviço `mailpit` para captura de e-mails de verificação de cadastro e recuperação de senha (`D-04`).
  - Configuração pronta para execução integrada de `apps/api` e `apps/web` cumprindo `RNF-FLX-01`.
- **`packages/contrato/` (`ADR-0001`, `ADR-0004`):**
  - Mantém `openapi.yaml` como fonte única da verdade.
  - Scripts de geração de tipos TypeScript com `openapi-typescript`, lint/validação OpenAPI 3.1 com Redocly (`RNF-COM-03`), mock local com `prism mock` (`RNF-COM-04`) e proxy de validação contratual com `prism proxy --errors` (`RNF-MAN-02`).
- **Esqueleto inicial de `apps/api` (NestJS + TypeORM, `ADR-0011`, `D-68`):**
  - Configuração do TypeORM com `synchronize: false`, estrutura de migrações manuais versionadas (`RNF-MAN-06`) usando `DATABASE_URL_MIGRATIONS` e runtime da API usando `DATABASE_URL_API` (`D-70`).
  - Módulos vazios alinhados a `D-68` (`auth`, `conta`, `catalogo`, `carrinho`, `pedidos`, `pagamentos`, `logistica`, `notificacoes`, `administracao`, `integracoes`), validação estrita de `.env` na subida (`RNF-FLX-02`), logger JSON estruturado com `X-Correlation-Id` e mascaramento de segredos (`D-39`, `RNF-SEG-22`), `ValidationPipe` recusando campos extras (`RNF-SEG-03`) e filtro global de exceções em Problem Details RFC 9457 (`RNF-COM-02`, `RNF-SEG-24`).
- **Esqueleto inicial de `apps/web` (Next.js 16 + BFF, `STACK-01`, `STACK-02`, `DEC-10`, `DEC-11`):**
  - Projeto Next.js 16 App Router (TypeScript, Tailwind, ESLint) inicializado com `npx shadcn@latest init -b base -t next`, preservando `@base-ui/react` em `components/ui/`.
  - Remoção imediata de `cacheComponents` e `partialPrefetching` do `next.config.ts` (`DEC-10`), mantendo `headers()` de segurança (`PROD-02`, `RNF-SEG-19`).
  - Estrutura de pastas conforme `STACK-05`, `lib/env.ts` validado na subida (`API-08`, `PROD-01`), esqueleto de `lib/api.ts` consumindo tipos de `@loja/contrato` (`packages/contrato`), Vitest (`DEC-06`) e Playwright prontos para receber os testes dos Marcos 1 a 4.

### Entregáveis produzidos na Fase 3

| Entregável | Conteúdo e evidência de verificação |
|---|---|
| [`plano-de-implementacao.md`](plano-de-implementacao.md) | 5 Marcos semanais Front × Back com backlog em fatias verticais; as 98 operações do `openapi.yaml` distribuídas por Marco (conferidas 1:1 por `operationId`) e os 89 casos de teste como critérios de aceite. |
| Raiz do monorepo e infraestrutura | `pnpm-workspace.yaml`, scripts raiz, `docker-compose.yml` (PostgreSQL 18 com volume em `/var/lib/postgresql` + Mailpit), `infra/postgres/init/01-papeis.sql`, `infra/postgres/inspecao.sql`, `.github/CODEOWNERS`, template de PR e `.github/workflows/ci.yml`. |
| `packages/contrato` (`@loja/contrato`) | Redocly lint com 0 erros (1 aviso: `EventoSseSaida` não referenciado), tipos gerados com `openapi-typescript` sem divergência (`pnpm contrato:verificar`) e `prism mock` respondendo 200 nas rotas públicas de catálogo. |
| `apps/api` | NestJS + TypeORM (`synchronize: false`, DataSources separados para `ecommerce_owner` e `ecommerce_app`), validação Zod do `.env` com saída `ENV_INVALIDO` nomeando as variáveis, 10 módulos de `D-68`, logger JSON com `X-Correlation-Id`, `ValidationPipe` estrito, Problem Details RFC 9457, CLI `dev:simular-webhook` restrito a desenvolvimento/teste e `GET /saude` fora de `/v1` (o contrato não declara healthcheck). |
| `apps/web` | Next.js 16 App Router sem `src/`, `shadcn/ui` sobre `@base-ui/react`, `globals.css` e fontes do `DESIGN.md`, alternador de tema sem FOUC, `lib/env.ts`, `lib/api.ts` tipado por `@loja/contrato`, `headers()` de segurança + CSP report-only, vitrine `/design-system`, Vitest e Playwright + axe (0 violações WCAG 2.2 AA em `/` e `/design-system`). |

Verificação conjunta no monorepo integrado: `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm contrato:lint`, `pnpm contrato:verificar`, `pnpm audit --audit-level=high` e `build` de `apps/api` e `apps/web` concluídos sem erro.

### Critérios de saída da Fase 3

- [x] `docs/plano-de-implementacao.md` fechado com definição de cada marco e seus critérios de aceite (acordo formal dos 2 desenvolvedores no gate do Marco 0).
- [x] Monorepo `pnpm` inicializado com `docker-compose.yml` subindo PostgreSQL 18 (2 papéis confirmados via inspeção de `GRANT`s, `D-70`) e Mailpit sem intervenção manual. *Verificado localmente (PostgreSQL 18.7 no Docker) e no CI: `01-papeis.sql` roda sozinho na criação do volume; `ecommerce_owner` e `ecommerce_app` sem `SUPERUSER`/`CREATEDB`; `ecommerce_app` com `USAGE` e sem `CREATE` no esquema (`CREATE TABLE` recusado com `permission denied for schema public`); `uuidv7()` e as extensões `btree_gist`, `citext`, `pg_trgm` e `unaccent` ativas; migração inicial aplicada como `ecommerce_owner`; API respondendo `GET /saude` conectada como `ecommerce_app`. Com PostgreSQL nativo ocupando `5432`, use `POSTGRES_PORTA_HOST` (guia 7.1).*
- [x] `packages/contrato` validando `openapi.yaml` com Redocly, gerando tipos TypeScript sem divergências e subindo `prism mock` com sucesso (`RNF-COM-03`, `RNF-COM-04`, `RNF-MAN-01`).
- [x] `apps/api` e `apps/web` inicializados (sem `cacheComponents`, `DEC-10`; com `synchronize: false`, `ADR-0011`), falhando explicitamente quando falta variável de ambiente (`RNF-FLX-02`), e passando no pipeline inicial do GitHub Actions com `CODEOWNERS` ativo em `packages/contrato/` (`RNF-MAN-03`, `RNF-MAN-04`). *CI `qualidade-e-contrato` verde no GitHub Actions; `.github/CODEOWNERS` com `@GUSTAVOHOOO` e `@maiocacedo`; `main` protegida exigindo o job do CI verde, sem force-push nem exclusão. A exigência de PR com aprovação de code owner entra quando o segundo dev aceitar o convite de colaborador.*
