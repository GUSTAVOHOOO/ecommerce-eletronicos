'use client';
// [UC-ADM-06] [RN-FRT-01..07] [RN-PED-03..04] [D-10] [D-11] Editor das 10 Regiões de Frete e Parâmetros da loja.
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { atualizarConfiguracoesAdmin, atualizarRegiaoFreteAdmin, type ResultadoAtualizarConfiguracoes, type ResultadoAtualizarRegiaoFrete } from '@/app/(admin)/admin/frete/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { AtualizarConfiguracoesLojaEntrada, AtualizarRegiaoFreteEntrada, ConfiguracoesLojaSaida, FaixaFreteEntrada, RegiaoFreteSaida } from '@/lib/admin-frete';
import { formatarCentavosBrl } from '@/lib/dinheiro';

const NOMES: Record<string, string> = { '0': 'Grande São Paulo', '1': 'Interior de São Paulo', '2': 'Rio de Janeiro e Espírito Santo', '3': 'Minas Gerais', '4': 'Bahia e Sergipe', '5': 'PE, AL, PB e RN', '6': 'Norte e CE, PI, MA', '7': 'Centro-Oeste e RO, TO', '8': 'Paraná e Santa Catarina', '9': 'Rio Grande do Sul' };
const centavosParaBrl = (c: number) => (c / 100).toFixed(2).replace('.', ',');
const brlParaCentavos = (v: string) => { const s = v.trim().replace(/^R\$\s*/i, '').replace(/\s+/g, ''); return /^-?\d+(?:[.,]\d{1,2})?$|^-?\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(s) ? Math.round(Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s) * 100) : Number.NaN; };
const brlPos = (r: string) => z.string().refine((v) => { const c = brlParaCentavos(v); return Number.isSafeInteger(c) && c >= 1; }, `${r} deve ser maior que zero.`);
const configFormSchema = z.object({ maxUnidadesPorProduto: z.number({ error: 'Informe um número inteiro.' }).int('Informe um número inteiro.').min(1, 'Máximo de unidades deve ser maior que zero.').max(100, 'Máximo permitido: 100 unidades.'), maxPedidosAguardando: z.number({ error: 'Informe um número inteiro.' }).int('Informe um número inteiro.').min(1, 'Máximo de pedidos aguardando deve ser maior que zero.').max(50, 'Máximo permitido: 50 pedidos.'), freteGratisAcimaDeReais: brlPos('Valor mínimo para Frete grátis'), parcelaMinimaReais: brlPos('Parcela mínima') });
type ConfigForm = z.infer<typeof configFormSchema>;
type LinhaFaixa = { pesoMin: string; pesoMax: string; valor: string };
const CAMPOS_CONFIG = [{ nome: 'maxUnidadesPorProduto', id: 'param-max-un', rotulo: 'Máx. unidades por Produto (D-10)', tipo: 'number', modo: 'numeric' }, { nome: 'maxPedidosAguardando', id: 'param-max-ped', rotulo: 'Máx. Pedidos Aguardando Pagamento (D-10)', tipo: 'number', modo: 'numeric' }, { nome: 'freteGratisAcimaDeReais', id: 'param-frete-gratis', rotulo: 'Frete grátis acima de R$ (D-11)', tipo: 'text', modo: 'decimal' }, { nome: 'parcelaMinimaReais', id: 'param-parcela-min', rotulo: 'Parcela mínima no cartão R$ (D-07)', tipo: 'text', modo: 'decimal' }] as const;
const linhasDe = (r: RegiaoFreteSaida): LinhaFaixa[] => r.faixas.map((f) => ({ pesoMin: String(f.pesoMinGramas), pesoMax: f.pesoMaxGramas === null ? '' : String(f.pesoMaxGramas), valor: centavosParaBrl(f.valorCentavos) }));
const intCampo = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v.trim()) : Number.NaN);

function validarLinhasCliente(linhas: LinhaFaixa[]): { faixas: FaixaFreteEntrada[]; erros: Record<number, string> } {
  const erros: Record<number, string> = {}, faixas: FaixaFreteEntrada[] = [];
  if (linhas.length === 0) return { faixas, erros: { 0: 'Informe ao menos uma faixa de peso (RN-FRT-07).' } };
  linhas.forEach((l, i) => {
    const min = intCampo(l.pesoMin), max = l.pesoMax.trim() === '' ? null : intCampo(l.pesoMax), val = brlParaCentavos(l.valor), ult = i === linhas.length - 1, ant = i > 0 ? faixas[i - 1]!.pesoMaxGramas : null;
    faixas.push({ pesoMinGramas: min, pesoMaxGramas: max, valorCentavos: val });
    if (i === 0 && min !== 0) erros[i] ??= 'A primeira faixa deve começar em 0 g (RN-FRT-07).';
    if (!Number.isSafeInteger(min) || min < 0) erros[i] ??= 'Peso mínimo deve ser inteiro >= 0 g.';
    if (!Number.isSafeInteger(val) || val < 0) erros[i] ??= 'Informe valor em R$ maior ou igual a 0,00.';
    if (ult && max !== null) erros[i] ??= 'A última faixa deve ficar sem limite superior (RN-FRT-07).';
    if (!ult && (max === null || !Number.isSafeInteger(max) || max <= min)) erros[i] ??= 'Informe limite superior inteiro maior que o peso mínimo.';
    if (ant !== null && Number.isSafeInteger(min) && min !== ant) erros[i] ??= min > ant ? `Buraco nas faixas entre ${ant} g e ${min} g (RN-FRT-02).` : `Sobreposição com a faixa anterior (até ${ant} g) (RN-FRT-02).`;
  });
  return { faixas, erros };
}
export interface EditorFreteLimitesProps { regioesIniciais: RegiaoFreteSaida[]; configuracoesIniciais: ConfiguracoesLojaSaida; aoSalvarRegiao?: (digitoCep: string, entrada: AtualizarRegiaoFreteEntrada) => Promise<ResultadoAtualizarRegiaoFrete>; aoSalvarConfiguracoes?: (entrada: AtualizarConfiguracoesLojaEntrada) => Promise<ResultadoAtualizarConfiguracoes>; }
export function EditorFreteLimites({ regioesIniciais, configuracoesIniciais, aoSalvarRegiao = atualizarRegiaoFreteAdmin, aoSalvarConfiguracoes = atualizarConfiguracoesAdmin }: EditorFreteLimitesProps) {
  const router = useRouter(), [config, setConfig] = useState(configuracoesIniciais), [msgConfig, setMsgConfig] = useState<string | null>(null);
  const [regioes, setRegioes] = useState(regioesIniciais), [digitoAtivo, setDigitoAtivo] = useState(regioesIniciais[0]?.digitoCep ?? '0');
  const ativa = regioes.find((r) => r.digitoCep === digitoAtivo) ?? regioes[0];
  const [prazo, setPrazo] = useState(String(ativa?.prazoEntregaDiasUteis ?? 1)), [linhas, setLinhas] = useState<LinhaFaixa[]>(() => (ativa ? linhasDe(ativa) : []));
  const [errosFaixas, setErrosFaixas] = useState<Record<number, string>>({}), [erroRegiao, setErroRegiao] = useState<string | null>(null), [msgRegiao, setMsgRegiao] = useState<string | null>(null);
  const [salvandoRegiao, iniciarRegiao] = useTransition(), [salvandoConfig, iniciarConfig] = useTransition();
  const { register, handleSubmit, setError, clearErrors, formState: { errors } } = useForm<ConfigForm>({ resolver: zodResolver(configFormSchema), mode: 'onSubmit', reValidateMode: 'onChange', defaultValues: { maxUnidadesPorProduto: configuracoesIniciais.maxUnidadesPorProduto, maxPedidosAguardando: configuracoesIniciais.maxPedidosAguardando, freteGratisAcimaDeReais: centavosParaBrl(configuracoesIniciais.freteGratisAcimaDeCentavos), parcelaMinimaReais: centavosParaBrl(configuracoesIniciais.parcelaMinimaCentavos) } });
  const selecionarRegiao = (r: RegiaoFreteSaida) => { setDigitoAtivo(r.digitoCep); setPrazo(String(r.prazoEntregaDiasUteis)); setLinhas(linhasDe(r)); setErrosFaixas({}); setErroRegiao(null); setMsgRegiao(null); };
  const enviarConfig = (d: ConfigForm) => { setMsgConfig(null); clearErrors(); iniciarConfig(async () => { const res = await aoSalvarConfiguracoes({ maxUnidadesPorProduto: d.maxUnidadesPorProduto, maxPedidosAguardando: d.maxPedidosAguardando, freteGratisAcimaDeCentavos: brlParaCentavos(d.freteGratisAcimaDeReais), parcelaMinimaCentavos: brlParaCentavos(d.parcelaMinimaReais) }); if (res.ok) { setConfig(res.configuracoes); setMsgConfig('Parâmetros da loja atualizados para os próximos Pedidos e cálculos de Frete.'); router.refresh(); return; } const mapa: Record<string, keyof ConfigForm> = { maxUnidadesPorProduto: 'maxUnidadesPorProduto', maxPedidosAguardando: 'maxPedidosAguardando', freteGratisAcimaDeCentavos: 'freteGratisAcimaDeReais', parcelaMinimaCentavos: 'parcelaMinimaReais' }; let marcou = false; for (const [k, c] of Object.entries(mapa)) { const m = res.errors?.[k]?.[0]; if (m) { setError(c, { type: 'server', message: m }); marcou = true; } } if (res.erro && !marcou) setError('root', { type: 'server', message: res.erro }); }); };
  const adicionarFaixa = () => setLinhas((ls) => { const u = ls[ls.length - 1], m = u ? intCampo(u.pesoMin) : 0, c = Number.isSafeInteger(m) ? m + 1000 : 1000; return [...ls.slice(0, -1), ...(u ? [{ ...u, pesoMax: String(c) }] : []), { pesoMin: String(c), pesoMax: '', valor: u?.valor ?? '0,00' }]; });
  const atualizarLinha = (i: number, c: keyof LinhaFaixa, v: string) => setLinhas((ls) => ls.map((l, idx) => (idx === i ? { ...l, [c]: v } : l)));
  const removerLinha = (i: number) => setLinhas((ls) => (ls.length > 1 ? ls.filter((_, idx) => idx !== i) : ls));
  const salvarRegiao = (ev: React.FormEvent) => { ev.preventDefault(); setMsgRegiao(null); setErroRegiao(null); const p = intCampo(prazo), { faixas, erros } = validarLinhasCliente(linhas); setErrosFaixas(erros); if (!Number.isSafeInteger(p) || p < 1 || p > 90) return setErroRegiao('Prazo de entrega deve ser inteiro entre 1 e 90 dias úteis.'); if (Object.keys(erros).length > 0) return setErroRegiao(Object.values(erros)[0] ?? 'Revise as faixas de peso.'); iniciarRegiao(async () => { const res = await aoSalvarRegiao(digitoAtivo, { prazoEntregaDiasUteis: p, faixas }); if (res.ok) { setRegioes((ls) => ls.map((r) => (r.digitoCep === res.regiao.digitoCep ? res.regiao : r))); setLinhas(linhasDe(res.regiao)); setErrosFaixas({}); setMsgRegiao(`Região ${res.regiao.digitoCep}xxxx-xxx atualizada para os próximos cálculos de Frete.`); router.refresh(); return; } if (res.errosFaixas) setErrosFaixas(res.errosFaixas); setErroRegiao(res.erro ?? 'Não foi possível salvar a região de frete.'); }); };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit(enviarConfig)} noValidate className="rounded-xl bg-card p-5 shadow-hairline">
        <h2 className="text-base font-semibold text-foreground">Parâmetros configuráveis da loja</h2>
        {errors.root?.message && <p role="alert" className="mt-3 rounded-lg border border-destructive bg-destructive-soft p-3 text-sm font-medium text-destructive">{errors.root.message}</p>}
        {msgConfig && <p role="status" aria-live="polite" className="mt-3 rounded-lg border border-success bg-success-soft p-3 text-sm font-medium text-success">{msgConfig}</p>}
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{CAMPOS_CONFIG.map((c) => { const err = errors[c.nome]; return (<div key={c.nome} className="space-y-1"><label htmlFor={c.id} className="text-sm font-medium text-foreground">{c.rotulo}</label><Input id={c.id} type={c.tipo} step={c.tipo === 'number' ? 1 : undefined} inputMode={c.modo} className="num" aria-invalid={!!err} aria-describedby={err ? `${c.id}-erro` : undefined} {...register(c.nome, c.tipo === 'number' ? { valueAsNumber: true } : undefined)} />{err && <p id={`${c.id}-erro`} role="alert" className="text-xs font-medium text-destructive">{err.message}</p>}</div>); })}</div>
        <div className="mt-4 flex justify-end"><Button type="submit" disabled={salvandoConfig}>{salvandoConfig ? 'Salvando...' : 'Salvar parâmetros'}</Button></div>
      </form>
      <section aria-labelledby="h-regioes-frete" className="rounded-xl bg-card p-5 shadow-hairline">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="h-regioes-frete" className="text-base font-semibold text-foreground">10 Regiões de Frete por primeiro dígito do CEP (RN-FRT-01)</h2><span className="num rounded-full bg-success-soft px-3 py-1 text-xs font-semibold text-success">Frete grátis acima de {formatarCentavosBrl(config.freteGratisAcimaDeCentavos)} (RN-FRT-04)</span></div>
        <div role="region" aria-label="Tabela das 10 Regiões de Frete" tabIndex={0} className="mt-4 overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[680px] text-left text-sm"><thead className="bg-muted text-xs uppercase text-muted-foreground"><tr><th className="px-3 py-2.5 font-semibold">CEP inicial</th><th className="px-3 py-2.5 font-semibold">Região de Frete</th><th className="px-3 py-2.5 font-semibold">Prazo base</th><th className="px-3 py-2.5 font-semibold">Faixas de peso</th><th className="px-3 py-2.5 font-semibold">Ação</th></tr></thead><tbody className="divide-y divide-border">{regioes.map((r) => (<tr key={r.digitoCep} className={r.digitoCep === digitoAtivo ? 'bg-primary-soft/50' : ''}><td className="code px-3 py-2.5 font-semibold">{r.digitoCep}xxxx-xxx</td><td className="px-3 py-2.5">{NOMES[r.digitoCep] ?? `Região ${r.digitoCep}`}</td><td className="num px-3 py-2.5">{r.prazoEntregaDiasUteis} {r.prazoEntregaDiasUteis === 1 ? 'dia útil' : 'dias úteis'}</td><td className="num px-3 py-2.5 text-xs text-muted-foreground">{r.faixas.map((f) => `${f.pesoMinGramas}g–${f.pesoMaxGramas ?? '∞'}: ${formatarCentavosBrl(f.valorCentavos)}`).join(' · ')}</td><td className="px-3 py-2.5"><Button type="button" variant={r.digitoCep === digitoAtivo ? 'default' : 'outline'} size="sm" aria-pressed={r.digitoCep === digitoAtivo} aria-label={`Editar região ${r.digitoCep}xxxx-xxx`} onClick={() => selecionarRegiao(r)}>Editar</Button></td></tr>))}</tbody></table></div>
      </section>
      {ativa && <form onSubmit={salvarRegiao} noValidate aria-labelledby="h-editor-regiao" className="space-y-4 rounded-xl bg-card p-5 shadow-hairline">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 id="h-editor-regiao" className="text-base font-semibold text-foreground">Editar Região {digitoAtivo}xxxx-xxx — {NOMES[digitoAtivo] ?? `Região ${digitoAtivo}`}</h2><p className="mt-0.5 text-xs text-muted-foreground">Faixas contínuas a partir de 0 g, sem buracos nem sobreposição, terminando sem limite superior (RN-FRT-07).</p></div><Button type="button" variant="outline" size="sm" onClick={adicionarFaixa}><Plus aria-hidden="true" />Adicionar faixa</Button></div>
        {erroRegiao && <p role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm font-medium text-destructive">{erroRegiao}</p>}
        {msgRegiao && <p role="status" aria-live="polite" className="rounded-lg border border-success bg-success-soft p-3 text-sm font-medium text-success">{msgRegiao}</p>}
        <div className="max-w-xs space-y-1"><label htmlFor="regiao-prazo" className="text-sm font-medium text-foreground">Prazo de entrega (dias úteis)</label><Input id="regiao-prazo" type="number" min={1} max={90} step={1} inputMode="numeric" className="num" value={prazo} onChange={(e) => setPrazo(e.target.value)} /></div>
        <div className="space-y-2">{linhas.map((l, i) => (<div key={i} className={`grid grid-cols-1 gap-3 rounded-lg border p-3 sm:grid-cols-12 ${errosFaixas[i] ? 'border-destructive bg-destructive-soft/40' : 'border-border bg-background'}`}>
          <div className="space-y-1 sm:col-span-3"><label htmlFor={`faixa-min-${i}`} className="text-xs font-medium text-foreground">Faixa {i + 1}: Peso mín. (g)</label><Input id={`faixa-min-${i}`} type="number" min={0} step={1} inputMode="numeric" className="num" aria-invalid={!!errosFaixas[i]} value={l.pesoMin} onChange={(e) => atualizarLinha(i, 'pesoMin', e.target.value)} /></div>
          <div className="space-y-1 sm:col-span-4"><label htmlFor={`faixa-max-${i}`} className="text-xs font-medium text-foreground">Faixa {i + 1}: Peso máx. exclusivo (g)</label><Input id={`faixa-max-${i}`} type="text" inputMode="numeric" placeholder="Sem limite (faixa aberta)" className="num" aria-invalid={!!errosFaixas[i]} value={l.pesoMax} onChange={(e) => atualizarLinha(i, 'pesoMax', e.target.value)} /></div>
          <div className="space-y-1 sm:col-span-3"><label htmlFor={`faixa-val-${i}`} className="text-xs font-medium text-foreground">Faixa {i + 1}: Valor (R$)</label><Input id={`faixa-val-${i}`} type="text" inputMode="decimal" className="num" aria-invalid={!!errosFaixas[i]} value={l.valor} onChange={(e) => atualizarLinha(i, 'valor', e.target.value)} /></div>
          <div className="flex items-end sm:col-span-2"><Button type="button" variant="outline" size="sm" className="w-full" disabled={linhas.length <= 1} aria-label={`Remover faixa ${i + 1}`} onClick={() => removerLinha(i)}><Trash2 aria-hidden="true" />Remover</Button></div>
          {errosFaixas[i] && <p role="alert" className="text-xs font-medium text-destructive sm:col-span-12">{errosFaixas[i]}</p>}
        </div>))}</div>
        <div className="flex justify-end"><Button type="submit" disabled={salvandoRegiao}>{salvandoRegiao ? 'Salvando...' : `Salvar região ${digitoAtivo}xxxx-xxx`}</Button></div>
      </form>}
    </div>
  );
}
