import { describe, expect, it } from '@jest/globals';
import type { QueryRunner } from 'typeorm';
import { AuditoriaEExportacoes1764374407000 } from './migrations/1764374407000-AuditoriaEExportacoes.js';

/** QueryRunner falso: só acumula o SQL emitido, sem banco. */
async function sqlDe(direcao: 'up' | 'down'): Promise<string> {
  const emitidos: string[] = [];
  const queryRunner = {
    query: (consulta: string): Promise<unknown> => {
      emitidos.push(consulta);
      return Promise.resolve([]);
    },
  } as unknown as QueryRunner;
  await new AuditoriaEExportacoes1764374407000()[direcao](queryRunner);
  return emitidos.join('\n').replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')');
}

describe('Migração AuditoriaEExportacoes (RF-ADM-14, RNF-SEG-22, RN-LEG-07, D-66)', () => {
  it('tem o nome da classe com o carimbo de tempo', () => {
    expect(new AuditoriaEExportacoes1764374407000().name).toBe('AuditoriaEExportacoes1764374407000');
  });

  it('cria auditoria só de inserção: colunas, CHECK da ação, FK do autor, índices, gatilho e REVOKE', async () => {
    const sql = await sqlDe('up');
    expect(sql).toContain('CREATE TABLE auditoria (');
    expect(sql).toContain('id uuid CONSTRAINT pk_auditoria PRIMARY KEY DEFAULT uuidv7()');
    expect(sql).toContain('autor_id uuid,');
    expect(sql).toContain('entidade varchar(60) NOT NULL');
    expect(sql).toContain('entidade_id uuid NOT NULL');
    expect(sql).toContain('acao text NOT NULL');
    expect(sql).toContain('antes jsonb,');
    expect(sql).toContain('depois jsonb,');
    expect(sql).toContain('correlation_id varchar(64),');
    expect(sql).toContain('criado_em timestamptz NOT NULL DEFAULT now()');
    expect(sql).toContain(
      'CONSTRAINT fk_auditoria_autor FOREIGN KEY (autor_id) REFERENCES usuarios (id) ON DELETE RESTRICT',
    );
    expect(sql).toContain(
      "CONSTRAINT ck_auditoria_acao CHECK (acao IN ('CRIACAO', 'ALTERACAO', 'ATIVACAO', 'DESATIVACAO', 'EXCLUSAO')" +
        " AND (acao <> 'CRIACAO' OR antes IS NULL) AND (acao <> 'EXCLUSAO' OR depois IS NULL))",
    );
    expect(sql).toContain(
      'CREATE INDEX ix_auditoria_entidade ON auditoria (entidade, entidade_id, criado_em DESC)',
    );
    expect(sql).toContain('CREATE INDEX ix_auditoria_autor ON auditoria (autor_id, criado_em DESC)');
    expect(sql).toContain(
      'CREATE TRIGGER tg_auditoria_imutavel BEFORE UPDATE OR DELETE ON auditoria FOR EACH ROW EXECUTE FUNCTION impedir_alteracao()',
    );
    expect(sql).toContain('REVOKE UPDATE, DELETE ON TABLE auditoria FROM ecommerce_app');
  });

  it('reusa impedir_alteracao() da migração de fundação em vez de recriá-la', async () => {
    expect(await sqlDe('up')).not.toContain('CREATE FUNCTION');
    expect(await sqlDe('down')).not.toContain('impedir_alteracao');
  });

  it('cria exportacoes_dados com FK do Cliente, UNIQUE por Cliente, tamanho positivo e grants', async () => {
    const sql = await sqlDe('up');
    expect(sql).toContain('CREATE TABLE exportacoes_dados (');
    expect(sql).toContain('id uuid CONSTRAINT pk_exportacoes_dados PRIMARY KEY DEFAULT uuidv7()');
    expect(sql).toContain('cliente_id uuid NOT NULL');
    expect(sql).toContain('conteudo jsonb NOT NULL');
    expect(sql).toContain('tamanho_bytes integer NOT NULL');
    expect(sql).toContain(
      'CONSTRAINT fk_exportacoes_cliente FOREIGN KEY (cliente_id) REFERENCES usuarios (id) ON DELETE RESTRICT',
    );
    expect(sql).toContain('CONSTRAINT uq_exportacoes_cliente UNIQUE (cliente_id)');
    expect(sql).toContain('CONSTRAINT ck_exportacoes_tamanho CHECK (tamanho_bytes > 0)');
    expect(sql).toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE exportacoes_dados TO ecommerce_app');
  });

  it('não emite GRANT em tabelas anteriores: os privilégios padrão já cobrem a anonimização (§4.4)', async () => {
    const grants = (await sqlDe('up')).match(/GRANT [^;]+;/g) ?? [];
    expect(grants).toEqual(['GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE exportacoes_dados TO ecommerce_app;']);
  });

  it('down remove exportacoes_dados e depois auditoria (ordem inversa)', async () => {
    const sql = await sqlDe('down');
    const exportacoes = sql.indexOf('DROP TABLE exportacoes_dados');
    const auditoria = sql.indexOf('DROP TABLE auditoria');
    expect(exportacoes).toBeGreaterThanOrEqual(0);
    expect(auditoria).toBeGreaterThan(exportacoes);
  });
});
