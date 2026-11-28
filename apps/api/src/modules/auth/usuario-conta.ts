import type { components } from '@loja/contrato';

export type UsuarioContaLinha = {
  id: string;
  papel: components['schemas']['PapelUsuario'];
  nome: string;
  email: string;
  cpf: string | null;
  telefone: string | null;
  email_verificado_em: Date | null;
  consentimento_marketing: boolean;
  troca_senha_obrigatoria: boolean;
  criado_em: Date;
};

export function mapearUsuarioConta(
  usuario: UsuarioContaLinha,
): components['schemas']['UsuarioContaSaida'] {
  return {
    id: usuario.id,
    papel: usuario.papel,
    nome: usuario.nome,
    email: usuario.email,
    cpf: usuario.cpf,
    telefone: usuario.telefone,
    emailVerificado: !!usuario.email_verificado_em,
    emailVerificadoEm: usuario.email_verificado_em?.toISOString() ?? null,
    consentimentoMarketing: usuario.consentimento_marketing,
    trocaSenhaObrigatoria: usuario.troca_senha_obrigatoria,
    criadoEm: usuario.criado_em.toISOString(),
  };
}
