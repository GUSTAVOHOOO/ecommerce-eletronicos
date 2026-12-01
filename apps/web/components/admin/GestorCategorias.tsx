'use client';
import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { FolderTree, Pencil, Plus, Trash2 } from 'lucide-react';
import { atualizarCategoriaAdmin, criarCategoriaAdmin, excluirCategoriaAdmin, type ResultadoCategoriaAdmin } from '@/app/(admin)/admin/categorias/actions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { CategoriaAdminSaida, SubcategoriaAdminSaida } from '@/lib/admin-catalogo';
import { atualizarCategoriaAdminSchema, criarCategoriaAdminSchema, type AtualizarCategoriaAdminDados, type AtualizarCategoriaAdminForm, type CriarCategoriaAdminDados, type CriarCategoriaAdminForm } from '@/lib/schemas/admin-catalogo';

type ItemEditavel = Pick<CategoriaAdminSaida, 'id' | 'nome' | 'ordem' | 'nivel'>;
const cmp = <T extends { ordem: number; nome: string }>(a: T, b: T) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR');
const ordenar = (itens: CategoriaAdminSaida[]): CategoriaAdminSaida[] => itens.map((c) => ({ ...c, subcategorias: [...c.subcategorias].sort(cmp) })).sort(cmp);
const inserir = (l: CategoriaAdminSaida[], c: CategoriaAdminSaida) => !c.categoriaPaiId ? ordenar([...l, c]) : ordenar(l.map((p) => (p.id === c.categoriaPaiId ? { ...p, subcategorias: [...p.subcategorias, { id: c.id, categoriaPaiId: c.categoriaPaiId, nivel: 2, nome: c.nome, slug: c.slug, ordem: c.ordem, totalProdutos: c.totalProdutos }] } : p)));
const atualizar = (l: CategoriaAdminSaida[], u: CategoriaAdminSaida) => u.nivel === 1 ? ordenar(l.map((p) => (p.id === u.id ? { ...u, subcategorias: u.subcategorias.length > 0 ? u.subcategorias : p.subcategorias } : p))) : ordenar(l.map((p) => (p.id === u.categoriaPaiId ? { ...p, subcategorias: p.subcategorias.map((s) => (s.id === u.id ? { ...s, nome: u.nome, slug: u.slug, ordem: u.ordem, totalProdutos: u.totalProdutos } : s)) } : p)));
const remover = (l: CategoriaAdminSaida[], id: string) => ordenar(l.filter((c) => c.id !== id).map((c) => ({ ...c, subcategorias: c.subcategorias.filter((s) => s.id !== id) })));
const aplicarErros = <T extends Record<string, unknown>>(res: ResultadoCategoriaAdmin, campos: readonly (keyof T & string)[], setError: ReturnType<typeof useForm<T>>['setError']) => {
  if (res.ok) return;
  for (const c of campos) { const m = res.errors?.[c]?.[0]; if (m) setError(c as never, { type: 'server', message: m }); }
  if (res.erro && !campos.some((c) => res.errors?.[c]?.[0])) setError('root' as never, { type: 'server', message: res.erro });
};

function FormEditarCategoria({ item, aoSalvar, aoCancelar }: { item: ItemEditavel; aoSalvar: (c: CategoriaAdminSaida) => void; aoCancelar: () => void }) {
  const { register, handleSubmit, setError, clearErrors, formState: { errors, isSubmitting } } = useForm<AtualizarCategoriaAdminForm, unknown, AtualizarCategoriaAdminDados>({ resolver: zodResolver(atualizarCategoriaAdminSchema), defaultValues: { nome: item.nome, ordem: item.ordem } });
  const enviar = async (d: AtualizarCategoriaAdminDados) => { clearErrors(); const res = await atualizarCategoriaAdmin(item.id, d); if (res.ok && res.categoria) return aoSalvar(res.categoria); aplicarErros(res, ['nome', 'ordem'], setError); };
  return (
    <Card className="border-l-4 border-primary"><CardHeader><h2 className="text-base font-semibold">Editar {item.nivel === 1 ? 'Categoria (Nível 1)' : 'Subcategoria (Nível 2)'}: {item.nome}</h2></CardHeader><CardContent>
      <form onSubmit={handleSubmit(enviar)} noValidate className="grid gap-3 sm:grid-cols-12">
        {errors.root?.message && <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive sm:col-span-12">{errors.root.message}</p>}
        <div className="space-y-1 sm:col-span-7"><label htmlFor="cat-edit-nome" className="text-sm font-medium">Nome</label><Input id="cat-edit-nome" aria-invalid={!!errors.nome} aria-describedby={errors.nome ? 'cat-edit-nome-erro' : undefined} {...register('nome')} />{errors.nome && <p id="cat-edit-nome-erro" role="alert" className="text-sm text-destructive">{errors.nome.message}</p>}</div>
        <div className="space-y-1 sm:col-span-2"><label htmlFor="cat-edit-ordem" className="text-sm font-medium">Ordem</label><Input id="cat-edit-ordem" type="number" min={0} step={1} aria-invalid={!!errors.ordem} aria-describedby={errors.ordem ? 'cat-edit-ordem-erro' : undefined} {...register('ordem', { valueAsNumber: true })} />{errors.ordem && <p id="cat-edit-ordem-erro" role="alert" className="text-sm text-destructive">{errors.ordem.message}</p>}</div>
        <div className="flex items-end gap-2 sm:col-span-3"><Button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Salvando...' : 'Salvar'}</Button><Button type="button" variant="outline" disabled={isSubmitting} onClick={aoCancelar}>Cancelar</Button></div>
      </form>
    </CardContent></Card>
  );
}

export function GestorCategorias({ categoriasIniciais }: { categoriasIniciais: CategoriaAdminSaida[] }) {
  const [categorias, setCategorias] = useState(() => ordenar(categoriasIniciais)), [editando, setEditando] = useState<ItemEditavel | null>(null);
  const [confirmandoId, setConfirmandoId] = useState<string | null>(null), [aviso, setAviso] = useState<string>(), [erroExclusao, setErroExclusao] = useState<string>(), [excluindo, iniciarExclusao] = useTransition();
  const { register, handleSubmit, reset, setValue, setError, clearErrors, formState: { errors, isSubmitting } } = useForm<CriarCategoriaAdminForm, unknown, CriarCategoriaAdminDados>({ resolver: zodResolver(criarCategoriaAdminSchema), defaultValues: { nome: '', categoriaPaiId: '', ordem: 0 } });
  const paisNivel1 = categorias.filter((c) => c.nivel === 1);

  async function criar(d: CriarCategoriaAdminDados) {
    clearErrors(); setAviso(undefined); setErroExclusao(undefined);
    if (d.categoriaPaiId && !paisNivel1.some((p) => p.id === d.categoriaPaiId)) return setError('categoriaPaiId', { message: 'Subcategorias não podem conter outras subcategorias (limite de 2 níveis).' });
    const res = await criarCategoriaAdmin(d);
    if (res.ok && res.categoria) { setCategorias((a) => inserir(a, res.categoria!)); reset({ nome: '', categoriaPaiId: '', ordem: 0 }); return setAviso(`Categoria "${res.categoria.nome}" criada com sucesso.`); }
    aplicarErros(res, ['nome', 'categoriaPaiId', 'ordem'], setError);
  }
  const excluir = (item: { id: string; nome: string }) => {
    clearErrors(); setAviso(undefined); setErroExclusao(undefined);
    iniciarExclusao(async () => {
      const res = await excluirCategoriaAdmin(item.id); setConfirmandoId(null);
      if (!res.ok) return setErroExclusao(res.erro ?? 'Não foi possível excluir a categoria.');
      setCategorias((a) => remover(a, item.id)); if (editando?.id === item.id) setEditando(null); setAviso(`Categoria "${item.nome}" excluída com sucesso.`);
    });
  };
  const acoes = (item: ItemEditavel) => (
    <div className="flex flex-wrap items-center gap-2">
      {item.nivel === 1 && <Button type="button" variant="outline" size="sm" onClick={() => { setValue('categoriaPaiId', item.id); document.getElementById('cat-nome')?.focus(); }}><Plus aria-hidden="true" />Subcategoria</Button>}
      <Button type="button" variant="outline" size="sm" aria-label={`Editar ${item.nome}`} onClick={() => { setAviso(undefined); setErroExclusao(undefined); setEditando(item); }}><Pencil aria-hidden="true" />Editar</Button>
      {confirmandoId === item.id ? <><Button type="button" variant="destructive" size="sm" disabled={excluindo} aria-label={`Confirmar exclusão de ${item.nome}`} onClick={() => excluir(item)}>{excluindo ? 'Excluindo...' : 'Confirmar exclusão'}</Button><Button type="button" variant="outline" size="sm" disabled={excluindo} onClick={() => setConfirmandoId(null)}>Cancelar</Button></>
        : <Button type="button" variant="outline" size="sm" aria-label={`Excluir ${item.nome}`} onClick={() => setConfirmandoId(item.id)}><Trash2 aria-hidden="true" />Excluir</Button>}
    </div>
  );

  return (
    <div className="space-y-6">
      {aviso && <p role="status" aria-live="polite" className="rounded-lg bg-success-soft p-3 text-sm text-success">{aviso}</p>}
      {erroExclusao && <p role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm text-destructive">{erroExclusao}</p>}
      <Card><CardHeader><h2 className="text-base font-semibold">Nova Categoria ou Subcategoria</h2></CardHeader><CardContent><form onSubmit={handleSubmit(criar)} noValidate className="grid gap-3 md:grid-cols-12">
        {errors.root?.message && <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive md:col-span-12">{errors.root.message}</p>}
        <div className="space-y-1 md:col-span-5"><label htmlFor="cat-nome" className="text-sm font-medium">Nome</label><Input id="cat-nome" placeholder="Ex.: Notebooks" aria-invalid={!!errors.nome} aria-describedby={errors.nome ? 'cat-nome-erro' : undefined} {...register('nome')} />{errors.nome && <p id="cat-nome-erro" role="alert" className="text-sm text-destructive">{errors.nome.message}</p>}</div>
        <div className="space-y-1 md:col-span-4"><label htmlFor="cat-pai" className="text-sm font-medium">Categoria pai (opcional)</label><select id="cat-pai" aria-invalid={!!errors.categoriaPaiId} aria-describedby={errors.categoriaPaiId ? 'cat-pai-erro' : undefined} className="min-h-12 w-full rounded-lg border border-input bg-card px-3 py-2 text-base text-foreground aria-invalid:border-destructive" {...register('categoriaPaiId')}><option value="">Nenhuma (Categoria nível 1)</option>{paisNivel1.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>{errors.categoriaPaiId && <p id="cat-pai-erro" role="alert" className="text-sm text-destructive">{errors.categoriaPaiId.message}</p>}</div>
        <div className="space-y-1 md:col-span-1"><label htmlFor="cat-ordem" className="text-sm font-medium">Ordem</label><Input id="cat-ordem" type="number" min={0} step={1} aria-invalid={!!errors.ordem} aria-describedby={errors.ordem ? 'cat-ordem-erro' : undefined} {...register('ordem', { valueAsNumber: true })} />{errors.ordem && <p id="cat-ordem-erro" role="alert" className="text-sm text-destructive">{errors.ordem.message}</p>}</div>
        <div className="flex items-end md:col-span-2"><Button type="submit" className="w-full" disabled={isSubmitting}>{isSubmitting ? 'Criando...' : 'Criar categoria'}</Button></div>
      </form></CardContent></Card>
      {editando && <FormEditarCategoria key={editando.id} item={editando} aoCancelar={() => setEditando(null)} aoSalvar={(u) => { setCategorias((a) => atualizar(a, u)); setEditando(null); setAviso(`Categoria "${u.nome}" atualizada com sucesso.`); }} />}
      <section aria-labelledby="h-arvore-categorias" className="space-y-3"><h2 id="h-arvore-categorias" className="text-lg font-semibold text-foreground">Árvore de Categorias</h2>
        {categorias.length === 0 ? <Card><CardContent className="flex flex-col items-center gap-2 py-8 text-center"><FolderTree aria-hidden="true" className="size-6 text-muted-foreground" /><p className="text-sm text-muted-foreground">Nenhuma categoria cadastrada.</p></CardContent></Card> : (
          <ul aria-label="Lista de categorias" className="space-y-3">{categorias.map((cat) => (
            <li key={cat.id} className="rounded-xl bg-card p-4 shadow-hairline">
              <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-base font-semibold text-foreground">{cat.nome} <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">Nível 1</span></p><p className="num mt-0.5 text-xs text-muted-foreground">Ordem {cat.ordem} · {cat.subcategorias.length} subcategoria(s) · {cat.totalProdutos} produto(s){cat.subcategorias.length === 0 && cat.totalProdutos === 0 ? ' · Vazia' : ''}</p></div>{acoes(cat)}</div>
              {cat.subcategorias.length > 0 && <ul aria-label={`Subcategorias de ${cat.nome}`} className="mt-3 space-y-2 border-l-2 border-border pl-4">{cat.subcategorias.map((sub: SubcategoriaAdminSaida) => (
                <li key={sub.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background p-3"><div><p className="text-sm font-semibold text-foreground">{sub.nome} <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">Nível 2</span></p><p className="num text-xs text-muted-foreground">Ordem {sub.ordem} · {sub.totalProdutos} produto(s){sub.totalProdutos === 0 ? ' · Vazia' : ''}</p></div>{acoes(sub)}</li>
              ))}</ul>}
            </li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}
