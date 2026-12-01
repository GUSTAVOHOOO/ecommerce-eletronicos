import type { Metadata } from 'next';
import Link from 'next/link';
import { FormProduto } from '@/components/admin/FormProduto';
import { listarCategoriasAdmin } from '@/lib/admin-catalogo';
import { exigirPapel } from '@/lib/dal';
import { criarProdutoAdmin } from '../actions';

export const metadata: Metadata = { title: 'Novo produto — Painel do Administrador', description: 'Cadastro de novo produto no catálogo da Volt Eletrônicos.' };

export default async function NovoProdutoAdminPage() {
  await exigirPapel('ADMINISTRADOR', { retorno: '/admin/produtos/novo' });
  const { itens } = await listarCategoriasAdmin('/admin/produtos/novo');
  return <div className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-2"><div><h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Novo produto</h1><p className="mt-1 text-sm text-muted-foreground">O produto começa desativado e com estoque zero (UC-ADM-02).</p></div><Link href="/admin/produtos" prefetch={false} className="tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium text-foreground hover:bg-muted">Voltar para produtos</Link></div><FormProduto categorias={itens} aoEnviar={criarProdutoAdmin} /></div>;
}