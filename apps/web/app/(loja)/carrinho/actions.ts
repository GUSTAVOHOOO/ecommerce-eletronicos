'use server';
// [UC-CAR-01] [RN-CAR-01..05] [RNF-INT-13] Server Actions do Carrinho (Visitante via cookie e Cliente via Bearer).
import { revalidatePath } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { gravarCookieCarrinho, lerCookieCarrinho } from '@/lib/carrinho';
import { lerSessao } from '@/lib/cookie';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro, type AcaoErro } from '@/lib/erros-api';
import { carrinhoSaidaSchema, type CarrinhoSaida } from '@/lib/schemas/carrinho';
import { executarAcaoComSessao, registrarErroInesperado } from '@/lib/sessao-action';
import { apagarAvisosUniaoCarrinho } from '@/lib/uniao-carrinho';

export type ResultadoAcaoCarrinho = { ok: true; carrinho: CarrinhoSaida } | { ok: false; erro: string; errors?: Record<string, string[]>; acao?: AcaoErro };
const idSchema = z.uuid('Produto inválido.');
const qtdSchema = z.coerce.number().int().min(1, 'Informe ao menos 1 unidade.');
const addSchema = z.object({ produtoId: idSchema, quantidade: qtdSchema.default(1) });
const updSchema = z.object({ produtoId: idSchema, quantidade: qtdSchema });

const falhaZod = (e: z.ZodError<{ produtoId?: unknown; quantidade?: unknown }>): ResultadoAcaoCarrinho => ({
  ok: false, erro: e.issues[0]?.message ?? MENSAGEM_ERRO_GERAL, errors: z.flattenError(e).fieldErrors,
});
const mapearErro = (e: unknown): ResultadoAcaoCarrinho => {
  const r = resultadoDeErro(e);
  return { ok: false, erro: r.erro ?? Object.values(r.errors ?? {}).flat()[0] ?? MENSAGEM_ERRO_GERAL, ...(r.errors && { errors: r.errors }), ...(r.acao && { acao: r.acao }) };
};

async function mutar(acao: string, op: (ctx: { tokenAcesso?: string; carrinhoId?: string; cabecalhosEntrada: Headers }) => Promise<unknown>, gravarVisitante = false): Promise<ResultadoAcaoCarrinho> {
  const store = await cookies();
  const sessao = lerSessao(store);
  let carrinho: CarrinhoSaida;
  if (sessao.accessToken || sessao.refreshToken) {
    const exec = await executarAcaoComSessao({ acao, retorno: '/carrinho' }, async ({ tokenAcesso, cabecalhosEntrada }) => carrinhoSaidaSchema.parse(await op({ tokenAcesso, cabecalhosEntrada })));
    if (!exec.ok) return mapearErro(exec.erro);
    carrinho = exec.dados;
  } else {
    const [carrinhoId, cabecalhosEntrada] = [await lerCookieCarrinho(store), await headers()];
    try {
      carrinho = carrinhoSaidaSchema.parse(await op({ carrinhoId, cabecalhosEntrada }));
      if (gravarVisitante) await gravarCookieCarrinho(carrinho, store);
    } catch (e) { registrarErroInesperado(acao, e); return mapearErro(e); }
  }
  revalidatePath('/carrinho');
  revalidatePath('/', 'layout');
  return { ok: true, carrinho };
}

export async function adicionarItemCarrinho(entrada: { produtoId: string; quantidade?: number }): Promise<ResultadoAcaoCarrinho> {
  const v = addSchema.safeParse(entrada);
  return v.success ? mutar('adicionarItemCarrinho', async (c) => (await requisitarApi({ metodo: 'post', caminho: '/carrinho/itens', cache: 'no-store', corpo: v.data, ...c })).dados, true) : falhaZod(v.error);
}
export async function atualizarItemCarrinho(entrada: { produtoId: string; quantidade: number }): Promise<ResultadoAcaoCarrinho> {
  const v = updSchema.safeParse(entrada);
  return v.success ? mutar('atualizarItemCarrinho', async (c) => (await requisitarApi({ metodo: 'patch', caminho: '/carrinho/itens/{produtoId}', parametrosCaminho: { produtoId: v.data.produtoId }, cache: 'no-store', corpo: { quantidade: v.data.quantidade }, ...c })).dados) : falhaZod(v.error);
}
export async function removerItemCarrinho(produtoId: string): Promise<ResultadoAcaoCarrinho> {
  const v = idSchema.safeParse(produtoId);
  return v.success ? mutar('removerItemCarrinho', async (c) => (await requisitarApi({ metodo: 'delete', caminho: '/carrinho/itens/{produtoId}', parametrosCaminho: { produtoId: v.data }, cache: 'no-store', ...c })).dados) : { ok: false, erro: v.error.issues[0]?.message ?? 'Produto inválido.' };
}
export async function limparAvisosUniaoCarrinho(): Promise<void> {
  await apagarAvisosUniaoCarrinho();
}
