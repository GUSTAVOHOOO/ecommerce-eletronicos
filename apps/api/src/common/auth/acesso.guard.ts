import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from '../../modules/auth/auth.service.js';
import type { Request, Response } from 'express';
import { SaudeController } from '../../health/saude.controller.js';
import type { LimiteGlobalService } from '../rate-limit/limite-global.service.js';
import { LIMITE_TAXA, type EscopoLimiteTaxa } from '../rate-limit/limite-taxa.decorator.js';
import { correlationIdStorage } from '../context/correlation-id.context.js';
import { ProblemaException } from '../errors/problema.exception.js';
import {
  CLIENTE_OU_VISITANTE,
  PAPEIS,
  PERMITIR_TROCA_SENHA,
  PUBLICO,
  type PapelUsuario,
  type SessaoAutenticada,
} from './acesso.js';

@Injectable()
export class AcessoGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject('LIMITE_GLOBAL') private readonly limite: LimiteGlobalService,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const rota = contexto.getHandler();
    const controlador = contexto.getClass();
    const papeisDaRota = this.reflector.get<PapelUsuario[]>(PAPEIS, rota);
    const papeisDoControlador = this.reflector.get<PapelUsuario[]>(PAPEIS, controlador);
    const rotaPublica = this.reflector.get<boolean>(PUBLICO, rota);
    const clienteOuVisitante = this.reflector.get<boolean>(CLIENTE_OU_VISITANTE, rota);
    const publica =
      rotaPublica ??
      (papeisDoControlador === undefined && this.reflector.get<boolean>(PUBLICO, controlador));
    const http = contexto.switchToHttp();
    const requisicao = http.getRequest<Request & { sessao?: SessaoAutenticada }>();
    const resposta = http.getResponse<Response>();
    if (!clienteOuVisitante && papeisDaRota === undefined && publica) {
      if (controlador !== SaudeController) await this.limite.verificar(requisicao, resposta);
      return true;
    }

    const escopoLimite = this.reflector.get<EscopoLimiteTaxa>(LIMITE_TAXA, rota);
    if (clienteOuVisitante && requisicao.headers.authorization === undefined) {
      await this.limite.verificar(requisicao, resposta);
      if (escopoLimite) await this.limite.verificarEspecifico(escopoLimite, requisicao, resposta);
      return true;
    }

    let sessao: SessaoAutenticada;
    try {
      sessao = await this.auth.verificarSessao(requisicao.headers.authorization);
    } catch (erro) {
      await this.limite.verificar(requisicao, resposta);
      throw erro;
    }
    await this.limite.verificar(requisicao, resposta, sessao);
    requisicao.sessao = sessao;
    const contextoRequisicao = correlationIdStorage.getStore();
    if (contextoRequisicao) contextoRequisicao.usuarioId = sessao.usuarioId;
    const permitirTroca = this.reflector.getAllAndOverride<boolean>(PERMITIR_TROCA_SENHA, [
      rota,
      controlador,
    ]);
    if (sessao.trocaSenhaObrigatoria && !permitirTroca) {
      throw new ProblemaException({
        status: 403,
        codigo: 'TROCA_SENHA_OBRIGATORIA',
        title: 'Troca de senha obrigatória',
        detail: 'Troque sua senha antes de acessar este recurso.',
      });
    }
    const papeis = clienteOuVisitante ? ['CLIENTE'] : papeisDaRota ?? papeisDoControlador;
    if (!papeis?.includes(sessao.papel)) {
      throw new ProblemaException({
        status: 403,
        codigo: 'ACESSO_NEGADO',
        title: 'Acesso negado',
        detail: 'Você não tem permissão para acessar este recurso.',
      });
    }
    if (escopoLimite) await this.limite.verificarEspecifico(escopoLimite, requisicao, resposta, sessao);
    return true;
  }
}
