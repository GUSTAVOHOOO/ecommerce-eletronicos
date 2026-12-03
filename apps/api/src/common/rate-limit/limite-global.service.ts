import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ThrottlerStorage } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { ApiEnv } from '../../config/env.js';
import type { SessaoAutenticada } from '../auth/acesso.js';
import { ProblemaException } from '../errors/problema.exception.js';
import type { EscopoLimiteTaxa } from './limite-taxa.decorator.js';

export const STORAGE_LIMITE_TAXA = 'STORAGE_LIMITE_TAXA';

const JANELA_MS = 60_000;
const LIMITE_GLOBAL = 300;
const LIMITE_CUPOM = 10;
const LIMITE_PEDIDO = 10;

function normalizarIp(valor: string | undefined): string | undefined {
  if (!valor || valor !== valor.trim() || valor.includes('%') || !isIP(valor)) return undefined;
  if (isIP(valor) === 4) return valor;
  const ip = new URL(`http://[${valor}]/`).hostname.slice(1, -1);
  const mapeado = /^::ffff:([\da-f]{1,4}):([\da-f]{1,4})$/.exec(ip);
  if (!mapeado) return ip;
  const alto = parseInt(mapeado[1]!, 16);
  const baixo = parseInt(mapeado[2]!, 16);
  return `${alto >> 8}.${alto & 255}.${baixo >> 8}.${baixo & 255}`;
}

@Injectable()
export class LimiteGlobalService {
  constructor(
    @Inject(STORAGE_LIMITE_TAXA) private readonly storage: ThrottlerStorage,
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnv, true>,
  ) {}

  private resolverChave(request: Request, sessao?: SessaoAutenticada): string {
    if (sessao) return `usuario:${sessao.usuarioId}`;
    const segredo = this.config.get('BFF_PROXY_SHARED_SECRET', { infer: true });
    const enviado = request.headers['x-bff-proxy-secret'];
    const confiavel =
      typeof enviado === 'string' &&
      timingSafeEqual(
        createHash('sha256').update(enviado).digest(),
        createHash('sha256').update(segredo).digest(),
      );
    const encaminhado = request.headers['x-forwarded-for'];
    const ip =
      (confiavel && typeof encaminhado === 'string' ? normalizarIp(encaminhado) : undefined) ??
      normalizarIp(request.socket.remoteAddress) ??
      'desconhecido';
    return `ip:${ip}`;
  }

  private async aplicarLimite(
    response: Response,
    chave: string,
    limite: number,
    nome: string,
  ): Promise<void> {
    // blockDuration zero usa janela móvel e informa quando o primeiro hit expira.
    const resultado = await this.storage.increment(chave, JANELA_MS, limite, 0, nome);
    if (resultado.isBlocked) {
      response.setHeader('Retry-After', String(Math.max(1, resultado.timeToBlockExpire)));
      throw new ProblemaException({
        status: 429,
        codigo: 'LIMITE_REQUISICOES_EXCEDIDO',
        title: 'Limite de requisições excedido',
        detail: 'Muitas requisições em curto intervalo. Aguarde antes de tentar novamente.',
      });
    }
  }

  async verificar(request: Request, response: Response, sessao?: SessaoAutenticada): Promise<void> {
    const chave = this.resolverChave(request, sessao);
    await this.aplicarLimite(response, chave, LIMITE_GLOBAL, 'global');
  }

  /** Limites específicos de D-52 (RNF-SEG-14): 10/min de Cupom e 10/min de criação de Pedido. */
  async verificarEspecifico(
    escopo: EscopoLimiteTaxa,
    request: Request,
    response: Response,
    sessao?: SessaoAutenticada,
  ): Promise<void> {
    if (escopo === 'CUPOM_QUERY') {
      const query = request.query as Record<string, unknown> | undefined;
      if (!query || query.cupomCodigo === undefined) return;
      const chaveBase = this.resolverChave(request, sessao);
      await this.aplicarLimite(response, `cupom:${chaveBase}`, LIMITE_CUPOM, 'cupom');
      return;
    }
    if (escopo === 'CUPOM_BODY') {
      const corpo = request.body as Record<string, unknown> | undefined;
      if (!corpo || typeof corpo !== 'object' || corpo.cupomCodigo === undefined) return;
      const chaveBase = this.resolverChave(request, sessao);
      await this.aplicarLimite(response, `cupom:${chaveBase}`, LIMITE_CUPOM, 'cupom');
      return;
    }
    const chavePedido = sessao
      ? `pedido:${sessao.usuarioId}`
      : `pedido:${this.resolverChave(request, sessao)}`;
    await this.aplicarLimite(response, chavePedido, LIMITE_PEDIDO, 'pedido');
  }
}
