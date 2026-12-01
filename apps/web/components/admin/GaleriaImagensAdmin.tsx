'use client';
// [UC-ADM-02] [RN-CAT-05] [RN-CAT-06] [RNF-SEG-20] Galeria administrativa de imagens com upload multipart ao BFF.
import { useId, useRef, useState, type ChangeEvent } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Star, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ImagemProdutoSaida } from '@/lib/admin-catalogo';
import { ERROS_API, MENSAGEM_ERRO_GERAL } from '@/lib/erros-api';
import { arquivoImagemProdutoSchema, MAX_IMAGENS_PRODUTO, MIMES_IMAGEM_PERMITIDOS, reordenarImagensProdutoSchema, type ReordenarImagensProdutoDados } from '@/lib/schemas/admin-catalogo';

export interface ResultadoAcaoGaleria { ok: boolean; erro?: string }
export interface GaleriaImagensAdminProps { produtoId: string; produtoAtivo: boolean; imagens: readonly ImagemProdutoSaida[]; aoReordenar: (dados: ReordenarImagensProdutoDados) => Promise<ResultadoAcaoGaleria>; aoRemover: (imagemId: string) => Promise<ResultadoAcaoGaleria>; }
const resolverSrc = (img: ImagemProdutoSaida) => (img.url.startsWith('/imagens/') ? img.url : img.arquivo ? `/imagens/${encodeURIComponent(img.arquivo)}` : img.url);
const erroUpload = (t: string) => { try { const c = (JSON.parse(t) as { codigo?: unknown }).codigo; if (typeof c === 'string' && Object.hasOwn(ERROS_API, c)) return ERROS_API[c as keyof typeof ERROS_API].mensagem; } catch { /* não JSON */ } return 'Não foi possível enviar a imagem.'; };
// XMLHttpRequest envia FormData com progresso para o próprio BFF same-origin; API-17 restringe fetch à API em lib/api.ts.
const enviarImagemBff = (produtoId: string, arquivo: File, aoProgresso: (pct: number) => void) => new Promise<ResultadoAcaoGaleria>((resolve) => {
  const xhr = new XMLHttpRequest(), form = new FormData();
  form.append('arquivo', arquivo, arquivo.name || 'imagem');
  xhr.open('POST', `/api/admin/produtos/${encodeURIComponent(produtoId)}/imagens`);
  xhr.setRequestHeader('Accept', 'application/json');
  xhr.upload?.addEventListener('progress', (ev) => { if (ev.lengthComputable && ev.total > 0) aoProgresso(Math.min(100, Math.round((ev.loaded / ev.total) * 100))); });
  xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300 ? { ok: true } : { ok: false, erro: erroUpload(xhr.responseText) });
  xhr.onerror = () => resolve({ ok: false, erro: MENSAGEM_ERRO_GERAL });
  xhr.send(form);
});

export function GaleriaImagensAdmin({ produtoId, produtoAtivo, imagens, aoReordenar, aoRemover }: GaleriaImagensAdminProps) {
  const router = useRouter(), inputId = useId(), inputRef = useRef<HTMLInputElement>(null);
  const lista = [...imagens].sort((a, b) => a.ordem - b.ordem);
  const [ocupado, setOcupado] = useState(false), [progresso, setProgresso] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null), [aviso, setAviso] = useState<string | null>(null);
  const limite = lista.length >= MAX_IMAGENS_PRODUTO, bloquearUltima = produtoAtivo && lista.length <= 1;
  async function executar(acao: () => Promise<ResultadoAcaoGaleria>, msgOk: string, msgErro: string) {
    setErro(null); setAviso(null); setOcupado(true);
    try { const res = await acao(); if (!res.ok) { setErro(res.erro ?? msgErro); return false; } setAviso(msgOk); router.refresh(); return true; } finally { setOcupado(false); }
  }
  const enviar = (e: ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0]; setErro(null); setAviso(null); if (!arquivo) return;
    if (limite) { setErro('Limite de 8 imagens por produto atingido.'); return; }
    const ok = arquivoImagemProdutoSchema.safeParse(arquivo);
    if (!ok.success) { setErro(ok.error.issues[0]?.message ?? 'Envie uma imagem JPEG, PNG ou WebP.'); if (inputRef.current) inputRef.current.value = ''; return; }
    setProgresso(0);
    void executar(() => enviarImagemBff(produtoId, ok.data, setProgresso), 'Imagem enviada com sucesso.', 'Não foi possível enviar a imagem.').then((res) => { setProgresso(null); if (res && inputRef.current) inputRef.current.value = ''; });
  };
  async function salvarOrdem(novaLista: ImagemProdutoSaida[], msgOk: string) {
    const temP = novaLista.some((img) => img.principal), parsed = reordenarImagensProdutoSchema.safeParse({ imagens: novaLista.map((img, i) => ({ imagemId: img.id, ordem: i + 1, principal: temP ? img.principal : i === 0 })) });
    if (!parsed.success) { setErro(parsed.error.issues[0]?.message ?? 'Não foi possível reordenar as imagens.'); return; }
    await executar(() => aoReordenar(parsed.data), msgOk, 'Não foi possível reordenar as imagens.');
  }
  const mover = (i: number, d: -1 | 1) => { const a = lista[i], b = lista[i + d]; if (!a || !b) return; const c = [...lista]; c[i] = b; c[i + d] = a; void salvarOrdem(c, 'Ordem das imagens atualizada.'); };
  const remover = (id: string) => { if (bloquearUltima) { setErro('Desative o produto antes de remover a última imagem.'); return; } void executar(() => aoRemover(id), 'Imagem removida.', 'Não foi possível remover a imagem.'); };

  return (
    <section aria-label="Galeria de imagens do produto" className="space-y-4 rounded-xl bg-card p-5 shadow-hairline">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="text-base font-semibold text-foreground">Imagens do Produto ({lista.length}/{MAX_IMAGENS_PRODUTO})</h2><p className="text-sm text-muted-foreground">JPEG, PNG ou WebP até 5 MB. Máximo de 8 imagens.</p></div>
        <div><label htmlFor={inputId} className="sr-only">Enviar nova imagem</label><input ref={inputRef} id={inputId} type="file" accept={MIMES_IMAGEM_PERMITIDOS.join(',')} disabled={ocupado || limite} onChange={enviar} className="tap block w-full max-w-xs cursor-pointer rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50" /></div>
      </div>
      {limite && <p role="note" className="rounded-lg border border-warning-strong bg-warning-soft p-3 text-sm text-warning">Limite de 8 imagens atingido. Remova uma imagem para enviar outra.</p>}
      {bloquearUltima && <p role="note" className="rounded-lg border border-warning-strong bg-warning-soft p-3 text-sm text-warning">Produto ativo exige ao menos 1 imagem (RN-CAT-05). Desative o produto antes de remover a última imagem.</p>}
      {progresso !== null && <p role="status" aria-live="polite" className="flex items-center gap-2 text-sm text-muted-foreground"><Upload aria-hidden="true" className="size-4" strokeWidth={1.75} /><span>Enviando imagem... {progresso}%</span></p>}
      {erro && <p role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm text-destructive">{erro}</p>}
      {aviso && <p role="status" aria-live="polite" className="rounded-lg border border-success bg-success-soft p-3 text-sm text-success">{aviso}</p>}
      {lista.length === 0 ? <p className="rounded-lg border border-border bg-muted/50 p-4 text-sm text-muted-foreground">Nenhuma imagem cadastrada. Envie ao menos 1 imagem para ativar o produto.</p> : (
        <ol className="space-y-2">{lista.map((img, i) => (
          <li key={img.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background p-3">
            <div className="flex items-center gap-3"><Image unoptimized src={resolverSrc(img)} alt={`Imagem ${i + 1} do produto`} width={64} height={64} className="size-16 rounded-md bg-muted object-contain p-1" /><div className="space-y-1"><div className="flex items-center gap-2"><span className="num text-xs font-semibold text-muted-foreground">#{i + 1}</span>{img.principal && <span className="inline-flex items-center gap-1 rounded-md bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary-text"><Star aria-hidden="true" className="size-3 fill-current" />Principal</span>}</div><p className="text-xs text-muted-foreground">{img.arquivo}</p></div></div>
            <div className="flex flex-wrap items-center gap-2">{!img.principal && <Button type="button" variant="outline" size="sm" disabled={ocupado} onClick={() => salvarOrdem(lista.map((it, idx) => ({ ...it, principal: idx === i })), 'Imagem principal atualizada.')}>Definir principal</Button>}<Button type="button" variant="outline" size="sm" disabled={ocupado || i === 0} aria-label={`Subir imagem ${i + 1}`} onClick={() => mover(i, -1)}><ArrowUp aria-hidden="true" className="size-4" /><span>Subir</span></Button><Button type="button" variant="outline" size="sm" disabled={ocupado || i === lista.length - 1} aria-label={`Descer imagem ${i + 1}`} onClick={() => mover(i, 1)}><ArrowDown aria-hidden="true" className="size-4" /><span>Descer</span></Button><Button type="button" variant="destructive" size="sm" disabled={ocupado || bloquearUltima} aria-label={`Remover imagem ${i + 1}`} onClick={() => remover(img.id)}><Trash2 aria-hidden="true" className="size-4" /><span>Remover</span></Button></div>
          </li>
        ))}</ol>
      )}
    </section>
  );
}
