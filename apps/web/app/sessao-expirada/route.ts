import { NextResponse, type NextRequest } from 'next/server';
import { apagarSessao } from '@/lib/cookie';
import { retornoSeguro } from '@/lib/retorno';

export function GET(request: NextRequest) {
  const destino = new URL('/login', process.env.APP_BASE_URL);
  destino.searchParams.set('expirou', '1');
  destino.searchParams.set('retorno', retornoSeguro(request.nextUrl.searchParams.get('retorno')));
  const response = NextResponse.redirect(destino, 303);
  response.headers.set('Cache-Control', 'no-store');
  apagarSessao(response.cookies);
  return response;
}
