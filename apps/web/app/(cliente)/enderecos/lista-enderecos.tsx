'use client';
import { useState, useTransition } from 'react';
import { Check, MapPin, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';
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
const regiaoDoCep = (cep: string) => cep.replace(/\D/g, '').charAt(0);
export function ListaEnderecos({ enderecosIniciais }: { enderecosIniciais: readonly EnderecoEntrega[] }) {
  const [iniciaisAnteriores, setIniciaisAnteriores] = useState(enderecosIniciais);
  const [enderecos, setEnderecos] = useState<EnderecoEntrega[]>(() => enderecosIniciais.slice(0, LIMITE_ENDERECOS));
  if (enderecosIniciais !== iniciaisAnteriores) {
    setIniciaisAnteriores(enderecosIniciais);
    setEnderecos(enderecosIniciais.slice(0, LIMITE_ENDERECOS));
  }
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

  function abrirForm(alvo: 'novo' | EnderecoEntrega) {
    setErro(undefined); setSucesso(undefined); setConfirmandoId(null); setEditando(alvo);
  }

  return (
    <section aria-labelledby="titulo-enderecos" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 id="titulo-enderecos" className="text-2xl font-semibold tracking-tight text-foreground">Endereços de Entrega</h1>
            <Badge variant="secondary" className="num">{enderecos.length} de {LIMITE_ENDERECOS} endereços</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">Cadastre até 5 endereços e escolha qual é o padrão. Alterar ou excluir um endereço nunca modifica Pedidos já realizados.</p>
        </div>
        <Button type="button" disabled={atingiuLimite} aria-describedby={atingiuLimite ? 'aviso-limite-enderecos' : undefined} onClick={() => abrirForm('novo')}><Plus aria-hidden="true" strokeWidth={2.2} />Novo endereço</Button>
      </div>
      {atingiuLimite && <p id="aviso-limite-enderecos" role="status" className="rounded-xl border-l-4 border-l-warning-strong bg-warning-soft p-4 text-sm font-medium text-warning">Você atingiu o limite de 5 Endereços de Entrega. Exclua um endereço para cadastrar outro.</p>}
      {erro && <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm font-medium text-destructive">{erro}</p>}
      {sucesso && <p role="status" aria-live="polite" className="rounded-lg bg-success-soft p-3 text-sm font-medium text-success">{sucesso}</p>}
      {editando && <EnderecoForm key={editando === 'novo' ? 'novo' : editando.id} enderecoInicial={editando === 'novo' ? null : editando} aoSalvar={aoSalvar} aoCancelar={() => setEditando(null)} />}
      {enderecos.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center py-8 text-center">
            <div className="grid size-14 place-items-center rounded-full bg-muted text-muted-foreground"><MapPin aria-hidden="true" className="size-7" strokeWidth={1.75} /></div>
            <h2 className="mt-4 text-base font-semibold text-foreground">Nenhum Endereço de Entrega cadastrado</h2>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">Cadastre até 5 Endereços de Entrega para agilizar o cálculo de Frete e a finalização dos seus próximos Pedidos.</p>
            <div className="mt-5"><Button type="button" onClick={() => abrirForm('novo')}><Plus aria-hidden="true" strokeWidth={2.2} />Cadastrar primeiro endereço</Button></div>
          </CardContent>
        </Card>
      ) : (
        <ul aria-label="Endereços de Entrega cadastrados" className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {enderecos.map((e) => {
            const regiao = regiaoDoCep(e.cep);
            return (
              <li key={e.id}>
                <Card className={cn('h-full justify-between [--card-spacing:--spacing(5)]', e.padrao && 'border-l-4 border-l-primary')}>
                  <div className="space-y-3">
                    <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                      <h2 id={`endereco-${e.id}`} className="text-base font-semibold text-foreground [overflow-wrap:anywhere]">{e.apelido}</h2>
                      {e.padrao && <Badge variant="default"><Check aria-hidden="true" strokeWidth={2.5} />Endereço padrão</Badge>}
                    </CardHeader>
                    <CardContent className="space-y-1 text-sm">
                      <p className="font-medium text-foreground [overflow-wrap:anywhere]">{e.destinatario}</p>
                      <p className="text-muted-foreground [overflow-wrap:anywhere]">{e.logradouro}, {e.numero}{e.complemento ? ` — ${e.complemento}` : ''}</p>
                      <p className="text-muted-foreground [overflow-wrap:anywhere]">{e.bairro} — {e.cidade}/{e.uf}</p>
                      <p className="pt-1 text-xs text-muted-foreground">CEP <span className="code font-medium text-foreground">{formatarCep(e.cep)}</span>{regiao ? <> · Região de Frete <span className="num font-medium text-foreground">{regiao}</span></> : null}</p>
                    </CardContent>
                  </div>
                  <div className="mx-(--card-spacing) flex flex-wrap gap-2 border-t border-border pt-4">
                    <Button type="button" variant="outline" className="px-3.5 text-xs" disabled={pendente} aria-describedby={`endereco-${e.id}`} onClick={() => abrirForm(e)}>Editar</Button>
                    {!e.padrao && <Button type="button" variant="outline" className="px-3.5 text-xs font-medium" disabled={pendente} aria-describedby={`endereco-${e.id}`} onClick={() => executar(e.id, 'padrao')}>{pendente && acaoId === e.id ? 'Atualizando...' : 'Definir como padrão'}</Button>}
                    {confirmandoId === e.id ? (
                      <>
                        <Button type="button" variant="destructive" className="px-3.5 text-xs" disabled={pendente} aria-describedby={`endereco-${e.id}`} onClick={() => executar(e.id, 'excluir')}>{pendente && acaoId === e.id ? 'Excluindo...' : 'Confirmar exclusão'}</Button>
                        <Button type="button" variant="outline" className="px-3.5 text-xs font-medium" disabled={pendente} onClick={() => setConfirmandoId(null)}>Cancelar</Button>
                      </>
                    ) : (
                      <Button type="button" variant="outline" className="px-3.5 text-xs font-medium text-destructive hover:bg-destructive-soft" disabled={pendente} aria-describedby={`endereco-${e.id}`} onClick={() => setConfirmandoId(e.id)}>Excluir</Button>
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
