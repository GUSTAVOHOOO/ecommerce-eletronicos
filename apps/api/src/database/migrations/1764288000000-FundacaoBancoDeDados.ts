import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migração inicial de fundação do banco de dados (Marco 0 — ADR-0011, M0-BE-05).
 *
 * Executada exclusivamente como `ecommerce_owner` (`DATABASE_URL_MIGRATIONS`).
 * As 4 extensões exigidas (`citext`, `unaccent`, `pg_trgm`, `btree_gist`) já são
 * instaladas por `infra/postgres/init/01-papeis.sql` durante a inicialização do
 * PostgreSQL 18. Esta migração cria os `DOMAIN`s compartilhados, a configuração
 * de busca textual sem acentos e as funções auxiliares de gatilho previstas em
 * `docs/modelo-de-dados.md` §1.
 *
 * As tabelas de domínio (`usuarios`, `produtos`, `movimentacoes_estoque`, etc.) e
 * os respectivos `REVOKE UPDATE, DELETE` / `REVOKE DELETE` por tabela para
 * `ecommerce_app` (`docs/guia-desenvolvimento.md` §3.3) entram a partir do Marco 1.
 */
export class FundacaoBancoDeDados1764288000000 implements MigrationInterface {
  name = 'FundacaoBancoDeDados1764288000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE DOMAIN papel_usuario AS text
        CHECK (VALUE IN ('CLIENTE', 'ADMINISTRADOR', 'OPERADOR_LOGISTICO'));
    `);

    await queryRunner.query(`
      CREATE DOMAIN status_pedido AS text
        CHECK (VALUE IN (
          'AGUARDANDO_PAGAMENTO',
          'PAGO',
          'EM_SEPARACAO',
          'ENVIADO',
          'ENTREGUE',
          'CANCELADO'
        ));
    `);

    await queryRunner.query(`
      CREATE DOMAIN forma_pagamento AS text
        CHECK (VALUE IN ('PIX', 'CARTAO_CREDITO', 'BOLETO'));
    `);

    await queryRunner.query(`
      CREATE DOMAIN uf AS char(2)
        CHECK (VALUE IN (
          'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG',
          'PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'
        ));
    `);

    await queryRunner.query(`
      CREATE DOMAIN cep AS char(8)
        CHECK (VALUE ~ '^[0-9]{8}$');
    `);

    await queryRunner.query(`
      CREATE TEXT SEARCH CONFIGURATION portugues_sem_acento (COPY = pg_catalog.portuguese);
    `);

    await queryRunner.query(`
      ALTER TEXT SEARCH CONFIGURATION portugues_sem_acento
        ALTER MAPPING FOR hword, hword_part, word WITH unaccent, portuguese_stem;
    `);

    await queryRunner.query(`
      CREATE FUNCTION f_unaccent(text) RETURNS text
        LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
        RETURN public.unaccent('public.unaccent'::regdictionary, $1);
    `);

    await queryRunner.query(`
      CREATE FUNCTION definir_atualizado_em() RETURNS trigger
        LANGUAGE plpgsql AS $$
      BEGIN
        NEW.atualizado_em := now();
        RETURN NEW;
      END $$;
    `);

    await queryRunner.query(`
      CREATE FUNCTION impedir_alteracao() RETURNS trigger
        LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'A tabela % só aceita inserções', TG_TABLE_NAME
          USING ERRCODE = 'restrict_violation';
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP FUNCTION IF EXISTS impedir_alteracao();`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS definir_atualizado_em();`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS f_unaccent(text);`);
    await queryRunner.query(`DROP TEXT SEARCH CONFIGURATION IF EXISTS portugues_sem_acento;`);
    await queryRunner.query(`DROP DOMAIN IF EXISTS cep;`);
    await queryRunner.query(`DROP DOMAIN IF EXISTS uf;`);
    await queryRunner.query(`DROP DOMAIN IF EXISTS forma_pagamento;`);
    await queryRunner.query(`DROP DOMAIN IF EXISTS status_pedido;`);
    await queryRunner.query(`DROP DOMAIN IF EXISTS papel_usuario;`);
  }
}
