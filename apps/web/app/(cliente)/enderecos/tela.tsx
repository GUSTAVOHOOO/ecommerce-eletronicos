'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { enderecoSchema, type DadosEndereco, type Endereco } from '@/lib/schemas/conta-enderecos';
import { consultarCep, definirPadrao, removerEndereco, salvarEndereco } from './actions';

const vazio: DadosEndereco = {
  apelido: '',
  destinatario: '',
  cep: '',
  logradouro: '',
  numero: '',
  complemento: '',
  bairro: '',
  cidade: '',
  uf: 'SP',
  padrao: false,
};
const campos = [
  ['apelido', 'Apelido'],
  ['destinatario', 'Destinatário'],
  ['cep', 'CEP'],
  ['logradouro', 'Logradouro'],
  ['numero', 'Número'],
  ['complemento', 'Complemento'],
  ['bairro', 'Bairro'],
  ['cidade', 'Cidade'],
  ['uf', 'UF'],
] as const;
export function GerenciarEnderecos({ enderecos }: { enderecos: Endereco[] }) {
  const router = useRouter();
  const [editando, setEditando] = useState<Endereco | 'novo' | null>(null);
  const [erro, setErro] = useState('');
  const [cepAviso, setCepAviso] = useState('');
  const [pendente, iniciar] = useTransition();
  const [buscando, buscar] = useTransition();
  const form = useForm<DadosEndereco>({
    resolver: zodResolver(enderecoSchema),
    mode: 'onBlur',
    defaultValues: vazio,
  });
  function abrir(endereco: Endereco | 'novo') {
    setErro('');
    setCepAviso('');
    setEditando(endereco);
    form.reset(
      endereco === 'novo'
        ? vazio
        : {
            apelido: endereco.apelido,
            destinatario: endereco.destinatario,
            cep: endereco.cep,
            logradouro: endereco.logradouro,
            numero: endereco.numero,
            complemento: endereco.complemento ?? '',
            bairro: endereco.bairro,
            cidade: endereco.cidade,
            uf: endereco.uf,
            padrao: endereco.padrao,
          },
    );
  }
  function consulta() {
    setCepAviso('');
    const cep = form.getValues('cep');
    buscar(async () => {
      const r = await consultarCep(cep);
      if (form.getValues('cep') !== cep) return;
      if (r.erro) {
        setCepAviso(r.erro);
        form.setFocus('cep');
        return;
      }
      if (r.dados) {
        for (const campo of ['logradouro', 'bairro', 'cidade', 'uf'] as const)
          if (r.dados[campo] && !form.getFieldState(campo).isDirty)
            form.setValue(campo, r.dados[campo], { shouldValidate: true });
        setCepAviso('CEP localizado. Confira os dados preenchidos.');
      }
    });
  }
  function executar(acao: () => Promise<{ erro?: string; sucesso?: boolean }>) {
    setErro('');
    iniciar(async () => {
      const r = await acao();
      if (r.erro) setErro(r.erro);
      else if (r.sucesso) router.refresh();
    });
  }
  return (
    <div className="space-y-6">
      {erro && (
        <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-destructive">
          {erro}
        </p>
      )}
      {enderecos.length === 0 ? (
        <p>Nenhum Endereço de Entrega cadastrado.</p>
      ) : (
        <ul className="space-y-4">
          {enderecos.map((e) => (
            <li key={e.id} className="space-y-2 rounded-lg border border-border bg-card p-4">
              <h2 className="font-semibold">
                {e.apelido} {e.padrao && <span>(Padrão)</span>}
              </h2>
              <p>
                {e.destinatario}
                <br />
                {e.logradouro}, {e.numero}
                {e.complemento ? `, ${e.complemento}` : ''}
                <br />
                {e.bairro} — {e.cidade}/{e.uf}
                <br />
                CEP {e.cep}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => abrir(e)}>
                  Editar
                </Button>
                {!e.padrao && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pendente}
                    onClick={() => executar(() => definirPadrao(e.id))}
                  >
                    Definir como padrão
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  disabled={pendente}
                  onClick={() => {
                    if (window.confirm('Excluir este Endereço de Entrega?'))
                      executar(() => removerEndereco(e.id));
                  }}
                >
                  Excluir
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {enderecos.length < 5 ? (
        <Button type="button" onClick={() => abrir('novo')}>
          Cadastrar Endereço de Entrega
        </Button>
      ) : (
        <p>Você atingiu o limite de 5 Endereços de Entrega.</p>
      )}
      {editando && (
        <form
          noValidate
          className="space-y-4 rounded-lg border border-border bg-card p-4"
          onSubmit={form.handleSubmit((d) => {
            setErro('');
            iniciar(async () => {
              const r = await salvarEndereco(d, editando === 'novo' ? undefined : editando.id);
              if ('sucesso' in r && r.sucesso) {
                setEditando(null);
                router.refresh();
              } else {
                if ('erro' in r && r.erro) setErro(r.erro);
                let foco = true;
                for (const [campo] of campos) {
                  const msg = r.errors?.[campo]?.[0];
                  if (msg) {
                    form.setError(campo, { message: msg }, { shouldFocus: foco });
                    foco = false;
                  }
                }
              }
            });
          })}
        >
          <h2 className="text-xl font-semibold">
            {editando === 'novo' ? 'Novo Endereço de Entrega' : 'Editar Endereço de Entrega'}
          </h2>
          {campos.map(([campo, rotulo]) => (
            <div key={campo} className="space-y-1">
              <label htmlFor={'end-' + campo}>{rotulo}</label>
              {campo === 'uf' ? (
                <select
                  id="end-uf"
                  className="min-h-12 w-full rounded-md border border-input bg-card px-3"
                  {...form.register('uf')}
                  aria-invalid={!!form.formState.errors.uf}
                  aria-describedby={form.formState.errors.uf ? 'end-uf-erro' : undefined}
                >
                  {[
                    'AC',
                    'AL',
                    'AP',
                    'AM',
                    'BA',
                    'CE',
                    'DF',
                    'ES',
                    'GO',
                    'MA',
                    'MT',
                    'MS',
                    'MG',
                    'PA',
                    'PB',
                    'PR',
                    'PE',
                    'PI',
                    'RJ',
                    'RN',
                    'RS',
                    'RO',
                    'RR',
                    'SC',
                    'SP',
                    'SE',
                    'TO',
                  ].map((uf) => (
                    <option key={uf}>{uf}</option>
                  ))}
                </select>
              ) : (
                <Input
                  id={'end-' + campo}
                  inputMode={campo === 'cep' ? 'numeric' : 'text'}
                  autoComplete={campo === 'cep' ? 'postal-code' : undefined}
                  aria-invalid={!!form.formState.errors[campo]}
                  aria-describedby={
                    form.formState.errors[campo] ? 'end-' + campo + '-erro' : undefined
                  }
                  {...form.register(campo)}
                />
              )}
              {form.formState.errors[campo] && (
                <p id={'end-' + campo + '-erro'} className="text-sm text-destructive">
                  {form.formState.errors[campo]?.message}
                </p>
              )}
              {campo === 'cep' && (
                <>
                  <Button type="button" variant="outline" disabled={buscando} onClick={consulta}>
                    {buscando ? 'Consultando...' : 'Consultar CEP'}
                  </Button>
                  {cepAviso && (
                    <p role="status" className="rounded-lg bg-warning-soft p-3 text-warning">
                      {cepAviso}
                    </p>
                  )}
                </>
              )}
            </div>
          ))}
          <label className="flex items-center gap-2">
            <input type="checkbox" {...form.register('padrao')} /> Definir como padrão
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pendente}>
              {pendente ? 'Salvando...' : 'Salvar endereço'}
            </Button>
            <Button type="button" variant="outline" onClick={() => setEditando(null)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
