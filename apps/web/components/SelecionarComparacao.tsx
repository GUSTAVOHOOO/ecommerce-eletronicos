'use client';
import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { z } from 'zod';
import { carregarComparacao } from '@/app/(loja)/comparar/actions';

const chave = 'comparacao-produtos';
const idsSchema = z
  .array(z.uuid())
  .max(4)
  .refine((ids) => new Set(ids).size === ids.length);
const vazio = '[]';
function snapshot() {
  try {
    return sessionStorage.getItem(chave) ?? vazio;
  } catch {
    return vazio;
  }
}
function assinar(atualizar: () => void) {
  window.addEventListener('storage', atualizar);
  window.addEventListener('comparacao-alterada', atualizar);
  return () => {
    window.removeEventListener('storage', atualizar);
    window.removeEventListener('comparacao-alterada', atualizar);
  };
}
function interpretar(valor: string): string[] {
  try {
    const resultado = idsSchema.safeParse(JSON.parse(valor));
    return resultado.success ? resultado.data : [];
  } catch {
    return [];
  }
}
export function lerSelecao(): string[] {
  return interpretar(snapshot());
}
export function salvarSelecao(ids: string[]) {
  sessionStorage.setItem(chave, JSON.stringify(idsSchema.parse(ids)));
  window.dispatchEvent(new Event('comparacao-alterada'));
}
export function useSelecaoComparacao() {
  return interpretar(useSyncExternalStore(assinar, snapshot, () => vazio));
}

export function SelecionarComparacao({
  produtoId,
  categoriaId,
  nome,
}: {
  produtoId: string;
  categoriaId: string;
  nome: string;
}) {
  const ids = useSelecaoComparacao();
  const [erro, setErro] = useState('');
  const [pendente, setPendente] = useState(false);
  const selecionado = ids.includes(produtoId);
  async function alterar() {
    setErro('');
    const atual = lerSelecao();
    if (atual.includes(produtoId)) {
      try {
        salvarSelecao(atual.filter((id) => id !== produtoId));
      } catch {
        setErro('Não foi possível salvar a seleção neste navegador.');
      }
      return;
    }
    if (atual.length >= 4) {
      setErro('Você pode comparar até 4 produtos.');
      return;
    }
    setPendente(true);
    try {
      if (atual.length) {
        const resultado = await carregarComparacao([...atual, produtoId]);
        if (resultado.erro) {
          setErro(resultado.erro);
          return;
        }
        if (
          !resultado.dados ||
          resultado.dados.categoriaId !== categoriaId ||
          resultado.dados.indisponiveis.length ||
          ![...atual, produtoId].every((id) => resultado.dados!.produtos.some((p) => p.id === id))
        ) {
          setErro('Um produto está indisponível. Atualize a seleção antes de comparar.');
          return;
        }
        if (JSON.stringify(lerSelecao()) !== JSON.stringify(atual)) {
          setErro('A seleção mudou. Tente novamente.');
          return;
        }
      }
      salvarSelecao([...atual, produtoId]);
    } catch {
      setErro('Não foi possível salvar a seleção neste navegador.');
    } finally {
      setPendente(false);
    }
  }
  return (
    <div className="text-sm">
      <button
        type="button"
        onClick={alterar}
        disabled={pendente}
        aria-pressed={selecionado}
        aria-label={`${selecionado ? 'Remover da comparação' : 'Selecionar para comparar'}: ${nome}`}
        className="min-h-12 rounded-lg border border-input px-3 hover:bg-muted"
      >
        {pendente
          ? 'Validando…'
          : selecionado
            ? 'Remover da comparação'
            : 'Selecionar para comparar'}
      </button>
      {erro && (
        <p role="alert" className="mt-1 text-destructive">
          {erro}
        </p>
      )}
      {selecionado && (
        <Link href="/comparar" className="ml-2 inline-flex min-h-12 items-center underline">
          Comparar ({ids.length})
        </Link>
      )}
    </div>
  );
}
