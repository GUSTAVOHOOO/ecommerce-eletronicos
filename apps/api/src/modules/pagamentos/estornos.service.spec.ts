import { describe, expect, it, jest } from '@jest/globals';
import type { EntityManager } from 'typeorm';
import { EstornosService } from './estornos.service.js';

// bigint chega do node-pg como texto: o fake reproduz isso para provar a conversão.
const linha = { id: 'est-1', pagamentoId: 'pag-1', valorCentavos: '99907', status: 'SOLICITADO', referenciaExterna: null };
const estorno = { id: 'est-1', pagamentoId: 'pag-1', valorCentavos: 99907, status: 'SOLICITADO', referenciaExterna: null };
const entrada = { pagamentoId: 'pag-1', motivo: 'Pedido cancelado pelo Cliente.', solicitadoPorId: 'usr-1' };

function manager(respostas: { insert: unknown[]; existente: unknown[] }) {
  const query = jest.fn(async (sql: string) => (sql.startsWith('INSERT') ? respostas.insert : respostas.existente));
  return { query, m: { query } as unknown as EntityManager };
}

describe('EstornosService.solicitar (UC-SIS-03, RN-CAN-03, ADR-0007)', () => {
  const servico = new EstornosService();

  it('grava o Estorno do valor total de um Pagamento APROVADO na transação do chamador, sem chamar o Gateway', async () => {
    const f = manager({ insert: [linha], existente: [] });
    await expect(servico.solicitar(f.m, entrada)).resolves.toEqual(estorno);
    expect(f.query).toHaveBeenCalledTimes(1);
    const [sql, params] = f.query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toMatch(/^INSERT INTO estornos \(pagamento_id, valor_centavos, motivo, solicitado_por_id\) SELECT id, valor_centavos, \$2, \$3 FROM pagamentos WHERE id = \$1 AND status = 'APROVADO' ON CONFLICT \(pagamento_id\) DO NOTHING RETURNING/);
    expect(params).toEqual(['pag-1', 'Pedido cancelado pelo Cliente.', 'usr-1']);
  });

  it('é idempotente: pedido repetido devolve o Estorno já gravado', async () => {
    const f = manager({ insert: [], existente: [{ ...linha, status: 'FALHOU', referenciaExterna: 'est_sim_x' }] });
    await expect(servico.solicitar(f.m, { ...entrada, solicitadoPorId: null })).resolves.toEqual({ ...estorno, status: 'FALHOU', referenciaExterna: 'est_sim_x' });
    const [sql, params] = f.query.mock.calls[1] as unknown as [string, unknown[]];
    expect(sql).toContain('FROM estornos WHERE pagamento_id = $1');
    expect(params).toEqual(['pag-1']);
  });

  it('devolve null quando o Pagamento não está APROVADO e não há Estorno', async () => {
    const f = manager({ insert: [], existente: [] });
    await expect(servico.solicitar(f.m, entrada)).resolves.toBeNull();
  });
});
