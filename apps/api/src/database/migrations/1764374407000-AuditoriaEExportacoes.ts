import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Trilha de Auditoria do painel (RF-ADM-14, RNF-SEG-22) e exportação de dados da LGPD
 * (RN-LEG-07, D-66); executada como ecommerce_owner. Ver docs/modelo-de-dados.md §1, §3.9 e §4.4.
 *
 * Os DELETE e UPDATE da anonimização (§4.4) em tabelas anteriores já vêm dos privilégios
 * padrão de infra/postgres/init/01-papeis.sql: nenhuma migração os revogou, então nada é
 * concedido aqui fora as duas tabelas novas.
 */
export class AuditoriaEExportacoes1764374407000 implements MigrationInterface {
  name = 'AuditoriaEExportacoes1764374407000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE auditoria (
        id uuid CONSTRAINT pk_auditoria PRIMARY KEY DEFAULT uuidv7(),
        autor_id uuid,
        entidade varchar(60) NOT NULL,
        entidade_id uuid NOT NULL,
        acao text NOT NULL,
        antes jsonb,
        depois jsonb,
        correlation_id varchar(64),
        criado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_auditoria_autor FOREIGN KEY (autor_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT ck_auditoria_acao CHECK (
          acao IN ('CRIACAO', 'ALTERACAO', 'ATIVACAO', 'DESATIVACAO', 'EXCLUSAO')
          AND (acao <> 'CRIACAO' OR antes IS NULL)
          AND (acao <> 'EXCLUSAO' OR depois IS NULL)
        )
      );
      CREATE INDEX ix_auditoria_entidade ON auditoria (entidade, entidade_id, criado_em DESC);
      CREATE INDEX ix_auditoria_autor ON auditoria (autor_id, criado_em DESC);
      -- impedir_alteracao() vem da migração de fundação; o REVOKE tira do papel da API o que o gatilho recusa.
      CREATE TRIGGER tg_auditoria_imutavel BEFORE UPDATE OR DELETE ON auditoria
        FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
      REVOKE UPDATE, DELETE ON TABLE auditoria FROM ecommerce_app;

      CREATE TABLE exportacoes_dados (
        id uuid CONSTRAINT pk_exportacoes_dados PRIMARY KEY DEFAULT uuidv7(),
        cliente_id uuid NOT NULL,
        conteudo jsonb NOT NULL,
        tamanho_bytes integer NOT NULL,
        criado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_exportacoes_cliente FOREIGN KEY (cliente_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT uq_exportacoes_cliente UNIQUE (cliente_id),
        CONSTRAINT ck_exportacoes_tamanho CHECK (tamanho_bytes > 0)
      );
      -- A nova exportação substitui a anterior (ON CONFLICT DO UPDATE) e a exclusão da conta apaga a linha.
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE exportacoes_dados TO ecommerce_app;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE exportacoes_dados;
      DROP TABLE auditoria;
    `);
  }
}
