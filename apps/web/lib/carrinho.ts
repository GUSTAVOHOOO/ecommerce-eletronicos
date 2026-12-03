// [API-01] [API-04] [API-06] [AUTH-02] [AUTH-12] [D-05] [D-42] [ADR-0002] Camada BFF do Carrinho.
import 'server-only';
import { cookies, headers } from 'next/headers';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { apagarCookie, gravarCookie, lerCookie, type EscritorCookies, type LeitorCookies } from '@/lib/cookie';
import { obterUsuarioOpcional } from '@/lib/dal';
import { carrinhoSaidaSchema, uniaoCarrinhoSaidaSchema, type AvisoCarrinhoSaida, type CarrinhoSaida } from '@/lib/schemas/carrinho';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';
import { gravarAvisosUniao } from '@/lib/uniao-carrinho';

export interface ResultadoUniaoCarrinho { unido: boolean; mudou: boolean; avisos: AvisoCarrinhoSaida[] }

export interface OpcoesObterCarrinho {
  cupomCodigo?: string;
  cep?: string;
  retorno?: string;
}

const MAX_TOKEN_CARRINHO = 256;
export function criarCarrinhoVazio(): CarrinhoSaida {
  return {
    id: null, tokenVisitante: null, itens: [], subtotalCentavos: 0,
    descontoCupomCentavos: 0, cupomAplicado: null, freteSimulado: null,
    totalEstimadoCentavos: 0, avisos: [],
  };
}
function sanitizarToken(valor: string | null | undefined): string | undefined {
  const limpo = valor?.trim();
  return limpo && limpo.length <= MAX_TOKEN_CARRINHO && /^[A-Za-z0-9._~-]+$/.test(limpo)
    ? limpo
    : undefined;
}
function montarConsulta(opcoes: OpcoesObterCarrinho) {
  const cupom = opcoes.cupomCodigo?.trim();
  const cep = opcoes.cep?.replace(/\D/g, '');
  return { cupomCodigo: cupom || undefined, cep: cep && /^[0-9]{8}$/.test(cep) ? cep : undefined };
}
export async function lerCookieCarrinho(store?: LeitorCookies): Promise<string | undefined> {
  return sanitizarToken(lerCookie(store ?? (await cookies()), 'carrinho'));
}
export async function gravarCookieCarrinho(
  origem: string | Pick<CarrinhoSaida, 'tokenVisitante'>,
  store?: EscritorCookies,
): Promise<boolean> {
  const token = sanitizarToken(typeof origem === 'string' ? origem : origem.tokenVisitante);
  if (!token) return false;
  gravarCookie(store ?? (await cookies()), 'carrinho', token);
  return true;
}
export async function apagarCookieCarrinho(store?: EscritorCookies): Promise<void> {
  apagarCookie(store ?? (await cookies()), 'carrinho');
}
export async function obterCarrinho(opcoes: OpcoesObterCarrinho = {}): Promise<CarrinhoSaida> {
  const usuario = await obterUsuarioOpcional({ retorno: opcoes.retorno });
  if (usuario && usuario.papel !== 'CLIENTE') return criarCarrinhoVazio();
  const store = await cookies();
  const tokenAcesso = usuario ? lerCookie(store, 'acesso') : undefined;
  const carrinhoId = tokenAcesso ? undefined : sanitizarToken(lerCookie(store, 'carrinho'));
  if (!tokenAcesso && !carrinhoId) return criarCarrinhoVazio();
  const cabecalhosEntrada = await headers();
  try {
    const resposta = await requisitarApi({
      metodo: 'get', caminho: '/carrinho', cache: 'no-store',
      consulta: montarConsulta(opcoes), tokenAcesso, carrinhoId, cabecalhosEntrada,
    });
    return carrinhoSaidaSchema.parse(resposta.dados);
  } catch (erro) {
    tratarErroDeLeitura(erro, opcoes.retorno);
  }
}

export async function unirCarrinhoVisitante(
  tokenAcesso: string,
  cabecalhosEntrada?: Pick<Headers, 'get'>,
): Promise<ResultadoUniaoCarrinho> {
  const store = await cookies();
  const carrinhoId = await lerCookieCarrinho(store);
  if (!carrinhoId) return { unido: false, mudou: false, avisos: [] };
  const cabecalhos = cabecalhosEntrada ?? (await headers());
  try {
    const resposta = await requisitarApi({
      metodo: 'post', caminho: '/carrinho/uniao', cache: 'no-store',
      tokenAcesso, carrinhoId, cabecalhosEntrada: cabecalhos,
    });
    const uniao = uniaoCarrinhoSaidaSchema.parse(resposta.dados);
    await apagarCookieCarrinho(store);
    if (uniao.avisos.length > 0) gravarAvisosUniao(uniao.avisos, store);
    const mudou = uniao.avisos.length > 0 || uniao.carrinho.avisos.length > 0
      || uniao.carrinho.itens.some((i) => i.precoAlterado || i.produtoDesativado || i.estoqueInsuficiente);
    return { unido: true, mudou, avisos: uniao.avisos };
  } catch (erro) {
    if (ehApiError(erro)) {
      if (erro.status === 400 || erro.status === 404) await apagarCookieCarrinho(store);
      console.error('[bff]', { acao: 'unirCarrinhos', status: erro.status, codigo: erro.codigo, correlationId: erro.correlationId });
    } else {
      console.error('[bff]', { acao: 'unirCarrinhos', erro: erro instanceof Error ? erro.name : 'ErroDesconhecido' });
    }
    return { unido: false, mudou: false, avisos: [] };
  }
}
