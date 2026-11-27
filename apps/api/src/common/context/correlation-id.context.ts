import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContexto {
  correlationId: string;
}

export const correlationIdStorage = new AsyncLocalStorage<RequestContexto>();

export function obterCorrelationIdAtual(): string | undefined {
  return correlationIdStorage.getStore()?.correlationId;
}
