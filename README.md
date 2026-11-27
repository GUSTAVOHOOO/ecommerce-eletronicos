# E-commerce de Eletrônicos

Trabalho de faculdade: loja virtual própria de uma empresa de eletrônicos, com área do cliente, painel administrativo e área de logística.

O projeto ainda está na fase de modelagem. A documentação está em [`docs/`](docs/), as decisões de arquitetura em [`docs/adr/`](docs/adr/), as pesquisas de base em [`docs/pesquisa/`](docs/pesquisa/), e o vocabulário do domínio em [`GLOSSARY.md`](GLOSSARY.md).

## Estrutura planejada

```
apps/web/            Front-end (Next.js)
apps/api/            Back-end (NestJS + PostgreSQL)
packages/contrato/   Contrato da API (OpenAPI 3.1) e tipos gerados
docs/                Documentação e decisões de arquitetura (docs/adr)
```
