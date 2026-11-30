'use client';
import Link from 'next/link';
import type { ErroConfirmacaoCheckout, RevisaoPedidoSaida } from '@/app/(loja)/checkout/actions';
import { Button } from '@/components/ui/button';
import { formatarCentavosBrl } from '@/lib/dinheiro';

const clsLink = 'tap inline-flex items-center rounded-lg border border-border-strong bg-card px-3 text-xs font-medium text-foreground hover:bg-muted';

export function AlertaConflitoCheckout({ conflito, itensRevisao, onAtualizarRevisao }: {
  conflito: ErroConfirmacaoCheckout; itensRevisao?: RevisaoPedidoSaida['itens']; onAtualizarRevisao: () => void;
}) {
  const avisoValores = conflito.codigo === 'VALORES_ALTERADOS';
  const nomes = new Map((itensRevisao ?? []).map((i) => [i.produtoId, i.produtoNome]));
  return (
    <div role="alert" className={avisoValores ? 'space-y-3 rounded-xl border-2 border-warning-strong bg-warning-soft p-4 text-sm text-foreground' : 'space-y-3 rounded-xl border border-destructive bg-destructive-soft p-4 text-sm text-destructive'}>
      <p className={avisoValores ? 'font-semibold text-warning' : 'font-medium'}>{conflito.erro}</p>
      {avisoValores && conflito.novosValores && (
        <div className="space-y-2 text-foreground">
          {conflito.novosValores.alteracoes.length > 0 && (
            <ul className="list-disc space-y-1 pl-5">{conflito.novosValores.alteracoes.map((a, idx) => (
              <li key={`${a.produtoId ?? 'geral'}-${idx}`}>{a.produtoId && nomes.get(a.produtoId) ? <strong>{nomes.get(a.produtoId)}: </strong> : null}{a.motivo}{a.precoAnteriorCentavos !== null && a.precoAtualCentavos !== null && <> (de <span className="num line-through">{formatarCentavosBrl(a.precoAnteriorCentavos)}</span> para <strong className="num">{formatarCentavosBrl(a.precoAtualCentavos)}</strong>)</>}</li>
            ))}</ul>
          )}
          <p className="font-medium">Novo total à vista: <strong className="num">{formatarCentavosBrl(conflito.novosValores.totalCentavos)}</strong>.</p>
        </div>
      )}
      {conflito.codigo === 'ESTOQUE_INSUFICIENTE' && conflito.itensSemEstoque && conflito.itensSemEstoque.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-foreground">{conflito.itensSemEstoque.map((it) => (<li key={it.produtoId}><strong>{it.produtoNome}</strong>: solicitado {it.quantidadeSolicitada}, {it.estoqueDisponivel === 0 ? 'esgotado' : `disponível ${it.estoqueDisponivel}`}.</li>))}</ul>
      )}
      {conflito.codigo === 'LIMITE_PEDIDOS_PENDENTES' && (
        <div className="space-y-1 text-foreground">
          {conflito.limite !== undefined && <p>Limite permitido: <strong>{conflito.limite}</strong> pedidos aguardando pagamento.</p>}
          {conflito.pedidosPendentes && conflito.pedidosPendentes.length > 0 && <ul className="list-disc space-y-1 pl-5">{conflito.pedidosPendentes.map((p) => (<li key={p.id}>Pedido #{p.numero} — <span className="num font-medium">{formatarCentavosBrl(p.totalCentavos)}</span></li>))}</ul>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {avisoValores && <Button type="button" variant="outline" size="sm" onClick={onAtualizarRevisao}>Atualizar revisão</Button>}
        {conflito.codigo === 'ESTOQUE_INSUFICIENTE' && <Link href={conflito.caminho ?? '/carrinho'} className={clsLink}>Voltar ao Carrinho</Link>}
        {conflito.codigo === 'LIMITE_PEDIDOS_PENDENTES' && <Link href={conflito.caminho ?? '/pedidos'} className={clsLink}>Ver Meus Pedidos</Link>}
        {conflito.acao?.tipo === 'redirecionar' && conflito.codigo !== 'ESTOQUE_INSUFICIENTE' && conflito.codigo !== 'LIMITE_PEDIDOS_PENDENTES' && <Link href={conflito.acao.destino} className={clsLink}>{conflito.acao.destino.startsWith('/verificar-email') ? 'Verificar e-mail' : 'Voltar ao Carrinho'}</Link>}
      </div>
    </div>
  );
}
