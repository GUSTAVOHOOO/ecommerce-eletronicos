'use client';
import { useState } from 'react';
import Link from 'next/link';
import { EyeOff, MessageSquare, Pencil } from 'lucide-react';
import { PaginacaoExplicita } from '@/components/PaginacaoExplicita';
import { FormAvaliacao, type ResultadoEnvioAvaliacao } from '@/components/avaliacoes/FormAvaliacao';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { AvaliacaoClienteSaida, SalvarAvaliacaoEntrada } from '@/lib/avaliacoes';

export interface ListaAvaliacoesClienteProps { avaliacoes: readonly AvaliacaoClienteSaida[]; slugsPorProdutoId?: Record<string, string>; paginaAtual: number; totalItens: number; itensPorPagina: number; aoEditar?: (avaliacaoId: string, dados: SalvarAvaliacaoEntrada) => void | ResultadoEnvioAvaliacao | Promise<void | ResultadoEnvioAvaliacao> }
const DATA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short' });
const formatarData = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : DATA_BR.format(d); };
const LINK_PRI = 'tap mt-5 inline-flex items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors duration-[120ms] ease-snappy hover:bg-primary-hover';

export function ListaAvaliacoesCliente({ avaliacoes, slugsPorProdutoId = {}, paginaAtual, totalItens, itensPorPagina, aoEditar }: ListaAvaliacoesClienteProps) {
  const [editandoId, setEditandoId] = useState<string | null>(null);
  if (avaliacoes.length === 0) return (<section className="rounded-xl bg-card p-8 text-center shadow-hairline"><div className="mx-auto grid size-14 place-items-center rounded-full bg-muted text-muted-foreground"><MessageSquare aria-hidden="true" className="size-6" strokeWidth={1.75} /></div><h2 className="mt-4 text-lg font-semibold text-foreground">Você ainda não avaliou nenhum produto</h2><p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Apenas produtos de pedidos entregues podem ser avaliados. Acompanhe suas entregas em Meus Pedidos para deixar sua nota e opinião.</p><Link href="/pedidos" prefetch={false} className={LINK_PRI}>Ir para Meus Pedidos</Link></section>);
  return (
    <div className="space-y-4">
      <ul aria-label="Lista de Minhas Avaliações" className="space-y-3">
        {avaliacoes.map((av) => {
          const aberta = editandoId === av.id, slug = slugsPorProdutoId[av.produtoId];
          const hrefProduto = slug ? `/produtos/${encodeURIComponent(slug)}` : `/busca?q=${encodeURIComponent(av.produtoNome)}`;
          return (
            <li key={av.id} className="space-y-3 rounded-xl bg-card p-5 shadow-hairline">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2"><Link href={hrefProduto} className="text-base font-semibold text-primary-text underline-offset-4 hover:underline">{av.produtoNome}</Link>{av.oculta ? <Badge variant="warning"><EyeOff aria-hidden="true" />Oculta pela moderação</Badge> : <Badge variant="success">Publicada</Badge>}</div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span className="font-semibold text-primary-text"><span aria-hidden="true">{'★'.repeat(av.nota)}{'☆'.repeat(5 - av.nota)}</span> <span className="num text-foreground">{av.nota} de 5 estrelas</span></span><span aria-hidden="true">·</span><time dateTime={av.criadoEm} className="num">{formatarData(av.criadoEm)}</time></div>
                </div>
                <Button type="button" variant="outline" size="sm" aria-expanded={aberta} onClick={() => setEditandoId(aberta ? null : av.id)}><Pencil aria-hidden="true" className="size-3.5" strokeWidth={1.75} />{aberta ? 'Fechar edição' : 'Editar'}</Button>
              </div>
              <p className="text-sm text-foreground">{av.comentario ?? 'Avaliação sem comentário.'}</p>
              {av.oculta && <div role="note" className="rounded-lg border border-warning-strong bg-warning-soft p-3 text-sm text-warning"><p className="font-semibold">Avaliação oculta pelo Administrador — não entra na nota média do produto.</p><p className="mt-1">Motivo: {av.motivoOcultacao ?? 'Motivo não informado.'}</p></div>}
              {aberta && <FormAvaliacao valorInicial={{ nota: av.nota, comentario: av.comentario }} tituloProduto={av.produtoNome} textoBotao="Salvar alterações" aoCancelar={() => setEditandoId(null)} aoEnviar={(dados) => aoEditar ? aoEditar(av.id, dados) : { ok: true, aviso: 'Alterações registradas localmente. O envio definitivo será ativado na etapa M3-19.' }} />}
            </li>
          );
        })}
      </ul>
      <PaginacaoExplicita paginaAtual={paginaAtual} totalItens={totalItens} itensPorPagina={itensPorPagina} caminhoBase="/avaliacoes" rotulo={{ singular: 'avaliação', plural: 'avaliações' }} />
    </div>
  );
}
