import { Inject, Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { tap, type Observable } from 'rxjs';
import { correlationIdStorage } from '../context/correlation-id.context.js';
import { AppLoggerService } from '../logger/app-logger.service.js';

const MUTACOES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Rede de segurança do RF-ADM-14 (plano M4, decisão 2b): mutação sob `/v1/admin/` que termina com
 * sucesso sem nenhuma chamada a `registrarAuditoria` vira log `error`. Só registra; a resposta
 * nunca muda. O mecanismo principal é o helper, dentro da transação da mutação.
 */
@Injectable()
export class AuditoriaObrigatoriaInterceptor implements NestInterceptor {
  constructor(@Inject(AppLoggerService) private readonly logger: AppLoggerService) {}

  intercept(contexto: ExecutionContext, proximo: CallHandler): Observable<unknown> {
    if (contexto.getType() !== 'http') return proximo.handle();
    const req = contexto.switchToHttp().getRequest<Request>();
    const caminho = (req.originalUrl || req.url).split('?')[0] ?? '';
    if (!MUTACOES.has(req.method) || !caminho.toLowerCase().startsWith('/v1/admin/')) return proximo.handle();
    const store = correlationIdStorage.getStore();
    return proximo.handle().pipe(
      tap(() => {
        if ((store?.auditorias ?? 0) > 0) return;
        try {
          this.logger.registrar('error', 'Mutação administrativa sem trilha de auditoria', {
            evento: 'auditoria_ausente',
            metodo: req.method,
            rota: (req.route as { path?: string } | undefined)?.path ?? caminho,
            correlationId: store?.correlationId,
          });
        } catch {
          // O log é só sinal: falhar nele nunca pode transformar o 2xx em erro.
        }
      }),
    );
  }
}
