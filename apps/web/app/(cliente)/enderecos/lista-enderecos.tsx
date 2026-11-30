'use client';
import { useState, useTransition } from 'react';
import { Check, MapPin, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { definirEnderecoPadrao, excluirEndereco } from './actions';
import { EnderecoForm } from './endereco-form';

export const LIMITE_ENDERECOS = 5;
export interface EnderecoEntrega {
  id: string; apelido: string; destinatario: string; cep: string; logradouro: string;
  numero: string; complemento: string | null; bairro: string; cidade: string; uf: string; padrao: boolean;
}
const formatarCep = (cep: string) => {
  const d = cep.replace(/\D/g, '');
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : cep;
};
export function ListaEnderecos({ enderecosIniciais }: { enderecosIniciais: readonly EnderecoEntrega[] }) {
  const [enderecos, setEnderecos] = useState<EnderecoEntrega[]>(() => enderecosIniciais.slice(0, LIMITE_ENDERECOS));
  const [erro, setErro] = useState<string>();
  const [sucesso, setSucesso] = useState<string>();
  const [confirmandoId, setConfirmandoId] = useState<string | null>(null);
  const [acaoId, setAcaoId] = useState<string | null>(null);
  const [editando, setEditando] = useState<'novo' | EnderecoEntrega | null>(null);
  const [pendente, iniciar] = useTransition();
  const atingiuLimite = enderecos.length >= LIMITE_ENDERECOS;

  function aoSalvar(salvo: EnderecoEntrega, mensagem: string) {
    setEditando(null); setErro(undefined); setSucesso(mensagem);
    setEnderecos((a) => {
      const base = salvo.padrao ? a.map((i) => ({ ...i, padrao: false })) : a;
      return base.some((i) => i.id === salvo.id) ? base.map((i) => (i.id === salvo.id ? salvo : i)) : [...base, salvo].slice(0, LIMITE_ENDERECOS);
    });
  }

  function executar(id: string, operacao: 'padrao' | 'excluir') {
    setErro(undefined); setSucesso(undefined); setAcaoId(id);
    if (operacao === 'padrao') setConfirmandoId(null);
    iniciar(async () => {
      const resultado = operacao === 'padrao' ? await definirEnderecoPadrao(id) : await excluirEndereco(id);
      setAcaoId(null);
      if (!resultado.ok) return setErro(resultado.erro ?? 'Não foi possível concluir a operação.');
      if (operacao === 'padrao') setEnderecos((a) => a.map((item) => ({ ...item, padrao: item.id === id })));
      else {
        setConfirmandoId(null);
        setEnderecos((a) => {
          const eraPadrao = a.some((i) => i.id === id && i.padrao);
          const restantes = a.filter((i) => i.id !== id);
          return eraPadrao && restantes[0] ? restantes.map((i, idx) => (idx === 0 ? { ...i, padrao: true } : i)) : restantes;
        });
      }
      setSucesso(resultado.mensagem);
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="num text-sm text-muted-foreground">{enderecos.length} de {LIMITE_ENDERECOS} endereços cadastrados</p>
        <Button type="button" disabled={atingiuLimite} aria-describedby={atingiuLimite ? 'aviso-limite-enderecos' : undefined} onClick={() => { setErro(undefined); setSucesso(undefined); setEditando('novo'); }}><Plus aria-hidden="true" />Novo endereço</Button>
      </div>
      {atingiuLimite && <p id="aviso-limite-enderecos" role="status" className="rounded-lg bg-warning-soft p-3 text-sm text-warning">Você atingiu o limite de 5 Endereços de Entrega. Exclua um para cadastrar outro.</p>}
      {erro && <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive">{erro}</p>}
      {sucesso && <p role="status" aria-live="polite" className="rounded-lg bg-success-soft p-3 text-sm text-success">{sucesso}</p>}
      {editando && <EnderecoForm key={editando === 'novo' ? 'novo' : editando.id} enderecoInicial={editando === 'novo' ? null : editando} aoSalvar={aoSalvar} aoCancelar={() => setEditando(null)} />}
      {enderecos.length === 0 ? (
        <Card><CardContent className="flex flex-col items-center gap-2 py-10 text-center">
          <MapPin aria-hidden="true" className="size-6 text-muted-foreground" />
          <h2 className="text-base font-semibold">Nenhum Endereço de Entrega cadastrado</h2>
          <p className="max-w-md text-sm text-muted-foreground">Cadastre até 5 Endereços de Entrega para agilizar seus próximos pedidos.</p>
        </CardContent></Card>
      ) : (
        <ul className="space-y-4">
          {enderecos.map((e) => (
            <li key={e.id}>
              <Card className={e.padrao ? 'border-l-4 border-primary' : undefined}>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                  <h2 id={`endereco-${e.id}`} className="text-base font-semibold [overflow-wrap:anywhere]">{e.apelido}</h2>
                  {e.padrao && <Badge variant="default"><Check aria-hidden="true" />Endereço padrão</Badge>}
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1 text-sm">
                    <p className="font-medium [overflow-wrap:anywhere]">{e.destinatario}</p>
                    <p className="text-muted-foreground [overflow-wrap:anywhere]">{e.logradouro}, {e.numero}{e.complemento ? ` — ${e.complemento}` : ''}</p>
                    <p className="text-muted-foreground [overflow-wrap:anywhere]">{e.bairro} — {e.cidade}/{e.uf} · CEP <span className="code">{formatarCep(e.cep)}</span></p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" disabled={pendente} aria-describedby={`endereco-${e.id}`} onClick={() => { setErro(undefined); setSucesso(undefined); setEditando(e); }}>Editar</Button>
                    {!e.padrao && <Button type="button" variant="outline" disabled={pendente} aria-describedby={`endereco-${e.id}`} onClick={() => executar(e.id, 'padrao')}>{pendente && acaoId === e.id ? 'Atualizando...' : 'Definir como padrão'}</Button>}
                    {confirmandoId === e.id ? <>
                      <Button type="button" variant="destructive" disabled={pendente} aria-describedby={`endereco-${e.id}`} onClick={() => executar(e.id, 'excluir')}>{pendente && acaoId === e.id ? 'Excluindo...' : 'Confirmar exclusão'}</Button>
                      <Button type="button" variant="outline" disabled={pendente} onClick={() => setConfirmandoId(null)}>Cancelar</Button>
                    </> : <Button type="button" variant="outline" disabled={pendente} aria-describedby={`endereco-${e.id}`} onClick={() => setConfirmandoId(e.id)}>Excluir</Button>}
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
