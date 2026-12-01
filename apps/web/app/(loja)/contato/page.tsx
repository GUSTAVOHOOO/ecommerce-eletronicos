import type { Metadata } from 'next';
import Link from 'next/link';
import { DADOS_LOJA, TEXTOS_LEGAIS_LOJA } from '@/components/RodapeInstitucional';

export const metadata: Metadata = {
  title: 'Contato e Informações Legais',
  description: 'Identificação da Volt Eletrônicos, canais de atendimento estáticos, horário e direitos do consumidor (CDC e LGPD).',
};

export default function PaginaContato() {
  return (
    <div className="space-y-6">
      <header className="rounded-xl bg-card p-6 shadow-hairline">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary-text">Atendimento institucional</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground md:text-3xl">Contato e informações legais</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Canais oficiais de atendimento e resumo das garantias previstas no CDC e na LGPD.</p>
      </header>
      <div className="grid gap-6 md:grid-cols-2">
        <section aria-labelledby="titulo-identificacao" className="rounded-xl bg-card p-6 shadow-hairline">
          <h2 id="titulo-identificacao" className="text-xl font-semibold tracking-tight text-foreground">Identificação da loja</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div><dt className="text-muted-foreground">Razão social</dt><dd className="font-medium text-foreground">{DADOS_LOJA.razaoSocial}</dd></div>
            <div><dt className="text-muted-foreground">CNPJ (fictício)</dt><dd className="code font-medium text-foreground">{DADOS_LOJA.cnpj}</dd></div>
            <div><dt className="text-muted-foreground">Endereço físico</dt><dd className="text-foreground">{DADOS_LOJA.endereco}, CEP <span className="code">{DADOS_LOJA.cep}</span></dd></div>
          </dl>
        </section>
        <section aria-labelledby="titulo-canais" className="rounded-xl bg-card p-6 shadow-hairline">
          <h2 id="titulo-canais" className="text-xl font-semibold tracking-tight text-foreground">Canais e horário de atendimento</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div><dt className="text-muted-foreground">E-mail</dt><dd className="code font-medium text-foreground">{DADOS_LOJA.email}</dd></div>
            <div><dt className="text-muted-foreground">Telefone</dt><dd className="num font-medium text-foreground">{DADOS_LOJA.telefone}</dd></div>
            <div><dt className="text-muted-foreground">Horário de atendimento</dt><dd className="text-foreground">{DADOS_LOJA.horario}</dd></div>
          </dl>
        </section>
      </div>
      <section aria-labelledby="titulo-legais" className="rounded-xl bg-card p-6 shadow-hairline">
        <h2 id="titulo-legais" className="text-xl font-semibold tracking-tight text-foreground">Direitos do consumidor e LGPD</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted-foreground">{TEXTOS_LEGAIS_LOJA.map((t) => <li key={t}>{t}</li>)}</ul>
        <div className="mt-6 flex flex-wrap gap-2">
          <Link href="/" className="tap inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors duration-[120ms] ease-snappy hover:bg-primary-hover">Voltar para a vitrine</Link>
          <Link href="/busca" className="tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted">Explorar catálogo</Link>
        </div>
      </section>
    </div>
  );
}
