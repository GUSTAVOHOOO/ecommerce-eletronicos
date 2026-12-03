// O proxy faz apenas uma checagem otimista; a API e a DAL decidem a autorização.
import { NextResponse, type NextRequest } from 'next/server';
import { renovarSessao } from '@/lib/auth';
import { ehApiError } from '@/lib/api-error';
import { apagarSessao, gravarSessao, lerSessao, nomesCookies } from '@/lib/cookie';
import { obterIpIngress } from '@/lib/ip-bff';
import { criarLimiteBff } from '@/lib/limite-requisicoes-bff';
import { retornoSeguro } from '@/lib/retorno';

const verificarLimite = criarLimiteBff();

const rotasPrivadas = [
  '/trocar-senha-obrigatoria',
  '/checkout',
  '/pedidos',
  '/lista-desejos',
  '/enderecos',
  '/avaliacoes',
  '/notificacoes',
  '/conta',
  '/admin',
  '/operacao',
  '/api/notificacoes/stream',
  '/api/admin',
];

function usaSessao(caminho: string): boolean {
  return rotasPrivadas.some((rota) => caminho === rota || caminho.startsWith(`${rota}/`));
}

// O conteúdo não verificado do JWT serve exclusivamente para antecipar a renovação.
function precisaRenovar(token: string | undefined): boolean {
  if (!token) return true;
  try {
    const partes = token.split('.');
    if (partes.length !== 3 || !partes[1]) return true;
    const payload: unknown = JSON.parse(Buffer.from(partes[1], 'base64url').toString('utf8'));
    if (!payload || typeof payload !== 'object' || !('exp' in payload)) return true;
    const exp = payload.exp;
    return typeof exp !== 'number' || !Number.isFinite(exp) || exp <= Date.now() / 1000 + 60;
  } catch {
    return true;
  }
}

// [PROD-03] [RNF-SEG-19] CSP imposta por requisição com nonce em script-src; style-src 'unsafe-inline' cobre next/image, barras dinâmicas e portais Base UI.
function montarPoliticaCsp(nonce: string): string {
  const evalDev = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : '';
  return [
    "default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${evalDev}`,
    "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'",
    "connect-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; ');
}

function login(request: NextRequest, expirou: boolean, csp: string): NextResponse {
  const url = new URL('/login', process.env.APP_BASE_URL);
  if (expirou) url.searchParams.set('expirou', '1');
  url.searchParams.set(
    'retorno',
    retornoSeguro(request.nextUrl.pathname + request.nextUrl.search),
  );
  const status = request.method === 'GET' || request.method === 'HEAD' ? 307 : 303;
  const response = NextResponse.redirect(url, status);
  response.headers.set('Cache-Control', 'no-store');
  response.headers.set('Content-Security-Policy', csp);
  if (expirou) apagarSessao(response.cookies);
  return response;
}

export async function proxy(request: NextRequest) {
  const ip = obterIpIngress(process.env.BFF_TRUST_INGRESS_CLIENT_IP === 'true', request.headers);
  const segundos = ip ? verificarLimite(ip) : undefined;
  if (segundos !== undefined) {
    const correlationId = crypto.randomUUID();
    return NextResponse.json(
      {
        type: 'https://api.loja-eletronicos.local/erros/limite-requisicoes-excedido',
        title: 'Limite de requisições excedido',
        status: 429,
        detail: 'Aguarde o intervalo informado antes de tentar novamente.',
        instance: request.nextUrl.pathname,
        correlationId,
        codigo: 'LIMITE_REQUISICOES_EXCEDIDO',
      },
      {
        status: 429,
        headers: {
          'Cache-Control': 'no-store',
          'Content-Type': 'application/problem+json',
          'Retry-After': String(segundos),
          'X-Correlation-Id': correlationId,
        },
      },
    );
  }
  if (
    request.nextUrl.pathname.startsWith('/imagens/') ||
    request.headers.has('next-router-prefetch') ||
    request.headers.get('purpose') === 'prefetch'
  ) {
    return NextResponse.next();
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const csp = montarPoliticaCsp(nonce);
  const sessao = lerSessao(request.cookies);
  let renovada: Awaited<ReturnType<typeof renovarSessao>> | undefined;

  if (usaSessao(request.nextUrl.pathname)) {
    if (!sessao.accessToken && !sessao.refreshToken) return login(request, false, csp);
    if (precisaRenovar(sessao.accessToken) && sessao.refreshToken) {
      try {
        renovada = await renovarSessao(sessao.refreshToken, request.headers);
      } catch (erro) {
        if (ehApiError(erro) && erro.status === 401) return login(request, true, csp);
        if (ehApiError(erro) && erro.status === 429) {
          const headers = new Headers({ 'Cache-Control': 'no-store', 'Content-Security-Policy': csp });
          if (erro.retryAfterSegundos !== undefined) {
            headers.set('Retry-After', String(erro.retryAfterSegundos));
          }
          return new NextResponse('Muitas requisições. Aguarde antes de tentar novamente.', {
            status: 429,
            headers,
          });
        }
        return new NextResponse('Não foi possível verificar sua sessão. Tente novamente.', {
          status: 503,
          headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8', 'Content-Security-Policy': csp },
        });
      }
    }
  }

  if (renovada) {
    const nomes = nomesCookies();
    request.cookies.set(nomes.acesso, renovada.accessToken);
    request.cookies.set(nomes.renovacao, renovada.refreshToken);
  }
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  if (renovada) {
    gravarSessao(response.cookies, renovada);
    response.headers.set('Cache-Control', 'no-store');
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
