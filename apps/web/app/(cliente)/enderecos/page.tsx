import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { AreaConta } from '@/components/conta/AreaConta';
import { requisitarApi } from '@/lib/api';
import { lerCookie } from '@/lib/cookie';
import { exigirPapel } from '@/lib/dal';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';
import { LIMITE_ENDERECOS, ListaEnderecos, type EnderecoEntrega } from './lista-enderecos';

export const metadata: Metadata = { title: 'Endereços de Entrega' };

const listaSchema = z.object({
  itens: z.array(z.object({
    id: z.uuid(), apelido: z.string(), destinatario: z.string(), cep: z.string(), logradouro: z.string(),
    numero: z.string(), complemento: z.string().nullable(), bairro: z.string(), cidade: z.string(), uf: z.string(), padrao: z.boolean(),
  })),
});

export default async function EnderecosPage() {
  const usuario = await exigirPapel('CLIENTE', { retorno: '/enderecos' });
  const tokenAcesso = lerCookie(await cookies(), 'acesso');
  if (!tokenAcesso) redirect('/sessao-expirada?retorno=%2Fenderecos');
  let enderecos: EnderecoEntrega[] = [];
  try {
    const res = await requisitarApi({ metodo: 'get', caminho: '/conta/enderecos', cache: 'no-store', tokenAcesso, cabecalhosEntrada: await headers() });
    enderecos = listaSchema.parse(res.dados).itens.slice(0, LIMITE_ENDERECOS);
  } catch (erro) { tratarErroDeLeitura(erro, '/enderecos'); }
  return (
    <AreaConta usuario={usuario} secaoAtiva="enderecos" totalEnderecos={enderecos.length}>
      <section aria-labelledby="titulo-enderecos" className="space-y-4">
        <h1 id="titulo-enderecos" className="text-2xl font-semibold tracking-tight">Endereços de Entrega</h1>
        <ListaEnderecos key={enderecos.map((i) => `${i.id}:${i.padrao}`).join(',')} enderecosIniciais={enderecos} />
      </section>
    </AreaConta>
  );
}
