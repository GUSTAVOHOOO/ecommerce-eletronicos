import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, lstat, mkdir, open, realpath, unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';
import sharp, { type OutputInfo } from 'sharp';
import type { ApiEnv } from '../../config/env.js';

const LIMITE_BYTES = 5 * 1024 * 1024;
const LIMITE_PIXELS = 40_000_000;
const NOME_IMAGEM = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

export function nomeImagemValido(arquivo: string): boolean {
  return NOME_IMAGEM.test(arquivo);
}

export interface ImagemArmazenada {
  arquivo: string;
  tamanhoBytes: number;
  larguraPx: number;
  alturaPx: number;
}

@Injectable()
export class ArmazenamentoImagens {
  constructor(@Inject(ConfigService) private readonly config: ConfigService<ApiEnv, true>) {}

  async ler(arquivo: string): Promise<Buffer> {
    if (!nomeImagemValido(arquivo)) throw new NotFoundException();
    try {
      const raiz = await realpath(this.config.get('STORAGE_DIR', { infer: true }));
      const caminho = join(raiz, arquivo);
      const antes = await lstat(caminho);
      if (!antes.isFile() || antes.isSymbolicLink() || (await realpath(caminho)) !== caminho) {
        throw new Error('Arquivo não permitido');
      }
      const handle = await open(caminho, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const aberto = await handle.stat();
        const depois = await lstat(caminho);
        if (
          !aberto.isFile() ||
          !depois.isFile() ||
          depois.isSymbolicLink() ||
          aberto.dev !== antes.dev ||
          aberto.ino !== antes.ino ||
          aberto.dev !== depois.dev ||
          aberto.ino !== depois.ino ||
          (await realpath(caminho)) !== caminho ||
          (await realpath(raiz)) !== raiz
        ) {
          throw new Error('Arquivo alterado');
        }
        // No Linux, confere também o destino do próprio descritor, mesmo se o
        // caminho tiver sido trocado durante a abertura.
        if (process.platform === 'linux' && (await realpath(`/proc/self/fd/${handle.fd}`)) !== caminho) {
          throw new Error('Descritor fora do armazenamento');
        }
        return await handle.readFile();
      } finally {
        await handle.close();
      }
    } catch {
      throw new NotFoundException();
    }
  }

  /** Apaga o arquivo; ausente ou nome fora do padrão UUID não é erro (nunca sai do STORAGE_DIR). */
  async remover(arquivo: string): Promise<void> {
    if (!nomeImagemValido(arquivo)) return;
    const raiz = await realpath(this.config.get('STORAGE_DIR', { infer: true }));
    await unlink(join(raiz, arquivo)).catch((erro: NodeJS.ErrnoException) => {
      if (erro.code !== 'ENOENT') throw erro;
    });
  }

  async gravar(bytes: Buffer): Promise<ImagemArmazenada> {
    if (bytes.length > LIMITE_BYTES) throw new PayloadTooLargeException();
    if (bytes.length === 0) throw new BadRequestException('Arquivo de imagem inválido');
    let resultado: { data: Buffer; info: OutputInfo };
    try {
      const imagem = sharp(bytes, { limitInputPixels: LIMITE_PIXELS, failOn: 'warning' });
      const metadados = await imagem.metadata();
      if (
        !metadados.format ||
        !['jpeg', 'png', 'webp'].includes(metadados.format) ||
        !metadados.width ||
        !metadados.height ||
        metadados.width * metadados.height > LIMITE_PIXELS ||
        (metadados.pages ?? 1) > 1
      )
        throw new Error('Formato inválido');
      resultado = await imagem.rotate().webp().toBuffer({ resolveWithObject: true });
    } catch {
      throw new BadRequestException('Arquivo de imagem inválido');
    }
    const diretorio = this.config.get('STORAGE_DIR', { infer: true });
    await mkdir(diretorio, { recursive: true });
    const raiz = await realpath(diretorio);
    const arquivo = `${randomUUID()}.webp`;
    const temporario = join(raiz, `.${randomUUID()}.tmp`);
    const destino = join(raiz, arquivo);
    const handle = await open(temporario, 'wx', 0o600);
    try {
      await handle.writeFile(resultado.data);
      await handle.sync();
    } catch (erro) {
      await handle.close();
      await unlink(temporario).catch(() => undefined);
      throw erro;
    }
    await handle.close();
    try {
      // link publica o arquivo completo atomicamente e nunca sobrescreve um UUID existente.
      await link(temporario, destino);
    } finally {
      await unlink(temporario);
    }
    return {
      arquivo: basename(destino),
      tamanhoBytes: resultado.data.length,
      larguraPx: resultado.info.width,
      alturaPx: resultado.info.height,
    };
  }
}
