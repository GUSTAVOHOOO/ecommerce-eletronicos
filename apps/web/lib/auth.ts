import 'server-only';
import { senhaNormalizada } from '@/lib/senha';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';

export const usuarioContaSchema = z.object({
  id: z.uuid(),
  papel: z.enum(['CLIENTE', 'ADMINISTRADOR', 'OPERADOR_LOGISTICO']),
  nome: z.string(),
  email: z.email(),
  cpf: z.string().nullable(),
  telefone: z.string().nullable(),
  emailVerificado: z.boolean(),
  emailVerificadoEm: z.iso.datetime({ offset: true }).nullable().optional(),
  consentimentoMarketing: z.boolean(),
  trocaSenhaObrigatoria: z.boolean(),
  criadoEm: z.iso.datetime({ offset: true }),
});
export const sessaoSchema = z.object({
  usuario: usuarioContaSchema,
  accessToken: z.string().min(1),
  accessTokenExpiraEm: z.iso.datetime({ offset: true }),
  refreshToken: z.string().min(1),
  refreshTokenExpiraEm: z.iso.datetime({ offset: true }),
});
export type UsuarioConta = z.infer<typeof usuarioContaSchema>;
export type Sessao = z.infer<typeof sessaoSchema>;
export type CabecalhosEntrada = Pick<Headers, 'get'>;

export async function autenticarUsuario(
  entrada: { email: string; senha: string },
  cabecalhosEntrada?: CabecalhosEntrada,
): Promise<Sessao> {
  const corpo = z
    .object({ email: z.email().max(254), senha: senhaNormalizada(1, 'Senha inválida.') })
    .strict()
    .parse(entrada);
  const resultado = await requisitarApi({
    metodo: 'post',
    caminho: '/auth/login',
    corpo,
    cache: 'no-store',
    cabecalhosEntrada,
  });
  return sessaoSchema.parse(resultado.dados);
}
export async function renovarSessao(
  refreshToken: string,
  cabecalhosEntrada?: CabecalhosEntrada,
): Promise<Sessao> {
  const corpo = { refreshToken: z.string().min(16).max(256).parse(refreshToken) };
  const resultado = await requisitarApi({
    metodo: 'post',
    caminho: '/auth/renovacao',
    corpo,
    cache: 'no-store',
    cabecalhosEntrada,
  });
  return sessaoSchema.parse(resultado.dados);
}
export async function encerrarSessao(
  refreshToken: string,
  tokenAcesso: string,
  cabecalhosEntrada?: CabecalhosEntrada,
): Promise<void> {
  const corpo = { refreshToken: z.string().min(16).max(256).parse(refreshToken) };
  await requisitarApi({
    metodo: 'post',
    caminho: '/auth/logout',
    corpo,
    tokenAcesso,
    cache: 'no-store',
    cabecalhosEntrada,
  });
}
