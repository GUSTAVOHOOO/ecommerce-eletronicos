import { describe, expect, it, jest } from '@jest/globals';
import type { Response } from 'express';
import { DataSource } from 'typeorm';
import { ArmazenamentoImagens } from './armazenamento-imagens.service.js';
import { ImagensController } from './imagens.controller.js';

const nome = '01234567-89ab-4cde-8123-0123456789ab.webp';

describe('ImagensController', () => {
  it('serve imagem cadastrada de Produto ativo ou desativado (TC-ADM-03, RN-CAT-07) e devolve WebP com headers de segurança e cache', async () => {
    const query = jest.fn<DataSource['query']>().mockResolvedValue([{ '?column?': 1 }]);
    const ler = jest.fn<ArmazenamentoImagens['ler']>().mockResolvedValue(Buffer.from('webp'));
    const setHeader = jest.fn();
    const controller = new ImagensController(
      { query } as unknown as DataSource,
      { ler } as unknown as ArmazenamentoImagens,
    );
    const resultado = await controller.obter(nome, { setHeader } as unknown as Response);
    expect(resultado.getStream()).toBeDefined();
    expect(query.mock.calls[0]?.[0]).toMatch(/FROM imagens_produto WHERE arquivo = \$1/);
    expect(query.mock.calls[0]?.[0]).not.toMatch(/ativo|produtos/);
    expect(query.mock.calls[0]?.[1]).toEqual([nome]);
    expect(ler).toHaveBeenCalledWith(nome);
    expect(setHeader).toHaveBeenCalledWith('Content-Type', 'image/webp');
    expect(setHeader).toHaveBeenCalledWith('X-Content-Type-Options', 'nosniff');
    expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'public, max-age=31536000, immutable');
  });
  it('recusa nome inválido ou não registrado (imagem removida) sem ler nem definir cache', async () => {
    const query = jest.fn<DataSource['query']>().mockResolvedValue([]);
    const ler = jest.fn<ArmazenamentoImagens['ler']>();
    const setHeader = jest.fn();
    const controller = new ImagensController(
      { query } as unknown as DataSource,
      { ler } as unknown as ArmazenamentoImagens,
    );
    const response = { setHeader } as unknown as Response;
    await expect(controller.obter('../fora', response)).rejects.toMatchObject({ status: 404 });
    expect(query).not.toHaveBeenCalled();
    await expect(controller.obter(nome, response)).rejects.toMatchObject({ status: 404 });
    expect(ler).not.toHaveBeenCalled();
    expect(setHeader).not.toHaveBeenCalled();
  });
});
