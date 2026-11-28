import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Conta, autenticação e endereços conforme o dicionário de dados (§3.1 e §3.7). */
export class ContaESessoes1764374400000 implements MigrationInterface {
  name = 'ContaESessoes1764374400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE usuarios (
        id uuid NOT NULL DEFAULT uuidv7(),
        papel papel_usuario NOT NULL,
        nome varchar(120) NOT NULL,
        email citext,
        senha_hash text,
        cpf char(11),
        telefone varchar(11),
        email_verificado_em timestamptz,
        consentimento_marketing boolean NOT NULL DEFAULT false,
        consentimento_marketing_em timestamptz,
        troca_senha_obrigatoria boolean NOT NULL DEFAULT false,
        ativo boolean NOT NULL DEFAULT true,
        desativado_em timestamptz,
        ultimo_acesso_em timestamptz,
        criado_por_id uuid,
        anonimizado_em timestamptz,
        criado_em timestamptz NOT NULL DEFAULT now(),
        atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_usuarios PRIMARY KEY (id),
        CONSTRAINT fk_usuarios_criado_por FOREIGN KEY (criado_por_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT uq_usuarios_email UNIQUE (email),
        CONSTRAINT uq_usuarios_cpf UNIQUE (cpf),
        CONSTRAINT ck_usuarios_nome CHECK (char_length(btrim(nome)) > 0),
        CONSTRAINT ck_usuarios_cpf_formato CHECK (cpf ~ '^[0-9]{11}$'),
        CONSTRAINT ck_usuarios_telefone_formato CHECK (telefone ~ '^[0-9]{10,11}$'),
        CONSTRAINT ck_usuarios_dados_cliente CHECK (papel <> 'CLIENTE' OR anonimizado_em IS NOT NULL OR (cpf IS NOT NULL AND telefone IS NOT NULL)),
        CONSTRAINT ck_usuarios_interno CHECK (papel = 'CLIENTE' OR (cpf IS NULL AND anonimizado_em IS NULL)),
        CONSTRAINT ck_usuarios_troca_senha_interna CHECK (papel <> 'CLIENTE' OR NOT troca_senha_obrigatoria),
        CONSTRAINT ck_usuarios_credenciais CHECK (anonimizado_em IS NOT NULL OR (email IS NOT NULL AND senha_hash IS NOT NULL)),
        CONSTRAINT ck_usuarios_desativacao CHECK (ativo = (desativado_em IS NULL)),
        CONSTRAINT ck_usuarios_anonimizado CHECK (anonimizado_em IS NULL OR (NOT ativo AND email IS NULL AND cpf IS NULL AND telefone IS NULL AND senha_hash IS NULL AND NOT consentimento_marketing))
      );
      CREATE INDEX ix_usuarios_papel_ativos ON usuarios (papel) WHERE ativo;
      CREATE TRIGGER tg_usuarios_atualizado_em BEFORE UPDATE ON usuarios
        FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em();
      REVOKE DELETE ON usuarios FROM ecommerce_app;
    `);

    await queryRunner.query(`
      CREATE TABLE tokens_renovacao (
        id uuid NOT NULL DEFAULT uuidv7(),
        usuario_id uuid NOT NULL,
        sessao_id uuid NOT NULL,
        token_hash bytea NOT NULL,
        expira_em timestamptz NOT NULL,
        usado_em timestamptz,
        substituido_por_id uuid,
        revogado_em timestamptz,
        motivo_revogacao text,
        criado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_tokens_renovacao PRIMARY KEY (id),
        CONSTRAINT fk_tokens_renovacao_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT fk_tokens_renovacao_substituido_por FOREIGN KEY (substituido_por_id) REFERENCES tokens_renovacao (id) ON DELETE RESTRICT,
        CONSTRAINT uq_tokens_renovacao_hash UNIQUE (token_hash),
        CONSTRAINT ck_tokens_renovacao_hash CHECK (octet_length(token_hash) = 32),
        CONSTRAINT ck_tokens_renovacao_prazo CHECK (expira_em > criado_em),
        CONSTRAINT ck_tokens_renovacao_motivo CHECK (motivo_revogacao IN ('LOGOUT', 'TROCA_SENHA', 'MUDANCA_PAPEL', 'DESATIVACAO', 'REUSO_DETECTADO', 'EXCLUSAO_CONTA')),
        CONSTRAINT ck_tokens_renovacao_revogacao CHECK ((revogado_em IS NULL) = (motivo_revogacao IS NULL))
      );
      CREATE INDEX ix_tokens_renovacao_sessao ON tokens_renovacao (sessao_id);
      CREATE INDEX ix_tokens_renovacao_ativos ON tokens_renovacao (usuario_id) WHERE revogado_em IS NULL AND usado_em IS NULL;
      CREATE INDEX ix_tokens_renovacao_expira ON tokens_renovacao (expira_em);
    `);

    await queryRunner.query(`
      CREATE TABLE tokens_verificacao_email (
        id uuid NOT NULL DEFAULT uuidv7(),
        usuario_id uuid NOT NULL,
        token_hash bytea NOT NULL,
        expira_em timestamptz NOT NULL,
        usado_em timestamptz,
        invalidado_em timestamptz,
        criado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_tokens_verificacao_email PRIMARY KEY (id),
        CONSTRAINT fk_tokens_verificacao_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT uq_tokens_verificacao_hash UNIQUE (token_hash),
        CONSTRAINT ck_tokens_verificacao_hash CHECK (octet_length(token_hash) = 32),
        CONSTRAINT ck_tokens_verificacao_prazo CHECK (expira_em > criado_em),
        CONSTRAINT ck_tokens_verificacao_estado CHECK (usado_em IS NULL OR invalidado_em IS NULL)
      );
      CREATE UNIQUE INDEX uq_tokens_verificacao_aberto ON tokens_verificacao_email (usuario_id) WHERE usado_em IS NULL AND invalidado_em IS NULL;
      CREATE INDEX ix_tokens_verificacao_usuario ON tokens_verificacao_email (usuario_id, criado_em DESC);
    `);

    await queryRunner.query(`
      CREATE TABLE tokens_recuperacao_senha (
        id uuid NOT NULL DEFAULT uuidv7(),
        usuario_id uuid NOT NULL,
        token_hash bytea NOT NULL,
        expira_em timestamptz NOT NULL,
        usado_em timestamptz,
        invalidado_em timestamptz,
        criado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_tokens_recuperacao_senha PRIMARY KEY (id),
        CONSTRAINT fk_tokens_recuperacao_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT uq_tokens_recuperacao_hash UNIQUE (token_hash),
        CONSTRAINT ck_tokens_recuperacao_hash CHECK (octet_length(token_hash) = 32),
        CONSTRAINT ck_tokens_recuperacao_prazo CHECK (expira_em > criado_em),
        CONSTRAINT ck_tokens_recuperacao_estado CHECK (usado_em IS NULL OR invalidado_em IS NULL)
      );
      CREATE INDEX ix_tokens_recuperacao_usuario ON tokens_recuperacao_senha (usuario_id, criado_em DESC);
    `);

    await queryRunner.query(`
      CREATE TABLE tentativas_login (
        id uuid NOT NULL DEFAULT uuidv7(),
        email citext NOT NULL,
        falhas smallint NOT NULL DEFAULT 0,
        janela_inicio_em timestamptz NOT NULL DEFAULT now(),
        bloqueado_ate timestamptz,
        criado_em timestamptz NOT NULL DEFAULT now(),
        atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_tentativas_login PRIMARY KEY (id),
        CONSTRAINT uq_tentativas_login_email UNIQUE (email),
        CONSTRAINT ck_tentativas_login_falhas CHECK (falhas BETWEEN 0 AND 5)
      );
      CREATE INDEX ix_tentativas_login_atualizado ON tentativas_login (atualizado_em);
      CREATE TRIGGER tg_tentativas_login_atualizado_em BEFORE UPDATE ON tentativas_login
        FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em();
    `);

    await queryRunner.query(`
      CREATE TABLE enderecos_entrega (
        id uuid NOT NULL DEFAULT uuidv7(),
        cliente_id uuid NOT NULL,
        apelido varchar(40) NOT NULL,
        destinatario varchar(120) NOT NULL,
        cep cep NOT NULL,
        logradouro varchar(200) NOT NULL,
        numero varchar(20) NOT NULL,
        complemento varchar(100),
        bairro varchar(100) NOT NULL,
        cidade varchar(100) NOT NULL,
        uf uf NOT NULL,
        padrao boolean NOT NULL DEFAULT false,
        criado_em timestamptz NOT NULL DEFAULT now(),
        atualizado_em timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_enderecos_entrega PRIMARY KEY (id),
        CONSTRAINT fk_enderecos_cliente FOREIGN KEY (cliente_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
        CONSTRAINT ck_enderecos_apelido CHECK (char_length(btrim(apelido)) > 0),
        CONSTRAINT ck_enderecos_destinatario CHECK (char_length(btrim(destinatario)) > 0)
      );
      CREATE UNIQUE INDEX uq_enderecos_padrao ON enderecos_entrega (cliente_id) WHERE padrao;
      CREATE INDEX ix_enderecos_cliente ON enderecos_entrega (cliente_id);
      CREATE TRIGGER tg_enderecos_entrega_atualizado_em BEFORE UPDATE ON enderecos_entrega
        FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE enderecos_entrega;`);
    await queryRunner.query(`DROP TABLE tentativas_login;`);
    await queryRunner.query(`DROP TABLE tokens_recuperacao_senha;`);
    await queryRunner.query(`DROP TABLE tokens_verificacao_email;`);
    await queryRunner.query(`DROP TABLE tokens_renovacao;`);
    await queryRunner.query(`DROP TABLE usuarios;`);
  }
}
