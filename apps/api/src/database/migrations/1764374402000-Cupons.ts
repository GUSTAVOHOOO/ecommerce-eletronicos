import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Cupons1764374402000 implements MigrationInterface {
  name = 'Cupons1764374402000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE cupons (
        id uuid CONSTRAINT pk_cupons PRIMARY KEY DEFAULT uuidv7(),
        codigo citext NOT NULL, tipo text NOT NULL,
        valor_centavos bigint, percentual smallint, teto_desconto_centavos bigint,
        valido_de timestamptz NOT NULL, valido_ate timestamptz NOT NULL,
        limite_usos integer, usos integer NOT NULL DEFAULT 0,
        valor_minimo_pedido_centavos bigint,
        um_uso_por_cliente boolean NOT NULL DEFAULT false,
        acumula_com_promocao boolean NOT NULL DEFAULT false,
        ativo boolean NOT NULL DEFAULT true, criado_por_id uuid NOT NULL,
        criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_cupons_codigo UNIQUE (codigo),
        CONSTRAINT fk_cupons_criado_por FOREIGN KEY (criado_por_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT ck_cupons_codigo CHECK (char_length(btrim(codigo::text)) > 0),
        CONSTRAINT ck_cupons_tipo CHECK (tipo IN ('VALOR_FIXO', 'PERCENTUAL')),
        CONSTRAINT ck_cupons_valor CHECK (
          (tipo = 'VALOR_FIXO' AND valor_centavos IS NOT NULL AND valor_centavos > 0 AND percentual IS NULL AND teto_desconto_centavos IS NULL)
          OR (tipo = 'PERCENTUAL' AND percentual IS NOT NULL AND percentual BETWEEN 1 AND 100 AND valor_centavos IS NULL AND (teto_desconto_centavos IS NULL OR teto_desconto_centavos > 0))
        ),
        CONSTRAINT ck_cupons_validade CHECK (valido_ate > valido_de),
        CONSTRAINT ck_cupons_limite_positivo CHECK (limite_usos IS NULL OR limite_usos > 0),
        CONSTRAINT ck_cupons_limite CHECK (usos >= 0 AND (limite_usos IS NULL OR usos <= limite_usos)),
        CONSTRAINT ck_cupons_minimo CHECK (valor_minimo_pedido_centavos IS NULL OR valor_minimo_pedido_centavos > 0)
      );
      CREATE TRIGGER tg_cupons_atualizado_em BEFORE UPDATE ON cupons
        FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em();
      REVOKE DELETE ON TABLE cupons FROM ecommerce_app;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE cupons');
  }
}
