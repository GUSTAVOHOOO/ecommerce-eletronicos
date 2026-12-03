import { describe, expect, it, jest } from '@jest/globals';
import { type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthService } from '../../modules/auth/auth.service.js';
import { correlationIdStorage, type RequestContexto } from '../context/correlation-id.context.js';
import { ProblemaException } from '../errors/problema.exception.js';
import type { LimiteGlobalService } from '../rate-limit/limite-global.service.js';
import { LimiteTaxa, type EscopoLimiteTaxa } from '../rate-limit/limite-taxa.decorator.js';
import { AcessoGuard } from './acesso.guard.js';
import { ClienteOuVisitante, Papeis, PermitirTrocaSenhaObrigatoria, Publico, type SessaoAutenticada } from './acesso.js';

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
  const response = {};
  const contexto = {
    getHandler: () => Controller.prototype.rota,
    getClass: () => Controller,
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
  } as unknown as ExecutionContext;
  const verificarSessao = jest
    .fn<(header: string | undefined) => Promise<SessaoAutenticada>>()
    .mockResolvedValue(atual);
  const verificarLimite = jest
    .fn<(request: unknown, response: unknown, sessao?: SessaoAutenticada) => Promise<void>>()
    .mockResolvedValue(undefined);
  const verificarEspecifico = jest
    .fn<
      (
        escopo: EscopoLimiteTaxa,
        request: unknown,
        response: unknown,
        sessao?: SessaoAutenticada,
      ) => Promise<void>
    >()
    .mockResolvedValue(undefined);
  const guard = new AcessoGuard(
    new Reflector(),
    { verificarSessao } as unknown as AuthService,
    { verificar: verificarLimite, verificarEspecifico } as unknown as LimiteGlobalService,
  );
  return { guard, contexto, request, response, verificarSessao, verificarLimite, verificarEspecifico };
}

describe('AcessoGuard', () => {
  it('aceita visitante somente quando Authorization está ausente e limita por IP', async () => {
    const t = preparar([ClienteOuVisitante()]);
    delete t.request.headers.authorization;
    await expect(t.guard.canActivate(t.contexto)).resolves.toBe(true);
    expect(t.verificarSessao).not.toHaveBeenCalled();
    expect(t.verificarLimite).toHaveBeenCalledWith(t.request, t.response);
    expect(t.request.sessao).toBeUndefined();
  });

  it('valida Authorization apresentado e não converte falha em visitante', async () => {
    for (const authorization of ['', 'Bearer invalido']) {
      const t = preparar([ClienteOuVisitante()]);
      t.request.headers.authorization = authorization;
      const erro = new Error('sessão inválida');
      t.verificarSessao.mockRejectedValueOnce(erro);
      await expect(t.guard.canActivate(t.contexto)).rejects.toBe(erro);
      expect(t.verificarSessao).toHaveBeenCalledWith(authorization);
      expect(t.verificarLimite).toHaveBeenCalledWith(t.request, t.response);
    }
  });

  it('limita cliente autenticado por usuário e rejeita outros papéis ou troca pendente', async () => {
    const cliente = preparar([ClienteOuVisitante()]);
    await expect(cliente.guard.canActivate(cliente.contexto)).resolves.toBe(true);
    expect(cliente.request.sessao).toEqual(sessao);
    expect(cliente.verificarLimite).toHaveBeenCalledWith(cliente.request, cliente.response, sessao);
    const outro = preparar([ClienteOuVisitante()], { ...sessao, papel: 'ADMINISTRADOR' });
    await expect(outro.guard.canActivate(outro.contexto)).rejects.toMatchObject({ codigo: 'ACESSO_NEGADO' });
    const troca = preparar([ClienteOuVisitante()], { ...sessao, trocaSenhaObrigatoria: true });
    await expect(troca.guard.canActivate(troca.contexto)).rejects.toMatchObject({ codigo: 'TROCA_SENHA_OBRIGATORIA' });
  });

  it('não herda acesso de visitante do controlador', async () => {
    const t = preparar([], sessao, ClienteOuVisitante());
    delete t.request.headers.authorization;
    await expect(t.guard.canActivate(t.contexto)).rejects.toMatchObject({ codigo: 'ACESSO_NEGADO' });
    expect(t.verificarSessao).toHaveBeenCalled();
  });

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

  it('grava o usuarioId autenticado no contexto da requisição (autor da auditoria)', async () => {
    const t = preparar([Papeis('CLIENTE')]);
    const ctx: RequestContexto = { correlationId: 'corr-1' };
    await correlationIdStorage.run(ctx, () => t.guard.canActivate(t.contexto));
    expect(ctx).toEqual({ correlationId: 'corr-1', usuarioId: 'usuario' });
  });

  it('rota pública e visitante não tocam no contexto', async () => {
    for (const t of [preparar([Publico()]), preparar([ClienteOuVisitante()])]) {
      delete t.request.headers.authorization;
      const ctx: RequestContexto = { correlationId: 'corr-2' };
      await correlationIdStorage.run(ctx, () => t.guard.canActivate(t.contexto));
      expect(ctx).toEqual({ correlationId: 'corr-2' });
    }
  });

  it('aciona verificarEspecifico quando a rota declara @LimiteTaxa (visitante e autenticado) após checar papel', async () => {
    const visitante = preparar([ClienteOuVisitante(), LimiteTaxa('CUPOM_QUERY')]);
    delete visitante.request.headers.authorization;
    await expect(visitante.guard.canActivate(visitante.contexto)).resolves.toBe(true);
    expect(visitante.verificarEspecifico).toHaveBeenCalledWith('CUPOM_QUERY', visitante.request, visitante.response);

    const cliente = preparar([Papeis('CLIENTE'), LimiteTaxa('CRIAR_PEDIDO')]);
    await expect(cliente.guard.canActivate(cliente.contexto)).resolves.toBe(true);
    expect(cliente.verificarEspecifico).toHaveBeenCalledWith(
      'CRIAR_PEDIDO',
      cliente.request,
      cliente.response,
      sessao,
    );

    const negado = preparar([Papeis('ADMINISTRADOR'), LimiteTaxa('CRIAR_PEDIDO')]);
    await expect(negado.guard.canActivate(negado.contexto)).rejects.toMatchObject({ codigo: 'ACESSO_NEGADO' });
    expect(negado.verificarEspecifico).not.toHaveBeenCalled();
  });
});
