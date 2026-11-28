# E-commerce de Eletrônicos

Trabalho de faculdade: loja virtual própria de uma empresa de eletrônicos, com área do Cliente, Painel do Administrador e área do Operador Logístico.

A modelagem do domínio, a arquitetura, o contrato OpenAPI 3.1 e as **3 Fases da pré-implementação** estão concluídas: Guia do Front-end e BFF ([`docs/frontend.md`](docs/frontend.md)), Design System ([`DESIGN.md`](DESIGN.md)), protótipos das 8 jornadas, guia de ambiente, Seed e Gateway Simulado, e plano de implementação em 5 Marcos Front × Back ([`docs/plano-de-implementacao.md`](docs/plano-de-implementacao.md)). O Marco 1 está em andamento: as migrações iniciais, Auth (incluindo cadastro, verificação e recuperação via SMTP e consulta de senhas vazadas), consulta pública de CEP e Categorias, sete operações de Conta e Endereços e o guard global de autenticação/RBAC com troca obrigatória estão implementados. O gate do Marco e a validação final seguem em andamento; faltam rate limiting global, Catálogo restante, Frete, seed e integração do Front-end. `GET /v1/categorias` entrega a árvore pública ordenada por `ordem`, com desempate estável por `id`. A referência contratual está em [`packages/contrato/openapi.yaml`](packages/contrato/openapi.yaml); decisões, guias e pesquisas estão em [`docs/`](docs/), [`docs/adr/`](docs/adr/), [`docs/pesquisa/`](docs/pesquisa/) e [`GLOSSARY.md`](GLOSSARY.md).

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
