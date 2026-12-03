import type { MetadataRoute } from 'next';

export const dynamic = 'force-dynamic';

const ROTAS_PRIVADAS = ['/admin', '/operacao', '/conta', '/enderecos', '/pedidos', '/lista-desejos', '/avaliacoes', '/notificacoes', '/checkout', '/api', '/trocar-senha-obrigatoria'];

function resolverBaseUrl(): string {
  try {
    const u = new URL(process.env.APP_BASE_URL?.trim() ?? '');
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.origin;
  } catch { /* fallback seguro */ }
  return 'http://127.0.0.1:3000';
}

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: '/', disallow: ROTAS_PRIVADAS }, sitemap: `${resolverBaseUrl()}/sitemap.xml` };
}
