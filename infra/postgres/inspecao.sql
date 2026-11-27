-- ============================================================================
-- infra/postgres/inspecao.sql
-- Consulta de inspeção dos papéis, extensões e privilégios do PostgreSQL 18
-- (D-70, RNF-SEG-21, RNF-CON-03 — docs/guia-desenvolvimento.md §3.4).
--
-- Uso:
--   docker compose exec -T postgres psql -U postgres -d ecommerce < infra/postgres/inspecao.sql
-- ============================================================================

-- 1. Conferir atributos dos papéis (ambos sem superuser, createdb, createrole)
SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolcanlogin
  FROM pg_roles
 WHERE rolname IN ('ecommerce_owner', 'ecommerce_app')
 ORDER BY rolname;

-- 2. Conferir que o PostgreSQL é 18+ com uuidv7() nativo e as 4 extensões instaladas
SELECT version();
SELECT uuidv7();
SELECT extname, extversion
  FROM pg_extension
 WHERE extname IN ('citext', 'unaccent', 'pg_trgm', 'btree_gist')
 ORDER BY extname;

-- 3. Conferir que ecommerce_app NÃO tem CREATE no esquema public (esperado: f)
SELECT has_schema_privilege('ecommerce_app', 'public', 'USAGE')  AS pode_usage,
       has_schema_privilege('ecommerce_app', 'public', 'CREATE') AS pode_create;

-- 4. Conferir privilégios por tabela de ecommerce_app
--    Esperado (após migração inicial):
--    - movimentacoes_estoque, historico_pedido, itens_pedido, auditoria -> apenas {INSERT, SELECT}
--    - produtos, usuarios, cupons, avaliacoes, pedidos, pagamentos, estornos -> {INSERT, SELECT, UPDATE}
SELECT table_name,
       array_agg(privilege_type ORDER BY privilege_type) AS privilegios
  FROM information_schema.role_table_grants
 WHERE grantee = 'ecommerce_app'
   AND table_schema = 'public'
 GROUP BY table_name
 ORDER BY table_name;
