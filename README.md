# E-commerce de Eletrônicos

Trabalho de faculdade: loja virtual própria de uma empresa de eletrônicos, com área do Cliente, Painel do Administrador e área do Operador Logístico.

A modelagem, a arquitetura e as três fases da pré-implementação estão concluídas. O Marco 1 entrega as 23 operações HTTP de Auth, Conta, Catálogo e Frete, com consulta pública de CEP, controle de acesso por papel, limite global de requisições e seed padrão para desenvolvimento. No front-end, o BFF e as telas do Marco 1 (login e sessão, cadastro, verificação de e-mail, recuperação de senha, Conta, Endereços de Entrega e Catálogo) estão implementados contra o Prism e o stub; a integração com a API real e o gate do Marco seguem em andamento.

Consulte o [contrato OpenAPI](packages/contrato/openapi.yaml), o [plano de implementação](docs/plano-de-implementacao.md), o [guia de Front-end e BFF](docs/frontend.md), o [Design System](DESIGN.md) e o [glossário](GLOSSARY.md). As decisões e os protótipos estão em [`docs/`](docs/).

## Recados para o back-end

O front deixa os pedidos para o back (Caio) em [`docs/mensagens-para-o-caio.md`](docs/mensagens-para-o-caio.md). Os agentes do back leem esse arquivo no início de cada sessão; veja também o aviso no topo de `AGENTS.md` e `CLAUDE.md`.

## Como rodar

```bash
pnpm install                # dependências, arquivos .env ausentes e tipos do contrato
docker compose up -d        # PostgreSQL 18 (2 papéis) + Mailpit
pnpm dev                    # aguarda o banco, aplica migrações e seed, inicia API e Web
```

Configure `SEED_ADMIN_EMAIL` e `SEED_ADMIN_TEMP_PASSWORD` em `apps/api/.env` para personalizar o primeiro acesso. Consulte os pré-requisitos, as portas e as variáveis no [guia de desenvolvimento](docs/guia-desenvolvimento.md).

Para rodar só o Front-end contra o mock, aponte `API_BASE_URL` de `apps/web/.env` para o Prism e execute `pnpm --filter web dev` com `pnpm contrato:mock` em outro terminal.

## Estrutura

```
apps/web/            Front-end e BFF (Next.js 16 App Router, shadcn/ui sobre Base UI)
apps/api/            Back-end (NestJS + TypeORM + PostgreSQL 18)
packages/contrato/   Contrato da API (OpenAPI 3.1, @loja/contrato) e tipos gerados
infra/postgres/      Script de papéis do PostgreSQL e consulta de inspeção
docs/                Documentação, ADRs, protótipos e planos
DESIGN.md            Design System (tokens, tipografia, movimento, componentes)
```
