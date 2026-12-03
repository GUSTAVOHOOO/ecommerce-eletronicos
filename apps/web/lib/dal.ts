import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { requisitarApi } from '@/lib/api';
import { usuarioContaSchema, type UsuarioConta } from '@/lib/auth';
import { lerCookie } from '@/lib/cookie';
import { retornoSeguro } from '@/lib/retorno';
import { destinoAutenticado } from '@/lib/schemas/auth';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

type Papel = UsuarioConta['papel'];
export interface OpcoesSessao {
  /** Caminho da página atual, para retornar após autenticação. */
  retorno?: string;
  /** Usar apenas na página de troca obrigatória. */
  permitirTrocaSenhaObrigatoria?: boolean;
}

const consultarConta = cache(async (): Promise<UsuarioConta | null> => {
  const store = await cookies();
  const tokenAcesso = lerCookie(store, 'acesso');
  if (!tokenAcesso) return null;
  const cabecalhosEntrada = await headers();
  const resposta = await requisitarApi({
    metodo: 'get',
    caminho: '/conta',
    cache: 'no-store',
    tokenAcesso,
    cabecalhosEntrada,
  });
  return usuarioContaSchema.parse(resposta.dados);
});

export async function obterUsuarioOpcional(
  opcoes: OpcoesSessao = {},
): Promise<UsuarioConta | null> {
  let usuario: UsuarioConta | null;
  try {
    usuario = await consultarConta();
  } catch (erro) {
    tratarErroDeLeitura(erro, opcoes.retorno);
  }
  if (usuario?.trocaSenhaObrigatoria && !opcoes.permitirTrocaSenhaObrigatoria) {
    const destino = opcoes.retorno ? destinoAutenticado(opcoes.retorno, usuario.papel) : undefined;
    redirect(
      destino
        ? `/trocar-senha-obrigatoria?retorno=${encodeURIComponent(destino)}`
        : '/trocar-senha-obrigatoria',
    );
  }
  return usuario;
}

export async function verificarSessao(opcoes: OpcoesSessao = {}): Promise<UsuarioConta> {
  const usuario = await obterUsuarioOpcional(opcoes);
  if (!usuario) redirect(`/login?retorno=${encodeURIComponent(retornoSeguro(opcoes.retorno))}`);
  return usuario;
}

export async function exigirPapel(
  papeis: Papel | readonly Papel[],
  opcoes: OpcoesSessao = {},
): Promise<UsuarioConta> {
  const usuario = await verificarSessao(opcoes);
  if (!(Array.isArray(papeis) ? papeis : [papeis]).includes(usuario.papel))
    redirect('/acesso-negado');
  return usuario;
}
