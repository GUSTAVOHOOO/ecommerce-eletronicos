import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Retrato da tela de revisão guardado no servidor (R2, RN-PED-06): o 409 VALORES_ALTERADOS
 * compara os valores atuais com os que o Cliente viu. Dado efêmero, expira em 30 minutos;
 * executada como ecommerce_owner.
 */
export class RevisoesPedido1764374406000 implements MigrationInterface {
  name = 'RevisoesPedido1764374406000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE revisoes_pedido (
        id uuid CONSTRAINT pk_revisoes_pedido PRIMARY KEY DEFAULT uuidv7(),
        cliente_id uuid NOT NULL,
        revisao_hash text NOT NULL,
        retrato jsonb NOT NULL,
        criado_em timestamptz NOT NULL DEFAULT now(),
        expira_em timestamptz NOT NULL,
        CONSTRAINT fk_revisoes_pedido_cliente FOREIGN KEY (cliente_id) REFERENCES usuarios (id) ON DELETE CASCADE,
        CONSTRAINT uq_revisoes_pedido UNIQUE (cliente_id, revisao_hash)
      );
      CREATE INDEX ix_revisoes_pedido_expira_em ON revisoes_pedido (expira_em);
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE revisoes_pedido TO ecommerce_app;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE revisoes_pedido;
    `);
  }
}
