'use client';
import Image from 'next/image';
import { useState } from 'react';
type Imagem = { id: string; arquivo: string; larguraPx: number; alturaPx: number };
export function Galeria({ imagens, nome }: { imagens: Imagem[]; nome: string }) {
  const [indice, setIndice] = useState(0);
  const [zoom, setZoom] = useState(false);
  const imagem = imagens[indice];
  return (
    <div>
      <div className="flex min-h-72 items-center justify-center overflow-hidden rounded-xl bg-card p-4 shadow-hairline">
        {imagem ? (
          <button
            type="button"
            onClick={() => setZoom(!zoom)}
            aria-label={zoom ? 'Reduzir imagem' : 'Ampliar imagem'}
            aria-pressed={zoom}
            className="min-h-12 cursor-zoom-in"
          >
            <Image
              src={`/imagens/${imagem.arquivo}`}
              alt={nome}
              width={imagem.larguraPx}
              height={imagem.alturaPx}
              priority={indice === 0}
              className={`max-h-[480px] w-auto object-contain transition-transform ${zoom ? 'scale-150' : ''}`}
            />
          </button>
        ) : (
          <span className="text-muted-foreground">Imagem indisponível</span>
        )}
      </div>
      {imagens.length > 1 && (
        <div className="mt-3 flex gap-2 overflow-x-auto">
          {imagens.map((img, i) => (
            <button
              key={img.id}
              type="button"
              aria-label={`Ver imagem ${i + 1}`}
              aria-pressed={i === indice}
              onClick={() => {
                setIndice(i);
                setZoom(false);
              }}
              className="min-h-12 min-w-12 rounded-lg border border-input bg-card p-1"
            >
              <Image
                src={`/imagens/${img.arquivo}`}
                alt=""
                width={48}
                height={48}
                className="h-12 w-12 object-contain"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
