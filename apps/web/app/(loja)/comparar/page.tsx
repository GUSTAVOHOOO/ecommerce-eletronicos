// [UC-CAT-03] [RN-CAT-11] [D-21] [API-06] Página pública de comparação de 2 a 4 Produtos da mesma Categoria.
import type { Metadata } from 'next';
import type { components } from '@loja/contrato';
import { TabelaComparativa, type ProdutoComparavel } from '@/components/TabelaComparativa';
import { requisitarApi } from '@/lib/api';
import { ApiError } from '@/lib/api-error';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

type ProdutoDetalhe = components['schemas']['ProdutoDetalheSaida'];
export const metadata: Metadata = { title: 'Comparar Produtos — Volt Eletrônicos', description: 'Compare de 2 a 4 Produtos da mesma Categoria lado a lado.' };
const extrairIds = (b?: string | string[]) => Array.from(new Set((Array.isArray(b) ? b : b ? [b] : []).flatMap((v) => v.split(',')).map((s) => s.trim()).filter(Boolean)));
const mapear = (p: ProdutoDetalhe): ProdutoComparavel => ({ id: p.id, nome: p.nome, slug: p.slug, marca: p.marca, precoAtualCentavos: p.precoAtualCentavos, precoOriginalCentavos: p.precoOriginalCentavos, emPromocao: p.promocaoVigente !== null, emEstoque: p.emEstoque, notaMedia: p.notaMedia, totalAvaliacoes: p.totalAvaliacoes, maxParcelasSemJuros: p.opcoesParcelamento.reduce((acc, op) => Math.max(acc, op.parcelas), 1), garantiaLegalDias: p.garantiaLegalDias, garantiaContratualMeses: p.garantiaContratualMeses, imagemPrincipalUrl: (p.imagens.find((i) => i.principal) ?? p.imagens[0])?.url ?? null, especificacoes: p.especificacoes });

export default async function PaginaComparar({ searchParams }: Readonly<{ searchParams: Promise<{ ids?: string | string[] }> }>) {
  const ids = extrairIds((await searchParams).ids);
  if (ids.length > 4) return <TabelaComparativa categoriaNome="" produtos={[]} idsUrl={ids} erroMensagem="Limite de 4 Produtos atingido na comparação. Remova um Produto antes de continuar." />;
  if (ids.length < 2) return <TabelaComparativa categoriaNome="" produtos={[]} idsUrl={ids} />;
  let res = { categoriaNome: '', produtos: [] as ProdutoComparavel[], indisponiveis: [] as string[], erro: null as string | null };
  try {
    const { dados } = await requisitarApi({ metodo: 'get', caminho: '/produtos/comparacao', consulta: { ids: ids.join(',') }, cache: 'no-store' });
    res = { categoriaNome: dados.categoriaNome, produtos: dados.produtos.map(mapear), indisponiveis: dados.indisponiveis, erro: null };
  } catch (erro) {
    if (erro instanceof ApiError && (erro.status === 422 || erro.status === 400)) res = { ...res, erro: resultadoDeErro(erro).erro ?? MENSAGEM_ERRO_GERAL };
    else tratarErroDeLeitura(erro, '/comparar');
  }
  return <TabelaComparativa categoriaNome={res.categoriaNome} produtos={res.produtos} indisponiveis={res.indisponiveis} erroMensagem={res.erro} idsUrl={ids} />;
}
