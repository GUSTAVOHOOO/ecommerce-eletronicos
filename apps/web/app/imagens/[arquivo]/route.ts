import { obterEnv } from '@/lib/env';

const arquivoValido = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/i;
const limite = 5 * 1024 * 1024;
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ arquivo: string }> },
) {
  const { arquivo } = await params;
  if (!arquivoValido.test(arquivo)) return new Response(null, { status: 404 });
  try {
    const resposta = await fetch(
      `${obterEnv().API_BASE_URL.replace(/\/+$/, '')}/imagens/${arquivo}`,
      { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000) },
    );
    if (!resposta.ok) return new Response(null, { status: resposta.status === 404 ? 404 : 502 });
    if (
      resposta.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'image/webp' ||
      Number(resposta.headers.get('content-length')) > limite ||
      !resposta.body
    )
      return new Response(null, { status: 502 });
    const reader = resposta.body.getReader();
    const partes: Uint8Array[] = [];
    let tamanho = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        tamanho += value.byteLength;
        if (tamanho > limite) {
          await reader.cancel();
          return new Response(null, { status: 502 });
        }
        partes.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const bytes = new Uint8Array(tamanho);
    let offset = 0;
    for (const parte of partes) {
      bytes.set(parte, offset);
      offset += parte.byteLength;
    }
    return new Response(bytes, {
      headers: {
        'Content-Type': 'image/webp',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return new Response(null, { status: 502 });
  }
}
