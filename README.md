# E-commerce de Eletrônicos

Trabalho de faculdade: loja virtual própria de uma empresa de eletrônicos, com área do Cliente, Painel do Administrador e área do Operador Logístico.

A modelagem do domínio, a arquitetura, o contrato OpenAPI 3.1 e as **Fases 1 e 2 da pré-implementação** estão concluídas: Guia do Front-end e BFF ([`docs/frontend.md`](docs/frontend.md)), Design System ([`DESIGN.md`](DESIGN.md)), protótipos de tela das 8 jornadas ([`docs/prototipos/index.html`](docs/prototipos/index.html)) e guia de ambiente, Seed e Gateway Simulado ([`docs/guia-desenvolvimento.md`](docs/guia-desenvolvimento.md)). A **Fase 3** (plano de sprints Front × Back e Marco 0 do monorepo) está em execução, conforme [`docs/pre-implementacao.md`](docs/pre-implementacao.md). O índice completo da documentação está em [`docs/`](docs/), as decisões de arquitetura em [`docs/adr/`](docs/adr/), as pesquisas de base em [`docs/pesquisa/`](docs/pesquisa/) e o vocabulário do domínio em [`GLOSSARY.md`](GLOSSARY.md).

## Estrutura planejada

```
apps/web/            Front-end (Next.js)
apps/api/            Back-end (NestJS + PostgreSQL)
packages/contrato/   Contrato da API (OpenAPI 3.1) e tipos gerados
docs/                Documentação e decisões de arquitetura (docs/adr)
```
