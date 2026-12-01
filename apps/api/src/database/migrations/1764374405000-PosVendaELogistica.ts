import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lista de Desejos, Ocorrências e transições de Status do Pedido (Marco 3);
 * executada como ecommerce_owner. Ver docs/modelo-de-dados.md §3.4, §3.7 e §3.8.
 */
export class PosVendaELogistica1764374405000 implements MigrationInterface {
  name = 'PosVendaELogistica1764374405000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE itens_lista_desejos (
        id uuid CONSTRAINT pk_itens_lista_desejos PRIMARY KEY DEFAULT uuidv7(),
        cliente_id uuid NOT NULL,
        produto_id uuid NOT NULL,
        criado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_itens_lista_desejos_cliente FOREIGN KEY (cliente_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT fk_itens_lista_desejos_produto FOREIGN KEY (produto_id) REFERENCES produtos (id) ON DELETE RESTRICT,
        CONSTRAINT uq_itens_lista_desejos UNIQUE (cliente_id, produto_id)
      );
      -- O teto de 100 Produtos (RN-CAR-06) é conferido pela API com a linha do Cliente travada.

      CREATE TABLE ocorrencias (
        id uuid CONSTRAINT pk_ocorrencias PRIMARY KEY DEFAULT uuidv7(),
        pedido_id uuid NOT NULL,
        tipo text NOT NULL,
        descricao text NOT NULL,
        status text NOT NULL DEFAULT 'ABERTA',
        aberta_por_id uuid NOT NULL,
        resolucao text,
        observacao_resolucao text,
        resolvida_por_id uuid,
        resolvida_em timestamptz,
        criado_em timestamptz NOT NULL DEFAULT now(),
        atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_ocorrencias_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos (id) ON DELETE RESTRICT,
        CONSTRAINT fk_ocorrencias_aberta_por FOREIGN KEY (aberta_por_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT fk_ocorrencias_resolvida_por FOREIGN KEY (resolvida_por_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT ck_ocorrencias_tipo CHECK (tipo IN ('ESTOQUE_DIVERGENTE', 'AVARIA', 'ENDERECO_INVALIDO')),
        CONSTRAINT ck_ocorrencias_descricao CHECK (char_length(btrim(descricao)) > 0),
        CONSTRAINT ck_ocorrencias_resolucao CHECK (
          (status = 'ABERTA' AND resolucao IS NULL AND resolvida_por_id IS NULL AND resolvida_em IS NULL)
          OR (status = 'RESOLVIDA' AND resolucao IN ('SEPARACAO_LIBERADA', 'PEDIDO_CANCELADO')
            AND resolvida_por_id IS NOT NULL AND resolvida_em IS NOT NULL
            AND (resolucao <> 'SEPARACAO_LIBERADA' OR observacao_resolucao IS NOT NULL))
        )
      );
      -- Índice comum, como no modelo: "no máximo 1 aberta por Pedido" é conferido pela API (§5, RN-LOG-03).
      CREATE INDEX ix_ocorrencias_abertas ON ocorrencias (pedido_id) WHERE status = 'ABERTA';
      CREATE INDEX ix_ocorrencias_status ON ocorrencias (status, criado_em DESC);
      CREATE TRIGGER tg_ocorrencias_atualizado_em BEFORE UPDATE ON ocorrencias
        FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em();
      REVOKE DELETE ON TABLE ocorrencias FROM ecommerce_app;

      ALTER TABLE notificacoes DROP CONSTRAINT ck_notificacoes_ocorrencia_pendente;
      ALTER TABLE notificacoes
        ADD CONSTRAINT fk_notificacoes_ocorrencia FOREIGN KEY (ocorrencia_id) REFERENCES ocorrencias (id) ON DELETE RESTRICT;

      -- RN-PED-08 em nível de Status; papel e pré-condições ficam na API.
      CREATE FUNCTION validar_transicao_pedido() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (OLD.status::text, NEW.status::text) NOT IN (
          ('AGUARDANDO_PAGAMENTO', 'PAGO'), ('AGUARDANDO_PAGAMENTO', 'CANCELADO'),
          ('PAGO', 'EM_SEPARACAO'), ('PAGO', 'CANCELADO'),
          ('EM_SEPARACAO', 'CANCELADO'), ('EM_SEPARACAO', 'ENVIADO'),
          ('ENVIADO', 'ENTREGUE')
        ) THEN
          RAISE EXCEPTION 'Transição de Pedido inválida: % para %', OLD.status, NEW.status
            USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER tg_pedidos_transicao BEFORE UPDATE OF status ON pedidos
        FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
        EXECUTE FUNCTION validar_transicao_pedido();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TRIGGER tg_pedidos_transicao ON pedidos;
      DROP FUNCTION validar_transicao_pedido();
      ALTER TABLE notificacoes DROP CONSTRAINT fk_notificacoes_ocorrencia;
      ALTER TABLE notificacoes
        ADD CONSTRAINT ck_notificacoes_ocorrencia_pendente CHECK (ocorrencia_id IS NULL);
      DROP TABLE ocorrencias;
      DROP TABLE itens_lista_desejos;
    `);
  }
}
