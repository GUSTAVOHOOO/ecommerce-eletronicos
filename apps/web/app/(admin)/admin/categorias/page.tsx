import type { Metadata } from 'next';
import { GestorCategorias } from '@/components/admin/GestorCategorias';
import { listarCategoriasAdmin } from '@/lib/admin-catalogo';
import { exigirPapel } from '@/lib/dal';

export const metadata: Metadata = { title: 'Categorias — Painel do Administrador', description: 'Organize categorias e subcategorias em até 2 níveis (UC-ADM-01).' };

export default async function AdminCategoriasPage() {
  await exigirPapel('ADMINISTRADOR', { retorno: '/admin/categorias' });
  const { itens } = await listarCategoriasAdmin('/admin/categorias');
  return (<div className="space-y-6"><div><h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Categorias e Subcategorias</h1><p className="mt-1 text-sm text-muted-foreground">Árvore de até 2 níveis (RN-CAT-01). A exclusão exige que a categoria esteja vazia, contando produtos desativados.</p></div><GestorCategorias categoriasIniciais={itens} /></div>);
}
