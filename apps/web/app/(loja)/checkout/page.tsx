import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { EnderecoEntrega } from '@/app/(cliente)/enderecos/lista-enderecos';
import { FluxoCheckout } from '@/components/checkout/EstadoCheckout';
import { EtapaIdentificacao } from '@/components/checkout/EtapaIdentificacao';
import { ResumoPedido } from '@/components/checkout/ResumoPedido';
import { normalizarEtapaCheckout } from '@/components/checkout/etapas';
import { requisitarApi } from '@/lib/api';
import { obterCarrinho } from '@/lib/carrinho';
import { lerCookie } from '@/lib/cookie';
import { exigirPapel } from '@/lib/dal';
import { LIMITE_ENDERECOS } from '@/lib/schemas/endereco';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

const listaSchema = z.object({ itens: z.array(z.object({ id: z.uuid(), apelido: z.string(), destinatario: z.string(), cep: z.string(), logradouro: z.string(), numero: z.string(), complemento: z.string().nullable(), bairro: z.string(), cidade: z.string(), uf: z.string(), padrao: z.boolean() })) });

async function listarEnderecosCheckout(): Promise<EnderecoEntrega[]> {
  const tokenAcesso = lerCookie(await cookies(), 'acesso');
  if (!tokenAcesso) redirect('/sessao-expirada?retorno=%2Fcheckout');
  try { return listaSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/conta/enderecos', cache: 'no-store', tokenAcesso, cabecalhosEntrada: await headers() })).dados).itens.slice(0, LIMITE_ENDERECOS); }
  catch (erro) { tratarErroDeLeitura(erro, '/checkout'); }
}

export const metadata: Metadata = { title: 'Checkout' };
export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ etapa?: string | string[] }> }) {
  const usuario = await exigirPapel('CLIENTE', { retorno: '/checkout' });
  const etapa = normalizarEtapaCheckout((await searchParams).etapa);
  if (!usuario.emailVerificado && etapa !== 'identificacao') redirect('/checkout');
  if (etapa !== 'identificacao' && etapa !== 'endereco') redirect('/checkout?etapa=endereco');
  const enderecos = etapa === 'endereco' ? await listarEnderecosCheckout() : [];
  const carrinho = await obterCarrinho({ cep: (enderecos.find((e) => e.padrao) ?? enderecos[0])?.cep, retorno: '/checkout' });
  if (carrinho.itens.length === 0) redirect('/carrinho');
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Finalizar Pedido</h1>
      {etapa === 'identificacao' ? <div className="grid grid-cols-1 gap-6 lg:grid-cols-12"><div className="min-w-0 lg:col-span-8"><EtapaIdentificacao usuario={usuario} /></div><ResumoPedido carrinho={carrinho} /></div> : <FluxoCheckout enderecosIniciais={enderecos} carrinhoInicial={carrinho} />}
    </div>
  );
}
