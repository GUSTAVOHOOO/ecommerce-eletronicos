'use server';
import { headers } from 'next/headers';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { cepSchema } from '@/lib/schemas/endereco';

const freteEntradaSchema = z.object({ produtoId: z.uuid('Produto inválido.'), cep: cepSchema, quantidade: z.coerce.number().int().min(1).max(50).default(1) });
const freteSaidaSchema = z.object({ cep: z.string(), regiaoFreteDigito: z.string(), pesoTotalGramas: z.number().int().min(1), valorCentavos: z.number().int().min(0), freteGratis: z.boolean(), prazoEntregaDiasUteis: z.number().int().min(1), faltaParaFreteGratisCentavos: z.number().int().min(0) });
export type CalculoFreteDados = z.output<typeof freteSaidaSchema>;
export type ResultadoFrete = { ok: true; dados: CalculoFreteDados } | { ok: false; erro?: string; errors?: Record<string, string[]> };

export async function calcularFreteProduto(entrada: unknown): Promise<ResultadoFrete> {
  const validado = freteEntradaSchema.safeParse(entrada); // [FORM-17]
  if (!validado.success) return { ok: false, errors: z.flattenError(validado.error).fieldErrors }; // [FORM-18]
  try {
    const res = await requisitarApi({ metodo: 'post', caminho: '/frete/calcular', cabecalhosEntrada: await headers(), cache: 'no-store', corpo: { cep: validado.data.cep, itens: [{ produtoId: validado.data.produtoId, quantidade: validado.data.quantidade }] } });
    return { ok: true, dados: freteSaidaSchema.parse(res.dados) }; // [API-04]
  } catch (erro) {
    const r = resultadoDeErro(erro); // [API-18]
    if (ehApiError(erro) && erro.status === 503) return { ok: false, erro: erro.codigo === 'SERVICO_CEP_INDISPONIVEL' ? (r.erro ?? MENSAGEM_ERRO_GERAL) : 'Serviço de cálculo de frete temporariamente indisponível. Tente novamente em instantes.' };
    return { ok: false, erro: r.erro ?? (r.errors ? undefined : MENSAGEM_ERRO_GERAL), errors: r.errors };
  }
}
