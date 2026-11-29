import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { FormularioLogin } from './formulario';

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ retorno?: string; expirou?: string }>;
}) {
  const { retorno, expirou } = await searchParams;
  return (
    <main id="conteudo" className="mx-auto max-w-md px-4 py-10">
      <Link href="/" className="text-sm font-semibold text-primary-text underline">
        Volt Eletrônicos
      </Link>
      <Card className="mt-6">
        <CardHeader>
          <h1 className="text-2xl font-semibold">Entrar</h1>
          <CardDescription>Acesse sua conta para continuar.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {expirou === '1' && (
            <p role="status" className="rounded-lg bg-warning-soft p-3 text-sm text-warning">
              Sua sessão expirou. Entre novamente para continuar.
            </p>
          )}
          <FormularioLogin retorno={retorno} />
          <p className="text-sm">
            <Link href="/recuperar-senha" className="text-primary-text underline">
              Esqueci minha senha
            </Link>
          </p>
          <p className="text-sm">
            Ainda n?o tem conta?{' '}
            <Link href="/cadastro" className="text-primary-text underline">
              Criar conta
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
