'use server';
// [UC-CAR-02] [RN-CAR-06] [RN-CAR-07] [RN-CAT-08] [D-34] Server Actions da Lista de Desejos.
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { adicionarItemCarrinho } from '@/app/(loja)/carrinho/actions';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { lerSessao } from '@/lib/cookie';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { retornoSeguro } from '@/lib/retorno';
import { executarAcaoComSessao } from '@/lib/sessao-action';

export type ResultadoAcaoListaDesejos = { ok: true } | { ok: false; erro: string; naoEncontrado?: boolean };
export type ResultadoAlternarListaDesejos = { ok: true; naListaDesejos: boolean } | { ok: false; erro: string; exigeLogin?: boolean; retorno?: string };
export interface EstadoMovimentoDesejo { produtoDesativado?: boolean; emEstoque?: boolean; }
const idSchema = z.uuid('Produto inválido.');

export async function removerDaListaDesejos(produtoId: unknown): Promise<ResultadoAcaoListaDesejos> {
  const idValido = idSchema.safeParse(produtoId);
  if (!idValido.success) return { ok: false, erro: 'Produto inválido.' };
  const exec = await executarAcaoComSessao({ acao: 'removerDaListaDesejos', retorno: '/lista-desejos' }, async ({ tokenAcesso, cabecalhosEntrada }) => {
    await requisitarApi({ metodo: 'delete', caminho: '/lista-desejos/itens/{produtoId}', parametrosCaminho: { produtoId: idValido.data }, cache: 'no-store', tokenAcesso, cabecalhosEntrada });
  });
  if (!exec.ok) {
    if (ehApiError(exec.erro) && exec.erro.status === 404) { revalidatePath('/lista-desejos'); return { ok: false, naoEncontrado: true, erro: 'Este produto não está mais na sua Lista de Desejos.' }; }
    return { ok: false, erro: resultadoDeErro(exec.erro).erro ?? MENSAGEM_ERRO_GERAL };
  }
  revalidatePath('/lista-desejos');
  return { ok: true };
}

export async function moverParaCarrinho(produtoId: unknown, estado?: EstadoMovimentoDesejo): Promise<ResultadoAcaoListaDesejos> {
  const idValido = idSchema.safeParse(produtoId);
  if (!idValido.success) return { ok: false, erro: 'Produto inválido.' };
  if (estado?.produtoDesativado) return { ok: false, erro: 'Este produto está indisponível e não pode ser movido para o carrinho.' };
  if (estado?.emEstoque === false) return { ok: false, erro: 'Este produto está esgotado e não pode ser movido para o carrinho.' };
  const sessao = lerSessao(await cookies());
  if (!sessao.accessToken && !sessao.refreshToken) redirect('/login?expirou=1&retorno=%2Flista-desejos');
  const adicionado = await adicionarItemCarrinho({ produtoId: idValido.data, quantidade: 1 });
  if (!adicionado.ok) { if (adicionado.acao?.tipo === 'recarregar') revalidatePath('/lista-desejos'); return { ok: false, erro: adicionado.erro }; }
  const removido = await removerDaListaDesejos(idValido.data);
  if (!removido.ok && !removido.naoEncontrado) { revalidatePath('/lista-desejos'); return { ok: false, erro: 'Produto adicionado ao carrinho, mas não foi possível removê-lo da Lista de Desejos.' }; }
  return { ok: true };
}

export async function alternarListaDesejos(produtoId: unknown, adicionar: boolean, retorno?: string): Promise<ResultadoAlternarListaDesejos> {
  const idValido = idSchema.safeParse(produtoId);
  if (!idValido.success) return { ok: false, erro: 'Produto inválido.' };
  const retornoValidado = retornoSeguro(retorno), sessao = lerSessao(await cookies());
  if (!sessao.accessToken && !sessao.refreshToken) return { ok: false, exigeLogin: true, retorno: retornoValidado, erro: 'Entre na sua conta para usar a Lista de Desejos.' };
  if (!adicionar) { const rem = await removerDaListaDesejos(idValido.data); return rem.ok || rem.naoEncontrado ? { ok: true, naListaDesejos: false } : rem; }
  const exec = await executarAcaoComSessao({ acao: 'alternarListaDesejos', retorno: retornoValidado }, async ({ tokenAcesso, cabecalhosEntrada }) => {
    await requisitarApi({ metodo: 'post', caminho: '/lista-desejos/itens', corpo: { produtoId: idValido.data }, cache: 'no-store', tokenAcesso, cabecalhosEntrada });
  });
  if (!exec.ok && !(ehApiError(exec.erro) && exec.erro.codigo === 'ITEM_JA_NA_LISTA_DESEJOS')) return { ok: false, erro: resultadoDeErro(exec.erro).erro ?? MENSAGEM_ERRO_GERAL };
  revalidatePath('/lista-desejos');
  return { ok: true, naListaDesejos: true };
}
