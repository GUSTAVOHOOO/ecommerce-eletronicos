import { Inject, Injectable, type LoggerService } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import pino, { type DestinationStream, type Logger as PinoLogger } from 'pino';
import type { ApiEnv } from '../../config/env.js';
import { obterCorrelationIdAtual } from '../context/correlation-id.context.js';

export const CAMINHOS_REDACT_LOG = [
  'authorization',
  'cookie',
  'set-cookie',
  'senha',
  'senhaAtual',
  'novaSenha',
  'senhaHash',
  'password',
  'token',
  'accessToken',
  'refreshToken',
  'secret',
  'jwtSecret',
  'webhookHmacSecret',
  'bffProxySharedSecret',
  'cvv',
  'numeroCartao',
  'cartao.numero',
  'cartao.cvv',
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-bff-proxy-secret"]',
  'req.headers["x-webhook-signature"]',
  '*.authorization',
  '*.cookie',
  '*.senha',
  '*.senhaAtual',
  '*.novaSenha',
  '*.senhaHash',
  '*.password',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.secret',
  '*.cvv',
  '*.cartao.numero',
  '*.cartao.cvv',
];

const CHAVES_SENSIVEIS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'senha',
  'senhaatual',
  'novasenha',
  'senhahash',
  'password',
  'token',
  'accesstoken',
  'refreshtoken',
  'secret',
  'jwtsecret',
  'webhookhmacsecret',
  'bffproxysharedsecret',
  'cvv',
  'numerocartao',
  'x-bff-proxy-secret',
  'x-webhook-signature',
]);

export const VALOR_MASCARADO = '[REDIGIDO]';

export function mascararDadosSensiveis(valor: unknown, chaveAtual?: string): unknown {
  if (chaveAtual && CHAVES_SENSIVEIS.has(chaveAtual.toLowerCase())) {
    return VALOR_MASCARADO;
  }

  if (valor === null || valor === undefined || typeof valor !== 'object') {
    return valor;
  }

  if (valor instanceof Error) {
    return {
      nome: valor.name,
      mensagem: valor.message,
      ...(valor.stack ? { stack: valor.stack } : {}),
    };
  }

  if (Array.isArray(valor)) {
    return valor.map((item) => mascararDadosSensiveis(item));
  }

  const resultado: Record<string, unknown> = {};
  for (const [chave, item] of Object.entries(valor as Record<string, unknown>)) {
    if (chave.toLowerCase() === 'cartao' && item && typeof item === 'object' && !Array.isArray(item)) {
      const cartaoLimpo: Record<string, unknown> = {};
      for (const [subChave, subValor] of Object.entries(item as Record<string, unknown>)) {
        const normalizada = subChave.toLowerCase();
        cartaoLimpo[subChave] =
          normalizada === 'numero' || normalizada === 'cvv'
            ? VALOR_MASCARADO
            : mascararDadosSensiveis(subValor, subChave);
      }
      resultado[chave] = cartaoLimpo;
      continue;
    }

    resultado[chave] = mascararDadosSensiveis(item, chave);
  }
  return resultado;
}

export function criarPinoLogger(opcoes: {
  nivel: string;
  destino?: DestinationStream;
}): PinoLogger {
  const configuracao = {
    level: opcoes.nivel,
    base: { servico: 'api' },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level: (label: string) => ({ nivel: label }),
    },
    redact: {
      paths: CAMINHOS_REDACT_LOG,
      censor: VALOR_MASCARADO,
    },
    mixin: () => {
      const correlationId = obterCorrelationIdAtual();
      return correlationId ? { correlationId } : {};
    },
  };

  return opcoes.destino ? pino(configuracao, opcoes.destino) : pino(configuracao);
}

@Injectable()
export class AppLoggerService implements LoggerService {
  private readonly logger: PinoLogger;

  constructor(@Inject(ConfigService) configService: ConfigService<ApiEnv, true>) {
    const nivel = configService.get('LOG_LEVEL', { infer: true });
    this.logger = criarPinoLogger({ nivel });
  }

  registrar(
    nivel: 'info' | 'warn' | 'error' | 'debug' | 'fatal',
    mensagem: string,
    metadados?: Record<string, unknown>,
  ): void {
    const seguro = metadados
      ? (mascararDadosSensiveis(metadados) as Record<string, unknown>)
      : undefined;
    if (seguro) {
      this.logger[nivel](seguro, mensagem);
      return;
    }
    this.logger[nivel](mensagem);
  }

  log(message: unknown, context?: string): void {
    this.escrever('info', message, context);
  }

  error(message: unknown, trace?: string, context?: string): void {
    const payload = this.montarPayload(message, context, trace);
    this.logger.error(payload.metadados, payload.texto);
  }

  warn(message: unknown, context?: string): void {
    this.escrever('warn', message, context);
  }

  debug(message: unknown, context?: string): void {
    this.escrever('debug', message, context);
  }

  verbose(message: unknown, context?: string): void {
    this.escrever('debug', message, context);
  }

  fatal(message: unknown, context?: string): void {
    this.escrever('fatal', message, context);
  }

  private escrever(
    nivel: 'info' | 'warn' | 'debug' | 'fatal',
    message: unknown,
    context?: string,
  ): void {
    const payload = this.montarPayload(message, context);
    this.logger[nivel](payload.metadados, payload.texto);
  }

  private montarPayload(
    message: unknown,
    context?: string,
    trace?: string,
  ): { texto: string; metadados: Record<string, unknown> } {
    const base: Record<string, unknown> = {};
    if (context) {
      base.contexto = context;
    }
    if (trace) {
      base.trace = trace;
    }

    if (typeof message === 'string') {
      return { texto: message, metadados: base };
    }

    if (message instanceof Error) {
      return {
        texto: message.message,
        metadados: { ...base, erro: mascararDadosSensiveis(message) },
      };
    }

    if (message && typeof message === 'object') {
      return {
        texto: 'evento_estruturado',
        metadados: {
          ...base,
          ...(mascararDadosSensiveis(message) as Record<string, unknown>),
        },
      };
    }

    return { texto: String(message), metadados: base };
  }
}
