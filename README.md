# E-commerce de Eletrônicos

Trabalho de faculdade: loja virtual própria de uma empresa de eletrônicos, com área do Cliente, Painel do Administrador e área do Operador Logístico.

A modelagem do domínio, a arquitetura, o contrato OpenAPI 3.1 e a **Fase 1 da pré-implementação (Guia do Front-end e BFF)** estão concluídas. O índice completo da documentação está em [`docs/`](docs/), o guia de Front-end e BFF em [`docs/frontend.md`](docs/frontend.md), a sequência imediata das **Fases 2 e 3** (Design System, protótipos de tela, guia de ambiente/gateway simulado, plano de sprints Front × Back e fundação do monorepo) em [`docs/pre-implementacao.md`](docs/pre-implementacao.md), as decisões de arquitetura em [`docs/adr/`](docs/adr/), as pesquisas de base em [`docs/pesquisa/`](docs/pesquisa/) e o vocabulário do domínio em [`GLOSSARY.md`](GLOSSARY.md).

## Estrutura planejada

```
apps/web/            Front-end (Next.js)
apps/api/            Back-end (NestJS + PostgreSQL)
packages/contrato/   Contrato da API (OpenAPI 3.1) e tipos gerados
docs/                Documentação e decisões de arquitetura (docs/adr)
```
