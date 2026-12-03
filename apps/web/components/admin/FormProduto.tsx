'use client';
// [UC-ADM-02] [RN-CAT-02..09] [D-31] [D-32] Formulário RHF + Zod 4 reutilizável entre /novo e /[id].
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2 } from 'lucide-react';
import { type ComponentProps, useState, useTransition } from 'react';
import { type RegisterOptions, useFieldArray, useForm } from 'react-hook-form';
import { criarProdutoAdmin } from '@/app/(admin)/admin/produtos/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { CategoriaAdminSaida, ProdutoAdminSaida } from '@/lib/admin-catalogo';
import { ESTOQUE_MINIMO_PADRAO, MAX_ESPECIFICACOES_PRODUTO, criarProdutoAdminSchema, type CriarProdutoAdminDados, type CriarProdutoAdminForm } from '@/lib/schemas/admin-catalogo';

export type ResultadoFormProduto = { ok: true; mensagem?: string } | { ok: false; erro?: string; errors?: Record<string, string[] | undefined> };
export interface FormProdutoProps { categorias: readonly CategoriaAdminSaida[]; produtoInicial?: ProdutoAdminSaida; aoEnviar?: (dados: CriarProdutoAdminDados) => Promise<ResultadoFormProduto | void>; }
type CampoSimples = 'nome' | 'marca' | 'precoCentavos' | 'pesoGramas' | 'estoqueMinimo' | 'garantiaContratualMeses';
const CAMPOS = ['nome', 'marca', 'categoriaId', 'descricao', 'precoCentavos', 'pesoGramas', 'estoqueMinimo', 'garantiaContratualMeses', 'especificacoes'] as const;
const CAMPO_CLS = 'min-h-12 w-full rounded-lg border border-input bg-card px-3 py-2 text-base text-foreground aria-invalid:border-destructive';
const numOpt = (v: unknown) => (v === '' || v === null || v === undefined ? null : Number(v));

export function FormProduto({ categorias, produtoInicial, aoEnviar = criarProdutoAdmin }: FormProdutoProps) {
  const [sucesso, setSucesso] = useState<string | null>(null), [pendente, iniciar] = useTransition();
  const { register, control, handleSubmit, setError, clearErrors, formState: { errors } } = useForm<CriarProdutoAdminForm, unknown, CriarProdutoAdminDados>({
    resolver: zodResolver(criarProdutoAdminSchema), mode: 'onSubmit', reValidateMode: 'onChange',
    defaultValues: { nome: produtoInicial?.nome ?? '', marca: produtoInicial?.marca ?? '', categoriaId: produtoInicial?.subcategoriaId ?? '', descricao: produtoInicial?.descricao ?? '', precoCentavos: produtoInicial?.precoCentavos, pesoGramas: produtoInicial?.pesoGramas, estoqueMinimo: produtoInicial?.estoqueMinimo ?? ESTOQUE_MINIMO_PADRAO, garantiaContratualMeses: produtoInicial?.garantiaContratualMeses ?? null, especificacoes: produtoInicial?.especificacoes.map((e) => ({ nome: e.nome, valor: e.valor, ordem: e.ordem })) ?? [] },
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'especificacoes' });
  const campo = (nome: CampoSimples, rotulo: string, id: string, reg?: RegisterOptions<CriarProdutoAdminForm, CampoSimples>, extra: ComponentProps<'input'> = {}) => {
    const err = errors[nome]?.message;
    return <div className="space-y-1"><label htmlFor={id} className="text-sm font-medium text-foreground">{rotulo}</label><Input id={id} aria-invalid={!!err} aria-describedby={err ? `${id}-erro` : undefined} {...extra} {...register(nome, reg)} />{err && <p id={`${id}-erro`} role="alert" className="text-xs font-medium text-destructive">{err}</p>}</div>;
  };
  const enviar = (dados: CriarProdutoAdminDados) => {
    setSucesso(null); clearErrors('root');
    iniciar(async () => {
      const res = await aoEnviar({ ...dados, especificacoes: dados.especificacoes.map((e, ordem) => ({ nome: e.nome, valor: e.valor, ordem })) });
      if (!res) return;
      if (res.ok) { setSucesso(res.mensagem ?? 'Produto salvo com sucesso.'); return; }
      if (res.erro) setError('root', { type: 'server', message: res.erro });
      for (const c of CAMPOS) { const msg = res.errors?.[c]?.[0]; if (msg) setError(c, { type: 'server', message: msg }, { shouldFocus: true }); }
    });
  };
  return (
    <form onSubmit={handleSubmit(enviar)} noValidate className="space-y-5 rounded-xl bg-card p-5 shadow-hairline">
      {errors.root?.message && <p role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm font-medium text-destructive">{errors.root.message}</p>}
      {sucesso && <p role="status" aria-live="polite" className="rounded-lg border border-success bg-success-soft p-3 text-sm font-medium text-success">{sucesso}</p>}
      <div className="grid gap-4 md:grid-cols-2">{campo('nome', 'Nome do produto', 'prod-nome')}{campo('marca', 'Marca', 'prod-marca')}</div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1"><label htmlFor="prod-categoria" className="text-sm font-medium text-foreground">Subcategoria (nível 2)</label><select id="prod-categoria" aria-invalid={!!errors.categoriaId} aria-describedby={errors.categoriaId ? 'prod-categoria-erro' : undefined} className={CAMPO_CLS} {...register('categoriaId')}><option value="">Selecione uma subcategoria</option>{categorias.filter((c) => c.subcategorias.length > 0).map((c) => <optgroup key={c.id} label={c.nome}>{c.subcategorias.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</optgroup>)}</select>{errors.categoriaId && <p id="prod-categoria-erro" role="alert" className="text-xs font-medium text-destructive">{errors.categoriaId.message}</p>}{categorias.every((c) => c.subcategorias.length === 0) && <p role="status" className="text-xs text-warning">Cadastre ao menos uma subcategoria antes de criar produtos.</p>}</div>
        <div className="space-y-1"><label htmlFor="prod-slug" className="text-sm font-medium text-foreground">Slug (somente leitura)</label><Input id="prod-slug" value={produtoInicial?.slug ?? ''} readOnly disabled placeholder="Gerado automaticamente ao salvar" className="code" /></div>
      </div>
      <div className="space-y-1"><label htmlFor="prod-descricao" className="text-sm font-medium text-foreground">Descrição</label><textarea id="prod-descricao" rows={4} aria-invalid={!!errors.descricao} aria-describedby={errors.descricao ? 'prod-descricao-erro' : undefined} className={CAMPO_CLS} {...register('descricao')} />{errors.descricao && <p id="prod-descricao-erro" role="alert" className="text-xs font-medium text-destructive">{errors.descricao.message}</p>}</div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{campo('precoCentavos', 'Preço (centavos)', 'prod-preco', { valueAsNumber: true }, { type: 'number', min: 1, step: 1, inputMode: 'numeric', className: 'num' })}{campo('pesoGramas', 'Peso (gramas)', 'prod-peso', { valueAsNumber: true }, { type: 'number', min: 1, step: 1, inputMode: 'numeric', className: 'num' })}{campo('estoqueMinimo', 'Estoque mínimo', 'prod-estoque-min', { valueAsNumber: true }, { type: 'number', min: 0, step: 1, inputMode: 'numeric', className: 'num' })}{campo('garantiaContratualMeses', 'Garantia (meses, opcional)', 'prod-garantia', { setValueAs: numOpt }, { type: 'number', min: 0, max: 120, step: 1, inputMode: 'numeric', className: 'num' })}</div>
      <fieldset className="space-y-3 border-t border-border pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><legend className="text-sm font-semibold text-foreground">Especificações técnicas</legend><Button type="button" variant="outline" disabled={fields.length >= MAX_ESPECIFICACOES_PRODUTO || pendente} onClick={() => append({ nome: '', valor: '', ordem: fields.length })}><Plus aria-hidden="true" className="size-4" />Adicionar especificação</Button></div>
        {fields.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma especificação adicionada.</p>}
        {fields.map((item, idx) => <div key={item.id} className="grid items-start gap-2 sm:grid-cols-[1fr_1fr_auto]"><div><label htmlFor={`esp-nome-${idx}`} className="sr-only">Nome da especificação {idx + 1}</label><Input id={`esp-nome-${idx}`} placeholder="Chave (ex.: Memória RAM)" aria-invalid={!!errors.especificacoes?.[idx]?.nome} {...register(`especificacoes.${idx}.nome`)} />{errors.especificacoes?.[idx]?.nome && <p role="alert" className="mt-1 text-xs font-medium text-destructive">{errors.especificacoes[idx]?.nome?.message}</p>}</div><div><label htmlFor={`esp-valor-${idx}`} className="sr-only">Valor da especificação {idx + 1}</label><Input id={`esp-valor-${idx}`} placeholder="Valor (ex.: 16 GB DDR5)" aria-invalid={!!errors.especificacoes?.[idx]?.valor} {...register(`especificacoes.${idx}.valor`)} />{errors.especificacoes?.[idx]?.valor && <p role="alert" className="mt-1 text-xs font-medium text-destructive">{errors.especificacoes[idx]?.valor?.message}</p>}</div><Button type="button" variant="outline" aria-label={`Remover especificação ${idx + 1}`} onClick={() => remove(idx)}><Trash2 aria-hidden="true" className="size-4" />Remover</Button></div>)}
      </fieldset>
      <div className="flex justify-end"><Button type="submit" disabled={pendente}>{pendente ? 'Salvando...' : produtoInicial ? 'Salvar alterações' : 'Cadastrar produto'}</Button></div>
    </form>
  );
}