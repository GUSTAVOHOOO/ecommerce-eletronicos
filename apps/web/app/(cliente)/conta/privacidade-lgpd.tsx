'use client';
import Link from 'next/link';
import { useEffect, useState, useTransition } from 'react';
import { useForm, type UseFormRegisterReturn } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { STATUS_PEDIDO_META, normalizarStatusPedido } from '@/components/pedido/BadgeStatusPedido';
import { MENSAGEM_ERRO_GERAL } from '@/lib/erros-api';
import { excluirContaSchema, exportarDadosSchema, type PedidoPendenteExclusao } from '@/lib/schemas/lgpd';
import { atualizarConsentimentoMarketing, excluirMinhaConta, exportarMeusDados } from './actions';

const criarUrlJson = (dados: Record<string, unknown>) => {
  const texto = JSON.stringify(dados, null, 2);
  return typeof URL.createObjectURL === 'function' ? URL.createObjectURL(new Blob([texto], { type: 'application/json;charset=utf-8' })) : `data:application/json;charset=utf-8,${encodeURIComponent(texto)}`;
};
const CampoSenhaLgpd = ({ id, rotulo, erro, registro }: { id: string; rotulo: string; erro?: string; registro: UseFormRegisterReturn }) => (
  <div className="space-y-1">
    <label htmlFor={id} className="block text-sm font-medium">{rotulo}</label>
    <Input id={id} type="password" autoComplete="current-password" aria-invalid={!!erro} aria-describedby={erro ? `${id}-erro` : undefined} {...registro} />
    {erro && <p id={`${id}-erro`} role="alert" className="text-sm text-destructive">{erro}</p>}
  </div>
);

export function PrivacidadeLgpd({ consentimentoMarketingInicial }: { consentimentoMarketingInicial: boolean }) {
  const [marketing, setMarketing] = useState(consentimentoMarketingInicial);
  const [statusMkt, setStatusMkt] = useState<{ tipo: 'ok' | 'erro'; texto: string }>();
  const [exportacao, setExportacao] = useState<{ url: string; reutilizada: boolean }>();
  const [pedidosPendentes, setPedidosPendentes] = useState<PedidoPendenteExclusao[]>([]);
  const [pendente, iniciar] = useTransition();
  const formExp = useForm<z.input<typeof exportarDadosSchema>>({ resolver: zodResolver(exportarDadosSchema), mode: 'onBlur', defaultValues: { senhaAtual: '' } });
  const formExc = useForm<z.input<typeof excluirContaSchema>, unknown, z.output<typeof excluirContaSchema>>({ resolver: zodResolver(excluirContaSchema), mode: 'onBlur', defaultValues: { senhaAtual: '', confirmacao: false } });
  useEffect(() => () => { if (exportacao?.url.startsWith('blob:') && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(exportacao.url); }, [exportacao?.url]);

  const salvarMarketing = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setStatusMkt(undefined);
    iniciar(async () => {
      const res = await atualizarConsentimentoMarketing({ consentimentoMarketing: marketing });
      if (res.ok) { if (typeof res.consentimentoMarketing === 'boolean') setMarketing(res.consentimentoMarketing); setStatusMkt({ tipo: 'ok', texto: res.mensagem ?? 'Preferência atualizada.' }); }
      else setStatusMkt({ tipo: 'erro', texto: res.erro ?? MENSAGEM_ERRO_GERAL });
    });
  };
  const exportar = (dados: z.input<typeof exportarDadosSchema>) => {
    formExp.clearErrors('root');
    iniciar(async () => {
      const res = await exportarMeusDados(dados);
      if (res.ok && res.dados) { formExp.reset(); return setExportacao({ url: criarUrlJson(res.dados), reutilizada: Boolean(res.reutilizada) }); }
      const msg = res.errors?.senhaAtual?.[0];
      if (msg) formExp.setError('senhaAtual', { type: 'server', message: msg }, { shouldFocus: true });
      if (res.erro || !msg) formExp.setError('root', { type: 'server', message: res.erro ?? MENSAGEM_ERRO_GERAL });
    });
  };
  const excluir = (dados: z.output<typeof excluirContaSchema>) => {
    formExc.clearErrors('root'); setPedidosPendentes([]);
    iniciar(async () => {
      const res = await excluirMinhaConta(dados);
      if (!res) return;
      if (res.pedidosPendentes?.length) setPedidosPendentes(res.pedidosPendentes);
      let focou = false;
      for (const campo of ['senhaAtual', 'confirmacao'] as const) { const msg = res.errors?.[campo]?.[0]; if (msg) { formExc.setError(campo, { type: 'server', message: msg }, { shouldFocus: !focou }); focou = true; } }
      if (res.erro || !focou) formExc.setError('root', { type: 'server', message: res.erro ?? MENSAGEM_ERRO_GERAL });
    });
  };

  const errExp = formExp.formState.errors, errExc = formExc.formState.errors;
  return (
    <div className="mt-4 space-y-4">
      <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
        <CardContent>
          <form onSubmit={salvarMarketing} className="space-y-3">
            <h3 className="text-base font-semibold text-foreground">Comunicações de marketing</h3>
            <p className="text-sm text-muted-foreground">Ative ou retire seu consentimento a qualquer momento sem desativar sua conta.</p>
            {statusMkt && <p role={statusMkt.tipo === 'erro' ? 'alert' : 'status'} aria-live={statusMkt.tipo === 'ok' ? 'polite' : undefined} className={statusMkt.tipo === 'erro' ? 'rounded-lg bg-destructive-soft p-3 text-sm text-destructive' : 'rounded-lg bg-success-soft p-3 text-sm text-success'}>{statusMkt.texto}</p>}
            <label htmlFor="lgpd-marketing" className="tap flex cursor-pointer items-start gap-3 text-sm"><input id="lgpd-marketing" type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="mt-0.5 size-5 shrink-0 rounded-sm border border-input accent-primary" /><span>Aceito receber novidades e comunicações de marketing por e-mail.</span></label>
            <Button type="submit" variant="outline" disabled={pendente}>{pendente ? 'Salvando...' : 'Salvar preferência'}</Button>
          </form>
        </CardContent>
      </Card>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="min-w-0 [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
          <CardContent className="flex h-full flex-col justify-between">
            <form onSubmit={formExp.handleSubmit(exportar)} noValidate className="flex h-full flex-col justify-between gap-4">
              <div className="space-y-3">
                <h3 className="text-base font-semibold text-foreground">Exportar dados pessoais</h3>
                <p className="text-sm text-muted-foreground">Baixe um JSON com dados da conta, endereços, pedidos, avaliações, lista de desejos e consentimentos (sem senhas ou tokens). Limite de 1 nova geração a cada 24 horas.</p>
                {errExp.root && <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive">{errExp.root.message}</p>}
                <CampoSenhaLgpd id="lgpd-exportar-senha" rotulo="Senha atual para exportação" erro={errExp.senhaAtual?.message} registro={formExp.register('senhaAtual')} />
              </div>
              <div className="space-y-3 border-t border-border pt-3">
                <Button type="submit" variant="outline" disabled={pendente}>{pendente ? 'Exportando...' : 'Exportar dados em JSON'}</Button>
                {exportacao && <div className="space-y-3 rounded-lg border border-border p-3"><p role="status" aria-live="polite" className={exportacao.reutilizada ? 'rounded-lg bg-warning-soft p-3 text-sm text-warning' : 'rounded-lg bg-success-soft p-3 text-sm text-success'}>{exportacao.reutilizada ? 'Já existe uma exportação gerada nas últimas 24 horas. Baixe a exportação anterior abaixo.' : 'Exportação de dados pessoais gerada com sucesso.'}</p><a href={exportacao.url} download="meus-dados-pessoais.json" className={buttonVariants({ variant: 'outline' })}>Baixar arquivo JSON</a></div>}
              </div>
            </form>
          </CardContent>
        </Card>
        <Card className="min-w-0 border-l-4 border-l-destructive [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
          <CardContent className="flex h-full flex-col justify-between">
            <form onSubmit={formExc.handleSubmit(excluir)} noValidate className="flex h-full flex-col justify-between gap-4">
              <div className="space-y-3">
                <h3 className="text-base font-semibold text-destructive">Excluir conta</h3>
                <p className="text-sm text-muted-foreground">Dados pessoais e endereços salvos serão anonimizados, sua conta será desativada e carrinho, lista de desejos, notificações, consentimentos e exportações serão removidos (avaliações passam a aparecer como &ldquo;Cliente&rdquo;). Pedidos e seus endereços de entrega são mantidos por 5 anos por obrigação fiscal.</p>
                {(errExc.root || pedidosPendentes.length > 0) && <div role="alert" className="space-y-2 rounded-lg bg-destructive-soft p-3 text-sm text-destructive"><p>{errExc.root?.message ?? 'Finalize ou cancele seus pedidos antes de excluir a conta.'}</p>{pedidosPendentes.length > 0 && <ul className="list-disc space-y-1 pl-5">{pedidosPendentes.map((p) => { const s = normalizarStatusPedido(p.status); return <li key={p.id}><Link href={`/pedidos/${p.id}`} className="font-medium underline"><span className="code">Pedido #{p.numero}</span> — {s ? STATUS_PEDIDO_META[s].rotulo : p.status}</Link></li>; })}</ul>}</div>}
                <CampoSenhaLgpd id="lgpd-excluir-senha" rotulo="Senha atual para exclusão" erro={errExc.senhaAtual?.message} registro={formExc.register('senhaAtual')} />
                <div className="space-y-1"><label htmlFor="lgpd-excluir-confirmacao" className="tap flex cursor-pointer items-start gap-3 text-sm"><input id="lgpd-excluir-confirmacao" type="checkbox" aria-invalid={!!errExc.confirmacao} aria-describedby={errExc.confirmacao ? 'lgpd-excluir-confirmacao-erro' : undefined} className="mt-0.5 size-5 shrink-0 rounded-sm border border-input accent-primary" {...formExc.register('confirmacao')} /><span>Estou ciente da anonimização dos meus dados, desativação da conta e retenção fiscal de pedidos por 5 anos.</span></label>{errExc.confirmacao && <p id="lgpd-excluir-confirmacao-erro" role="alert" className="text-sm text-destructive">{errExc.confirmacao.message}</p>}</div>
              </div>
              <div className="border-t border-border pt-3">
                <Button type="submit" variant="destructive" disabled={pendente}>{pendente ? 'Excluindo...' : 'Excluir minha conta'}</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}