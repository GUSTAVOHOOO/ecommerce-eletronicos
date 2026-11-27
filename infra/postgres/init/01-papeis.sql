-- ============================================================================
-- infra/postgres/init/01-papeis.sql
-- Executado automaticamente pelo PostgreSQL 18 em /docker-entrypoint-initdb.d/
-- quando o volume de dados ainda está vazio (D-64, D-70, RNF-SEG-21).
-- ============================================================================

\set ON_ERROR_STOP on

-- 1. Criação dos dois papéis sem privilégios administrativos
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ecommerce_owner') THEN
    CREATE ROLE ecommerce_owner
      LOGIN
      PASSWORD 'ecommerce_owner_dev'
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOREPLICATION;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ecommerce_app') THEN
    CREATE ROLE ecommerce_app
      LOGIN
      PASSWORD 'ecommerce_app_dev'
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOREPLICATION;
  END IF;
END
$$;

-- 2. Transferência de propriedade do banco e do esquema public para ecommerce_owner
ALTER DATABASE ecommerce OWNER TO ecommerce_owner;
ALTER SCHEMA public OWNER TO ecommerce_owner;

-- Garantir fuso UTC por padrão em ambos os papéis (D-37, RNF-ADQ-06)
ALTER ROLE ecommerce_owner SET timezone = 'UTC';
ALTER ROLE ecommerce_app   SET timezone = 'UTC';

-- 3. Princípio do menor privilégio no banco e no esquema public
REVOKE ALL ON DATABASE ecommerce FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

GRANT CONNECT, TEMPORARY ON DATABASE ecommerce TO ecommerce_owner;
GRANT CONNECT ON DATABASE ecommerce TO ecommerce_app;

-- ecommerce_owner pode executar DDL no esquema public; ecommerce_app apenas USAGE
GRANT USAGE, CREATE ON SCHEMA public TO ecommerce_owner;
GRANT USAGE ON SCHEMA public TO ecommerce_app;

-- 4. Extensões exigidas pelo modelo de dados (modelo-de-dados.md §1)
-- Instaladas aqui enquanto conectado como superusuário de inicialização.
CREATE EXTENSION IF NOT EXISTS citext     SCHEMA public;
CREATE EXTENSION IF NOT EXISTS unaccent   SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pg_trgm    SCHEMA public;
CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA public;

-- 5. Privilégios padrão para todos os objetos criados futuramente por ecommerce_owner
-- (migrações TypeORM com synchronize: false — ADR-0011)
ALTER DEFAULT PRIVILEGES FOR ROLE ecommerce_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ecommerce_app;

ALTER DEFAULT PRIVILEGES FOR ROLE ecommerce_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO ecommerce_app;

ALTER DEFAULT PRIVILEGES FOR ROLE ecommerce_owner IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO ecommerce_app;
