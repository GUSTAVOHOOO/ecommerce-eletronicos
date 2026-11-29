import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { FormularioCadastro } from './formulario';
export default function Cadastro() {
  return (
    <main id="conteudo" className="mx-auto max-w-md px-4 py-10">
      <Link href="/" className="text-sm font-semibold text-primary-text underline">
        Volt Eletrônicos
      </Link>
      <Card className="mt-6">
        <CardHeader>
          <h1 className="text-2xl font-semibold">Criar conta</h1>
          <CardDescription>Preencha seus dados para se cadastrar.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <FormularioCadastro />
          <p className="text-sm">
            Já tem conta?{' '}
            <Link className="text-primary-text underline" href="/login">
              Entrar
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
