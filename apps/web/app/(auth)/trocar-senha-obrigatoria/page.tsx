import { redirect } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { verificarSessao } from '@/lib/dal';
import { FormularioTroca } from './formulario';

export default async function TrocarSenhaObrigatoria({
  searchParams,
}: {
  searchParams: Promise<{ retorno?: string }>;
}) {
  const usuario = await verificarSessao({
    permitirTrocaSenhaObrigatoria: true,
    retorno: '/trocar-senha-obrigatoria',
  });
  if (!usuario.trocaSenhaObrigatoria) redirect('/conta');
  if (!['ADMINISTRADOR', 'OPERADOR_LOGISTICO'].includes(usuario.papel)) redirect('/acesso-negado');
  const { retorno } = await searchParams;
  return (
    <main id="conteudo" className="mx-auto max-w-md px-4 py-10">
      <Card>
        <CardHeader>
          <h1 className="text-2xl font-semibold">Troque sua senha</h1>
          <CardDescription>Para continuar, crie uma nova senha para sua conta.</CardDescription>
        </CardHeader>
        <CardContent>
          <FormularioTroca retorno={retorno} />
        </CardContent>
      </Card>
    </main>
  );
}
