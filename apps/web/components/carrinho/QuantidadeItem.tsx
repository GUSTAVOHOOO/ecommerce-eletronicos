'use client';
// [UC-CAR-01] [RNF-INT-13] Controles de quantidade e remoção em 1 ação, sem botão "Atualizar".
import { useState, useTransition } from 'react';
import { Trash2 } from 'lucide-react';
import { atualizarItemCarrinho, removerItemCarrinho } from '@/app/(loja)/carrinho/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export interface QuantidadeItemProps {
  produtoId: string; produtoNome: string; quantidade: number; estoqueDisponivel: number; produtoDesativado: boolean;
}
export function QuantidadeItem({ produtoId, produtoNome, quantidade, estoqueDisponivel, produtoDesativado }: QuantidadeItemProps) {
  const [prevQtd, setPrevQtd] = useState(quantidade);
  const [valor, setValor] = useState(String(quantidade));
  const [erro, setErro] = useState('');
  const [pendente, iniciar] = useTransition();
  if (prevQtd !== quantidade) { setPrevQtd(quantidade); setValor(String(quantidade)); }

  const aplicar = (nova: number) => {
    setValor(String(nova));
    iniciar(async () => { setErro(''); const r = await atualizarItemCarrinho({ produtoId, quantidade: nova }); if (!r.ok) { setValor(String(quantidade)); setErro(r.erro); } });
  };
  const remover = () => iniciar(async () => { setErro(''); const r = await removerItemCarrinho(produtoId); if (!r.ok) setErro(r.erro); });
  const bloq = produtoDesativado || pendente;
  const semMais = bloq || estoqueDisponivel <= 0 || quantidade >= estoqueDisponivel;
  return (
    <div data-produto-id={produtoId} data-estoque-disponivel={estoqueDisponivel} aria-busy={pendente} className="space-y-2 border-t border-border pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label={`Quantidade de ${produtoNome}`} className="flex items-center gap-1.5">
          <span className="sr-only">Quantidade: {quantidade}</span>
          <Button type="button" variant="outline" size="icon-sm" disabled={bloq} aria-label={`Diminuir quantidade de ${produtoNome}`} onClick={() => (quantidade > 1 ? aplicar(quantidade - 1) : remover())}>−</Button>
          <Input type="number" inputMode="numeric" min={1} value={valor} disabled={bloq} aria-label={`Alterar quantidade de ${produtoNome}`} onChange={(e) => { const b = e.target.value; setValor(b); if (/^[1-9]\d*$/.test(b) && Number(b) !== quantidade) aplicar(Number(b)); }} onBlur={() => { if (!/^[1-9]\d*$/.test(valor)) setValor(String(quantidade)); }} className="num w-16 text-center" />
          <Button type="button" variant="outline" size="icon-sm" disabled={semMais} aria-label={`Aumentar quantidade de ${produtoNome}`} onClick={() => aplicar(quantidade + 1)}>+</Button>
          {pendente && <span role="status" aria-live="polite" className="ml-1 text-xs text-muted-foreground">Atualizando...</span>}
        </div>
        <div className="flex items-center gap-2">
          {produtoDesativado && <span className="text-xs font-medium text-destructive">Item fora do subtotal</span>}
          <Button type="button" variant="outline" size="sm" disabled={pendente} aria-label={`Remover ${produtoNome}`} onClick={remover} className="border-destructive text-destructive hover:bg-destructive-soft"><Trash2 aria-hidden="true" className="size-3.5" strokeWidth={1.75} /><span>Remover</span></Button>
        </div>
      </div>
      <div aria-live="polite">{erro && <p role="alert" className="text-xs font-medium text-destructive">{erro}</p>}</div>
    </div>
  );
}
