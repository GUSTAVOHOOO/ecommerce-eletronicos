import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { FormularioLogin } from './formulario';

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ retorno?: string; expirou?: string; redefinida?: string }>;
}) {
  const { retorno, expirou, redefinida } = await searchParams;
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
          {redefinida === '1' && (
            <p role="status" className="rounded-lg bg-success-soft p-3 text-sm text-success">
              Senha redefinida com sucesso. Entre com sua nova senha.
            </p>
          )}
          {expirou === '1' && (
            <p role="status" className="rounded-lg bg-warning-soft p-3 text-sm text-warning">
              Sua sessão expirou. Entre novamente para continuar.
            </p>
          )}
          <FormularioLogin retorno={retorno} />
          <div className="space-y-2 text-center text-sm text-muted-foreground">
            <p>
              <Link href="/recuperar-senha" className="inline-flex min-h-7 items-center font-medium text-primary-text underline">
                Esqueci minha senha
              </Link>
            </p>
            <p>
              Ainda não tem conta?{' '}
              <Link href="/cadastro" className="inline-flex min-h-7 items-center font-medium text-primary-text underline">
                Criar conta
              </Link>
            </p>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
