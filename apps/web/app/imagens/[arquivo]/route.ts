import { NextResponse, type NextRequest } from 'next/server';
import { requisitarBinarioApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';

const ARQUIVO_WEBP_VALIDO =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\.webp$/;
const HEADERS_ERRO = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

function respostaErro(status: number, headersExtras?: Record<string, string>): NextResponse {
  return new NextResponse(null, { status, headers: { ...HEADERS_ERRO, ...headersExtras } });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ arquivo: string }> },
): Promise<NextResponse> {
  const { arquivo } = await context.params;
  if (!ARQUIVO_WEBP_VALIDO.test(arquivo)) return respostaErro(400);

  try {
    const { resposta, correlationId } = await requisitarBinarioApi({
      metodo: 'get',
      caminho: '/imagens/{arquivo}',
      parametrosCaminho: { arquivo },
      cache: 'force-cache',
      accept: 'image/webp, application/problem+json;q=0.9',
      signal: request.signal,
      cabecalhosEntrada: request.headers,
    });

    const headers = new Headers({
      'Content-Type': 'image/webp',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'X-Correlation-Id': correlationId,
    });
    const tamanho = resposta.headers.get('content-length');
    if (tamanho && /^\d+$/.test(tamanho)) headers.set('Content-Length', tamanho);

    return new NextResponse(resposta.body ?? (await resposta.arrayBuffer()), { status: 200, headers });
  } catch (erro) {
    if (ehApiError(erro)) {
      if (erro.status === 404 || erro.status === 400 || erro.status === 503) return respostaErro(erro.status);
      if (erro.status === 429) {
        return respostaErro(429, erro.retryAfterSegundos !== undefined ? { 'Retry-After': String(erro.retryAfterSegundos) } : undefined);
      }
    }
    return respostaErro(502);
  }
}
