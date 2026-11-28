import { describe, expect, it, jest } from '@jest/globals';
import { DataSource } from 'typeorm';
import { NotFoundException } from '@nestjs/common';
import { AvaliacoesPublicasService } from './avaliacoes-publicas.service.js';

describe('AvaliacoesPublicasService', () => {
  const produtoId = '0194a1b2-c3d4-7e8f-9012-3456789abcde';

  function criarService(resultado: unknown) {
    const query = jest.fn<DataSource['query']>().mockResolvedValue(resultado as never);
    return { service: new AvaliacoesPublicasService({ query } as unknown as DataSource), query };
  }

  it('retorna página vazia com defaults/total zerado e exige produto ativo', async () => {
    const { service, query } = criarService([{ produto_id: produtoId, page: 1, total: 0, itens: [] }]);

    await expect(service.listar(produtoId, 1, 20)).resolves.toEqual({
      itens: [],
      page: 1,
      size: 20,
      total: 0,
    });
    expect(query.mock.calls[0]?.[1]).toEqual([produtoId, 1, 20]);
  });

  it('monta resposta no formato público e usa SQL que limita a avaliações visíveis em ordem estável', async () => {
    const itens = [
      {
        id: 'a',
        autorNome: 'Ana',
        nota: 5,
        comentario: 'Ótimo',
        criadoEm: '2026-01-02T00:00:00.000Z',
        atualizadoEm: '2026-01-02T00:00:00.000Z',
      },
      {
        id: 'b',
        autorNome: 'Cliente',
        nota: 4,
        comentario: null,
        criadoEm: '2026-01-01T00:00:00.000Z',
        atualizadoEm: '2026-01-01T00:00:00.000Z',
      },
    ];
    const { service, query } = criarService([{ produto_id: produtoId, page: 2, total: 4, itens }]);

    await expect(service.listar(produtoId, 99, 2)).resolves.toEqual({
      itens,
      page: 2,
      size: 2,
      total: 4,
    });
    const sql = String(query.mock.calls[0]?.[0]);
    expect(sql).toContain('WHERE NOT a.oculta');
    expect(sql).toContain("CASE WHEN u.anonimizado_em IS NOT NULL THEN 'Cliente' ELSE u.nome END");
    expect(sql).toContain('ORDER BY v.criado_em DESC, v.id DESC');
    expect(sql).toContain('LIMIT $3::integer OFFSET');
    expect(sql).toContain('LEAST($2::bigint');
  });

  it.each(['produto inativo', 'produto ausente'])('retorna 404 para %s', async () => {
    const { service } = criarService([{ produto_id: null, page: 1, total: 0, itens: [] }]);
    await expect(service.listar(produtoId, 1, 20)).rejects.toBeInstanceOf(NotFoundException);
  });
});
