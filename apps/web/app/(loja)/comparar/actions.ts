'use server';
import { z } from 'zod';
import { compararProdutos } from '@/lib/catalogo-detalhe';
import { ApiError } from '@/lib/api-error';
export async function carregarComparacao(ids: string[]) {
  const validacao = z
    .array(z.uuid())
    .min(2)
    .max(4)
    .refine((v) => new Set(v).size === v.length)
    .safeParse(ids);
  if (!validacao.success) return { erro: 'Selecione de 2 a 4 produtos diferentes.' };
  try {
    return { dados: await compararProdutos(validacao.data) };
  } catch (e) {
    return {
      erro:
        e instanceof ApiError && e.status === 422
          ? 'Escolha produtos da mesma categoria.'
          : 'Não foi possível carregar a comparação. Tente novamente.',
    };
  }
}
