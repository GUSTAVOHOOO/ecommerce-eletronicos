import type { MetadataRoute } from 'next';
import { requisitarApi } from '@/lib/api';

export const dynamic = 'force-dynamic';

function resolverBaseUrl(): string {
  try {
    const u = new URL(process.env.APP_BASE_URL?.trim() ?? '');
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.origin;
  } catch { /* fallback seguro */ }
  return 'http://127.0.0.1:3000';
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = resolverBaseUrl();
  const caminhos = new Set<string>(['/', '/busca', '/comparar', '/contato']);
  const [resCat, resProd] = await Promise.allSettled([
    requisitarApi({ metodo: 'get', caminho: '/categorias', next: { revalidate: 300, tags: ['categorias'] } }),
    requisitarApi({ metodo: 'get', caminho: '/produtos', consulta: { page: 1, size: 50 }, next: { revalidate: 60, tags: ['catalogo'] } }),
  ]);
  if (resCat.status === 'fulfilled' && Array.isArray(resCat.value.dados?.itens)) {
    for (const cat of resCat.value.dados.itens) {
      caminhos.add(`/categorias/${encodeURIComponent(cat.slug)}`);
      for (const sub of cat.subcategorias) caminhos.add(`/categorias/${encodeURIComponent(sub.slug)}`);
    }
  }
  if (resProd.status === 'fulfilled' && Array.isArray(resProd.value.dados?.itens)) {
    for (const prod of resProd.value.dados.itens) caminhos.add(`/produtos/${encodeURIComponent(prod.slug)}`);
  }
  return [...caminhos].map((caminho) => ({ url: `${baseUrl}${caminho}`, changeFrequency: caminho === '/' ? 'daily' : 'weekly', priority: caminho === '/' ? 1 : caminho === '/contato' ? 0.5 : 0.8 }));
}
