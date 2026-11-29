import Link from 'next/link';
import { FormulariosConta } from './formularios';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { CabecalhoVitrine } from '@/components/CabecalhoVitrine';
import { verificarSessao } from '@/lib/dal';
import { sair } from '@/lib/sair';

export default async function Conta() {
  const usuario = await verificarSessao({ retorno: '/conta' });
  return (
    <>
      <CabecalhoVitrine rotaAtiva="conta" />
      <main id="conteudo" className="mx-auto max-w-3xl px-4 py-8">
        <Card>
          <CardHeader>
            <h1 className="text-2xl font-semibold">Minha conta</h1>
          </CardHeader>
          <CardContent className="space-y-5">
            <dl className="space-y-3">
              <div>
                <dt className="text-sm text-muted-foreground">Nome</dt>
                <dd className="[overflow-wrap:anywhere]">{usuario.nome}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">E-mail</dt>
                <dd className="[overflow-wrap:anywhere]">{usuario.email}</dd>
              </div>
            </dl>
            <FormulariosConta
              nome={usuario.nome}
              telefone={usuario.telefone}
              consentimentoMarketing={usuario.consentimentoMarketing}
              papel={usuario.papel}
            />
            {usuario.papel === 'CLIENTE' && (
              <Link href="/enderecos" className="inline-flex min-h-12 items-center underline">
                Gerenciar Endereços de Entrega
              </Link>
            )}
            <form action={sair}>
              <Button type="submit" variant="outline">
                Sair
              </Button>
            </form>
          </CardContent>
        </Card>
      </main>
    </>
  );
}
