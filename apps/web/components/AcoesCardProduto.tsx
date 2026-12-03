'use client';

import { useState } from 'react';
import * as nextNavigation from 'next/navigation';
import { Heart } from 'lucide-react';
import type { ResultadoAlternarListaDesejos } from '@/app/(cliente)/lista-desejos/actions';
import { Button } from '@/components/ui/button';
import { alternarProdutoComparacao, type ItemComparacao, useComparador } from '@/lib/comparador-store';
import { cn } from '@/lib/utils';

export type AcaoAlternarDesejos = (produtoId: string, adicionar: boolean, retorno?: string) => Promise<ResultadoAlternarListaDesejos>;

function lerRouterSeguro(): { push: (href: string) => void } | null {
  try { return typeof nextNavigation.useRouter === 'function' ? nextNavigation.useRouter() : null; } catch { return null; }
}

export interface BotaoDesejosCardProps {
  produtoId: string; produtoNome: string; naListaDesejos: boolean; carregandoAcao?: boolean; variante?: 'icone' | 'rotulo';
  onAlternarListaDesejos?: (produtoId: string) => void; acaoAlternarDesejos?: AcaoAlternarDesejos;
}

export function BotaoDesejosCard({
  produtoId, produtoNome, naListaDesejos, carregandoAcao = false, variante = 'icone', onAlternarListaDesejos, acaoAlternarDesejos,
}: BotaoDesejosCardProps) {
  const router = lerRouterSeguro();
  const [salvo, setSalvo] = useState<boolean | null>(null);
  const [pendente, setPendente] = useState(false);
  const [fb, setFb] = useState<{ erro: boolean; texto: string } | null>(null);
  const ativo = acaoAlternarDesejos ? (salvo ?? naListaDesejos) : naListaDesejos;

  async function aoClicar() {
    if (!acaoAlternarDesejos) { onAlternarListaDesejos?.(produtoId); return; }
    if (pendente) return;
    const anterior = ativo, proximo = !anterior;
    setSalvo(proximo); setPendente(true); setFb(null);
    const retorno = typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : '/';
    try {
      const res = await acaoAlternarDesejos(produtoId, proximo, retorno);
      if (res.ok) {
        setSalvo(res.naListaDesejos);
        setFb({ erro: false, texto: res.naListaDesejos ? `${produtoNome} adicionado à Lista de Desejos.` : `${produtoNome} removido da Lista de Desejos.` });
      } else if (res.exigeLogin) {
        setSalvo(anterior); router?.push(`/login?retorno=${encodeURIComponent(res.retorno ?? '/')}`);
      } else { setSalvo(anterior); setFb({ erro: true, texto: res.erro }); }
    } catch { setSalvo(anterior); setFb({ erro: true, texto: 'Não foi possível atualizar a Lista de Desejos. Tente novamente.' }); }
    finally { setPendente(false); }
  }

  const ehRotulo = variante === 'rotulo';
  const aviso = (
    <div aria-live="polite">
      {fb && <p role={fb.erro ? 'alert' : 'status'} className={ehRotulo ? cn('mt-2 text-xs font-medium', fb.erro ? 'text-destructive' : 'text-success') : fb.erro ? 'absolute inset-x-2 bottom-2 rounded-md bg-destructive-soft px-2 py-1 text-xs font-medium text-destructive shadow-hairline' : 'sr-only'}>{fb.texto}</p>}
    </div>
  );
  const botao = (
    <Button type="button" variant={ehRotulo && ativo ? 'secondary' : 'outline'} size={ehRotulo ? undefined : 'icon'} aria-pressed={ativo} aria-busy={pendente} disabled={carregandoAcao || pendente} aria-label={ehRotulo ? undefined : (ativo ? `Remover ${produtoNome} da Lista de Desejos` : `Adicionar ${produtoNome} à Lista de Desejos`)} onClick={() => void aoClicar()} className={ehRotulo ? cn('w-full sm:w-auto', ativo && 'border-primary bg-primary-soft text-primary-text') : cn('absolute right-2 top-2 rounded-full bg-card/90 backdrop-blur', ativo && 'border-primary text-primary-text')}>
      <Heart aria-hidden="true" className={cn('size-4', ativo && 'fill-current')} strokeWidth={1.75} />
      {ehRotulo && <span>{ativo ? 'Na Lista de Desejos' : 'Adicionar à Lista de Desejos'}</span>}
    </Button>
  );
  return ehRotulo ? <div>{botao}{aviso}</div> : <>{botao}{aviso}</>;
}

export interface AcoesCardProdutoProps {
  item: ItemComparacao; variante: 'grade' | 'listaDesejos'; disponivel: boolean;
  selecionadoParaComparar: boolean; comparacaoBloqueada: boolean; carregandoAcao: boolean;
  onAdicionarCarrinho?: (produtoId: string) => void;
  onAlternarListaDesejos?: (produtoId: string) => void;
  onAlternarComparacao?: (produtoId: string) => void;
}

export function AcoesCardProduto({
  item, variante, disponivel, selecionadoParaComparar, comparacaoBloqueada, carregandoAcao,
  onAdicionarCarrinho, onAlternarListaDesejos, onAlternarComparacao,
}: AcoesCardProdutoProps) {
  const [avisoComparacao, setAvisoComparacao] = useState('');
  const comparador = useComparador();
  const controlado = onAlternarComparacao !== undefined || comparacaoBloqueada;
  const selecionado = controlado ? selecionadoParaComparar : comparador.itens.some((i) => i.id === item.id);

  function aoAlternarComparacao() {
    if (controlado) {
      if (!selecionado && comparacaoBloqueada) { setAvisoComparacao('Limite de 4 Produtos atingido na comparação.'); return; }
      setAvisoComparacao('');
      onAlternarComparacao?.(item.id);
      return;
    }
    const res = alternarProdutoComparacao(item);
    setAvisoComparacao(res.ok ? '' : res.mensagem);
  }

  return (
    <>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
        {disponivel ? (
          <Button type="button" className="min-w-0 flex-1" disabled={carregandoAcao} onClick={() => onAdicionarCarrinho?.(item.id)}>
            {variante === 'listaDesejos' ? 'Mover para o Carrinho' : 'Adicionar ao Carrinho'}
          </Button>
        ) : (
          <Button type="button" className="min-w-0 flex-1" disabled>Indisponível</Button>
        )}
        {variante === 'listaDesejos' ? (
          <Button type="button" variant="outline" className="shrink-0" disabled={carregandoAcao} onClick={() => onAlternarListaDesejos?.(item.id)}>Remover</Button>
        ) : (
          <Button type="button" variant={selecionado ? 'secondary' : 'outline'} aria-pressed={selecionado} className={cn('shrink-0', selecionado && 'border-primary bg-primary-soft text-primary-text')} onClick={aoAlternarComparacao}>Comparar</Button>
        )}
      </div>
      <p role="status" aria-live="polite" className={avisoComparacao ? 'mt-2 text-xs font-medium text-warning' : 'sr-only'}>{avisoComparacao}</p>
    </>
  );
}
