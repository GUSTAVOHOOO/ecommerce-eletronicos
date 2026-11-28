import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerStorageService } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { ApiEnv } from '../../config/env.js';
import type { SessaoAutenticada } from '../auth/acesso.js';
import { ProblemaException } from '../errors/problema.exception.js';

const JANELA_MS = 60_000;
const LIMITE = 300;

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
    @Inject(ThrottlerStorageService) private readonly storage: ThrottlerStorageService,
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnv, true>,
  ) {}

  async verificar(request: Request, response: Response, sessao?: SessaoAutenticada): Promise<void> {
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
    const chave = sessao ? `usuario:${sessao.usuarioId}` : `ip:${ip}`;
    // blockDuration zero usa janela móvel e informa quando o primeiro hit expira.
    const resultado = await this.storage.increment(chave, JANELA_MS, LIMITE, 0, 'global');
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
}
