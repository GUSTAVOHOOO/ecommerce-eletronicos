import { describe, expect, it, jest } from '@jest/globals';
import { DataSource } from 'typeorm';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { NotificacoesService } from './notificacoes.service.js';

const usuario = '0194a1b2-c3d4-7e8f-9012-3456789abcde';
const id = '0194a1b2-c3d4-7e8f-9012-000000000001';
const linha = {
  id,
  tipo: 'PEDIDO_PAGO',
  titulo: 'Pedido #1 pago',
  texto: 'ok',
  pedido_id: 'p1',
  produto_id: null,
  ocorrencia_id: null,
  lida_em: null,
  criado_em: new Date('2026-01-02T03:04:05.000Z'),
};

function criar(...respostas: unknown[]) {
  const query = jest.fn<DataSource['query']>();
  for (const r of respostas) query.mockResolvedValueOnce(r as never);
  return { service: new NotificacoesService({ query } as unknown as DataSource), query };
}

describe('NotificacoesService', () => {
  it('lista só do usuário da sessão, da mais recente para a mais antiga, com contadores', async () => {
    const { service, query } = criar([linha], [{ total: 7, nao_lidas: 3 }]);
    const saida = await service.listar(usuario, { apenasNaoLidas: false, page: 2, size: 5 });
    expect(saida).toEqual({
      itens: [
        {
          id,
          tipo: 'PEDIDO_PAGO',
          titulo: 'Pedido #1 pago',
          texto: 'ok',
          pedidoId: 'p1',
          produtoId: null,
          ocorrenciaId: null,
          lidaEm: null,
          criadoEm: '2026-01-02T03:04:05.000Z',
        },
      ],
      page: 2,
      size: 5,
      total: 7,
      totalNaoLidas: 3,
    });
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/usuario_id = \$1/);
    expect(sql).toMatch(/ORDER BY criado_em DESC, id DESC/);
    expect(params).toEqual([usuario, false, 5, 5]);
    expect(query.mock.calls[1]?.[1]).toEqual([usuario, false]);
  });

  it('marca uma como lida preservando lida_em já existente (idempotente)', async () => {
    const lida = new Date('2026-02-01T00:00:00.000Z');
    const { service, query } = criar([{ ...linha, lida_em: lida }]);
    const saida = await service.marcarLida(usuario, id);
    expect(saida.lidaEm).toBe('2026-02-01T00:00:00.000Z');
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/COALESCE\(lida_em, now\(\)\)/);
    expect(sql).toMatch(/WHERE id = \$1 AND usuario_id = \$2/);
    expect(params).toEqual([id, usuario]);
  });

  it('devolve 404 para notificação alheia ou inexistente, sem consultar Pedido/Produto', async () => {
    const { service, query } = criar([]);
    const erro = await service.marcarLida(usuario, id).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ProblemaException);
    expect((erro as ProblemaException).getStatus()).toBe(404);
    expect((erro as ProblemaException).codigo).toBe('RECURSO_NAO_ENCONTRADO');
    expect(query.mock.calls[0]?.[0]).not.toMatch(/FROM (pedidos|produtos)/);
  });

  it('devolve 404 para id malformado sem ir ao banco', async () => {
    const { service, query } = criar();
    await expect(service.marcarLida(usuario, 'x')).rejects.toMatchObject({ codigo: 'RECURSO_NAO_ENCONTRADO' });
    expect(query).not.toHaveBeenCalled();
  });

  it('marca todas só as não lidas do usuário', async () => {
    const { service, query } = criar([]);
    await service.marcarTodasLidas(usuario);
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/usuario_id = \$1 AND lida_em IS NULL/);
    expect(params).toEqual([usuario]);
  });
});
