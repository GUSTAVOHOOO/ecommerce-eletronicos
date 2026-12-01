import type { Metadata } from 'next';
import { EditorFreteLimites } from '@/components/admin/EditorFreteLimites';
import { listarRegioesFreteAdmin, obterConfiguracoesLojaAdmin } from '@/lib/admin-frete';
import { exigirPapel } from '@/lib/dal';

export const metadata: Metadata = { title: 'Frete e Limites — Painel do Administrador', description: 'Configuração das 10 Regiões de Frete (CEP 0 a 9) e parâmetros globais da loja.' };

export default async function AdminFretePage() {
  await exigirPapel('ADMINISTRADOR', { retorno: '/admin/frete' });
  const [{ itens }, configuracoes] = await Promise.all([listarRegioesFreteAdmin('/admin/frete'), obterConfiguracoesLojaAdmin('/admin/frete')]);
  const regioes = [...itens].sort((a, b) => a.digitoCep.localeCompare(b.digitoCep));
  return (<div className="space-y-6"><div><h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Regiões de Frete e Limites da loja</h1><p className="mt-1 text-sm text-muted-foreground">Edite as 10 Regiões de Frete (CEP 0 a 9) e os parâmetros globais da loja (UC-ADM-06, D-10, D-11). Mudanças valem para os próximos cálculos e não alteram Pedidos já criados (RN-PED-02).</p></div><EditorFreteLimites regioesIniciais={regioes} configuracoesIniciais={configuracoes} /></div>);
}
