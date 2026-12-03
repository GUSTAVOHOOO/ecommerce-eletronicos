import type { Metadata } from 'next';
import Link from 'next/link';
import { DADOS_LOJA } from '@/components/RodapeInstitucional';
import { CLS_BTN_OUTLINE, CLS_BTN_PRIMARIO } from '@/components/estados/erro-util';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';

const CONTATO_EXTRA = {
  telefoneHref: '+551140028922',
  emailDpo: 'privacidade@volteletronicos.exemplo',
} as const;

const POLITICAS_LEGAIS = [
  ['Garantia legal de 90 dias (CDC art. 26, II)', '90 dias corridos', 'Somada à garantia contratual do fabricante informada na página de cada Produto.'],
  ['Arrependimento (CDC art. 49)', 'Arrependimento em até 7 dias corridos', 'Direito após o recebimento (devolução física fora do escopo do MVP).'],
  ['Cancelamento e Estorno', 'Antes do envio', 'Disponível em Aguardando Pagamento, Pago e Em Separação com Estorno automático.'],
  ['Privacidade e LGPD', 'Exportação e exclusão', 'LGPD: exportação de dados e exclusão de conta com retenção fiscal de Pedidos por 5 anos. Exportação JSON (1x a cada 24 h) e gestão de marketing.'],
] as const;

export const metadata: Metadata = {
  title: 'Contato e Informações Legais',
  description: 'Identificação da loja, canais de atendimento, Encarregado de Dados (DPO) e políticas legais.',
};

export default function PaginaContato() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <Badge variant="secondary">Decreto 7.962 · CDC · LGPD</Badge>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Contato e informações legais</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">Identificação pública da Volt Eletrônicos, canais de atendimento ao Cliente e Encarregado de Dados Pessoais (DPO).</p>
      </header>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="gap-0 p-6 lg:col-span-6">
          <h2 className="text-lg font-semibold text-foreground">Identificação da loja e canais de atendimento</h2>
          <p className="mt-1 text-sm text-muted-foreground">Dados exibidos conforme o Decreto 7.962/2013 (art. 2º) e a LGPD (art. 41).</p>
          <dl className="mt-5 space-y-3 text-sm">
            <div className="rounded-lg bg-background p-3.5"><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Razão social e CNPJ</dt><dd className="mt-1 font-semibold text-foreground">{DADOS_LOJA.razaoSocial}</dd><dd className="mt-0.5 text-muted-foreground">CNPJ <span className="code text-foreground">{DADOS_LOJA.cnpj}</span></dd></div>
            <div className="rounded-lg bg-background p-3.5"><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Endereço comercial</dt><dd className="mt-1 text-foreground">{DADOS_LOJA.endereco}</dd><dd className="mt-0.5 text-muted-foreground">CEP <span className="code text-foreground">{DADOS_LOJA.cep}</span> · Fuso oficial: <span className="code text-foreground">America/Sao_Paulo</span></dd></div>
            <div className="rounded-lg bg-background p-3.5"><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Atendimento ao Cliente</dt><dd className="mt-1"><a href={`mailto:${DADOS_LOJA.email}`} className="tap code inline-flex items-center [overflow-wrap:anywhere] font-medium text-primary-text underline">{DADOS_LOJA.email}</a></dd><dd className="mt-1 text-foreground">Telefone: <a href={`tel:${CONTATO_EXTRA.telefoneHref}`} className="tap num inline-flex items-center font-semibold text-foreground underline">{DADOS_LOJA.telefone}</a></dd><dd className="mt-0.5 text-muted-foreground">{DADOS_LOJA.horario}</dd></div>
            <div className="rounded-lg bg-background p-3.5"><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Encarregado de Dados Pessoais (DPO · LGPD art. 41)</dt><dd className="mt-1"><a href={`mailto:${CONTATO_EXTRA.emailDpo}`} className="tap code inline-flex items-center [overflow-wrap:anywhere] font-medium text-primary-text underline">{CONTATO_EXTRA.emailDpo}</a></dd></div>
          </dl>
        </Card>
        <Card className="flex flex-col justify-between gap-0 p-6 lg:col-span-6">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Políticas legais e direitos do Cliente</h2>
            <p className="mt-1 text-sm text-muted-foreground">Resumo transparente das garantias, prazos de cancelamento e controles de privacidade da loja.</p>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {POLITICAS_LEGAIS.map(([titulo, destaque, texto]) => (
                <div key={titulo} className="rounded-lg border border-border bg-background p-3.5"><p className="text-xs font-semibold uppercase tracking-wide text-primary-text">{titulo}</p><p className="mt-1 text-sm font-semibold text-foreground">{destaque}</p><p className="mt-1 text-xs text-muted-foreground">{texto}</p></div>
              ))}
            </div>
            <p className="mt-4 rounded-lg bg-muted p-3.5 text-xs text-muted-foreground">Esta é uma página institucional estática: não há formulário nem abertura de solicitação avulsa pelo site.</p>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link href="/" className={CLS_BTN_PRIMARIO}>Voltar à vitrine</Link>
            <Link href="/busca" className={CLS_BTN_OUTLINE}>Explorar catálogo</Link>
            <Link href="/conta" prefetch={false} className={CLS_BTN_OUTLINE}>Acessar Minha conta</Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
