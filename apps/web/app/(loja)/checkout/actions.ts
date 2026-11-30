'use server';
import { requisitarApi } from '@/lib/api';
import { exigirPapel } from '@/lib/dal';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { carrinhoSaidaSchema, type CalculoFreteSaida, type CarrinhoSaida } from '@/lib/schemas/carrinho';
import { cepSchema } from '@/lib/schemas/endereco';
import { executarAcaoComSessao } from '@/lib/sessao-action';

export type ResultadoFreteCheckout = { ok: true; carrinho: CarrinhoSaida; frete: CalculoFreteSaida | null } | { ok: false; erro: string };
export async function simularFreteCheckout(cepEntrada: unknown, cupomCodigo?: string | null): Promise<ResultadoFreteCheckout> {
  await exigirPapel('CLIENTE', { retorno: '/checkout' });
  const cep = cepSchema.safeParse(cepEntrada);
  if (!cep.success) return { ok: false, erro: cep.error.issues[0]?.message ?? 'Informe um CEP válido com 8 dígitos.' };
  const exec = await executarAcaoComSessao({ acao: 'simularFreteCheckout', retorno: '/checkout' }, async ({ tokenAcesso, cabecalhosEntrada }) =>
    carrinhoSaidaSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/carrinho', cache: 'no-store', consulta: { cep: cep.data, cupomCodigo: cupomCodigo?.trim() || undefined }, tokenAcesso, cabecalhosEntrada })).dados));
  if (!exec.ok) { const r = resultadoDeErro(exec.erro); return { ok: false, erro: r.erro ?? Object.values(r.errors ?? {}).flat()[0] ?? MENSAGEM_ERRO_GERAL }; }
  return { ok: true, carrinho: exec.dados, frete: exec.dados.freteSimulado };
}
