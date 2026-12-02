import { describe, expect, it, jest } from '@jest/globals';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { defer, lastValueFrom, throwError } from 'rxjs';
import type { EntityManager } from 'typeorm';
import { correlationIdStorage } from '../context/correlation-id.context.js';
import type { AppLoggerService } from '../logger/app-logger.service.js';
import { AuditoriaObrigatoriaInterceptor } from './auditoria-obrigatoria.interceptor.js';
import { registrarAuditoria } from './registrar-auditoria.js';

const ID = '019a0e10-1111-7000-8000-000000000001';
const m = { query: async () => [] } as unknown as EntityManager;

function preparar(metodo: string, url: string, rota = '/v1/admin/produtos/:produtoId') {
  const registrar = jest.fn();
  const interceptor = new AuditoriaObrigatoriaInterceptor({ registrar } as unknown as AppLoggerService);
  const contexto = {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => ({ method: metodo, originalUrl: url, url, route: { path: rota } }) }),
  } as unknown as ExecutionContext;
  const executar = (handler: CallHandler) =>
    correlationIdStorage.run({ correlationId: 'corr-1', usuarioId: 'admin-1' }, () =>
      lastValueFrom(interceptor.intercept(contexto, handler)),
    );
  return { registrar, executar };
}

const semAuditoria: CallHandler = { handle: () => defer(async () => ({ ok: true })) };
const comAuditoria: CallHandler = {
  handle: () =>
    defer(async () => {
      await registrarAuditoria(m, { entidade: 'produtos', entidadeId: ID, acao: 'ATIVACAO', antes: {}, depois: {} });
      return { ok: true };
    }),
};

describe('AuditoriaObrigatoriaInterceptor', () => {
  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])(
    '%s admin com sucesso e sem registrarAuditoria: log error auditoria_ausente, resposta intacta',
    async (metodo) => {
      const { registrar, executar } = preparar(metodo, `/v1/admin/produtos/${ID}?x=1`);
      await expect(executar(semAuditoria)).resolves.toEqual({ ok: true });
      expect(registrar).toHaveBeenCalledWith('error', expect.any(String), {
        evento: 'auditoria_ausente',
        metodo,
        rota: '/v1/admin/produtos/:produtoId',
        correlationId: 'corr-1',
      });
    },
  );

  it('mutação admin que chamou registrarAuditoria: nenhum log', async () => {
    const { registrar, executar } = preparar('PATCH', `/v1/admin/produtos/${ID}`);
    await expect(executar(comAuditoria)).resolves.toEqual({ ok: true });
    expect(registrar).not.toHaveBeenCalled();
  });

  it('GET admin não exige auditoria', async () => {
    const { registrar, executar } = preparar('GET', '/v1/admin/produtos');
    await executar(semAuditoria);
    expect(registrar).not.toHaveBeenCalled();
  });

  it.each(['/v1/pedidos/abc/cancelamento', '/v1/administracao/x', '/v1/conta'])('rota não admin %s: nenhum log', async (url) => {
    const { registrar, executar } = preparar('POST', url, url);
    await executar(semAuditoria);
    expect(registrar).not.toHaveBeenCalled();
  });

  it('mutação admin que falha: o erro passa e não há log', async () => {
    const { registrar, executar } = preparar('POST', '/v1/admin/cupons');
    const erro = new Error('409');
    await expect(executar({ handle: () => throwError(() => erro) })).rejects.toBe(erro);
    expect(registrar).not.toHaveBeenCalled();
  });

  it('falha ao registrar o log nunca muda a resposta', async () => {
    const { registrar, executar } = preparar('DELETE', '/v1/admin/categorias/x');
    registrar.mockImplementation(() => {
      throw new Error('logger caiu');
    });
    await expect(executar(semAuditoria)).resolves.toEqual({ ok: true });
  });
});
