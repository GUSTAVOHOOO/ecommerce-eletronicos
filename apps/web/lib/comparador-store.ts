// [D-21] [RN-CAT-11] [UC-CAT-03] Persistência em localStorage e estado reativo do comparador (2 a 4 Produtos da mesma Categoria).
'use client';
import { useSyncExternalStore } from 'react';

export const CHAVE_COMPARADOR_STORAGE = 'comparador-loja';
export const LIMITE_COMPARACAO = 4;
export const MINIMO_COMPARACAO = 2;
export interface ItemComparacao { readonly id: string; readonly nome: string; readonly slug: string; readonly categoriaId: string; readonly categoriaNome?: string }
export interface FeedbackComparacao { readonly tipo: 'limite' | 'categoria'; readonly mensagem: string; readonly pendente?: ItemComparacao }
export interface EstadoComparador { readonly itens: readonly ItemComparacao[]; readonly feedback: FeedbackComparacao | null; readonly naPaginaComparar: boolean }
export type ResultadoAlternarComparacao = { readonly ok: true; readonly acao: 'adicionado' | 'removido' } | { readonly ok: false; readonly motivo: 'limite' | 'categoria'; readonly mensagem: string };

const ESTADO_SERVIDOR: EstadoComparador = { itens: [], feedback: null, naPaginaComparar: false };
const ouvintes = new Set<() => void>();
let estado: EstadoComparador = ESTADO_SERVIDOR;
let hidratado = false;

function lerStorage(): ItemComparacao[] {
  if (typeof window === 'undefined') return [];
  try {
    const lista: unknown = JSON.parse(window.localStorage.getItem(CHAVE_COMPARADOR_STORAGE) ?? '[]');
    const ok = Array.isArray(lista) ? lista.filter((x): x is ItemComparacao => typeof x === 'object' && x !== null && typeof (x as ItemComparacao).id === 'string' && typeof (x as ItemComparacao).nome === 'string' && typeof (x as ItemComparacao).slug === 'string' && typeof (x as ItemComparacao).categoriaId === 'string') : [];
    const cat = ok[0]?.categoriaId;
    return cat ? ok.filter((i) => i.categoriaId === cat).slice(0, LIMITE_COMPARACAO) : [];
  } catch { return []; }
}
const salvar = (itens: readonly ItemComparacao[]) => { if (typeof window !== 'undefined') try { if (itens.length === 0) window.localStorage.removeItem(CHAVE_COMPARADOR_STORAGE); else window.localStorage.setItem(CHAVE_COMPARADOR_STORAGE, JSON.stringify(itens)); } catch { /* privado */ } };
const hidratar = () => { if (!hidratado && typeof window !== 'undefined') { hidratado = true; const itens = lerStorage(); if (itens.length > 0) estado = { ...estado, itens }; } };
const emitir = (prox: EstadoComparador, persistir = false) => { estado = prox; if (persistir) salvar(prox.itens); ouvintes.forEach((cb) => cb()); };
export const montarUrlComparar = (ids: readonly string[]) => (ids.length >= MINIMO_COMPARACAO ? `/comparar?ids=${ids.map(encodeURIComponent).join(',')}` : '/comparar');
export function alternarProdutoComparacao(item: ItemComparacao): ResultadoAlternarComparacao {
  hidratar();
  if (estado.itens.some((a) => a.id === item.id)) { emitir({ ...estado, itens: estado.itens.filter((a) => a.id !== item.id), feedback: null }, true); return { ok: true, acao: 'removido' }; }
  if (estado.itens[0] && estado.itens[0].categoriaId !== item.categoriaId) { const mensagem = 'Só é possível comparar Produtos da mesma Categoria. Deseja iniciar uma nova comparação com este Produto?'; emitir({ ...estado, feedback: { tipo: 'categoria', mensagem, pendente: item } }); return { ok: false, motivo: 'categoria', mensagem }; }
  if (estado.itens.length >= LIMITE_COMPARACAO) { const mensagem = 'Limite de 4 Produtos atingido na comparação. Remova um Produto antes de adicionar outro.'; emitir({ ...estado, feedback: { tipo: 'limite', mensagem } }); return { ok: false, motivo: 'limite', mensagem }; }
  emitir({ ...estado, itens: [...estado.itens, item], feedback: null }, true);
  return { ok: true, acao: 'adicionado' };
}
export const iniciarNovaComparacao = (item: ItemComparacao) => { hidratar(); emitir({ ...estado, itens: [item], feedback: null }, true); };
export const removerDoComparador = (id: string) => { hidratar(); emitir({ ...estado, itens: estado.itens.filter((i) => i.id !== id), feedback: null }, true); };
export const removerIndisponiveisComparador = (ids: readonly string[]) => { if (ids.length === 0) return; hidratar(); const bl = new Set(ids); const rest = estado.itens.filter((i) => !bl.has(i.id)); if (rest.length !== estado.itens.length) emitir({ ...estado, itens: rest }, true); };
export const limparComparador = () => { hidratar(); emitir({ ...estado, itens: [], feedback: null }, true); };
export const dispensarFeedbackComparacao = () => emitir({ ...estado, feedback: null });
export const definirNaPaginaComparar = (ativa: boolean) => { if (estado.naPaginaComparar !== ativa) emitir({ ...estado, naPaginaComparar: ativa }); };
export const resetarComparador = () => { hidratado = false; salvar([]); emitir(ESTADO_SERVIDOR); };
const assinar = (cb: () => void) => { ouvintes.add(cb); const onStorage = (ev: StorageEvent) => { if (ev.key === CHAVE_COMPARADOR_STORAGE) emitir({ ...estado, itens: lerStorage() }); }; if (typeof window !== 'undefined') window.addEventListener('storage', onStorage); return () => { ouvintes.delete(cb); if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage); }; };
export const useComparador = (): EstadoComparador => useSyncExternalStore(assinar, () => { hidratar(); return estado; }, () => ESTADO_SERVIDOR);
