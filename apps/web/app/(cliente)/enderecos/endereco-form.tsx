'use client';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cepSchema, enderecoSchema, UFS_BRASIL, type EnderecoEntradaForm, type EnderecoSaidaForm } from '@/lib/schemas/endereco';
import { consultarCep, salvarEndereco } from './actions';
import type { EnderecoEntrega } from './lista-enderecos';

const CAMPOS = ['apelido', 'destinatario', 'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf'] as const;
type NomeTexto = Exclude<(typeof CAMPOS)[number], 'uf'>;

export function EnderecoForm({ enderecoInicial, aoSalvar, aoCancelar }: {
  enderecoInicial?: EnderecoEntrega | null; aoSalvar: (endereco: EnderecoEntrega, mensagem: string) => void; aoCancelar: () => void;
}) {
  const [manual, setManual] = useState(Boolean(enderecoInicial));
  const [avisoCep, setAvisoCep] = useState<string>(), [statusCep, setStatusCep] = useState<string>();
  const [buscando, setBuscando] = useState(false), [salvando, setSalvando] = useState(false);
  const ini = enderecoInicial;
  const { register, handleSubmit, getValues, setValue, setError, clearErrors, formState: { errors } } = useForm<EnderecoEntradaForm, unknown, EnderecoSaidaForm>({
    resolver: zodResolver(enderecoSchema), mode: 'onBlur',
    defaultValues: { apelido: ini?.apelido ?? '', destinatario: ini?.destinatario ?? '', cep: ini?.cep ?? '', logradouro: ini?.logradouro ?? '', numero: ini?.numero ?? '', complemento: ini?.complemento ?? '', bairro: ini?.bairro ?? '', cidade: ini?.cidade ?? '', uf: ini?.uf ?? '', padrao: ini?.padrao ?? false },
  });
  const bloqueado = !manual || salvando || buscando;
  const campo = (nome: NomeTexto, rotulo: string, op: { disabled?: boolean; autoComplete?: string; inputMode?: 'numeric'; placeholder?: string; className?: string } = {}) => {
    const id = `end-${nome}`, erro = errors[nome]?.message;
    return (
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-sm font-medium text-foreground">{rotulo}</label>
        <Input id={id} type="text" {...op} aria-invalid={!!erro} aria-describedby={erro ? `${id}-erro` : undefined} {...register(nome)} />
        {erro && <p id={`${id}-erro`} role="alert" className="text-sm text-destructive">{erro}</p>}
      </div>
    );
  };
  async function buscarCep() {
    if (buscando || salvando) return;
    clearErrors('cep'); setAvisoCep(undefined); setStatusCep(undefined);
    const cepValido = cepSchema.safeParse(getValues('cep'));
    if (!cepValido.success) return setError('cep', { message: cepValido.error.issues[0]?.message ?? 'Informe um CEP válido com 8 dígitos.' }, { shouldFocus: true });
    setBuscando(true);
    try {
      const res = await consultarCep(cepValido.data);
      if (res.ok) {
        for (const k of ['logradouro', 'bairro', 'cidade', 'uf'] as const) setValue(k, res.dados[k], { shouldValidate: true });
        setManual(true); setStatusCep('Endereço preenchido a partir do CEP.'); return;
      }
      if (res.manual) { setManual(true); setAvisoCep(res.erro); } else setError('cep', { type: 'server', message: res.erro }, { shouldFocus: true });
    } finally {
      setBuscando(false);
    }
  }
  async function enviar(dados: EnderecoSaidaForm) {
    if (salvando || buscando) return;
    clearErrors('root');
    setSalvando(true);
    try {
      const res = await salvarEndereco(dados, enderecoInicial?.id);
      if (res.ok) return aoSalvar(res.endereco, res.mensagem);
      if (res.erro) setError('root', { type: 'server', message: res.erro });
      for (const c of CAMPOS) { const m = res.errors?.[c]?.[0]; if (m) setError(c, { type: 'server', message: m }, { shouldFocus: true }); }
    } finally {
      setSalvando(false);
    }
  }
  return (
    <Card className="border border-border-strong [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border">
        <div className="min-w-0 space-y-0.5">
          <h2 className="text-base font-semibold text-foreground">{enderecoInicial ? 'Editar endereço' : 'Novo endereço'}</h2>
          <p className="text-xs text-muted-foreground">Informe o CEP para preenchimento automático via ViaCEP ou preencha os campos manualmente caso o serviço falhe.</p>
        </div>
        <Button type="button" variant="outline" className="px-3 text-xs font-medium" disabled={salvando} onClick={aoCancelar}>Fechar formulário</Button>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(enviar)} noValidate className="space-y-4">
          {errors.root?.message && <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm font-medium text-destructive">{errors.root.message}</p>}
          {avisoCep && <p role="alert" className="rounded-lg border-l-4 border-l-warning-strong bg-warning-soft p-3 text-sm font-medium text-warning">{avisoCep}</p>}
          {statusCep && <p role="status" aria-live="polite" className="rounded-lg bg-success-soft p-3 text-sm font-medium text-success">{statusCep}</p>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {campo('apelido', 'Apelido', { placeholder: 'Ex.: Casa, Trabalho', disabled: salvando })}
            {campo('destinatario', 'Destinatário', { autoComplete: 'name', placeholder: 'Nome de quem vai receber', disabled: salvando })}
          </div>
          <div className="space-y-2 rounded-lg border border-border bg-background p-3.5">
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-44 flex-1 space-y-1.5">
                <label htmlFor="end-cep" className="block text-sm font-medium text-foreground">CEP</label>
                <Input id="end-cep" type="text" inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" className="code" disabled={salvando || buscando} aria-invalid={!!errors.cep} aria-describedby={errors.cep ? 'end-cep-ajuda end-cep-erro' : 'end-cep-ajuda'} {...register('cep')} />
              </div>
              <Button type="button" variant="outline" disabled={buscando || salvando} onClick={() => { void buscarCep(); }}><Search aria-hidden="true" strokeWidth={1.75} />{buscando ? 'Buscando...' : 'Buscar CEP'}</Button>
            </div>
            <p id="end-cep-ajuda" className="text-xs text-muted-foreground">Informe os 8 dígitos do CEP e clique em Buscar CEP para preencher logradouro, bairro, cidade e UF.</p>
            {errors.cep?.message && <p id="end-cep-erro" role="alert" className="text-sm text-destructive">{errors.cep.message}</p>}
          </div>
          {campo('logradouro', 'Logradouro', { autoComplete: 'street-address', disabled: bloqueado })}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {campo('numero', 'Número', { placeholder: 'Ex.: 1578 ou S/N', disabled: salvando })}
            {campo('complemento', 'Complemento (opcional)', { placeholder: 'Ex.: Apto 82, Bloco B', disabled: salvando })}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {campo('bairro', 'Bairro', { disabled: bloqueado })}
            {campo('cidade', 'Cidade', { autoComplete: 'address-level2', disabled: bloqueado })}
            <div className="space-y-1.5">
              <label htmlFor="end-uf" className="block text-sm font-medium text-foreground">UF</label>
              <select id="end-uf" disabled={bloqueado} autoComplete="address-level1" aria-invalid={!!errors.uf} aria-describedby={errors.uf ? 'end-uf-erro' : undefined} className="min-h-12 w-full min-w-0 rounded-lg border border-input bg-card px-3 py-2 text-base text-foreground disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive" {...register('uf')}><option value="">Selecione</option>{UFS_BRASIL.map((uf) => <option key={uf} value={uf}>{uf}</option>)}</select>
              {errors.uf && <p id="end-uf-erro" role="alert" className="text-sm text-destructive">{errors.uf.message}</p>}
            </div>
          </div>
          <label className="tap inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-foreground">
            <input type="checkbox" className="size-6 rounded-sm border-input accent-primary" disabled={salvando} {...register('padrao')} />
            <span>Definir como endereço padrão</span>
          </label>
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <Button type="submit" disabled={salvando || buscando}>{salvando ? 'Salvando...' : 'Salvar endereço'}</Button>
            <Button type="button" variant="outline" disabled={salvando} onClick={aoCancelar}>Cancelar</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
