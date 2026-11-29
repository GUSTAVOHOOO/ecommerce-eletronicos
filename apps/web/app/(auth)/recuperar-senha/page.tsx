import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { Solicitar, Redefinir } from './formulario';
export default async function RecuperarSenha({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const temToken = typeof token === 'string';
  return (
    <main id="conteudo" className="mx-auto max-w-md px-4 py-10">
      <Link href="/" className="text-sm font-semibold text-primary-text underline">
        Volt Eletrônicos
      </Link>
      <Card className="mt-6">
        <CardHeader>
          <h1 className="text-2xl font-semibold">
            {temToken ? 'Redefinir senha' : 'Recuperar senha'}
          </h1>
          <CardDescription>
            {temToken ? 'Escolha uma nova senha.' : 'Informe seu e-mail para solicitar um link.'}
          </CardDescription>
        </CardHeader>
        <CardContent>{temToken ? <Redefinir token={token} /> : <Solicitar />}</CardContent>
      </Card>
    </main>
  );
}
