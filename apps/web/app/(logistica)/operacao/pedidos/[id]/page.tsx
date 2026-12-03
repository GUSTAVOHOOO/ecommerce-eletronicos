import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { BotaoConfirmarEntrega } from '@/components/operacao/BotaoConfirmarEntrega';
import { BotaoIniciarSeparacao } from '@/components/operacao/BotaoIniciarSeparacao';
import { FormExpedicao } from '@/components/operacao/FormExpedicao';
import { FormOcorrencia } from '@/components/operacao/FormOcorrencia';
import { SecaoOcorrencias } from '@/components/operacao/SecaoOcorrencias';
import { BadgeStatusPedido } from '@/components/pedido/BadgeStatusPedido';
import { LinhaDoTempo } from '@/components/pedido/LinhaDoTempo';
import { exigirPapel } from '@/lib/dal';
import { detalharPedidoOperacao, type Transportadora } from '@/lib/operacao';

export const metadata: Metadata = { title: 'Detalhe do Pedido — Operação Logística', description: 'Separação, histórico, endereço e ocorrências do pedido na área operacional.' };
const DATA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const TRANSP: Record<Transportadora, string> = { CORREIOS: 'Correios', JADLOG: 'Jadlog', LOGGI: 'Loggi', ENTREGA_PROPRIA: 'Entrega própria' };
const cepBr = (cep: string) => cep.replace(/^(\d{5})(\d{3})$/, '$1-$2');
const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim();
const resolverConflitoExpedicao = (conflito: string | undefined, status: string, temOcorrenciaAberta: boolean): string | null =>
  conflito === 'expedicao-cancelado' && status === 'CANCELADO' ? 'Este pedido foi cancelado durante a separação e não pode ser expedido. Não despache o pacote e devolva os produtos à prateleira.'
    : conflito === 'expedicao-ocorrencia' && temOcorrenciaAberta ? 'Pedido com ocorrência aberta: aguarde a resolução do Administrador antes de expedir.'
      : conflito === 'expedicao-ja-expedido' && (status === 'ENVIADO' || status === 'ENTREGUE') ? 'Este pedido já foi expedido. A transportadora e o código de rastreio não podem ser alterados.'
        : null;
const resolverConflitoOcorrencia = (conflito: string | undefined, status: string, temOcorrenciaAberta: boolean): string | null =>
  conflito === 'ocorrencia-cancelado' && status === 'CANCELADO' ? 'Este pedido foi cancelado e a ocorrência não foi gravada.'
    : conflito === 'ocorrencia-aberta' && temOcorrenciaAberta ? 'Já existe uma ocorrência aberta para este pedido.'
      : null;

export default async function DetalhePedidoOperacaoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params, retorno = `/operacao/pedidos/${id}`;
  await exigirPapel('OPERADOR_LOGISTICO', { retorno });
  const [pedido, busca] = await Promise.all([detalharPedidoOperacao(id, retorno), searchParams ?? Promise.resolve<Record<string, string | string[] | undefined>>({})]);
  const end = pedido.enderecoEntrega;
  const temOcorrenciaAberta = pedido.ocorrencias.some((o) => o.status === 'ABERTA');
  const conflito = primeiro(busca.conflito);
  const erroExpedicao = resolverConflitoExpedicao(conflito, pedido.status, temOcorrenciaAberta);
  const erroOcorrencia = resolverConflitoOcorrencia(conflito, pedido.status, temOcorrenciaAberta);
  return (
    <div className="space-y-5">
      <nav aria-label="Voltar para a fila"><Link href="/operacao/pedidos" prefetch={false} className="tap inline-flex items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted"><ArrowLeft aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} /><span>Voltar para a fila</span></Link></nav>
      <section className={`rounded-xl bg-card p-5 shadow-hairline ${temOcorrenciaAberta ? 'border-l-4 border-l-destructive' : pedido.atrasado ? 'border-l-4 border-l-warning-strong' : ''}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-semibold tracking-tight text-foreground">Pedido <span className="code">#{pedido.numero}</span></h1><BadgeStatusPedido status={pedido.status} />{pedido.atrasado && <span className="inline-flex items-center gap-1.5 rounded-full border border-warning-strong bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning"><AlertTriangle aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} /><span>Atrasado: mais de 2 dias úteis</span></span>}</div>
            <p className="text-sm text-muted-foreground">Pago em {pedido.pagoEm ? <time dateTime={pedido.pagoEm} className="num">{DATA_BR.format(new Date(pedido.pagoEm))}</time> : '—'} · Prazo: <span className="num">{pedido.prazoEntregaDiasUteis}</span> {pedido.prazoEntregaDiasUteis === 1 ? 'dia útil' : 'dias úteis'}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <BotaoIniciarSeparacao pedidoId={pedido.id} numeroPedido={pedido.numero} status={pedido.status} temOcorrenciaAberta={temOcorrenciaAberta} />
            {temOcorrenciaAberta && <span className="inline-flex min-h-12 items-center text-xs font-semibold text-destructive">Aguardando resolução do Administrador</span>}
            <FormExpedicao pedidoId={pedido.id} numeroPedido={pedido.numero} status={pedido.status} temOcorrenciaAberta={temOcorrenciaAberta} erroInicial={erroExpedicao} />
            <BotaoConfirmarEntrega pedidoId={pedido.id} numeroPedido={pedido.numero} status={pedido.status} />
          </div>
        </div>
      </section>
      <SecaoOcorrencias ocorrencias={pedido.ocorrencias} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="min-w-0 space-y-5 lg:col-span-7">
          {(pedido.transportadora || pedido.codigoRastreio) && (<section aria-labelledby="titulo-rastreio-op" className="rounded-xl bg-card p-5 shadow-hairline"><h2 id="titulo-rastreio-op" className="text-base font-semibold text-foreground">Transporte e Rastreio</h2><p className="mt-2 text-sm text-foreground">{pedido.transportadora ? TRANSP[pedido.transportadora] : '—'}{pedido.codigoRastreio ? <> · <span className="code font-semibold">{pedido.codigoRastreio}</span></> : null}</p></section>)}
          <FormOcorrencia pedidoId={pedido.id} status={pedido.status} temOcorrenciaAberta={temOcorrenciaAberta} erroInicial={erroOcorrencia} />
          <section aria-labelledby="titulo-historico-op" className="rounded-xl bg-card p-5 shadow-hairline"><h2 id="titulo-historico-op" className="text-base font-semibold text-foreground">Linha do Tempo do Pedido</h2><LinhaDoTempo historico={pedido.historico} /></section>
        </div>
        <aside className="min-w-0 space-y-5 lg:col-span-5">
          <section aria-labelledby="titulo-itens-op" className="rounded-xl bg-card p-5 shadow-hairline"><h2 id="titulo-itens-op" className="text-base font-semibold text-foreground">Itens para separação</h2><ul className="mt-3 divide-y divide-border text-sm">{pedido.itens.map((it) => (<li key={it.id} className="flex items-start justify-between gap-3 py-2.5"><div className="min-w-0"><p className="font-medium text-foreground">{it.produtoNome}</p><p className="text-xs text-muted-foreground">{it.produtoMarca}</p></div><span className="num shrink-0 rounded-md bg-muted px-2 py-0.5 text-xs font-semibold text-foreground">{it.quantidade} un.</span></li>))}</ul></section>
          <section aria-labelledby="titulo-endereco-op" className="rounded-xl bg-card p-5 text-sm shadow-hairline"><h2 id="titulo-endereco-op" className="text-base font-semibold text-foreground">Endereço de Entrega</h2><p className="mt-2 font-medium text-foreground">{end.destinatario}</p><p className="text-muted-foreground">{end.logradouro}, {end.numero}{end.complemento ? `, ${end.complemento}` : ''} — {end.bairro}</p><p className="text-muted-foreground">{end.cidade}/{end.uf} · CEP <span className="code">{cepBr(end.cep)}</span></p></section>
        </aside>
      </div>
    </div>
  );
}
