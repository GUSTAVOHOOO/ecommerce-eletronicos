import Link from 'next/link';

export const DADOS_LOJA = {
  razaoSocial: 'Volt Eletrônicos Comércio de Tecnologia Ltda.',
  cnpj: '12.345.678/0001-99',
  endereco: 'Av. Engenharia de Sistemas, 1420, Bloco B — São Paulo/SP',
  cep: '04538-132',
  email: 'atendimento@volteletronicos.exemplo',
  telefone: '(11) 4002-8922',
  horario: 'Segunda a sexta, das 8h às 18h (horário de Brasília).',
} as const;

export const TEXTOS_LEGAIS_LOJA = [
  'Garantia legal de 90 dias (CDC art. 26, II) e garantia contratual informada em cada Produto.',
  'Arrependimento em até 7 dias corridos após o recebimento (CDC art. 49; devolução física fora do escopo do MVP).',
  'Cancelamento com Estorno automático antes do envio do Pedido.',
  'LGPD: exportação de dados e exclusão de conta com retenção fiscal de Pedidos por 5 anos.',
] as const;

export function RodapeInstitucional() {
  return (
    <footer className="mt-12 border-t border-border bg-card">
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 text-sm md:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="font-semibold text-foreground">{DADOS_LOJA.razaoSocial}</p>
          <p className="mt-1 text-muted-foreground">CNPJ <span className="code">{DADOS_LOJA.cnpj}</span> (fictício)</p>
          <p className="mt-1 text-muted-foreground">{DADOS_LOJA.endereco}, CEP <span className="code">{DADOS_LOJA.cep}</span></p>
        </div>
        <div>
          <h2 className="font-semibold text-foreground">Atendimento</h2>
          <p className="mt-1 text-muted-foreground">E-mail: <span className="code">{DADOS_LOJA.email}</span> · Tel: <span className="num">{DADOS_LOJA.telefone}</span></p>
          <p className="mt-1 text-muted-foreground">{DADOS_LOJA.horario}</p>
        </div>
        <div>
          <h2 className="font-semibold text-foreground">Direitos e políticas legais</h2>
          <ul className="mt-1 space-y-1 text-muted-foreground">{TEXTOS_LEGAIS_LOJA.map((t) => <li key={t}>{t}</li>)}</ul>
        </div>
        <nav aria-label="Links do rodapé" className="flex flex-col gap-2">
          <h2 className="font-semibold text-foreground">Atalhos</h2>
          <Link href="/contato" className="tap inline-flex items-center rounded-lg px-2 font-semibold text-primary-text hover:bg-primary-soft">Contato e informações legais</Link>
          <Link href="/busca" className="tap inline-flex items-center rounded-lg px-2 text-muted-foreground hover:bg-muted hover:text-foreground">Buscar no catálogo</Link>
          <Link href="/comparar" prefetch={false} className="tap inline-flex items-center rounded-lg px-2 text-muted-foreground hover:bg-muted hover:text-foreground">Comparar produtos</Link>
        </nav>
      </div>
      <div className="border-t border-border px-4 py-4 text-center text-xs text-muted-foreground">Volt Eletrônicos · pt-BR · BRL · America/Sao_Paulo</div>
    </footer>
  );
}
