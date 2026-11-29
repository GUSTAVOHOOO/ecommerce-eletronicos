import Link from 'next/link';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Verificacao } from './formulario';
export default async function VerificarEmail({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <main id="conteudo" className="mx-auto max-w-md px-4 py-10">
      <Link href="/" className="text-sm font-semibold text-primary-text underline">
        Volt Eletrônicos
      </Link>
      <Card className="mt-6">
        <CardHeader>
          <h1 className="text-2xl font-semibold">Verificar e-mail</h1>
        </CardHeader>
        <CardContent>
          <Verificacao token={typeof token === 'string' ? token : undefined} />
        </CardContent>
      </Card>
    </main>
  );
}
