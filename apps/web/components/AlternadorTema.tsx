'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

export type ModoTema = 'light' | 'dark' | 'system';

const CHAVE_TEMA = 'tema-loja';

const ROTULOS_TEMA: Record<ModoTema, string> = {
  light: 'Claro',
  dark: 'Escuro',
  system: 'Sistema',
};

const PROXIMO_TEMA: Record<ModoTema, ModoTema> = {
  light: 'dark',
  dark: 'system',
  system: 'light',
};

const ouvintesTema = new Set<() => void>();

function notificarOuvintesTema() {
  for (const ouvinte of ouvintesTema) {
    ouvinte();
  }
}

function assinarTema(ouvinte: () => void) {
  ouvintesTema.add(ouvinte);
  const aoMudarStorage = (evento: StorageEvent) => {
    if (evento.key === null || evento.key === CHAVE_TEMA) {
      ouvinte();
    }
  };
  window.addEventListener('storage', aoMudarStorage);
  return () => {
    ouvintesTema.delete(ouvinte);
    window.removeEventListener('storage', aoMudarStorage);
  };
}

function lerModoSalvo(): ModoTema {
  if (typeof window === 'undefined') return 'light';
  try {
    const salvo = window.localStorage.getItem(CHAVE_TEMA);
    if (salvo === 'light' || salvo === 'dark' || salvo === 'system') {
      return salvo;
    }
  } catch {
    // Modo privado restrito: mantém o padrão Claro sem falhar.
  }
  return 'light';
}

function lerModoServidor(): ModoTema {
  return 'light';
}

function aplicarTemaNoDocumento(modo: ModoTema) {
  if (typeof window === 'undefined') return;
  const mediaEscuro = window.matchMedia('(prefers-color-scheme: dark)');
  const escuro = modo === 'dark' || (modo === 'system' && mediaEscuro.matches);
  const raiz = document.documentElement;
  raiz.classList.toggle('dark', escuro);
  raiz.dataset.tema = modo;
}

export function AlternadorTema() {
  const modo = useSyncExternalStore(assinarTema, lerModoSalvo, lerModoServidor);

  useEffect(() => {
    aplicarTemaNoDocumento(modo);

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const aoMudarSistema = () => {
      if (lerModoSalvo() === 'system') {
        aplicarTemaNoDocumento('system');
      }
    };
    media.addEventListener('change', aoMudarSistema);
    return () => media.removeEventListener('change', aoMudarSistema);
  }, [modo]);

  function selecionarModo(novoModo: ModoTema) {
    try {
      window.localStorage.setItem(CHAVE_TEMA, novoModo);
    } catch {
      // Ignora erro de armazenamento em modo privado.
    }
    aplicarTemaNoDocumento(novoModo);
    notificarOuvintesTema();
  }

  function alternarCiclo() {
    selecionarModo(PROXIMO_TEMA[modo]);
  }

  return (
    <div className="flex shrink-0 items-center">
      {/* Controle segmentado no desktop (DESIGN.md §3.3) */}
      <div
        role="group"
        aria-label="Tema"
        className="hidden shrink-0 items-center gap-1 rounded-lg border border-border bg-muted p-1 md:flex"
      >
        {(
          [
            { id: 'light', rotulo: 'Claro', Icone: Sun },
            { id: 'dark', rotulo: 'Escuro', Icone: Moon },
            { id: 'system', rotulo: 'Sistema', Icone: Monitor },
          ] as const
        ).map(({ id, rotulo, Icone }) => {
          const ativo = modo === id;
          return (
            <button
              key={id}
              type="button"
              data-theme-set={id}
              aria-pressed={ativo}
              onClick={() => selecionarModo(id)}
              className="tap inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-card/70 aria-pressed:bg-card aria-pressed:shadow-hairline"
            >
              <Icone aria-hidden="true" className="size-4" strokeWidth={1.75} />
              <span>{rotulo}</span>
            </button>
          );
        })}
      </div>

      {/* Botão de ciclo no mobile (DESIGN.md §3.3) */}
      <button
        type="button"
        data-theme-cycle
        onClick={alternarCiclo}
        aria-label={`Tema: ${ROTULOS_TEMA[modo]}. Alternar tema`}
        className="tap inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted md:hidden"
      >
        {modo === 'dark' ? (
          <Moon aria-hidden="true" className="size-4" strokeWidth={1.75} />
        ) : modo === 'system' ? (
          <Monitor aria-hidden="true" className="size-4" strokeWidth={1.75} />
        ) : (
          <Sun aria-hidden="true" className="size-4" strokeWidth={1.75} />
        )}
        <span>{ROTULOS_TEMA[modo]}</span>
      </button>
    </div>
  );
}
