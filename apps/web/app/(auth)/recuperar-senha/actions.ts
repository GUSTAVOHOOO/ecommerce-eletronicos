'use server';
import { headers } from 'next/headers';
import { requisitarApi } from '@/lib/api';
import { resultadoDeErro } from '@/lib/erros-api';
import { emailSchema, redefinicaoSchema } from '@/lib/schemas/cadastro-recuperacao';
export async function solicitarRecuperacao(entrada: unknown) {
  const v = emailSchema.safeParse(entrada);
  if (!v.success) return { errors: v.error.flatten().fieldErrors };
  try {
    await requisitarApi({
      metodo: 'post',
      caminho: '/auth/recuperacao-senha',
      corpo: v.data,
      cache: 'no-store',
      cabecalhosEntrada: await headers(),
    });
    return { ok: true };
  } catch (e) {
    const r = resultadoDeErro(e);
    return { erro: r.erro, errors: r.errors };
  }
}
export async function redefinirSenha(entrada: unknown) {
  const v = redefinicaoSchema.safeParse(entrada);
  if (!v.success) return { errors: v.error.flatten().fieldErrors };
  try {
    await requisitarApi({
      metodo: 'post',
      caminho: '/auth/recuperacao-senha/confirmacao',
      corpo: { token: v.data.token, novaSenha: v.data.novaSenha },
      cache: 'no-store',
      cabecalhosEntrada: await headers(),
    });
    return { ok: true };
  } catch (e) {
    const r = resultadoDeErro(e, { contexto: 'novaSenha' });
    return { erro: r.erro, errors: r.errors };
  }
}
