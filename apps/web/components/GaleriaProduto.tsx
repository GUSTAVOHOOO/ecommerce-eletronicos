'use client';

import { useState, type KeyboardEvent } from 'react';
import Image from 'next/image';
import { Dialog } from '@base-ui/react/dialog';
import { ChevronLeft, ChevronRight, ImageOff, X, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface ImagemGaleriaItem { id: string; url: string; arquivo?: string; ordem: number; principal: boolean; larguraPx: number; alturaPx: number; }
export interface GaleriaProdutoProps { produtoNome: string; imagens: readonly ImagemGaleriaItem[]; variante?: 'pdp' | 'compacta'; }

const ESCALAS = ['scale-100', 'scale-150', 'scale-200'] as const;
const PERCENTUAIS = [100, 150, 200] as const;
const resolverSrc = (img: ImagemGaleriaItem) =>
  img.url.startsWith('/imagens/') ? img.url : img.arquivo ? `/imagens/${encodeURIComponent(img.arquivo)}` : img.url;

export function GaleriaProduto({ produtoNome, imagens, variante = 'pdp' }: GaleriaProdutoProps) {
  const lista = [...imagens].sort((a, b) => Number(b.principal) - Number(a.principal) || a.ordem - b.ordem).slice(0, 8);
  const [indice, setIndice] = useState(0);
  const [zoomAberto, setZoomAberto] = useState(false);
  const [nivelZoom, setNivelZoom] = useState(0);
  const [falhas, setFalhas] = useState<Record<string, boolean>>({});
  const atual = Math.min(indice, Math.max(0, lista.length - 1));
  const ativa = lista[atual];
  if (!ativa) return <section role="region" aria-roledescription="Galeria de imagens" aria-label={`Imagens de ${produtoNome}`} className="rounded-xl bg-card p-4 shadow-hairline"><div className="flex aspect-square flex-col items-center justify-center gap-2 rounded-lg bg-muted text-sm text-muted-foreground"><ImageOff aria-hidden="true" className="size-6" strokeWidth={1.75} /><span>Imagem indisponível</span></div></section>;

  const srcAtiva = resolverSrc(ativa);
  const irPara = (novo: number) => { setIndice(((novo % lista.length) + lista.length) % lista.length); setNivelZoom(0); };
  const aoTeclar = (e: KeyboardEvent) => {
    if (lista.length <= 1) return;
    const destino = { ArrowRight: atual + 1, ArrowLeft: atual - 1, Home: 0, End: lista.length - 1 }[e.key];
    if (destino !== undefined) { e.preventDefault(); irPara(destino); }
  };
  return (
    <section role="region" aria-roledescription="Galeria de imagens" aria-label={`Imagens de ${produtoNome}`} onKeyDown={aoTeclar} className="rounded-xl bg-card p-4 shadow-hairline">
      <p role="status" aria-live="polite" className="sr-only">Imagem {atual + 1} de {lista.length}</p>
      <div className={cn('flex flex-col gap-3', lista.length > 1 && 'lg:grid lg:grid-cols-[80px_1fr]')}>
        <div className={cn('relative aspect-square w-full overflow-hidden rounded-lg bg-muted', lista.length > 1 && 'order-1 lg:order-2')}>
          {!falhas[ativa.id] ? <Image unoptimized src={srcAtiva} alt={`${produtoNome} — imagem ${atual + 1} de ${lista.length}`} width={ativa.larguraPx || 800} height={ativa.alturaPx || 800} priority={atual === 0} onError={() => setFalhas((f) => ({ ...f, [ativa.id]: true }))} className="h-full w-full object-contain p-4" /> : <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground"><ImageOff aria-hidden="true" className="size-6" strokeWidth={1.75} /><span>Imagem indisponível</span></div>}
          <span className="num absolute bottom-3 left-3 rounded-md bg-card px-2.5 py-1 text-xs font-medium text-foreground shadow-hairline">{atual + 1} / {lista.length}</span>
          {variante === 'pdp' && <Button type="button" variant="outline" size="sm" onClick={() => { setNivelZoom(0); setZoomAberto(true); }} className="tap absolute bottom-2 right-2 bg-card shadow-hairline"><ZoomIn aria-hidden="true" className="size-4" strokeWidth={1.75} /><span>Ampliar imagem</span></Button>}
        </div>
        {lista.length > 1 && <div role="group" aria-label="Miniaturas do Produto" className="order-2 flex gap-2 overflow-x-auto pb-1 lg:order-1 lg:flex-col lg:overflow-visible">{lista.map((img, i) => <button key={img.id} type="button" onClick={() => irPara(i)} aria-label={`Selecionar imagem ${i + 1} de ${lista.length}`} aria-current={i === atual ? 'true' : undefined} className={cn('tap relative size-16 shrink-0 overflow-hidden rounded-lg border bg-muted p-1 transition-colors duration-[120ms] ease-snappy', i === atual ? 'border-primary ring-1 ring-primary' : 'border-border hover:border-border-strong')}><Image unoptimized src={resolverSrc(img)} alt="" width={64} height={64} className="h-full w-full object-contain" /></button>)}</div>}
      </div>
      {variante === 'pdp' && (
        <Dialog.Root open={zoomAberto} onOpenChange={(aberto) => { setZoomAberto(aberto); if (!aberto) setNivelZoom(0); }}>
          <Dialog.Portal>
            <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/60 transition-opacity duration-[200ms] ease-snappy data-[starting-style]:opacity-0 data-[ending-style]:opacity-0" />
            <Dialog.Popup data-motion="scale" onKeyDown={aoTeclar} className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2 -translate-y-1/2 rounded-xl bg-popover p-4 text-popover-foreground shadow-popover transition-[opacity,transform] duration-[200ms] ease-snappy data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0">
              <div className="flex items-center justify-between gap-2 border-b border-border pb-3"><Dialog.Title className="text-base font-semibold">Ampliação — {produtoNome} ({atual + 1} de {lista.length})</Dialog.Title><Dialog.Close render={<Button type="button" variant="outline" size="sm" className="tap" />}><X aria-hidden="true" className="size-4" strokeWidth={1.75} /><span>Fechar</span></Dialog.Close></div>
              <div className="my-4 aspect-[4/3] w-full overflow-auto rounded-lg bg-muted p-4"><Image unoptimized src={srcAtiva} alt={`${produtoNome} ampliada (${atual + 1} de ${lista.length})`} width={ativa.larguraPx || 800} height={ativa.alturaPx || 800} className={cn('h-full w-full origin-center object-contain transition-transform duration-[160ms] ease-snappy', ESCALAS[nivelZoom] ?? 'scale-100')} /></div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2"><Button type="button" variant="outline" size="sm" className="tap" disabled={nivelZoom === 0} onClick={() => setNivelZoom((z) => Math.max(0, z - 1))}><ZoomOut aria-hidden="true" className="size-4" strokeWidth={1.75} /><span>Zoom -</span></Button><span className="num text-xs font-medium text-muted-foreground">{PERCENTUAIS[nivelZoom] ?? 100}%</span><Button type="button" variant="outline" size="sm" className="tap" disabled={nivelZoom === ESCALAS.length - 1} onClick={() => setNivelZoom((z) => Math.min(ESCALAS.length - 1, z + 1))}><ZoomIn aria-hidden="true" className="size-4" strokeWidth={1.75} /><span>Zoom +</span></Button></div>
                {lista.length > 1 && <div className="flex items-center gap-2"><Button type="button" variant="outline" size="sm" className="tap" onClick={() => irPara(atual - 1)}><ChevronLeft aria-hidden="true" className="size-4" strokeWidth={1.75} /><span>Imagem anterior</span></Button><Button type="button" variant="outline" size="sm" className="tap" onClick={() => irPara(atual + 1)}><span>Próxima imagem</span><ChevronRight aria-hidden="true" className="size-4" strokeWidth={1.75} /></Button></div>}
              </div>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </section>
  );
}
