import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PagamentosEEventos1764374404000 implements MigrationInterface {
  name = 'PagamentosEEventos1764374404000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE pagamentos (
        id uuid CONSTRAINT pk_pagamentos PRIMARY KEY DEFAULT uuidv7(),
        pedido_id uuid NOT NULL,
        forma forma_pagamento NOT NULL,
        status text NOT NULL DEFAULT 'PENDENTE',
        valor_centavos bigint NOT NULL,
        parcelas smallint NOT NULL DEFAULT 1,
        referencia_externa varchar(100),
        cartao_bandeira varchar(20),
        cartao_ultimos4 char(4),
        pix_copia_e_cola text,
        boleto_linha_digitavel varchar(60),
        expira_em timestamptz,
        motivo_recusa varchar(200),
        aprovado_em timestamptz,
        duplicado_para_estorno boolean NOT NULL DEFAULT false,
        criado_em timestamptz NOT NULL DEFAULT now(),
        atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_pagamentos_pedido_valor FOREIGN KEY (pedido_id, valor_centavos)
          REFERENCES pedidos (id, total_centavos) ON DELETE RESTRICT,
        CONSTRAINT uq_pagamentos_id_valor UNIQUE (id, valor_centavos),
        CONSTRAINT uq_pagamentos_referencia UNIQUE (referencia_externa),
        CONSTRAINT ck_pagamentos_status CHECK (status IN ('PENDENTE', 'APROVADO', 'RECUSADO', 'EXPIRADO', 'CANCELADO', 'ESTORNADO')),
        CONSTRAINT ck_pagamentos_parcelas CHECK (parcelas BETWEEN 1 AND 12 AND (forma = 'CARTAO_CREDITO' OR parcelas = 1)),
        CONSTRAINT ck_pagamentos_cartao CHECK ((forma = 'CARTAO_CREDITO') = (cartao_bandeira IS NOT NULL AND cartao_ultimos4 IS NOT NULL) AND (cartao_ultimos4 IS NULL OR cartao_ultimos4 ~ '^[0-9]{4}$')),
        CONSTRAINT ck_pagamentos_expira CHECK (forma = 'CARTAO_CREDITO' OR expira_em IS NOT NULL),
        CONSTRAINT ck_pagamentos_recusa CHECK (status <> 'RECUSADO' OR motivo_recusa IS NOT NULL),
        CONSTRAINT ck_pagamentos_aprovado CHECK (status NOT IN ('APROVADO', 'ESTORNADO') OR aprovado_em IS NOT NULL)
      );
      CREATE UNIQUE INDEX uq_pagamentos_aprovado ON pagamentos (pedido_id)
        WHERE status = 'APROVADO' AND NOT duplicado_para_estorno;
      CREATE UNIQUE INDEX uq_pagamentos_pendente ON pagamentos (pedido_id) WHERE status = 'PENDENTE';
      CREATE INDEX ix_pagamentos_pedido ON pagamentos (pedido_id, criado_em);
      CREATE FUNCTION validar_transicao_pagamento() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (OLD.status, NEW.status) NOT IN (
          ('PENDENTE', 'APROVADO'), ('PENDENTE', 'RECUSADO'),
          ('PENDENTE', 'EXPIRADO'), ('PENDENTE', 'CANCELADO'),
          ('EXPIRADO', 'APROVADO'), ('CANCELADO', 'APROVADO'),
          ('APROVADO', 'ESTORNADO')
        ) THEN
          RAISE EXCEPTION 'Transição de Pagamento inválida: % para %', OLD.status, NEW.status
            USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER tg_pagamentos_transicao BEFORE UPDATE OF status ON pagamentos
        FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
        EXECUTE FUNCTION validar_transicao_pagamento();
      CREATE TRIGGER tg_pagamentos_atualizado_em BEFORE UPDATE ON pagamentos
        FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em();

      CREATE TABLE estornos (
        id uuid CONSTRAINT pk_estornos PRIMARY KEY DEFAULT uuidv7(),
        pagamento_id uuid NOT NULL,
        valor_centavos bigint NOT NULL,
        status text NOT NULL DEFAULT 'SOLICITADO',
        motivo text NOT NULL,
        solicitado_por_id uuid,
        referencia_externa varchar(100),
        concluido_em timestamptz,
        criado_em timestamptz NOT NULL DEFAULT now(),
        atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_estornos_pagamento_valor FOREIGN KEY (pagamento_id, valor_centavos)
          REFERENCES pagamentos (id, valor_centavos) ON DELETE RESTRICT,
        CONSTRAINT fk_estornos_solicitado_por FOREIGN KEY (solicitado_por_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT uq_estornos_um_por_pagamento UNIQUE (pagamento_id),
        CONSTRAINT uq_estornos_referencia UNIQUE (referencia_externa),
        CONSTRAINT ck_estornos_status CHECK (status IN ('SOLICITADO', 'CONCLUIDO', 'FALHOU')),
        CONSTRAINT ck_estornos_motivo CHECK (char_length(btrim(motivo)) > 0),
        CONSTRAINT ck_estornos_conclusao CHECK ((status = 'CONCLUIDO') = (concluido_em IS NOT NULL))
      );
      CREATE TRIGGER tg_estornos_atualizado_em BEFORE UPDATE ON estornos
        FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em();

      CREATE TABLE outbox_eventos (
        id uuid CONSTRAINT pk_outbox_eventos PRIMARY KEY DEFAULT uuidv7(),
        sequencia bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
        tipo text NOT NULL,
        agregado_tipo text NOT NULL,
        agregado_id uuid NOT NULL,
        payload jsonb NOT NULL,
        publicado_em timestamptz,
        tentativas integer NOT NULL DEFAULT 0,
        ultimo_erro text,
        criado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_outbox_sequencia UNIQUE (sequencia),
        CONSTRAINT ck_outbox_tipo CHECK (tipo IN ('PEDIDO_STATUS_ALTERADO', 'PAGAMENTO_RECUSADO', 'ESTORNO_CONCLUIDO', 'ESTOQUE_MINIMO_ATINGIDO', 'OCORRENCIA_ABERTA')),
        CONSTRAINT ck_outbox_agregado_tipo CHECK (agregado_tipo IN ('PEDIDO', 'PRODUTO', 'OCORRENCIA')),
        CONSTRAINT ck_outbox_tentativas CHECK (tentativas >= 0)
      );
      CREATE INDEX ix_outbox_pendentes ON outbox_eventos (sequencia) WHERE publicado_em IS NULL;
      CREATE INDEX ix_outbox_agregado ON outbox_eventos (agregado_tipo, agregado_id, sequencia);

      CREATE TABLE notificacoes (
        id uuid CONSTRAINT pk_notificacoes PRIMARY KEY DEFAULT uuidv7(),
        usuario_id uuid NOT NULL,
        tipo text NOT NULL,
        titulo varchar(120) NOT NULL,
        texto varchar(500) NOT NULL,
        pedido_id uuid,
        produto_id uuid,
        ocorrencia_id uuid,
        evento_id uuid,
        lida_em timestamptz,
        criado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_notificacoes_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT fk_notificacoes_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos (id) ON DELETE RESTRICT,
        CONSTRAINT fk_notificacoes_produto FOREIGN KEY (produto_id) REFERENCES produtos (id) ON DELETE RESTRICT,
        CONSTRAINT fk_notificacoes_evento FOREIGN KEY (evento_id) REFERENCES outbox_eventos (id) ON DELETE SET NULL,
        CONSTRAINT uq_notificacoes_evento UNIQUE (evento_id, usuario_id),
        CONSTRAINT ck_notificacoes_ocorrencia_pendente CHECK (ocorrencia_id IS NULL),
        CONSTRAINT ck_notificacoes_tipo CHECK (
          (tipo IN ('STATUS_PEDIDO', 'PAGAMENTO_RECUSADO', 'ESTORNO_CONCLUIDO', 'PEDIDO_PAGO') AND pedido_id IS NOT NULL)
          OR (tipo = 'ESTOQUE_MINIMO' AND produto_id IS NOT NULL)
          OR (tipo = 'OCORRENCIA_ABERTA' AND ocorrencia_id IS NOT NULL AND pedido_id IS NOT NULL)
        )
      );
      -- A migração de logística deve remover o CHECK temporário e adicionar fk_notificacoes_ocorrencia.
      CREATE INDEX ix_notificacoes_usuario ON notificacoes (usuario_id, criado_em DESC);
      CREATE INDEX ix_notificacoes_nao_lidas ON notificacoes (usuario_id) WHERE lida_em IS NULL;

      CREATE TABLE webhook_eventos_processados (
        id uuid CONSTRAINT pk_webhook_eventos_processados PRIMARY KEY DEFAULT uuidv7(),
        provedor varchar(40) NOT NULL,
        evento_id varchar(100) NOT NULL,
        tipo varchar(60) NOT NULL,
        pagamento_id uuid,
        criado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_webhook_pagamento FOREIGN KEY (pagamento_id) REFERENCES pagamentos (id) ON DELETE RESTRICT,
        CONSTRAINT uq_webhook_evento UNIQUE (provedor, evento_id)
      );
      CREATE TABLE idempotency_keys (
        id uuid CONSTRAINT pk_idempotency_keys PRIMARY KEY DEFAULT uuidv7(),
        usuario_id uuid NOT NULL,
        chave uuid NOT NULL,
        operacao text NOT NULL,
        corpo_hash bytea NOT NULL,
        resposta_status smallint NOT NULL,
        resposta_corpo jsonb NOT NULL,
        recurso_id uuid,
        expira_em timestamptz NOT NULL,
        criado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_idempotency_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT uq_idempotency_usuario_chave UNIQUE (usuario_id, chave),
        CONSTRAINT ck_idempotency_v4 CHECK (substr(chave::text, 15, 1) = '4'),
        CONSTRAINT ck_idempotency_operacao CHECK (operacao IN ('CRIAR_PEDIDO', 'CRIAR_PAGAMENTO')),
        CONSTRAINT ck_idempotency_corpo_hash CHECK (octet_length(corpo_hash) = 32),
        CONSTRAINT ck_idempotency_resposta_status CHECK (resposta_status BETWEEN 100 AND 599),
        CONSTRAINT ck_idempotency_expira CHECK (expira_em > criado_em)
      );
      CREATE INDEX ix_idempotency_expira ON idempotency_keys (expira_em);

      -- As chaves podem ser apagadas pelo job de expiração e na anonimização.
      CREATE TRIGGER tg_idempotency_keys_imutavel BEFORE UPDATE ON idempotency_keys
        FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
      CREATE TRIGGER tg_webhook_eventos_processados_imutavel BEFORE UPDATE OR DELETE ON webhook_eventos_processados
        FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
      REVOKE UPDATE ON TABLE idempotency_keys FROM ecommerce_app;
      REVOKE UPDATE, DELETE ON TABLE webhook_eventos_processados FROM ecommerce_app;
      REVOKE DELETE ON TABLE pagamentos, estornos FROM ecommerce_app;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE idempotency_keys;
      DROP TABLE webhook_eventos_processados;
      DROP TABLE notificacoes;
      DROP TABLE outbox_eventos;
      DROP TABLE estornos;
      DROP TABLE pagamentos;
      DROP FUNCTION validar_transicao_pagamento();
    `);
  }
}
