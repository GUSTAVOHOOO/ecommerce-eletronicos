# Fluxos: arquitetura

Visão dos componentes do sistema e de como uma requisição comum passa por eles. Os termos seguem o [`GLOSSARY.md`](../../GLOSSARY.md). Os caminhos de endpoint que aparecem nos diagramas desta pasta são ilustrativos: os definitivos ficam no `openapi.yaml` (ADR-0001, ADR-0004).

---

## Componentes e protocolos

O navegador só conversa com o Next. O Next é o único cliente da API e guarda os tokens num cookie, de modo que o navegador nunca vê o JWT (ADR-0002, ADR-0010). As imagens de Produto e o fluxo SSE também passam pelo Next (D-22, ADR-0006). Dentro do processo da API rodam, além dos módulos de domínio, o job de expiração (ADR-0009), o relay do outbox (ADR-0008) e o gateway de pagamento simulado (ADR-0003), que confirma PIX e boleto por um webhook assinado de volta para a própria API. Toda regra que o banco precisa garantir sozinho fica nas migrações do PostgreSQL (ADR-0011).

```mermaid
flowchart LR
    NAV["Navegador"]

    subgraph NEXT["Next.js (BFF)"]
        RSC["Server Components"]
        SA["Server Actions"]
        RH["Route Handlers"]
        IMG["Repasse de /imagens"]
        SSEP["Repasse de SSE"]
    end

    subgraph API["API NestJS (/v1)"]
        AUTH["Auth (sessão)"]
        CONTA["Conta (dados, Endereços, LGPD e consentimento)"]
        CAT["Catálogo"]
        CAR["Carrinho"]
        PED["Pedidos"]
        PAG["Pagamentos"]
        EST["Estoque"]
        LOG["Logística"]
        NOT["Notificações (inclui SSE)"]
        ADM["Administração (painel)"]
        INT["Integrações (e-mail e ViaCEP)"]
        JOB["Job de expiração (@nestjs/schedule)"]
        RELAY["Relay do outbox"]
        GW["Gateway simulado"]
    end

    PG[("PostgreSQL")]
    DISK[("Disco de imagens")]
    VIACEP["ViaCEP"]
    MAIL["Mailpit / SMTP"]

    NAV -- "HTTPS com cookie __Host- (páginas e mutações)" --> RSC & SA & RH
    NAV -- "HTTPS GET /imagens/..." --> IMG
    NAV -- "SSE (EventSource) com cookie" --> SSEP

    RSC & SA & RH -- "HTTPS, Authorization: Bearer, correlationId" --> AUTH & CONTA & CAT & CAR & PED & PAG & LOG & ADM
    IMG -- "HTTPS GET da imagem (público)" --> CAT
    SSEP -- "SSE com Bearer e Last-Event-ID" --> NOT

    PED -. "Reserva e devolução" .-> EST
    PED -. "cria Pagamento" .-> PAG
    LOG -. "muda Status" .-> PED
    ADM -. "usa" .-> CAT & EST & PED
    AUTH -. "envio de e-mail" .-> INT
    CONTA -. "consulta de CEP" .-> INT

    PAG -- "chamada interna (interface de gateway)" --> GW
    GW -- "webhook HMAC-SHA256" --> PAG

    AUTH & CONTA & CAT & CAR & PED & PAG & EST & LOG & NOT & ADM -- "SQL (TypeORM e QueryRunner)" --> PG
    JOB -- "SQL, FOR UPDATE SKIP LOCKED" --> PG
    RELAY -- "SQL, FOR UPDATE SKIP LOCKED" --> PG
    RELAY -- "publica evento" --> NOT

    CAT -- "leitura e escrita (interface de armazenamento)" --> DISK
    INT -- "HTTPS (consulta de CEP)" --> VIACEP
    INT -- "SMTP (verificação e recuperação)" --> MAIL
```

| Ligação | Protocolo | Origem |
|---|---|---|
| Navegador → Next | HTTPS com cookie `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`. As mutações conferem o cabeçalho `Origin`. | ADR-0002, ADR-0010 |
| Next → API | HTTPS com `Authorization: Bearer` e o `correlationId` da requisição. | ADR-0002, D-39 |
| Navegador → Next → API (`/imagens`) | HTTPS GET. A imagem é pública e não leva token. | D-22 |
| Navegador → Next → API (SSE) | Server-Sent Events. O Next repassa o fluxo e o `Last-Event-ID`. | ADR-0006, ADR-0008 |
| Gateway → API | Webhook HTTP assinado com HMAC-SHA256 sobre o corpo bruto, com timestamp. | ADR-0008 |
| API, job e relay → PostgreSQL | SQL pelo TypeORM, e SQL parametrizado pelo `QueryRunner` no `UPDATE` atômico de Estoque e no `SKIP LOCKED`. | ADR-0011 |
| API → disco | Interface de armazenamento, arquivos WebP com nome UUID. | D-22 |
| API (Integrações) → ViaCEP | HTTPS, com preenchimento manual se falhar. | D-24, D-68 |
| API (Integrações) → Mailpit | SMTP, só para verificação de e-mail e recuperação de senha. | D-04, D-68, RN-NOT-04 |

Os módulos da API NestJS separam **Auth** (sessão e autenticação), **Conta** (dados pessoais, Endereços de Entrega, LGPD e consentimento), **Integrações** (e-mail e ViaCEP), **Notificações** (incluindo o fluxo SSE) e **Administração** (painel), além dos módulos de domínio de catálogo e compra (D-68).

**Regras:** ADR-0002, ADR-0003, ADR-0006, ADR-0008, ADR-0009, ADR-0010, ADR-0011, D-04, D-22, D-24, D-29, D-30, D-39, D-68.

---

## Requisição autenticada comum

O navegador manda o cookie ao Next. O Next confere o `Origin` quando a requisição muda dados, tira o token de acesso do cookie e chama a API com `Authorization: Bearer` e o cabeçalho `X-Correlation-Id` (`openapi.yaml`, D-39, RNF-MAN-07), que aparece nos logs dos dois lados e no campo `correlationId` do Problem Details (RNF-COM-02). A API valida o JWT, o papel e o dono do recurso (RN-CON-08). Todo erro `4xx` e `5xx` volta como Problem Details (RFC 9457, `application/problem+json`), sem stack trace nem SQL. Quando o token de acesso venceu, o Next renova o par sem o ator perceber e repete a chamada (UC-CON-03, extensão \*a); o detalhe está em [04-sequencias-sistema.md](04-sequencias-sistema.md#entrar-renovar-o-token-e-detectar-reuso).

```mermaid
sequenceDiagram
    autonumber
    participant NAV as Navegador
    participant BFF as Next (BFF)
    participant API as API NestJS
    participant PG as PostgreSQL

    NAV->>BFF: HTTPS com cookie __Host-
    opt Mutação (Server Action ou POST)
        BFF->>BFF: confere o cabeçalho Origin
    end
    BFF->>BFF: lê o token de acesso e gera o correlationId
    BFF->>API: GET /v1/pedidos/123, Authorization: Bearer, correlationId
    API->>API: valida assinatura, validade e sessao_id do JWT (D-49)
    API->>API: confere papel e dono do recurso (RN-CON-08)
    alt Sucesso
        API->>PG: SELECT com parâmetros
        PG-->>API: linhas
        API-->>BFF: 200 JSON
        BFF-->>NAV: página renderizada ou JSON
    else Token de acesso vencido
        API-->>BFF: 401 Problem Details
        BFF->>API: renova o par com o token de renovação
        API-->>BFF: novo par de tokens
        BFF->>API: repete a chamada com o novo Bearer
        API-->>BFF: 200 JSON
        BFF-->>NAV: resposta e cookie atualizado
    else Recurso de outro Usuário ou inexistente
        API-->>BFF: 404 Problem Details
        BFF-->>NAV: 'Pedido não encontrado'
    else Erro de validação ou de regra
        API-->>BFF: 4xx Problem Details com correlationId
        BFF-->>NAV: mensagem por campo ou motivo
    else Erro interno
        API-->>BFF: 500 Problem Details genérico com correlationId
        BFF-->>NAV: mensagem genérica
    end
```

**Regras:** ADR-0002, ADR-0010, D-39, RN-CON-08, RNF-COM-02, RNF-MAN-07, UC-CON-03, UC-COM-05, `openapi.yaml`.
