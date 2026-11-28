'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { encerrarSessao, renovarSessao } from '@/lib/auth';
import { apagarSessao, lerSessao } from '@/lib/cookie';

export async function sair(): Promise<never> {
  const store = await cookies();
  try {
    const { accessToken, refreshToken } = lerSessao(store);
    if (refreshToken) {
      const entrada = await headers();
      const sessao = accessToken
        ? { accessToken, refreshToken }
        : await renovarSessao(refreshToken, entrada);
      await encerrarSessao(sessao.refreshToken, sessao.accessToken, entrada);
    }
  } catch {
    // A saída local continua disponível quando a API está indisponível.
  } finally {
    apagarSessao(store);
  }
  redirect('/');
}
