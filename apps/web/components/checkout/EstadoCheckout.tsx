'use client';
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { EnderecoEntrega } from '@/app/(cliente)/enderecos/lista-enderecos';
import { simularFreteCheckout, type RevisaoPedidoSaida } from '@/app/(loja)/checkout/actions';
import type { CalculoFreteSaida, CarrinhoSaida } from '@/lib/schemas/carrinho';
import { LIMITE_ENDERECOS } from '@/lib/schemas/endereco';
import { EtapaEndereco } from './EtapaEndereco';
import { EtapaPagamento } from './EtapaPagamento';
import { EtapaRevisao } from './EtapaRevisao';
import { ResumoPedido } from './ResumoPedido';

export type EtapaFluxoCheckout = 'endereco' | 'pagamento' | 'revisao';
export type FormaPagamentoCheckout = 'PIX' | 'CARTAO_CREDITO' | 'BOLETO';
export interface DadosCartaoMemoria { numero: string; nome: string; validade: string; cvv: string }
export interface ContextoCheckout {
  etapa: EtapaFluxoCheckout; enderecos: EnderecoEntrega[]; enderecoEntregaId: string | null; enderecoSelecionado: EnderecoEntrega | null;
  freteCentavos: number | null; freteSimulado: CalculoFreteSaida | null; calculandoFrete: boolean; erroFrete: string | null;
  formaPagamento: FormaPagamentoCheckout; parcelas: number; cartao: DadosCartaoMemoria | null; cupomCodigo: string | null; carrinho: CarrinhoSaida; revisao: RevisaoPedidoSaida | null;
  irParaEtapa: (proxima: EtapaFluxoCheckout) => void; selecionarEndereco: (id: string | null) => void; adicionarEndereco: (e: EnderecoEntrega) => void;
  recalcularFrete: () => void; definirPagamento: (d: { formaPagamento: FormaPagamentoCheckout; parcelas?: number; cartao?: DadosCartaoMemoria | null }) => void;
  definirCupom: (c: string | null) => void; atualizarCarrinho: (c: CarrinhoSaida) => void; definirRevisao: (r: RevisaoPedidoSaida | null) => void;
}
const CheckoutCtx = createContext<ContextoCheckout | null>(null);

export function EstadoCheckoutProvider({ enderecosIniciais, carrinhoInicial, etapaInicial = 'endereco', children }: {
  enderecosIniciais: readonly EnderecoEntrega[]; carrinhoInicial: CarrinhoSaida; etapaInicial?: EtapaFluxoCheckout; children: React.ReactNode;
}) {
  const [enderecos, setEnderecos] = useState<EnderecoEntrega[]>(() => enderecosIniciais.slice(0, LIMITE_ENDERECOS));
  const [enderecoEntregaId, setEnderecoEntregaId] = useState<string | null>(() => (enderecosIniciais.find((e) => e.padrao) ?? enderecosIniciais[0])?.id ?? null);
  const [etapa, setEtapa] = useState<EtapaFluxoCheckout>(() => (etapaInicial !== 'endereco' && enderecosIniciais.length === 0 ? 'endereco' : etapaInicial));
  const [carrinho, setCarrinho] = useState(carrinhoInicial);
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamentoCheckout>('PIX'), [parcelas, setParcelas] = useState(1);
  const [cartao, setCartao] = useState<DadosCartaoMemoria | null>(null); // RNF-SEG-15: só em memória
  const [cupomCodigo, setCupomCodigo] = useState<string | null>(carrinhoInicial.cupomAplicado);
  const [revisao, setRevisao] = useState<RevisaoPedidoSaida | null>(null);
  const [calculandoFrete, setCalculandoFrete] = useState(false), [erroFrete, setErroFrete] = useState<string | null>(null);
  const reqRef = useRef(0);
  const enderecoSelecionado = useMemo(() => enderecos.find((e) => e.id === enderecoEntregaId) ?? null, [enderecos, enderecoEntregaId]);
  const carrinhoExibido = useMemo<CarrinhoSaida>(() => (enderecoEntregaId ? carrinho : { ...carrinho, freteSimulado: null, totalEstimadoCentavos: Math.max(0, carrinho.subtotalCentavos - carrinho.descontoCupomCentavos) }), [carrinho, enderecoEntregaId]);
  const consultarFrete = useCallback((cep: string, cupom: string | null) => {
    const req = ++reqRef.current; setCalculandoFrete(true); setErroFrete(null);
    void simularFreteCheckout(cep, cupom).then((res) => { if (req !== reqRef.current) return; setCalculandoFrete(false); if (res.ok) setCarrinho(res.carrinho); else setErroFrete(res.erro); }).catch(() => { if (req === reqRef.current) { setCalculandoFrete(false); setErroFrete('Não foi possível calcular o frete para este CEP.'); } });
  }, []);
  const irParaEtapa = useCallback((proxima: EtapaFluxoCheckout) => {
    const destino: EtapaFluxoCheckout = proxima !== 'endereco' && !enderecoEntregaId ? 'endereco' : proxima;
    setEtapa(destino); window.history.replaceState(null, '', `/checkout?etapa=${destino}`); window.dispatchEvent(new CustomEvent('checkout:etapa', { detail: destino }));
  }, [enderecoEntregaId]);
  const selecionarEndereco = useCallback((id: string | null) => {
    setEnderecoEntregaId(id); setErroFrete(null);
    if (!id) { reqRef.current += 1; setCalculandoFrete(false); return; }
    const alvo = enderecos.find((e) => e.id === id);
    if (alvo && carrinho.freteSimulado?.cep !== alvo.cep.replace(/\D/g, '')) consultarFrete(alvo.cep, cupomCodigo);
  }, [enderecos, carrinho.freteSimulado?.cep, consultarFrete, cupomCodigo]);
  const adicionarEndereco = useCallback((novo: EnderecoEntrega) => {
    setEnderecos((a) => [...(novo.padrao ? a.map((e) => ({ ...e, padrao: false })) : a).filter((e) => e.id !== novo.id), novo].slice(0, LIMITE_ENDERECOS));
    setEnderecoEntregaId(novo.id); consultarFrete(novo.cep, cupomCodigo);
  }, [consultarFrete, cupomCodigo]);
  const recalcularFrete = useCallback(() => { if (enderecoSelecionado) consultarFrete(enderecoSelecionado.cep, cupomCodigo); }, [enderecoSelecionado, consultarFrete, cupomCodigo]);
  const definirPagamento = useCallback((d: { formaPagamento: FormaPagamentoCheckout; parcelas?: number; cartao?: DadosCartaoMemoria | null }) => { setFormaPagamento(d.formaPagamento); setParcelas(d.formaPagamento === 'CARTAO_CREDITO' ? (d.parcelas ?? 1) : 1); setCartao(d.formaPagamento === 'CARTAO_CREDITO' ? (d.cartao ?? null) : null); }, []);
  const valor = useMemo<ContextoCheckout>(() => ({ etapa, enderecos, enderecoEntregaId, enderecoSelecionado, freteCentavos: carrinhoExibido.freteSimulado?.valorCentavos ?? null, freteSimulado: carrinhoExibido.freteSimulado, calculandoFrete, erroFrete, formaPagamento, parcelas, cartao, cupomCodigo, carrinho: carrinhoExibido, revisao, irParaEtapa, selecionarEndereco, adicionarEndereco, recalcularFrete, definirPagamento, definirCupom: setCupomCodigo, atualizarCarrinho: setCarrinho, definirRevisao: setRevisao }), [etapa, enderecos, enderecoEntregaId, enderecoSelecionado, carrinhoExibido, revisao, calculandoFrete, erroFrete, formaPagamento, parcelas, cartao, cupomCodigo, irParaEtapa, selecionarEndereco, adicionarEndereco, recalcularFrete, definirPagamento]);
  return <CheckoutCtx.Provider value={valor}>{children}</CheckoutCtx.Provider>;
}
export function useCheckout(): ContextoCheckout { const ctx = useContext(CheckoutCtx); if (!ctx) throw new Error('useCheckout deve ser usado dentro de EstadoCheckoutProvider.'); return ctx; }
function ConteudoFluxoCheckout() { const { etapa, carrinho } = useCheckout(); return <div className="grid grid-cols-1 gap-6 lg:grid-cols-12"><div className="min-w-0 lg:col-span-8">{etapa === 'pagamento' ? <EtapaPagamento /> : etapa === 'revisao' ? <EtapaRevisao /> : <EtapaEndereco />}</div><ResumoPedido carrinho={carrinho} /></div>; }
export function FluxoCheckout({ enderecosIniciais, carrinhoInicial }: { enderecosIniciais: readonly EnderecoEntrega[]; carrinhoInicial: CarrinhoSaida }) { return <EstadoCheckoutProvider enderecosIniciais={enderecosIniciais} carrinhoInicial={carrinhoInicial}><ConteudoFluxoCheckout /></EstadoCheckoutProvider>; }
