'use server';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { freteSchema } from '@/lib/catalogo-detalhe';
export type EstadoFrete = { erro?: string; resultado?: z.infer<typeof freteSchema> };
export async function calcularFrete(_anterior: EstadoFrete, form: FormData): Promise<EstadoFrete> {
  const entrada = z
    .object({ cep: z.string().regex(/^\d{5}-?\d{3}$/), produtoId: z.uuid() })
    .safeParse({ cep: form.get('cep'), produtoId: form.get('produtoId') });
  if (!entrada.success) return { erro: 'Informe um CEP válido com 8 dígitos.' };
  try {
    const resposta = await requisitarApi({
      caminho: '/frete/calcular',
      metodo: 'post',
      corpo: {
        cep: entrada.data.cep.replace('-', ''),
        itens: [{ produtoId: entrada.data.produtoId, quantidade: 1 }],
      },
      cache: 'no-store',
    });
    return { resultado: freteSchema.parse(resposta.dados) };
  } catch {
    return { erro: 'Não foi possível calcular o frete. Confira o CEP e tente novamente.' };
  }
}
