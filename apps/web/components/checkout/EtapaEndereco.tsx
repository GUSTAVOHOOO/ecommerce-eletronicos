'use client';
import Link from 'next/link';
import { useState } from 'react';
import { EnderecoForm } from '@/app/(cliente)/enderecos/endereco-form';
import { LIMITE_ENDERECOS, type EnderecoEntrega } from '@/app/(cliente)/enderecos/lista-enderecos';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import { useCheckout } from './EstadoCheckout';

const formatarCep = (cep: string) => { const d = cep.replace(/\D/g, ''); return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : cep; };
const clsCard = (ativo: boolean) => `tap flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${ativo ? 'border-primary bg-primary-soft' : 'border-border-strong bg-card hover:bg-muted'}`;

export function EtapaEndereco() {
  const { enderecos, enderecoEntregaId, enderecoSelecionado, freteSimulado, calculandoFrete, erroFrete, irParaEtapa, selecionarEndereco, adicionarEndereco, recalcularFrete } = useCheckout();
  const [cadastrandoNovo, setCadastrandoNovo] = useState(false);
  const [avisoNovo, setAvisoNovo] = useState<string>();
  const semEnderecos = enderecos.length === 0;
  function aoSalvarNovo(salvo: EnderecoEntrega, mensagem: string) { setCadastrandoNovo(false); setAvisoNovo(mensagem); adicionarEndereco(salvo); }
  function aoCancelarNovo() { if (semEnderecos) return; setCadastrandoNovo(false); const padrao = enderecos.find((e) => e.padrao) ?? enderecos[0]; if (padrao) selecionarEndereco(padrao.id); }

  return (
    <section aria-labelledby="titulo-etapa-endereco" className="rounded-xl bg-card p-5 shadow-hairline">
      <h2 id="titulo-etapa-endereco" className="text-lg font-semibold">2. Endereço de Entrega</h2>
      <p className="mt-1 text-sm text-muted-foreground">Escolha um Endereço de Entrega salvo ou cadastre um novo. O frete é calculado pela Região de Frete do CEP.</p>
      {avisoNovo && <p role="status" aria-live="polite" className="mt-3 rounded-lg bg-success-soft p-3 text-sm text-success">{avisoNovo}</p>}
      {semEnderecos ? <p role="status" className="mt-4 rounded-lg border border-border bg-muted/60 p-3 text-sm text-foreground">Você ainda não tem um Endereço de Entrega cadastrado. Cadastre um endereço abaixo para continuar.</p> : (
        <fieldset className="mt-4 space-y-3">
          <legend className="text-sm font-semibold">Endereços salvos</legend>
          {enderecos.map((end) => {
            const ativo = !cadastrandoNovo && enderecoEntregaId === end.id;
            return (
              <label key={end.id} className={clsCard(ativo)}>
                <input type="radio" name="endereco-entrega" value={end.id} checked={ativo} onChange={() => { setCadastrandoNovo(false); setAvisoNovo(undefined); selecionarEndereco(end.id); }} className="mt-1 size-5 shrink-0 accent-primary" />
                <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold text-foreground">{end.apelido} — {end.destinatario}</span>{end.padrao && <span className="rounded-full bg-card px-2.5 py-0.5 text-xs font-semibold text-primary-text">Padrão</span>}</div><p className="mt-1 text-sm text-foreground">{end.logradouro}, {end.numero}{end.complemento ? `, ${end.complemento}` : ''} — {end.bairro}, {end.cidade}/{end.uf}</p><p className="mt-1 text-xs text-muted-foreground">CEP <span className="code">{formatarCep(end.cep)}</span></p></div>
              </label>
            );
          })}
          {enderecos.length < LIMITE_ENDERECOS ? (
            <label className={clsCard(cadastrandoNovo)}><input type="radio" name="endereco-entrega" value="novo" checked={cadastrandoNovo} onChange={() => { setCadastrandoNovo(true); setAvisoNovo(undefined); selecionarEndereco(null); }} className="mt-1 size-5 shrink-0 accent-primary" /><div className="min-w-0 flex-1"><span className="text-sm font-semibold text-foreground">Cadastrar novo Endereço de Entrega</span><p className="mt-0.5 text-xs text-muted-foreground">Busca automática por CEP (ViaCEP) com preenchimento manual em caso de indisponibilidade.</p></div></label>
          ) : <p className="text-xs text-muted-foreground">Limite de {LIMITE_ENDERECOS} endereços atingido.</p>}
        </fieldset>
      )}
      {(semEnderecos || cadastrandoNovo) && <div className="mt-4"><EnderecoForm aoSalvar={aoSalvarNovo} aoCancelar={aoCancelarNovo} /></div>}
      {enderecoSelecionado && (
        <div className="mt-4 rounded-xl border border-border bg-muted/50 p-4 text-sm">
          {calculandoFrete ? <p role="status" aria-live="polite" className="text-muted-foreground">Calculando frete para o CEP <span className="code">{formatarCep(enderecoSelecionado.cep)}</span>...</p>
            : erroFrete ? <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-destructive"><span>{erroFrete}</span><button type="button" onClick={recalcularFrete} className="tap rounded-lg border border-destructive px-3 text-xs font-semibold hover:bg-destructive-soft">Tentar novamente</button></div>
              : freteSimulado ? <div role="status" aria-live="polite" className="space-y-1"><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium text-foreground">Frete para o CEP <span className="code">{formatarCep(freteSimulado.cep)}</span> · Região {freteSimulado.regiaoFreteDigito}</span>{freteSimulado.freteGratis ? <strong className="font-semibold text-success">Frete grátis</strong> : <strong className="num font-semibold text-foreground">{formatarCentavosBrl(freteSimulado.valorCentavos)}</strong>}</div><p className="text-xs text-muted-foreground">Prazo estimado: <strong className="num text-foreground">{freteSimulado.prazoEntregaDiasUteis} {freteSimulado.prazoEntregaDiasUteis === 1 ? 'dia útil' : 'dias úteis'}</strong></p></div> : null}
        </div>
      )}
      <div className="mt-6 space-y-2 border-t border-border pt-4">
        {!enderecoEntregaId && <p id="aviso-endereco-obrigatorio" className="text-xs text-muted-foreground">Escolha ou cadastre um Endereço de Entrega para continuar para o pagamento.</p>}
        <div className="flex flex-wrap items-center justify-between gap-2"><Link href="/checkout?etapa=identificacao" className="tap inline-flex items-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium hover:bg-muted">Voltar</Link><button type="button" disabled={!enderecoEntregaId} aria-describedby={!enderecoEntregaId ? 'aviso-endereco-obrigatorio' : undefined} onClick={() => irParaEtapa('pagamento')} className="tap inline-flex items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50">Continuar para Pagamento</button></div>
      </div>
    </section>
  );
}
