import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { FormularioVerificacao } from './formulario';

export const metadata: Metadata = { title: 'Verificar e-mail — Volt Eletrônicos', referrer: 'no-referrer' };
export default async function VerificarEmail({ searchParams }: { searchParams: Promise<{ token?: string; pendente?: string }> }) {
  const { token: bruto, pendente } = await searchParams;
  const token = bruto?.trim() || undefined;
  return (
    <main id="conteudo" className="mx-auto max-w-md px-4 py-10">
      <Link href="/" className="text-sm font-semibold text-primary-text underline">Volt Eletrônicos</Link>
      <Card className="mt-6">
        <CardHeader><h1 className="text-2xl font-semibold">Verificar e-mail</h1><CardDescription>{token ? 'Confirme abaixo para validar seu endereço de e-mail.' : 'Informe o código recebido por e-mail ou solicite um novo envio.'}</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          {pendente === '1' && <p role="status" className="rounded-lg bg-warning-soft p-3 text-sm text-warning">Confirme seu e-mail para liberar a criação de pedidos.</p>}
          <FormularioVerificacao tokenInicial={token} />
          <p className="text-center text-sm text-muted-foreground"><Link href="/conta" className="font-medium text-primary-text underline">Voltar para minha conta</Link></p>
        </CardContent>
      </Card>
    </main>
  );
}
