# TypeORM com migrações escritas à mão

O ORM da API é o TypeORM. O motivo principal é que a skill `backend-api` do projeto traz uma API de referência em NestJS + TypeORM + PostgreSQL já testada: validação, papéis, dono do recurso, rollback e concorrência passam em testes de ponta a ponta. Prisma e Drizzle eram alternativas reais, mas qualquer um deles deixaria o projeto sem essa referência pronta.

O `synchronize` fica sempre desligado, e cada mudança de esquema é uma migração versionada no repositório. As regras que o banco precisa garantir sozinho estão nessas migrações e não dependem do ORM: `CHECK (estoque >= 0)`, o índice parcial de um uso de Cupom por Cliente, os `UNIQUE` de idempotência e de webhook (ADR-0007 e ADR-0008), e os índices de busca full-text e `pg_trgm`. Quando o TypeORM não expressa uma operação com clareza, como o `UPDATE ... WHERE estoque >= qtd` ou o `FOR UPDATE SKIP LOCKED`, usamos SQL parametrizado pelo `QueryRunner`.
