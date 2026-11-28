# E-commerce de Eletrônicos

Trabalho de faculdade: loja virtual própria de uma empresa de eletrônicos, com área do Cliente, Painel do Administrador e área do Operador Logístico.

A modelagem, a arquitetura e as três fases da pré-implementação estão concluídas. O Marco 1 entrega as 23 operações HTTP de Auth, Conta, Catálogo e Frete, com consulta pública de CEP, controle de acesso por papel e seed padrão para desenvolvimento. O limite global de requisições, a integração com BFF e Front-end e o gate do Marco seguem em andamento.

Consulte o [contrato OpenAPI](packages/contrato/openapi.yaml), o [plano de implementação](docs/plano-de-implementacao.md), o [guia de Front-end e BFF](docs/frontend.md), o [Design System](DESIGN.md) e o [glossário](GLOSSARY.md). As decisões e os protótipos estão em [`docs/`](docs/).

## Como rodar

Copie `apps/api/.env.example` e `apps/web/.env.example` para `.env` nos respectivos diretórios. Configure `SEED_ADMIN_EMAIL` e `SEED_ADMIN_TEMP_PASSWORD` na API. Consulte os pré-requisitos e as variáveis em [`docs/guia-desenvolvimento.md`](docs/guia-desenvolvimento.md).

```bash
pnpm install                # dependências de todo o monorepo
docker compose up -d        # PostgreSQL 18 (2 papéis) + Mailpit
pnpm --filter api db:migrate # migrações manuais do backend
pnpm --filter api db:seed    # massa padrão de desenvolvimento
pnpm dev                    # apps/api e apps/web em paralelo
```

Sem a API real, o Front-end roda contra o mock do contrato com `pnpm contrato:mock`.

## Estrutura

```
apps/web/            Front-end e BFF (Next.js 16 App Router, shadcn/ui sobre Base UI)
apps/api/            Back-end (NestJS + TypeORM + PostgreSQL 18)
packages/contrato/   Contrato da API (OpenAPI 3.1, @loja/contrato) e tipos gerados
infra/postgres/      Script de papéis do PostgreSQL e consulta de inspeção
docs/                Documentação, ADRs, protótipos e planos
DESIGN.md            Design System (tokens, tipografia, movimento, componentes)
```
