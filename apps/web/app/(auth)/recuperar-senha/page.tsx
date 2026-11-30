import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { FormularioRedefinicao, FormularioSolicitacao } from './formulario';

export const metadata: Metadata = { title: 'Recuperar senha — Volt Eletrônicos', referrer: 'no-referrer' };
export default async function RecuperarSenha({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const token = (await searchParams).token?.trim() || undefined;
  return (
    <main id="conteudo" className="mx-auto max-w-md px-4 py-10">
      <Link href="/" className="text-sm font-semibold text-primary-text underline">Volt Eletrônicos</Link>
      <Card className="mt-6">
        <CardHeader>
          <h1 className="text-2xl font-semibold">{token ? 'Redefinir senha' : 'Recuperar senha'}</h1>
          <CardDescription>{token ? 'Crie uma nova senha para voltar a acessar sua conta.' : 'Informe seu e-mail para receber o link de redefinição de senha.'}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {token ? <FormularioRedefinicao token={token} /> : <FormularioSolicitacao />}
          <p className="text-center text-sm text-muted-foreground">Lembrou sua senha? <Link href="/login" className="font-medium text-primary-text underline">Voltar para o login</Link></p>
        </CardContent>
      </Card>
    </main>
  );
}
