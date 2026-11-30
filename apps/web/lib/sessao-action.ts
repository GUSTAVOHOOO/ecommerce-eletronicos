// [API-12] [API-13] [AUTH-05] [AUTH-12] Renovação reativa (401) e log seguro em Server Actions.
import 'server-only';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ehApiError } from '@/lib/api-error';
import { renovarSessao } from '@/lib/auth';
import { apagarSessao, gravarSessao, lerSessao, type EscritorCookies } from '@/lib/cookie';
import { retornoSeguro } from '@/lib/retorno';

export interface ContextoAcaoAutenticada {
  tokenAcesso: string;
  cabecalhosEntrada: Headers;
  store: Awaited<ReturnType<typeof cookies>>;
}
export type ResultadoExecucaoSessao<T> = { ok: true; dados: T } | { ok: false; erro: unknown };

const urlLoginExpirada = (retorno?: string) =>
  retorno ? `/login?expirou=1&retorno=${encodeURIComponent(retornoSeguro(retorno))}` : '/login?expirou=1';

function destino403(erro: unknown): string | undefined {
  if (!ehApiError(erro) || erro.status !== 403) return undefined;
  if (erro.codigo === 'TROCA_SENHA_OBRIGATORIA') return '/trocar-senha-obrigatoria';
  if (erro.codigo === 'EMAIL_NAO_VERIFICADO') return '/verificar-email?pendente=1';
  return '/acesso-negado';
}

/** [API-13] Registra falhas inesperadas de API/rede no servidor sem expor dados sensíveis. */
export function registrarErroInesperado(acao: string, erro: unknown): void {
  if (!ehApiError(erro)) {
    console.error('[bff]', { acao, erro: erro instanceof Error ? erro.name : 'ErroDesconhecido' });
    return;
  }
  if (erro.status >= 500 || erro.status === 0 || (erro.status === 400 && erro.erros.length === 0)) {
    console.error('[bff]', { acao, status: erro.status, codigo: erro.codigo, correlationId: erro.correlationId });
  }
}

async function tentarRenovar(refreshToken: string, cabecalhosEntrada: Headers, store: EscritorCookies) {
  try {
    const renovada = await renovarSessao(refreshToken, cabecalhosEntrada);
    gravarSessao(store, renovada);
    return { ok: true as const, tokenAcesso: renovada.accessToken };
  } catch (erro) {
    return { ok: false as const, erro, expirada: ehApiError(erro) && erro.status === 401 };
  }
}

async function renovarOuFalhar(
  refreshToken: string,
  cabecalhosEntrada: Headers,
  store: EscritorCookies,
  opcoes: { acao: string; retorno?: string },
): Promise<{ ok: true; tokenAcesso: string } | { ok: false; erro: unknown }> {
  const renov = await tentarRenovar(refreshToken, cabecalhosEntrada, store);
  if (renov.ok) return renov;
  if (renov.expirada) {
    apagarSessao(store);
    redirect(urlLoginExpirada(opcoes.retorno));
  }
  registrarErroInesperado(opcoes.acao, renov.erro);
  return { ok: false, erro: renov.erro };
}

export async function executarAcaoComSessao<T>(
  opcoes: { acao: string; retorno?: string },
  operacao: (ctx: ContextoAcaoAutenticada) => Promise<T>,
): Promise<ResultadoExecucaoSessao<T>> {
  const store = await cookies();
  const cabecalhosEntrada = await headers();
  const sessao = lerSessao(store);
  let tokenAcesso = sessao.accessToken;
  let jaRenovou = false;

  if (!tokenAcesso) {
    if (!sessao.refreshToken) { apagarSessao(store); redirect(urlLoginExpirada(opcoes.retorno)); }
    const renov = await renovarOuFalhar(sessao.refreshToken, cabecalhosEntrada, store, opcoes);
    if (!renov.ok) return renov;
    tokenAcesso = renov.tokenAcesso;
    jaRenovou = true;
  }

  let erroFinal: unknown;
  try {
    return { ok: true, dados: await operacao({ tokenAcesso, cabecalhosEntrada, store }) };
  } catch (erro) {
    erroFinal = erro;
  }

  if (!jaRenovou && ehApiError(erroFinal) && erroFinal.status === 401 && erroFinal.codigo === 'NAO_AUTENTICADO' && sessao.refreshToken) {
    const renov = await renovarOuFalhar(sessao.refreshToken, cabecalhosEntrada, store, opcoes);
    if (!renov.ok) return renov;
    try {
      return { ok: true, dados: await operacao({ tokenAcesso: renov.tokenAcesso, cabecalhosEntrada, store }) };
    } catch (erroRepeticao) {
      erroFinal = erroRepeticao;
    }
  }

  if (ehApiError(erroFinal) && erroFinal.status === 401 && erroFinal.codigo !== 'CREDENCIAIS_INVALIDAS') {
    apagarSessao(store);
    redirect(urlLoginExpirada(opcoes.retorno));
  }
  const destino = destino403(erroFinal);
  if (destino) redirect(destino);

  registrarErroInesperado(opcoes.acao, erroFinal);
  return { ok: false, erro: erroFinal };
}
