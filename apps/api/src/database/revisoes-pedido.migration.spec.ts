import { describe, expect, it } from '@jest/globals';
import type { QueryRunner } from 'typeorm';
import { RevisoesPedido1764374406000 } from './migrations/1764374406000-RevisoesPedido.js';

/** QueryRunner falso: só acumula o SQL emitido, sem banco. */
async function sqlDe(direcao: 'up' | 'down'): Promise<string> {
  const emitidos: string[] = [];
  const queryRunner = {
    query: (consulta: string): Promise<unknown> => {
      emitidos.push(consulta);
      return Promise.resolve([]);
    },
  } as unknown as QueryRunner;
  await new RevisoesPedido1764374406000()[direcao](queryRunner);
  return emitidos.join('\n').replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')');
}

describe('Migração RevisoesPedido (R2, RN-PED-06)', () => {
  it('tem o nome da classe com o carimbo de tempo', () => {
    expect(new RevisoesPedido1764374406000().name).toBe('RevisoesPedido1764374406000');
  });

  it('cria revisoes_pedido com FK do Cliente, retrato jsonb, UNIQUE, índice de expiração e grants', async () => {
    const sql = await sqlDe('up');
    expect(sql).toContain('CREATE TABLE revisoes_pedido (');
    expect(sql).toContain('CONSTRAINT pk_revisoes_pedido PRIMARY KEY DEFAULT uuidv7()');
    expect(sql).toContain('cliente_id uuid NOT NULL');
    expect(sql).toContain('revisao_hash text NOT NULL');
    expect(sql).toContain('retrato jsonb NOT NULL');
    expect(sql).toContain('criado_em timestamptz NOT NULL DEFAULT now()');
    expect(sql).toContain('expira_em timestamptz NOT NULL');
    expect(sql).toContain(
      'CONSTRAINT fk_revisoes_pedido_cliente FOREIGN KEY (cliente_id) REFERENCES usuarios (id) ON DELETE CASCADE',
    );
    expect(sql).toContain('CONSTRAINT uq_revisoes_pedido UNIQUE (cliente_id, revisao_hash)');
    expect(sql).toContain('CREATE INDEX ix_revisoes_pedido_expira_em ON revisoes_pedido (expira_em)');
    expect(sql).toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE revisoes_pedido TO ecommerce_app');
  });

  it('down desfaz o up', async () => {
    expect(await sqlDe('down')).toContain('DROP TABLE revisoes_pedido');
  });
});
