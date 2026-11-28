# E-commerce de Eletrônicos

Trabalho de faculdade: loja virtual própria de uma empresa de eletrônicos, com área do Cliente, Painel do Administrador e área do Operador Logístico.

A modelagem do domínio, a arquitetura, o contrato OpenAPI 3.1 e as **3 Fases da pré-implementação** estão concluídas: Guia do Front-end e BFF ([`docs/frontend.md`](docs/frontend.md)), Design System ([`DESIGN.md`](DESIGN.md)), protótipos de tela das 8 jornadas ([`docs/prototipos/index.html`](docs/prototipos/index.html)), guia de ambiente, Seed e Gateway Simulado ([`docs/guia-desenvolvimento.md`](docs/guia-desenvolvimento.md)), plano de implementação em 5 Marcos Front × Back ([`docs/plano-de-implementacao.md`](docs/plano-de-implementacao.md)) e o Marco 0 do código (monorepo `pnpm`, `packages/contrato`, esqueletos de `apps/api` e `apps/web`). A fundação e suas verificações estão descritas em [`docs/pre-implementacao.md`](docs/pre-implementacao.md). O **Marco 1 está em andamento**: além das migrações iniciais de Conta/Sessões e Catálogo/Frete, da consulta pública de CEP e das rotas de login, renovação e logout, uma nova fatia de Auth implementa cadastro, verificação e reenvio de e-mail e solicitação e confirmação de recuperação de senha (5 rotas previstas no OpenAPI), conectadas ao serviço SMTP existente. As cinco rotas passaram em testes com PostgreSQL 18, Prism e serviços locais de teste para SMTP e senhas vazadas. Conta, guards globais, rate limiting, as demais entregas de Catálogo e Frete e o seed ainda fazem parte do Marco. `GET /v1/categorias` entrega a árvore pública ordenada por `ordem`, com desempate estável por `id`. A referência contratual está em [`packages/contrato/openapi.yaml`](packages/contrato/openapi.yaml). O índice completo da documentação está em [`docs/`](docs/), as decisões de arquitetura em [`docs/adr/`](docs/adr/), as pesquisas de base em [`docs/pesquisa/`](docs/pesquisa/) e o vocabulário do domínio em [`GLOSSARY.md`](GLOSSARY.md).

## Como rodar

Pré-requisitos, variáveis de ambiente e solução de problemas estão em [`docs/guia-desenvolvimento.md`](docs/guia-desenvolvimento.md).

```bash
pnpm install                # dependências de todo o monorepo
docker compose up -d        # PostgreSQL 18 (2 papéis) + Mailpit
pnpm --filter api db:migrate # migrações manuais do backend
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
