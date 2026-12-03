import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContexto {
  correlationId: string;
  /** Preenchido pelo AcessoGuard depois de autenticar; autor da auditoria. */
  usuarioId?: string;
  /** Chamadas a registrarAuditoria nesta requisição (AuditoriaObrigatoriaInterceptor). */
  auditorias?: number;
}

export const correlationIdStorage = new AsyncLocalStorage<RequestContexto>();

export function obterCorrelationIdAtual(): string | undefined {
  return correlationIdStorage.getStore()?.correlationId;
}
