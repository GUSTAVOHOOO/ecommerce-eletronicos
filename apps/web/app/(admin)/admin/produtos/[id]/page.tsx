import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { FormProduto } from '@/components/admin/FormProduto';
import { GaleriaImagensAdmin } from '@/components/admin/GaleriaImagensAdmin';
import { Badge } from '@/components/ui/badge';
import { detalharProdutoAdmin, listarCategoriasAdmin } from '@/lib/admin-catalogo';
import { exigirPapel } from '@/lib/dal';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import type { CriarProdutoAdminDados, ReordenarImagensProdutoDados } from '@/lib/schemas/admin-catalogo';
import { alternarStatusProdutoAdmin } from '../actions';
import { atualizarProdutoAdmin, removerImagemProdutoAdmin, reordenarImagensProdutoAdmin } from './actions';

export const metadata: Metadata = { title: 'Editar produto — Painel do Administrador', description: 'Edição, ativação/desativação e galeria de imagens do produto.' };
const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim();
const ERROS: Record<string, string> = { 'sem-imagem': 'Envie pelo menos uma imagem antes de ativar este produto.', 'nao-encontrado': 'Produto não encontrado.', operacao: 'Não foi possível alterar o status do produto.' };
const STATUS: Record<string, string> = { ativado: 'Produto ativado com sucesso. Ele já pode ser exibido na loja.', desativado: 'Produto desativado com sucesso. Pedidos anteriores seguem preservados.' };
const BTN_SEC = 'tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted';
const BTN_PRI = 'tap inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors duration-[120ms] ease-snappy hover:bg-primary-hover';

async function alternarStatusNoDetalhe(fd: FormData) {
  'use server';
  const id = String(fd.get('id') ?? ''), ativar = fd.get('ativar') === 'true', slug = String(fd.get('slug') ?? '') || undefined;
  const res = await alternarStatusProdutoAdmin(id, ativar, slug);
  if (!res.ok) redirect(`/admin/produtos/${id}?erro=${res.codigo === 'PRODUTO_SEM_IMAGEM' ? 'sem-imagem' : res.codigo === 'RECURSO_NAO_ENCONTRADO' ? 'nao-encontrado' : 'operacao'}`);
  redirect(`/admin/produtos/${id}?status=${res.ativo ? 'ativado' : 'desativado'}`);
}

export default async function DetalheProdutoAdminPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params, retorno = `/admin/produtos/${id}`;
  await exigirPapel('ADMINISTRADOR', { retorno });
  if (!z.uuid().safeParse(id).success) notFound();
  const [produto, { itens: categorias }, busca] = await Promise.all([detalharProdutoAdmin(id, retorno), listarCategoriasAdmin(retorno), searchParams ?? Promise.resolve<Record<string, string | string[] | undefined>>({})]);
  const erroCod = primeiro(busca.erro) ?? '', erroMsg = ERROS[erroCod], statusMsg = STATUS[primeiro(busca.status) ?? ''];
  const idProd = produto.id, slugProd = produto.slug;
  async function salvarProduto(dados: CriarProdutoAdminDados) { 'use server'; return atualizarProdutoAdmin(idProd, dados, slugProd); }
  async function reordenarImagens(dados: ReordenarImagensProdutoDados) { 'use server'; return reordenarImagensProdutoAdmin(idProd, dados, slugProd); }
  async function removerImagem(imagemId: string) { 'use server'; return removerImagemProdutoAdmin(idProd, imagemId, slugProd); }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{produto.nome}</h1>
            <Badge variant={produto.ativo ? 'success' : 'secondary'}>{produto.ativo ? 'Ativo' : 'Desativado'}</Badge>
            {produto.abaixoEstoqueMinimo && <Badge variant="warning">Estoque baixo</Badge>}
          </div>
          <p className="text-sm text-muted-foreground">{produto.marca} · {produto.categoriaNome} › {produto.subcategoriaNome} · <span className="num font-semibold text-foreground">{formatarCentavosBrl(produto.promocaoVigente ? produto.promocaoVigente.precoPromocionalCentavos : produto.precoCentavos)}</span>{produto.promocaoVigente && <span className="num ml-1.5 text-xs line-through">{formatarCentavosBrl(produto.precoCentavos)}</span>} · Estoque: <span className="num font-semibold text-foreground">{produto.estoque}</span> (mín. <span className="num">{produto.estoqueMinimo}</span>)</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/admin/produtos" prefetch={false} className={BTN_SEC}>Voltar para produtos</Link>
          <Link href={`/admin/produtos/${produto.id}/estoque`} prefetch={false} className={BTN_SEC}>Estoque</Link>
          <Link href={`/admin/produtos/${produto.id}/promocoes`} prefetch={false} className={BTN_SEC}>Promoções</Link>
          <form action={alternarStatusNoDetalhe}><input type="hidden" name="id" value={produto.id} /><input type="hidden" name="ativar" value={produto.ativo ? 'false' : 'true'} /><input type="hidden" name="slug" value={produto.slug} /><button type="submit" className={produto.ativo ? BTN_SEC : BTN_PRI}>{produto.ativo ? 'Desativar produto' : 'Ativar produto'}</button></form>
        </div>
      </div>
      {erroMsg && <p role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm font-medium text-destructive">{erroMsg}{erroCod === 'sem-imagem' && <a href="#galeria-imagens" className="ml-1.5 underline">Ir para a galeria</a>}</p>}
      {statusMsg && <p role="status" aria-live="polite" className="rounded-lg border border-success bg-success-soft p-3 text-sm font-medium text-success">{statusMsg}</p>}
      {!produto.ativo && produto.imagens.length === 0 && erroCod !== 'sem-imagem' && <p role="note" className="rounded-lg border border-warning-strong bg-warning-soft p-3 text-sm text-warning">Envie pelo menos 1 imagem na galeria abaixo antes de ativar este produto (RN-CAT-05).</p>}
      <section aria-labelledby="h-dados-produto" className="space-y-3"><h2 id="h-dados-produto" className="text-lg font-semibold text-foreground">Dados do produto</h2><FormProduto categorias={categorias} produtoInicial={produto} aoEnviar={salvarProduto} /></section>
      <div id="galeria-imagens" className="scroll-mt-20"><GaleriaImagensAdmin produtoId={produto.id} produtoAtivo={produto.ativo} imagens={produto.imagens} aoReordenar={reordenarImagens} aoRemover={removerImagem} /></div>
    </div>
  );
}
