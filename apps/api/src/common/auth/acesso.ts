import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { components } from '@loja/contrato';

export type PapelUsuario = components['schemas']['PapelUsuario'];
export type SessaoAutenticada = {
  usuarioId: string;
  sessaoId: string;
  papel: PapelUsuario;
  trocaSenhaObrigatoria: boolean;
};

export const PUBLICO = 'acesso:publico';
export const PAPEIS = 'acesso:papeis';
export const CLIENTE_OU_VISITANTE = 'acesso:cliente-ou-visitante';
export const PERMITIR_TROCA_SENHA = 'acesso:permitir-troca-senha';
export const Publico = () => SetMetadata(PUBLICO, true);
export const Papeis = (...papeis: PapelUsuario[]) => SetMetadata(PAPEIS, papeis);
export const ClienteOuVisitante = () => SetMetadata(CLIENTE_OU_VISITANTE, true);
export const PermitirTrocaSenhaObrigatoria = () => SetMetadata(PERMITIR_TROCA_SENHA, true);
export const SessaoAtual = createParamDecorator(
  (_dados: unknown, contexto: ExecutionContext): SessaoAutenticada =>
    contexto.switchToHttp().getRequest<{ sessao: SessaoAutenticada }>().sessao,
);
