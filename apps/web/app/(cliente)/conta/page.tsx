import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { CabecalhoVitrine } from '@/components/CabecalhoVitrine';
import { verificarSessao } from '@/lib/dal';
import { sair } from '@/lib/sair';
import { PerfilForm } from './perfil-form';
import { SenhaForm } from './senha-form';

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
          <CardContent className="space-y-6">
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
            <section aria-labelledby="titulo-perfil" className="border-t border-border pt-5">
              <h2 id="titulo-perfil" className="mb-4 text-lg font-semibold">
                Dados cadastrais
              </h2>
              <PerfilForm nomeInicial={usuario.nome} telefoneInicial={usuario.telefone} />
            </section>
            <section aria-labelledby="titulo-senha" className="border-t border-border pt-5">
              <h2 id="titulo-senha" className="mb-4 text-lg font-semibold">Alterar senha</h2>
              <SenhaForm />
            </section>
            <form action={sair} className="border-t border-border pt-5">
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
