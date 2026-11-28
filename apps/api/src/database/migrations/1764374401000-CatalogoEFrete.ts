import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Catálogo e frete do Marco 1; executada como ecommerce_owner após Conta/Auth. */
export class CatalogoEFrete1764374401000 implements MigrationInterface {
  name = 'CatalogoEFrete1764374401000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE categorias (
        id uuid CONSTRAINT pk_categorias PRIMARY KEY DEFAULT uuidv7(),
        categoria_pai_id uuid, nivel smallint NOT NULL, nivel_pai smallint,
        nome varchar(80) NOT NULL, slug varchar(100) NOT NULL,
        ordem integer NOT NULL DEFAULT 0,
        criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_categorias_id_nivel UNIQUE (id, nivel),
        CONSTRAINT ck_categorias_hierarquia CHECK (
          (categoria_pai_id IS NULL AND nivel = 1 AND nivel_pai IS NULL) OR
          (categoria_pai_id IS NOT NULL AND nivel = 2 AND nivel_pai IS NOT NULL AND nivel_pai = 1)
        ),
        CONSTRAINT ck_categorias_nome CHECK (char_length(btrim(nome)) > 0),
        CONSTRAINT ck_categorias_slug CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
        CONSTRAINT fk_categorias_pai FOREIGN KEY (categoria_pai_id, nivel_pai)
          REFERENCES categorias (id, nivel) ON DELETE RESTRICT
      );
      CREATE UNIQUE INDEX uq_categorias_nome ON categorias (categoria_pai_id, lower(nome)) NULLS NOT DISTINCT;
      CREATE UNIQUE INDEX uq_categorias_slug ON categorias (categoria_pai_id, slug) NULLS NOT DISTINCT;
      CREATE INDEX ix_categorias_menu ON categorias (categoria_pai_id, ordem);

      CREATE TABLE produtos (
        id uuid CONSTRAINT pk_produtos PRIMARY KEY DEFAULT uuidv7(),
        categoria_id uuid NOT NULL, categoria_nivel smallint NOT NULL DEFAULT 2,
        nome varchar(200) NOT NULL, slug varchar(220) NOT NULL, marca varchar(80) NOT NULL,
        descricao text NOT NULL, preco_centavos bigint NOT NULL, peso_gramas integer NOT NULL,
        estoque integer NOT NULL DEFAULT 0, estoque_minimo integer NOT NULL DEFAULT 5,
        garantia_contratual_meses smallint, ativo boolean NOT NULL DEFAULT false,
        nota_media numeric(3,2), total_avaliacoes integer NOT NULL DEFAULT 0,
        busca_vetor tsvector GENERATED ALWAYS AS (
          setweight(to_tsvector('portugues_sem_acento'::regconfig, nome), 'A') ||
          setweight(to_tsvector('portugues_sem_acento'::regconfig, marca), 'B') ||
          setweight(to_tsvector('portugues_sem_acento'::regconfig, descricao), 'C')
        ) STORED NOT NULL,
        criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_produtos_subcategoria FOREIGN KEY (categoria_id, categoria_nivel) REFERENCES categorias (id, nivel) ON DELETE RESTRICT,
        CONSTRAINT uq_produtos_slug UNIQUE (slug),
        CONSTRAINT ck_produtos_categoria_nivel CHECK (categoria_nivel = 2),
        CONSTRAINT ck_produtos_nome CHECK (char_length(btrim(nome)) > 0),
        CONSTRAINT ck_produtos_marca CHECK (char_length(btrim(marca)) > 0),
        CONSTRAINT ck_produtos_descricao CHECK (char_length(btrim(descricao)) > 0),
        CONSTRAINT ck_produtos_preco_positivo CHECK (preco_centavos > 0),
        CONSTRAINT ck_produtos_peso_positivo CHECK (peso_gramas > 0),
        CONSTRAINT ck_produtos_estoque_nao_negativo CHECK (estoque >= 0),
        CONSTRAINT ck_produtos_estoque_minimo CHECK (estoque_minimo >= 0),
        CONSTRAINT ck_produtos_garantia CHECK (garantia_contratual_meses > 0),
        CONSTRAINT ck_produtos_nota CHECK (total_avaliacoes >= 0 AND (total_avaliacoes = 0) = (nota_media IS NULL) AND (nota_media IS NULL OR nota_media BETWEEN 1 AND 5))
      );
      CREATE INDEX ix_produtos_busca ON produtos USING gin (busca_vetor);
      CREATE INDEX ix_produtos_nome_trgm ON produtos USING gin (f_unaccent(lower(nome)) gin_trgm_ops);
      CREATE INDEX ix_produtos_listagem ON produtos (categoria_id, preco_centavos) WHERE ativo;
      CREATE INDEX ix_produtos_novidades ON produtos (criado_em DESC) WHERE ativo;
      CREATE INDEX ix_produtos_avaliados ON produtos (nota_media DESC NULLS LAST) WHERE ativo;
      CREATE INDEX ix_produtos_marca ON produtos (lower(marca)) WHERE ativo;
      CREATE INDEX ix_produtos_estoque_minimo ON produtos (id) WHERE estoque <= estoque_minimo;
      REVOKE DELETE ON TABLE produtos FROM ecommerce_app;

      CREATE TABLE especificacoes_produto (
        id uuid CONSTRAINT pk_especificacoes_produto PRIMARY KEY DEFAULT uuidv7(),
        produto_id uuid NOT NULL, nome varchar(80) NOT NULL, valor varchar(255) NOT NULL,
        ordem smallint NOT NULL DEFAULT 0,
        criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_especificacoes_produto FOREIGN KEY (produto_id) REFERENCES produtos (id) ON DELETE RESTRICT,
        CONSTRAINT ck_especificacoes_nome CHECK (char_length(btrim(nome)) > 0),
        CONSTRAINT ck_especificacoes_valor CHECK (char_length(btrim(valor)) > 0)
      );
      CREATE UNIQUE INDEX uq_especificacoes_nome ON especificacoes_produto (produto_id, lower(nome));

      CREATE TABLE imagens_produto (
        id uuid CONSTRAINT pk_imagens_produto PRIMARY KEY DEFAULT uuidv7(),
        produto_id uuid NOT NULL, arquivo varchar(64) NOT NULL, ordem smallint NOT NULL,
        principal boolean NOT NULL DEFAULT false, largura_px integer NOT NULL, altura_px integer NOT NULL,
        criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_imagens_produto FOREIGN KEY (produto_id) REFERENCES produtos (id) ON DELETE RESTRICT,
        CONSTRAINT uq_imagens_arquivo UNIQUE (arquivo),
        CONSTRAINT uq_imagens_ordem UNIQUE (produto_id, ordem) DEFERRABLE INITIALLY IMMEDIATE,
        CONSTRAINT ck_imagens_ordem CHECK (ordem BETWEEN 1 AND 8),
        CONSTRAINT ck_imagens_largura CHECK (largura_px > 0),
        CONSTRAINT ck_imagens_altura CHECK (altura_px > 0)
      );
      CREATE UNIQUE INDEX uq_imagens_principal ON imagens_produto (produto_id) WHERE principal;

      CREATE TABLE movimentacoes_estoque (
        id uuid CONSTRAINT pk_movimentacoes_estoque PRIMARY KEY DEFAULT uuidv7(),
        produto_id uuid NOT NULL, tipo text NOT NULL, quantidade integer NOT NULL,
        estoque_resultante integer NOT NULL, motivo varchar(500) NOT NULL, pedido_id uuid, autor_id uuid,
        criado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_movimentacoes_produto FOREIGN KEY (produto_id) REFERENCES produtos (id) ON DELETE RESTRICT,
        CONSTRAINT fk_movimentacoes_autor FOREIGN KEY (autor_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT ck_movimentacoes_tipo CHECK (tipo IN ('ENTRADA', 'RESERVA', 'DEVOLUCAO', 'AJUSTE')),
        CONSTRAINT ck_movimentacoes_sinal CHECK (quantidade <> 0 AND ((tipo IN ('ENTRADA', 'DEVOLUCAO') AND quantidade > 0) OR (tipo = 'RESERVA' AND quantidade < 0) OR tipo = 'AJUSTE')),
        CONSTRAINT ck_movimentacoes_estoque_resultante CHECK (estoque_resultante >= 0),
        CONSTRAINT ck_movimentacoes_motivo CHECK (char_length(btrim(motivo)) > 0),
        CONSTRAINT ck_movimentacoes_pedido CHECK ((tipo IN ('RESERVA', 'DEVOLUCAO')) = (pedido_id IS NOT NULL)),
        CONSTRAINT ck_movimentacoes_autor CHECK (tipo NOT IN ('ENTRADA', 'AJUSTE') OR autor_id IS NOT NULL),
        -- Marco 2: ao criar pedidos, trocar este CHECK pela FK para pedidos(id) na mesma transação.
        CONSTRAINT ck_movimentacoes_pedido_temporario CHECK (pedido_id IS NULL)
      );
      CREATE UNIQUE INDEX uq_movimentacoes_reserva ON movimentacoes_estoque (pedido_id, produto_id) WHERE tipo = 'RESERVA';
      CREATE UNIQUE INDEX uq_movimentacoes_devolucao ON movimentacoes_estoque (pedido_id, produto_id) WHERE tipo = 'DEVOLUCAO';
      CREATE INDEX ix_movimentacoes_produto ON movimentacoes_estoque (produto_id, criado_em DESC);
      CREATE TRIGGER tg_movimentacoes_estoque_imutavel BEFORE UPDATE OR DELETE ON movimentacoes_estoque FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
      REVOKE UPDATE, DELETE ON TABLE movimentacoes_estoque FROM ecommerce_app;

      CREATE TABLE promocoes (
        id uuid CONSTRAINT pk_promocoes PRIMARY KEY DEFAULT uuidv7(),
        produto_id uuid NOT NULL, preco_promocional_centavos bigint NOT NULL,
        inicio_em timestamptz NOT NULL, fim_em timestamptz NOT NULL, criado_por_id uuid NOT NULL,
        criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_promocoes_produto FOREIGN KEY (produto_id) REFERENCES produtos (id) ON DELETE RESTRICT,
        CONSTRAINT fk_promocoes_criado_por FOREIGN KEY (criado_por_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT ck_promocoes_preco CHECK (preco_promocional_centavos > 0),
        CONSTRAINT ck_promocoes_periodo CHECK (fim_em > inicio_em),
        CONSTRAINT ex_promocoes_sem_sobreposicao EXCLUDE USING gist (produto_id WITH =, tstzrange(inicio_em, fim_em, '[)') WITH &&)
      );

      CREATE TABLE regioes_frete (
        id uuid CONSTRAINT pk_regioes_frete PRIMARY KEY DEFAULT uuidv7(),
        digito_cep char(1) NOT NULL, prazo_entrega_dias_uteis smallint NOT NULL,
        criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_regioes_digito UNIQUE (digito_cep),
        CONSTRAINT ck_regioes_digito CHECK (digito_cep ~ '^[0-9]$'),
        CONSTRAINT ck_regioes_prazo CHECK (prazo_entrega_dias_uteis > 0)
      );
      CREATE TABLE faixas_frete (
        id uuid CONSTRAINT pk_faixas_frete PRIMARY KEY DEFAULT uuidv7(),
        regiao_frete_id uuid NOT NULL, peso_min_gramas integer NOT NULL, peso_max_gramas integer,
        valor_centavos bigint NOT NULL,
        criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_faixas_regiao FOREIGN KEY (regiao_frete_id) REFERENCES regioes_frete (id) ON DELETE RESTRICT,
        CONSTRAINT ck_faixas_peso_min CHECK (peso_min_gramas >= 0),
        CONSTRAINT ck_faixas_intervalo CHECK (peso_max_gramas IS NULL OR peso_max_gramas > peso_min_gramas),
        CONSTRAINT ck_faixas_valor CHECK (valor_centavos >= 0),
        CONSTRAINT ex_faixas_sem_sobreposicao EXCLUDE USING gist (regiao_frete_id WITH =, int4range(peso_min_gramas, peso_max_gramas, '[)') WITH &&)
      );
      CREATE UNIQUE INDEX uq_faixas_ultima ON faixas_frete (regiao_frete_id) WHERE peso_max_gramas IS NULL;

      CREATE TABLE configuracoes_loja (
        id uuid CONSTRAINT pk_configuracoes_loja PRIMARY KEY DEFAULT uuidv7(),
        frete_gratis_acima_de_centavos bigint NOT NULL DEFAULT 29900,
        max_unidades_por_produto smallint NOT NULL DEFAULT 5, max_pedidos_aguardando smallint NOT NULL DEFAULT 3,
        parcela_minima_centavos bigint NOT NULL DEFAULT 5000, atualizado_por_id uuid,
        criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_configuracoes_atualizado_por FOREIGN KEY (atualizado_por_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT ck_configuracoes_frete CHECK (frete_gratis_acima_de_centavos > 0),
        CONSTRAINT ck_configuracoes_unidades CHECK (max_unidades_por_produto > 0),
        CONSTRAINT ck_configuracoes_pedidos CHECK (max_pedidos_aguardando > 0),
        CONSTRAINT ck_configuracoes_parcela CHECK (parcela_minima_centavos > 0)
      );
      CREATE UNIQUE INDEX uq_configuracoes_loja_unica ON configuracoes_loja ((true));

      CREATE TABLE avaliacoes (
        id uuid CONSTRAINT pk_avaliacoes PRIMARY KEY DEFAULT uuidv7(),
        cliente_id uuid NOT NULL, produto_id uuid NOT NULL, nota smallint NOT NULL, comentario text,
        oculta boolean NOT NULL DEFAULT false, motivo_ocultacao varchar(500), ocultada_por_id uuid, ocultada_em timestamptz,
        criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_avaliacoes_cliente FOREIGN KEY (cliente_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT fk_avaliacoes_produto FOREIGN KEY (produto_id) REFERENCES produtos (id) ON DELETE RESTRICT,
        CONSTRAINT fk_avaliacoes_ocultada_por FOREIGN KEY (ocultada_por_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT uq_avaliacoes_cliente_produto UNIQUE (cliente_id, produto_id),
        CONSTRAINT ck_avaliacoes_nota CHECK (nota BETWEEN 1 AND 5),
        CONSTRAINT ck_avaliacoes_comentario CHECK (char_length(comentario) <= 2000),
        CONSTRAINT ck_avaliacoes_ocultacao CHECK ((oculta AND motivo_ocultacao IS NOT NULL AND ocultada_por_id IS NOT NULL AND ocultada_em IS NOT NULL) OR (NOT oculta AND motivo_ocultacao IS NULL AND ocultada_por_id IS NULL AND ocultada_em IS NULL))
      );
      CREATE INDEX ix_avaliacoes_produto_visiveis ON avaliacoes (produto_id, criado_em DESC) WHERE NOT oculta;
      CREATE INDEX ix_avaliacoes_moderacao ON avaliacoes (criado_em DESC, nota);
      REVOKE DELETE ON TABLE avaliacoes FROM ecommerce_app;

      INSERT INTO regioes_frete (digito_cep, prazo_entrega_dias_uteis) VALUES
        ('0', 2), ('1', 3), ('2', 4), ('3', 4), ('4', 6),
        ('5', 7), ('6', 9), ('7', 5), ('8', 4), ('9', 5);
      INSERT INTO configuracoes_loja DEFAULT VALUES;
    `);

    for (const tabela of ['categorias', 'produtos', 'especificacoes_produto', 'imagens_produto', 'promocoes', 'regioes_frete', 'faixas_frete', 'configuracoes_loja', 'avaliacoes']) {
      await queryRunner.query(`CREATE TRIGGER tg_${tabela}_atualizado_em BEFORE UPDATE ON ${tabela} FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em();`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE avaliacoes;
      DROP TABLE configuracoes_loja;
      DROP TABLE faixas_frete;
      DROP TABLE regioes_frete;
      DROP TABLE promocoes;
      DROP TABLE movimentacoes_estoque;
      DROP TABLE imagens_produto;
      DROP TABLE especificacoes_produto;
      DROP TABLE produtos;
      DROP TABLE categorias;
    `);
  }
}
