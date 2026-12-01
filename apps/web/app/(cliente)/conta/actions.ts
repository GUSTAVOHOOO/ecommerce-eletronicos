'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { apagarSessao, gravarSessao } from '@/lib/cookie';
import { verificarSessao } from '@/lib/dal';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { criarAlterarSenhaSchema, perfilContaSchema } from '@/lib/schemas/conta';
import { consentimentoMarketingSchema, excluirContaSchema, exportacaoDadosSaidaSchema, exportarDadosSchema, pedidoPendenteExclusaoSchema, type PedidoPendenteExclusao } from '@/lib/schemas/lgpd';
import { executarAcaoComSessao } from '@/lib/sessao-action';

export type EstadoPerfil = {
  ok?: boolean;
  mensagem?: string;
  erro?: string;
  errors?: { nome?: string[]; telefone?: string[] };
};
export async function atualizarPerfil(entrada: unknown): Promise<EstadoPerfil> {
  await verificarSessao({ retorno: '/conta' });
  const validacao = perfilContaSchema.safeParse(entrada);
  if (!validacao.success) return { ok: false, errors: z.flattenError(validacao.error).fieldErrors };
  const exec = await executarAcaoComSessao(
    { acao: 'atualizarPerfil', retorno: '/conta' },
    ({ tokenAcesso, cabecalhosEntrada }) => requisitarApi({
      metodo: 'patch', caminho: '/conta', corpo: validacao.data,
      tokenAcesso, cabecalhosEntrada, cache: 'no-store',
    }),
  );
  if (!exec.ok) {
    const resultado = resultadoDeErro(exec.erro);
    return { ok: false, erro: resultado.erro ?? (resultado.errors ? undefined : MENSAGEM_ERRO_GERAL), errors: resultado.errors };
  }
  revalidatePath('/conta');
  return { ok: true, mensagem: 'Dados da conta atualizados com sucesso.' };
}

export type EstadoSenha = {
  ok?: boolean; mensagem?: string; erro?: string;
  errors?: { senhaAtual?: string[]; novaSenha?: string[]; confirmacao?: string[] };
};
export async function alterarSenha(entrada: unknown): Promise<EstadoSenha> {
  const usuario = await verificarSessao({ retorno: '/conta' });
  const validacao = criarAlterarSenhaSchema(usuario.papel).safeParse(entrada);
  if (!validacao.success) return { ok: false, errors: z.flattenError(validacao.error).fieldErrors };
  const exec = await executarAcaoComSessao(
    { acao: 'alterarSenha', retorno: '/conta' },
    async ({ tokenAcesso, cabecalhosEntrada, store }) => {
      const { dados } = await requisitarApi({
        metodo: 'put', caminho: '/conta/senha',
        corpo: { senhaAtual: validacao.data.senhaAtual, novaSenha: validacao.data.novaSenha },
        tokenAcesso, cabecalhosEntrada, cache: 'no-store',
      });
      const renovacao = dados as { accessToken?: unknown; refreshToken?: unknown } | undefined;
      if (typeof renovacao?.accessToken === 'string' && typeof renovacao.refreshToken === 'string')
        gravarSessao(store, { accessToken: renovacao.accessToken, refreshToken: renovacao.refreshToken });
    },
  );
  if (!exec.ok) {
    const resultado = resultadoDeErro(exec.erro, { contexto: 'novaSenha' });
    return { ok: false, erro: resultado.erro ?? (resultado.errors ? undefined : MENSAGEM_ERRO_GERAL), errors: resultado.errors };
  }
  revalidatePath('/conta');
  return { ok: true, mensagem: 'Senha alterada com sucesso. Sua sessão atual foi mantida.' };
}

const exigirCliente = async () => { if ((await verificarSessao({ retorno: '/conta' })).papel !== 'CLIENTE') redirect('/acesso-negado'); };
const falhaAcao = (erro: unknown) => { const r = resultadoDeErro(erro); return { ok: false as const, erro: r.erro ?? (r.errors ? undefined : MENSAGEM_ERRO_GERAL), errors: r.errors }; };

export type EstadoConsentimento = { ok?: boolean; consentimentoMarketing?: boolean; mensagem?: string; erro?: string };
export async function atualizarConsentimentoMarketing(entrada: unknown): Promise<EstadoConsentimento> {
  await exigirCliente();
  const v = consentimentoMarketingSchema.safeParse(entrada);
  if (!v.success) return { ok: false, erro: MENSAGEM_ERRO_GERAL };
  const exec = await executarAcaoComSessao({ acao: 'atualizarConsentimentoMarketing', retorno: '/conta' }, ({ tokenAcesso, cabecalhosEntrada }) =>
    requisitarApi({ metodo: 'patch', caminho: '/conta', corpo: v.data, tokenAcesso, cabecalhosEntrada, cache: 'no-store' }));
  if (!exec.ok) return { ok: false, erro: resultadoDeErro(exec.erro).erro ?? MENSAGEM_ERRO_GERAL };
  revalidatePath('/conta');
  const ativo = v.data.consentimentoMarketing;
  return { ok: true, consentimentoMarketing: ativo, mensagem: ativo ? 'Consentimento de marketing ativado.' : 'Consentimento de marketing retirado. Sua conta continua ativa.' };
}
export type EstadoExportacao = { ok?: boolean; criadoEm?: string; reutilizada?: boolean; dados?: Record<string, unknown>; erro?: string; errors?: { senhaAtual?: string[] } };
export async function exportarMeusDados(entrada: unknown): Promise<EstadoExportacao> {
  await exigirCliente();
  const v = exportarDadosSchema.safeParse(entrada);
  if (!v.success) return { ok: false, errors: z.flattenError(v.error).fieldErrors };
  const exec = await executarAcaoComSessao({ acao: 'exportarMeusDados', retorno: '/conta' }, async ({ tokenAcesso, cabecalhosEntrada }) =>
    exportacaoDadosSaidaSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/conta/exportacao', corpo: v.data, tokenAcesso, cabecalhosEntrada, cache: 'no-store' })).dados));
  if (!exec.ok) return falhaAcao(exec.erro);
  return { ok: true, criadoEm: exec.dados.criadoEm, reutilizada: exec.dados.reutilizada, dados: exec.dados.dados };
}
export type EstadoExclusao = { ok?: boolean; erro?: string; errors?: { senhaAtual?: string[]; confirmacao?: string[] }; pedidosPendentes?: PedidoPendenteExclusao[] };
export async function excluirMinhaConta(entrada: unknown): Promise<EstadoExclusao> {
  await exigirCliente();
  const v = excluirContaSchema.safeParse(entrada);
  if (!v.success) return { ok: false, errors: z.flattenError(v.error).fieldErrors };
  const exec = await executarAcaoComSessao({ acao: 'excluirMinhaConta', retorno: '/conta' }, async ({ tokenAcesso, cabecalhosEntrada, store }) => {
    await requisitarApi({ metodo: 'post', caminho: '/conta/exclusao', corpo: v.data, tokenAcesso, cabecalhosEntrada, cache: 'no-store' });
    apagarSessao(store);
  });
  if (!exec.ok) {
    const pend = ehApiError(exec.erro) && exec.erro.status === 409 && exec.erro.codigo === 'PEDIDOS_NAO_FINALIZADOS' ? z.array(pedidoPendenteExclusaoSchema).safeParse(exec.erro.extensoes.pedidosPendentes) : undefined;
    return { ...falhaAcao(exec.erro), ...(pend?.success && pend.data.length > 0 ? { pedidosPendentes: pend.data } : {}) };
  }
  redirect('/');
}
