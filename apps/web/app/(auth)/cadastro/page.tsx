import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { FormularioCadastro } from './formulario';

export default async function Cadastro({ searchParams }: { searchParams: Promise<{ retorno?: string }> }) {
  const { retorno } = await searchParams;
  return (
    <main id="conteudo" className="mx-auto max-w-md px-4 py-10">
      <Link href="/" className="text-sm font-semibold text-primary-text underline">Volt Eletrônicos</Link>
      <Card className="mt-6">
        <CardHeader>
          <h1 className="text-2xl font-semibold">Criar conta</h1>
          <CardDescription>Preencha seus dados para cadastrar sua conta de cliente.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <FormularioCadastro retorno={retorno} />
          <p className="text-center text-sm text-muted-foreground">
            Já tem conta?{' '}
            <Link href="/login" className="font-medium text-primary-text underline">Entrar</Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
