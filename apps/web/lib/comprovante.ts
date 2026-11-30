// [API-01] [API-04] [API-06] [RN-PED-10] Leitura BFF do comprovante do Pedido.
import 'server-only';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { components } from '@loja/contrato';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { lerCookie } from '@/lib/cookie';
import { exigirPapel } from '@/lib/dal';
import { retornoSeguro } from '@/lib/retorno';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

export type ComprovantePedidoSaida = components['schemas']['ComprovantePedidoSaida'];
export interface ComprovantePedido extends ComprovantePedidoSaida { cartaoBandeira?: string | null; cartaoUltimos4?: string | null; }
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'] as const;
const int0 = z.number().int().min(0);
const comprovanteSchema = z.object({
  loja: z.object({ razaoSocial: z.string(), cnpj: z.string(), endereco: z.string(), contatoEmail: z.string(), contatoTelefone: z.string() }),
  pedidoId: z.string(), numero: z.number().int(), criadoEm: z.string(), clienteNome: z.string(),
  status: z.enum(['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE', 'CANCELADO']),
  formaPagamento: z.enum(['PIX', 'CARTAO_CREDITO', 'BOLETO']), parcelas: z.number().int().min(1).max(12),
  subtotalCentavos: int0, descontoCupomCentavos: int0, cupomCodigo: z.string().nullable(), freteCentavos: int0, totalCentavos: int0, prazoEntregaDiasUteis: z.number().int().min(1),
  enderecoEntrega: z.object({ destinatario: z.string(), cep: z.string(), logradouro: z.string(), numero: z.string(), complemento: z.string().nullable(), bairro: z.string(), cidade: z.string(), uf: z.enum(UFS) }),
  itens: z.array(z.object({ id: z.string(), produtoId: z.string(), produtoNome: z.string(), produtoMarca: z.string(), quantidade: z.number().int().min(1), precoUnitarioOriginalCentavos: int0, precoUnitarioCentavos: int0, promocaoId: z.string().nullable(), descontoCupomCentavos: int0, totalCentavos: int0, pesoUnitarioGramas: int0 })),
  avisoGarantiaLegal: z.string(), avisoDireitoArrependimento: z.string(),
}) satisfies z.ZodType<ComprovantePedidoSaida>;

/** Carrega os dados do comprovante do Pedido do cliente autenticado (`no-store`). */
export async function obterComprovantePedido(pedidoId: string): Promise<ComprovantePedido | null> {
  const retorno = `/pedidos/${pedidoId}/comprovante`;
  await exigirPapel('CLIENTE', { retorno });
  if (!UUID_RE.test(pedidoId)) return null;
  const tokenAcesso = lerCookie(await cookies(), 'acesso');
  if (!tokenAcesso) redirect(`/sessao-expirada?retorno=${encodeURIComponent(retornoSeguro(retorno))}`);
  const cabecalhosEntrada = await headers();
  let c: ComprovantePedidoSaida;
  try {
    c = comprovanteSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/pedidos/{pedidoId}/comprovante', parametrosCaminho: { pedidoId }, cache: 'no-store', tokenAcesso, cabecalhosEntrada })).dados);
  } catch (erro) { tratarErroDeLeitura(erro, retorno); }
  if (c.formaPagamento !== 'CARTAO_CREDITO') return c;
  try {
    const pags = await requisitarApi({ metodo: 'get', caminho: '/pedidos/{pedidoId}/pagamentos', parametrosCaminho: { pedidoId }, cache: 'no-store', tokenAcesso, cabecalhosEntrada });
    const card = pags.dados.itens.find((p) => p.forma === 'CARTAO_CREDITO' && p.status === 'APROVADO') ?? pags.dados.itens.findLast((p) => p.forma === 'CARTAO_CREDITO' && Boolean(p.cartaoUltimos4));
    if (card?.cartaoUltimos4 && /^\d{4}$/.test(card.cartaoUltimos4)) return { ...c, cartaoUltimos4: card.cartaoUltimos4, cartaoBandeira: card.cartaoBandeira ?? null };
  } catch { /* Mantém o comprovante exibível se a consulta auxiliar falhar. */ }
  return c;
}
