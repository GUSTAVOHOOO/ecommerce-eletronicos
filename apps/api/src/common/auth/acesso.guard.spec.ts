import { describe, expect, it, jest } from '@jest/globals';
import { type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthService } from '../../modules/auth/auth.service.js';
import { ProblemaException } from '../errors/problema.exception.js';
import type { LimiteGlobalService } from '../rate-limit/limite-global.service.js';
import { AcessoGuard } from './acesso.guard.js';
import { Papeis, PermitirTrocaSenhaObrigatoria, Publico, type SessaoAutenticada } from './acesso.js';

const sessao: SessaoAutenticada = {
  usuarioId: 'usuario',
  sessaoId: 'sessao',
  papel: 'CLIENTE',
  trocaSenhaObrigatoria: false,
};

function preparar(decorators: MethodDecorator[] = [], atual = sessao, classe?: ClassDecorator) {
  class Controller {
    rota(): void {}
  }
  classe?.(Controller);
  for (const decorator of decorators)
    decorator(
      Controller.prototype,
      'rota',
      Object.getOwnPropertyDescriptor(Controller.prototype, 'rota')!,
    );
  const request: { headers: { authorization?: string }; sessao?: SessaoAutenticada } = {
    headers: { authorization: 'Bearer token' },
  };
  const contexto = {
    getHandler: () => Controller.prototype.rota,
    getClass: () => Controller,
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({}) }),
  } as unknown as ExecutionContext;
  const verificarSessao = jest
    .fn<(header: string | undefined) => Promise<SessaoAutenticada>>()
    .mockResolvedValue(atual);
  const guard = new AcessoGuard(
    new Reflector(),
    { verificarSessao } as unknown as AuthService,
    { verificar: async () => {} } as unknown as LimiteGlobalService,
  );
  return { guard, contexto, request, verificarSessao };
}

describe('AcessoGuard', () => {
  it('permite rota pública sem validar credenciais', async () => {
    const { guard, contexto, verificarSessao } = preparar([Publico()]);
    await expect(guard.canActivate(contexto)).resolves.toBe(true);
    expect(verificarSessao).not.toHaveBeenCalled();
  });

  it('protege a rota com papéis explícitos em um controlador público', async () => {
    const { guard, contexto, verificarSessao } = preparar([Papeis('ADMINISTRADOR')], sessao, Publico());
    await expect(guard.canActivate(contexto)).rejects.toMatchObject({ codigo: 'ACESSO_NEGADO' });
    expect(verificarSessao).toHaveBeenCalled();
  });

  it('exige autenticação mesmo sem metadados e nega por padrão ao autenticado', async () => {
    const { guard, contexto, verificarSessao } = preparar();
    const naoAutenticado = new ProblemaException({
      status: 401,
      codigo: 'NAO_AUTENTICADO',
      title: 'Não autenticado',
      detail: 'Sessão inválida.',
    });
    verificarSessao.mockRejectedValueOnce(naoAutenticado);
    await expect(guard.canActivate(contexto)).rejects.toBe(naoAutenticado);
    await expect(guard.canActivate(contexto)).rejects.toMatchObject({
      codigo: 'ACESSO_NEGADO',
      status: 403,
    });
  });

  it('verifica papel e armazena contexto autenticado', async () => {
    const { guard, contexto, request, verificarSessao } = preparar([Papeis('CLIENTE')]);
    await expect(guard.canActivate(contexto)).resolves.toBe(true);
    expect(verificarSessao).toHaveBeenCalledWith('Bearer token');
    expect(request.sessao).toEqual(sessao);
    const negado = preparar([Papeis('ADMINISTRADOR')]);
    await expect(negado.guard.canActivate(negado.contexto)).rejects.toMatchObject({
      codigo: 'ACESSO_NEGADO',
    });
  });

  it('exige troca de senha antes de verificar papel e respeita a exceção', async () => {
    const atual = { ...sessao, trocaSenhaObrigatoria: true };
    const bloqueado = preparar([Papeis('ADMINISTRADOR')], atual);
    await expect(bloqueado.guard.canActivate(bloqueado.contexto)).rejects.toMatchObject({
      codigo: 'TROCA_SENHA_OBRIGATORIA',
      status: 403,
    });
    const permitido = preparar([Papeis('CLIENTE'), PermitirTrocaSenhaObrigatoria()], atual);
    await expect(permitido.guard.canActivate(permitido.contexto)).resolves.toBe(true);
    const papelIncorreto = preparar([Papeis('ADMINISTRADOR'), PermitirTrocaSenhaObrigatoria()], atual);
    await expect(papelIncorreto.guard.canActivate(papelIncorreto.contexto)).rejects.toMatchObject({
      codigo: 'ACESSO_NEGADO',
    });
  });
});
