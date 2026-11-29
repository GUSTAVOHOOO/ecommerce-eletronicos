import Link from 'next/link';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { CabecalhoVitrine } from '@/components/CabecalhoVitrine';
import { requisitarApi } from '@/lib/api';
import { lerCookie } from '@/lib/cookie';
import { exigirPapel } from '@/lib/dal';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';
import { listaEnderecosSchema } from '@/lib/schemas/conta-enderecos';
import { GerenciarEnderecos } from './tela';

export default async function Enderecos() {
  await exigirPapel('CLIENTE', { retorno: '/enderecos' });
  const tokenAcesso = lerCookie(await cookies(), 'acesso');
  if (!tokenAcesso) redirect('/sessao-expirada?retorno=%2Fenderecos');
  let lista;
  try {
    const resposta = await requisitarApi({
      metodo: 'get',
      caminho: '/conta/enderecos',
      tokenAcesso,
      cabecalhosEntrada: await headers(),
      cache: 'no-store',
    });
    lista = listaEnderecosSchema.parse(resposta.dados);
  } catch (erro) {
    tratarErroDeLeitura(erro, '/enderecos');
  }
  return (
    <>
      <CabecalhoVitrine rotaAtiva="conta" />
      <main id="conteudo" className="mx-auto max-w-3xl space-y-6 px-4 py-8">
        <Link href="/conta" className="inline-flex min-h-12 items-center underline">
          Voltar à minha conta
        </Link>
        <h1 className="text-2xl font-semibold">Endereços de Entrega</h1>
        <GerenciarEnderecos enderecos={lista.itens} />
      </main>
    </>
  );
}
