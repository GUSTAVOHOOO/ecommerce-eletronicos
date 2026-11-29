import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Carrinhos e pedidos do Marco 2; executada como ecommerce_owner. */
export class CarrinhosEPedidos1764374403000 implements MigrationInterface {
  name = 'CarrinhosEPedidos1764374403000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE carrinhos (
        id uuid CONSTRAINT pk_carrinhos PRIMARY KEY DEFAULT uuidv7(),
        cliente_id uuid, token_visitante_hash bytea,
        ultimo_uso_em timestamptz NOT NULL DEFAULT now(),
        criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_carrinhos_cliente FOREIGN KEY (cliente_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT uq_carrinhos_cliente UNIQUE (cliente_id),
        CONSTRAINT uq_carrinhos_visitante UNIQUE (token_visitante_hash),
        CONSTRAINT ck_carrinhos_dono CHECK (num_nonnulls(cliente_id, token_visitante_hash) = 1),
        CONSTRAINT ck_carrinhos_token_hash CHECK (octet_length(token_visitante_hash) = 32)
      );
      CREATE INDEX ix_carrinhos_visitante_expiracao ON carrinhos (ultimo_uso_em) WHERE cliente_id IS NULL;
      CREATE TRIGGER tg_carrinhos_atualizado_em BEFORE UPDATE ON carrinhos
        FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em();

      CREATE TABLE itens_carrinho (
        id uuid CONSTRAINT pk_itens_carrinho PRIMARY KEY DEFAULT uuidv7(),
        carrinho_id uuid NOT NULL, produto_id uuid NOT NULL, quantidade integer NOT NULL,
        preco_referencia_centavos bigint NOT NULL,
        criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_itens_carrinho_carrinho FOREIGN KEY (carrinho_id) REFERENCES carrinhos (id) ON DELETE CASCADE,
        CONSTRAINT fk_itens_carrinho_produto FOREIGN KEY (produto_id) REFERENCES produtos (id) ON DELETE RESTRICT,
        CONSTRAINT uq_itens_carrinho_produto UNIQUE (carrinho_id, produto_id),
        CONSTRAINT ck_itens_carrinho_quantidade CHECK (quantidade > 0),
        CONSTRAINT ck_itens_carrinho_preco CHECK (preco_referencia_centavos > 0)
      );
      CREATE TRIGGER tg_itens_carrinho_atualizado_em BEFORE UPDATE ON itens_carrinho
        FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em();

      CREATE TABLE pedidos (
        id uuid CONSTRAINT pk_pedidos PRIMARY KEY DEFAULT uuidv7(),
        numero bigint GENERATED ALWAYS AS IDENTITY (START WITH 100001) NOT NULL,
        cliente_id uuid NOT NULL, status status_pedido NOT NULL DEFAULT 'AGUARDANDO_PAGAMENTO',
        forma_pagamento forma_pagamento NOT NULL, parcelas smallint NOT NULL DEFAULT 1,
        subtotal_centavos bigint NOT NULL, desconto_cupom_centavos bigint NOT NULL DEFAULT 0,
        cupom_codigo citext, frete_centavos bigint NOT NULL, frete_gratis boolean NOT NULL DEFAULT false,
        total_centavos bigint NOT NULL, peso_total_gramas integer NOT NULL,
        regiao_frete_digito char(1) NOT NULL, prazo_entrega_dias_uteis smallint NOT NULL,
        entrega_destinatario varchar(120) NOT NULL, entrega_cep cep NOT NULL,
        entrega_logradouro varchar(200) NOT NULL, entrega_numero varchar(20) NOT NULL,
        entrega_complemento varchar(100), entrega_bairro varchar(100) NOT NULL,
        entrega_cidade varchar(100) NOT NULL, entrega_uf uf NOT NULL,
        prazo_pagamento_em timestamptz NOT NULL, pago_em timestamptz, enviado_em timestamptz,
        entregue_em timestamptz, cancelado_em timestamptz, motivo_cancelamento text,
        transportadora text, codigo_rastreio varchar(50),
        criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_pedidos_cliente FOREIGN KEY (cliente_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT uq_pedidos_numero UNIQUE (numero),
        CONSTRAINT uq_pedidos_id_total UNIQUE (id, total_centavos),
        CONSTRAINT ck_pedidos_subtotal CHECK (subtotal_centavos > 0),
        CONSTRAINT ck_pedidos_desconto CHECK (desconto_cupom_centavos >= 0 AND desconto_cupom_centavos <= subtotal_centavos AND (cupom_codigo IS NOT NULL OR desconto_cupom_centavos = 0)),
        CONSTRAINT ck_pedidos_frete CHECK (frete_centavos >= 0),
        CONSTRAINT ck_pedidos_frete_gratis CHECK (NOT frete_gratis OR frete_centavos = 0),
        CONSTRAINT ck_pedidos_total CHECK (total_centavos = subtotal_centavos - desconto_cupom_centavos + frete_centavos),
        CONSTRAINT ck_pedidos_peso CHECK (peso_total_gramas > 0),
        CONSTRAINT ck_pedidos_regiao CHECK (regiao_frete_digito = left(entrega_cep, 1)),
        CONSTRAINT ck_pedidos_prazo_entrega CHECK (prazo_entrega_dias_uteis > 0),
        CONSTRAINT ck_pedidos_parcelas CHECK (parcelas BETWEEN 1 AND 12 AND (forma_pagamento = 'CARTAO_CREDITO' OR parcelas = 1)),
        CONSTRAINT ck_pedidos_prazo CHECK (prazo_pagamento_em > criado_em),
        CONSTRAINT ck_pedidos_pago CHECK (status NOT IN ('PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE') OR pago_em IS NOT NULL),
        CONSTRAINT ck_pedidos_envio CHECK (status NOT IN ('ENVIADO', 'ENTREGUE') OR (enviado_em IS NOT NULL AND transportadora IS NOT NULL AND codigo_rastreio IS NOT NULL)),
        CONSTRAINT ck_pedidos_transportadora CHECK (transportadora IN ('CORREIOS', 'JADLOG', 'LOGGI', 'ENTREGA_PROPRIA')),
        CONSTRAINT ck_pedidos_entregue CHECK (status <> 'ENTREGUE' OR entregue_em IS NOT NULL),
        CONSTRAINT ck_pedidos_cancelado CHECK ((status = 'CANCELADO') = (cancelado_em IS NOT NULL)),
        CONSTRAINT ck_pedidos_cancelado_antes_envio CHECK (NOT (status = 'CANCELADO' AND enviado_em IS NOT NULL))
      );
      CREATE INDEX ix_pedidos_expiracao ON pedidos (status, prazo_pagamento_em) WHERE status = 'AGUARDANDO_PAGAMENTO';
      CREATE INDEX ix_pedidos_cliente ON pedidos (cliente_id, criado_em DESC, id DESC);
      CREATE INDEX ix_pedidos_status ON pedidos (status, criado_em DESC);
      CREATE INDEX ix_pedidos_pago_em ON pedidos (pago_em) WHERE pago_em IS NOT NULL;
      CREATE TRIGGER tg_pedidos_atualizado_em BEFORE UPDATE ON pedidos
        FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em();
      REVOKE DELETE ON TABLE pedidos FROM ecommerce_app;

      ALTER TABLE movimentacoes_estoque DROP CONSTRAINT ck_movimentacoes_pedido_temporario;
      ALTER TABLE movimentacoes_estoque ADD CONSTRAINT fk_movimentacoes_pedido
        FOREIGN KEY (pedido_id) REFERENCES pedidos (id) ON DELETE RESTRICT;

      CREATE TABLE itens_pedido (
        id uuid CONSTRAINT pk_itens_pedido PRIMARY KEY DEFAULT uuidv7(),
        pedido_id uuid NOT NULL, produto_id uuid NOT NULL, produto_nome varchar(200) NOT NULL,
        produto_marca varchar(80) NOT NULL, quantidade integer NOT NULL,
        preco_unitario_original_centavos bigint NOT NULL, preco_unitario_centavos bigint NOT NULL,
        promocao_id uuid, desconto_cupom_centavos bigint NOT NULL DEFAULT 0,
        total_centavos bigint NOT NULL, peso_unitario_gramas integer NOT NULL,
        criado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_itens_pedido_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos (id) ON DELETE RESTRICT,
        CONSTRAINT fk_itens_pedido_produto FOREIGN KEY (produto_id) REFERENCES produtos (id) ON DELETE RESTRICT,
        CONSTRAINT fk_itens_pedido_promocao FOREIGN KEY (promocao_id) REFERENCES promocoes (id) ON DELETE RESTRICT,
        CONSTRAINT uq_itens_pedido_produto UNIQUE (pedido_id, produto_id),
        CONSTRAINT ck_itens_pedido_quantidade CHECK (quantidade > 0),
        CONSTRAINT ck_itens_pedido_preco CHECK (
          preco_unitario_centavos > 0 AND (
            (promocao_id IS NULL AND preco_unitario_centavos = preco_unitario_original_centavos)
            OR (promocao_id IS NOT NULL AND preco_unitario_centavos < preco_unitario_original_centavos)
          )
        ),
        CONSTRAINT ck_itens_pedido_total CHECK (desconto_cupom_centavos >= 0 AND desconto_cupom_centavos <= preco_unitario_centavos * quantidade AND total_centavos = preco_unitario_centavos * quantidade - desconto_cupom_centavos),
        CONSTRAINT ck_itens_pedido_peso CHECK (peso_unitario_gramas > 0)
      );
      CREATE INDEX ix_itens_pedido_produto ON itens_pedido (produto_id);
      CREATE TRIGGER tg_itens_pedido_imutavel BEFORE UPDATE OR DELETE ON itens_pedido
        FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
      REVOKE UPDATE, DELETE ON TABLE itens_pedido FROM ecommerce_app;

      CREATE TABLE historico_pedido (
        id uuid CONSTRAINT pk_historico_pedido PRIMARY KEY DEFAULT uuidv7(),
        pedido_id uuid NOT NULL, status_anterior status_pedido, status_novo status_pedido NOT NULL,
        autor_id uuid, autor_papel text NOT NULL, observacao text,
        criado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_historico_pedido_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos (id) ON DELETE RESTRICT,
        CONSTRAINT fk_historico_pedido_autor FOREIGN KEY (autor_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT ck_historico_autor CHECK (autor_papel IN ('CLIENTE', 'ADMINISTRADOR', 'OPERADOR_LOGISTICO', 'SISTEMA') AND (autor_papel = 'SISTEMA') = (autor_id IS NULL)),
        CONSTRAINT ck_historico_motivo_admin CHECK (status_novo <> 'CANCELADO' OR autor_papel <> 'ADMINISTRADOR' OR observacao IS NOT NULL),
        CONSTRAINT ck_historico_transicao CHECK ((
          (status_anterior IS NULL AND status_novo = 'AGUARDANDO_PAGAMENTO' AND autor_papel = 'CLIENTE')
          OR (status_anterior = status_novo AND observacao IS NOT NULL AND autor_papel = 'ADMINISTRADOR')
          OR (status_anterior, status_novo, autor_papel) IN (
            ('AGUARDANDO_PAGAMENTO', 'PAGO', 'SISTEMA'),
            ('AGUARDANDO_PAGAMENTO', 'CANCELADO', 'CLIENTE'),
            ('AGUARDANDO_PAGAMENTO', 'CANCELADO', 'ADMINISTRADOR'),
            ('AGUARDANDO_PAGAMENTO', 'CANCELADO', 'SISTEMA'),
            ('PAGO', 'EM_SEPARACAO', 'OPERADOR_LOGISTICO'),
            ('PAGO', 'CANCELADO', 'CLIENTE'),
            ('PAGO', 'CANCELADO', 'ADMINISTRADOR'),
            ('EM_SEPARACAO', 'CANCELADO', 'CLIENTE'),
            ('EM_SEPARACAO', 'CANCELADO', 'ADMINISTRADOR'),
            ('EM_SEPARACAO', 'ENVIADO', 'OPERADOR_LOGISTICO'),
            ('ENVIADO', 'ENTREGUE', 'OPERADOR_LOGISTICO')
          )
        ) IS TRUE)
      );
      CREATE INDEX ix_historico_pedido ON historico_pedido (pedido_id, criado_em);
      CREATE TRIGGER tg_historico_pedido_imutavel BEFORE UPDATE OR DELETE ON historico_pedido
        FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
      REVOKE UPDATE, DELETE ON TABLE historico_pedido FROM ecommerce_app;

      CREATE TABLE usos_cupom (
        id uuid CONSTRAINT pk_usos_cupom PRIMARY KEY DEFAULT uuidv7(),
        cupom_id uuid NOT NULL, cliente_id uuid NOT NULL, pedido_id uuid NOT NULL,
        exclusivo_por_cliente boolean NOT NULL, desconto_centavos bigint NOT NULL,
        criado_em timestamptz NOT NULL DEFAULT now(), devolvido_em timestamptz,
        CONSTRAINT fk_usos_cupom_cupom FOREIGN KEY (cupom_id) REFERENCES cupons (id) ON DELETE RESTRICT,
        CONSTRAINT fk_usos_cupom_cliente FOREIGN KEY (cliente_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT fk_usos_cupom_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos (id) ON DELETE RESTRICT,
        CONSTRAINT uq_usos_cupom_pedido UNIQUE (pedido_id),
        CONSTRAINT ck_usos_cupom_desconto CHECK (desconto_centavos > 0)
      );
      CREATE UNIQUE INDEX uq_usos_cupom_um_por_cliente ON usos_cupom (cupom_id, cliente_id)
        WHERE exclusivo_por_cliente AND devolvido_em IS NULL;
      CREATE INDEX ix_usos_cupom_cupom ON usos_cupom (cupom_id, criado_em DESC);
      REVOKE DELETE ON TABLE usos_cupom FROM ecommerce_app;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE usos_cupom;
      DROP TABLE historico_pedido;
      DROP TABLE itens_pedido;
      ALTER TABLE movimentacoes_estoque DROP CONSTRAINT fk_movimentacoes_pedido;
      ALTER TABLE movimentacoes_estoque ADD CONSTRAINT ck_movimentacoes_pedido_temporario CHECK (pedido_id IS NULL);
      DROP TABLE pedidos;
      DROP TABLE itens_carrinho;
      DROP TABLE carrinhos;
    `);
  }
}
