import { notFound, redirect } from 'next/navigation';
import { ApiError } from '@/lib/api-error';
import { retornoSeguro } from '@/lib/retorno';

/**
 * Aplica o destino de erros esperado durante leituras em Server Components:
 * 401 encerra a sessão, 403 encaminha conforme o código e 404 usa a tela notFound.
 * Erros restantes são relançados para o `error.tsx` preservar o retry da tela.
 */
export function tratarErroDeLeitura(erro: unknown, rotaAtual?: string): never {
  if (erro instanceof ApiError) {
    if (erro.status === 404) notFound();

    if (erro.status === 401) {
      const retorno = retornoSeguro(rotaAtual, '/');
      redirect(`/sessao-expirada?retorno=${encodeURIComponent(retorno)}`);
    }

    if (erro.status === 403) {
      if (erro.codigo === 'TROCA_SENHA_OBRIGATORIA') redirect('/trocar-senha-obrigatoria');
      if (erro.codigo === 'EMAIL_NAO_VERIFICADO') redirect('/verificar-email?pendente=1');
      redirect('/acesso-negado');
    }
  }

  throw erro;
}
