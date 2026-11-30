import type { Metadata } from 'next';
import { AreaConta } from '@/components/conta/AreaConta';
import { Card, CardContent } from '@/components/ui/card';
import { verificarSessao } from '@/lib/dal';
import { PerfilForm } from './perfil-form';
import { SenhaForm } from './senha-form';

export const metadata: Metadata = { title: 'Minha conta' };

export default async function Conta() {
  const usuario = await verificarSessao({ retorno: '/conta' });
  return (
    <AreaConta usuario={usuario} secaoAtiva="conta">
      <Card>
        <CardContent className="space-y-6">
          <section id="meus-dados" aria-labelledby="titulo-perfil" className="scroll-mt-28">
            <h2 id="titulo-perfil" className="mb-4 text-lg font-semibold">
              Dados cadastrais
            </h2>
            <PerfilForm nomeInicial={usuario.nome} telefoneInicial={usuario.telefone} />
          </section>
          <section id="seguranca" aria-labelledby="titulo-senha" className="scroll-mt-28 border-t border-border pt-5">
            <h2 id="titulo-senha" className="mb-4 text-lg font-semibold">Alterar senha</h2>
            <SenhaForm papel={usuario.papel} />
          </section>
        </CardContent>
      </Card>
    </AreaConta>
  );
}
