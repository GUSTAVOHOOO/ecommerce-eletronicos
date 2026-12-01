'use client';
import { useId, useState } from 'react';
import Link from 'next/link';
import { Pencil, Star } from 'lucide-react';
import { criarAvaliacao, editarAvaliacao, type OpcoesAcaoAvaliacao, type ResultadoSalvarAvaliacao } from '@/app/(cliente)/avaliacoes/actions';
import { FormAvaliacao, type ResultadoEnvioAvaliacao } from '@/components/avaliacoes/FormAvaliacao';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { AvaliacaoClienteSaida, SalvarAvaliacaoEntrada } from '@/lib/avaliacoes';
import type { StatusPedido } from '@/lib/pedidos';

export interface ItemAvaliavelPedido { readonly id: string; readonly produtoId: string; readonly produtoNome: string }
export interface AvaliacoesPedidoProps { pedidoId: string; status: StatusPedido; itens: readonly ItemAvaliavelPedido[]; avaliacoesExistentes?: readonly AvaliacaoClienteSaida[]; aoCriar?: (produtoId: string, entrada: SalvarAvaliacaoEntrada, opcoes?: OpcoesAcaoAvaliacao) => Promise<ResultadoSalvarAvaliacao>; aoEditar?: (avaliacaoId: string, entrada: SalvarAvaliacaoEntrada, opcoes?: OpcoesAcaoAvaliacao) => Promise<ResultadoSalvarAvaliacao> }

/** Lista de itens avaliáveis no detalhe de Pedido Entregue (UC-COM-07, RN-AVA-01, RN-AVA-02, D-12). */
export function AvaliacoesPedido({ pedidoId, status, itens, avaliacoesExistentes = [], aoCriar = criarAvaliacao, aoEditar = editarAvaliacao }: AvaliacoesPedidoProps) {
  const baseId = useId();
  const [avaliacoes, setAvaliacoes] = useState<Record<string, AvaliacaoClienteSaida>>(() => Object.fromEntries(avaliacoesExistentes.map((a) => [a.produtoId, a])));
  const [edicaoForcada, setEdicaoForcada] = useState<Record<string, string>>({});
  const [duplicataSemId, setDuplicataSemId] = useState<Record<string, boolean>>({});
  const [abertoId, setAbertoId] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState('');
  const itensUnicos = Array.from(new Map(itens.map((it) => [it.produtoId, it])).values());
  if (status !== 'ENTREGUE' || itensUnicos.length === 0) return null;

  async function enviar(item: ItemAvaliavelPedido, dados: SalvarAvaliacaoEntrada): Promise<ResultadoEnvioAvaliacao> {
    const idEdicao = avaliacoes[item.produtoId]?.id ?? edicaoForcada[item.produtoId];
    const res = idEdicao ? await aoEditar(idEdicao, dados, { pedidoId }) : await aoCriar(item.produtoId, dados, { pedidoId });
    if (res.ok) { setAvaliacoes((p) => ({ ...p, [item.produtoId]: res.avaliacao })); setAbertoId(null); setAnuncio(`${idEdicao ? 'Avaliação atualizada' : 'Avaliação publicada'} para ${item.produtoNome}.`); return { ok: true, aviso: res.aviso }; }
    if (!idEdicao && res.jaAvaliado) { if (res.avaliacaoId) setEdicaoForcada((p) => ({ ...p, [item.produtoId]: res.avaliacaoId! })); else setDuplicataSemId((p) => ({ ...p, [item.produtoId]: true })); }
    return { ok: false, erro: res.erro };
  }

  return (
    <section id="avaliacoes" aria-labelledby="titulo-avaliacoes" className="space-y-4 rounded-xl bg-card p-5 shadow-hairline">
      <div><h2 id="titulo-avaliacoes" className="text-lg font-semibold text-foreground">Avaliar Produtos recebidos</h2><p className="mt-1 text-sm text-muted-foreground">Pedido entregue: registre sua nota de 1 a 5 estrelas e comentário opcional por produto.</p></div>
      <div role="status" aria-live="polite" aria-atomic="true" className={anuncio ? 'rounded-lg border border-success bg-success-soft px-3 py-2 text-sm font-medium text-success' : 'sr-only'}>{anuncio}</div>
      <ul aria-label="Produtos disponíveis para avaliação" className="space-y-3">
        {itensUnicos.map((item) => {
          const av = avaliacoes[item.produtoId], idEdicao = av?.id ?? edicaoForcada[item.produtoId], jaAvaliado = Boolean(idEdicao), aberto = abertoId === item.produtoId, idPainel = `${baseId}-${item.produtoId}`;
          return (
            <li key={item.produtoId} className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 space-y-1"><p className="text-sm font-semibold text-foreground">{item.produtoNome}</p>{av ? <Badge variant="success">Avaliação publicada · {av.nota}/5</Badge> : <Badge variant="secondary">Compra verificada</Badge>}</div>
                <Button type="button" variant={jaAvaliado ? 'outline' : 'default'} size="sm" aria-expanded={aberto} aria-controls={aberto ? idPainel : undefined} onClick={() => setAbertoId(aberto ? null : item.produtoId)}>{jaAvaliado ? <Pencil aria-hidden="true" className="size-3.5" strokeWidth={1.75} /> : <Star aria-hidden="true" className="size-3.5" strokeWidth={1.75} />}{aberto ? 'Fechar' : jaAvaliado ? 'Editar avaliação' : 'Avaliar'}</Button>
              </div>
              {av?.comentario && !aberto && <p className="text-sm text-muted-foreground">{av.comentario}</p>}
              {duplicataSemId[item.produtoId] && <p className="text-sm text-muted-foreground">Você já avaliou este produto. <Link href="/avaliacoes" prefetch={false} className="font-semibold text-primary-text underline underline-offset-4">Editar em Minhas Avaliações</Link>.</p>}
              {aberto && <div id={idPainel}><FormAvaliacao valorInicial={av ? { nota: av.nota, comentario: av.comentario } : undefined} tituloProduto={item.produtoNome} textoBotao={jaAvaliado ? 'Salvar alterações' : 'Publicar Avaliação'} aoCancelar={() => setAbertoId(null)} aoEnviar={(dados) => enviar(item, dados)} /></div>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
