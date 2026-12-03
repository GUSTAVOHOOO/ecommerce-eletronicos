'use client';
import { useId, useState, type FormEvent } from 'react';
import { Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { SalvarAvaliacaoEntrada } from '@/lib/avaliacoes';

export interface ResultadoEnvioAvaliacao { ok: boolean; erro?: string; aviso?: string }
export interface FormAvaliacaoProps { valorInicial?: { nota?: number | null; comentario?: string | null }; aoEnviar: (dados: SalvarAvaliacaoEntrada) => void | ResultadoEnvioAvaliacao | Promise<void | ResultadoEnvioAvaliacao>; textoBotao?: string; aoCancelar?: () => void; tituloProduto?: string }
const LIMITE = 2000, NOTAS = [1, 2, 3, 4, 5] as const;
const rotuloNota = (n: number) => `${n} ${n === 1 ? 'estrela' : 'estrelas'}`;
const CLS_BASE = 'tap inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 text-sm transition-colors duration-[120ms] ease-snappy focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-ring-offset';

export function FormAvaliacao({ valorInicial, aoEnviar, textoBotao = 'Publicar Avaliação', aoCancelar, tituloProduto }: FormAvaliacaoProps) {
  const base = useId(), idErroNota = `${base}-en`, idComent = `${base}-cm`, idCont = `${base}-ct`, idErroComent = `${base}-ec`;
  const [nota, setNota] = useState(() => (valorInicial?.nota && valorInicial.nota >= 1 && valorInicial.nota <= 5 ? Math.trunc(valorInicial.nota) : 0));
  const [comentario, setComentario] = useState(() => valorInicial?.comentario ?? '');
  const [erroNota, setErroNota] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [retorno, setRetorno] = useState<{ erro?: string; aviso?: string }>({});
  const acimaLimite = comentario.length > LIMITE;

  async function aoSubmeter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setRetorno({});
    if (!Number.isInteger(nota) || nota < 1 || nota > 5) { setErroNota('Selecione uma nota de 1 a 5 estrelas.'); return; }
    if (acimaLimite) return;
    setErroNota(''); setEnviando(true);
    try {
      const res = await aoEnviar({ nota, comentario: comentario.trim() === '' ? null : comentario });
      if (res && !res.ok) setRetorno({ erro: res.erro ?? 'Não foi possível salvar sua avaliação.' });
      else if (res?.aviso) setRetorno({ aviso: res.aviso });
    } finally { setEnviando(false); }
  }

  return (
    <form onSubmit={aoSubmeter} noValidate className="space-y-4 rounded-xl border border-border bg-muted/40 p-4">
      <fieldset aria-describedby={erroNota ? idErroNota : undefined}>
        <legend className="text-sm font-medium text-foreground">Nota de 1 a 5 estrelas{tituloProduto ? ` — ${tituloProduto}` : ''} <span aria-hidden="true" className="text-primary-text">*</span></legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {NOTAS.map((n) => (<label key={n} className={`${CLS_BASE} ${nota === n ? 'border-primary bg-primary-soft font-semibold text-primary-text shadow-hairline' : 'border-border-strong bg-card font-medium text-foreground hover:bg-muted'}`}><input type="radio" name="nota" value={n} checked={nota === n} onChange={() => { setNota(n); setErroNota(''); }} className="sr-only" /><Star aria-hidden="true" className={`size-4 shrink-0 ${n <= nota ? 'fill-current text-warning-strong' : 'text-muted-foreground'}`} strokeWidth={1.75} /><span>{rotuloNota(n)}</span></label>))}
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">{nota > 0 ? `Nota selecionada: ${rotuloNota(nota)}.` : 'Use as setas do teclado ou clique para escolher a nota.'}</p>
        {erroNota && <p id={idErroNota} role="alert" className="mt-1.5 text-sm font-medium text-destructive">{erroNota}</p>}
      </fieldset>
      <div>
        <div className="flex items-center justify-between gap-2"><label htmlFor={idComent} className="text-sm font-medium text-foreground">Comentário (opcional)</label><span id={idCont} aria-live="polite" className={`num text-xs font-medium ${acimaLimite ? 'text-destructive' : 'text-muted-foreground'}`}>{comentario.length}/{LIMITE}</span></div>
        <textarea id={idComent} name="comentario" rows={3} value={comentario} onChange={(e) => setComentario(e.target.value)} aria-invalid={acimaLimite || undefined} aria-describedby={acimaLimite ? `${idCont} ${idErroComent}` : idCont} placeholder="Conte como foi o desempenho, acabamento e uso diário do produto..." className="tap mt-1 w-full rounded-lg border border-input bg-card p-3 text-sm text-foreground placeholder:text-muted-foreground aria-invalid:border-destructive" />
        {acimaLimite && <p id={idErroComent} role="alert" className="mt-1.5 text-sm font-medium text-destructive">O comentário deve ter no máximo 2.000 caracteres.</p>}
      </div>
      {retorno.erro && <p role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm text-destructive">{retorno.erro}</p>}
      {retorno.aviso && <p role="status" aria-live="polite" className="rounded-lg border border-success bg-success-soft p-3 text-sm text-success">{retorno.aviso}</p>}
      <div className="flex flex-wrap items-center gap-2"><Button type="submit" disabled={enviando || acimaLimite}>{enviando ? 'Salvando...' : textoBotao}</Button>{aoCancelar && <Button type="button" variant="outline" onClick={aoCancelar}>Cancelar</Button>}</div>
    </form>
  );
}
