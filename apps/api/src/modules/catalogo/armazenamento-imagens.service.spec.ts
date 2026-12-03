import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import type { ApiEnv } from '../../config/env.js';
import { ArmazenamentoImagens } from './armazenamento-imagens.service.js';

const nome = '01234567-89ab-4cde-8123-0123456789ab.webp';
let diretorio: string;
let service: ArmazenamentoImagens;

beforeEach(async () => {
  diretorio = await mkdtemp(join(tmpdir(), 'imagens-'));
  service = new ArmazenamentoImagens({ get: () => diretorio } as unknown as ConfigService<ApiEnv, true>);
});
afterEach(async () => {
  await rm(diretorio, { recursive: true, force: true });
});

describe('ArmazenamentoImagens', () => {
  it('converte JPEG, PNG e WebP em WebP sem metadados e lê o resultado', async () => {
    for (const formato of ['jpeg', 'png', 'webp'] as const) {
      const entrada = await sharp({
        create: { width: 3, height: 2, channels: 3, background: '#ff0000' },
      })
        .toFormat(formato)
        .withMetadata()
        .toBuffer();
      const imagem = await service.gravar(entrada);
      expect(imagem.arquivo).toMatch(/^[0-9a-f-]{36}\.webp$/);
      expect(imagem).toMatchObject({ larguraPx: 3, alturaPx: 2 });
      const dados = await service.ler(imagem.arquivo);
      expect(imagem.tamanhoBytes).toBe(dados.length);
      const meta = await sharp(dados).metadata();
      expect(meta.format).toBe('webp');
      expect(meta.exif).toBeUndefined();
    }
  });
  it('rejeita dados inválidos, excesso de tamanho e excesso de pixels', async () => {
    await expect(service.gravar(Buffer.from('<svg></svg>'))).rejects.toMatchObject({ status: 400 });
    await expect(service.gravar(Buffer.alloc(5 * 1024 * 1024 + 1))).rejects.toMatchObject({
      status: 413,
    });
    const gigante = await sharp({
      create: { width: 6500, height: 6500, channels: 3, background: 'white' },
      limitInputPixels: false,
    })
      .png()
      .toBuffer();
    await expect(service.gravar(gigante)).rejects.toMatchObject({ status: 400 });
  });
  it('remove o arquivo gravado; ausente ou nome inválido não falha', async () => {
    const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: 'blue' } }).png().toBuffer();
    const { arquivo } = await service.gravar(png);
    await service.remover(arquivo);
    await expect(service.ler(arquivo)).rejects.toMatchObject({ status: 404 });
    await expect(service.remover(arquivo)).resolves.toBeUndefined();
    await writeFile(join(diretorio, 'segredo.txt'), 'x');
    await expect(service.remover('../segredo.txt')).resolves.toBeUndefined();
    expect(await readFile(join(diretorio, 'segredo.txt'), 'utf8')).toBe('x');
  });
  it('retorna 404 para nome inválido, ausente e link externo', async () => {
    await expect(service.ler('../segredo.webp')).rejects.toMatchObject({ status: 404 });
    await expect(service.ler(nome)).rejects.toMatchObject({ status: 404 });
    const externo = await mkdtemp(join(tmpdir(), 'imagem-externa-'));
    try {
      const alvo = join(externo, nome);
      await writeFile(alvo, 'segredo');
      await symlink(alvo, join(diretorio, nome), 'file');
      await expect(service.ler(nome)).rejects.toMatchObject({ status: 404 });
      expect(await readFile(alvo, 'utf8')).toBe('segredo');
    } finally {
      await rm(externo, { recursive: true, force: true });
    }
  });
});
