import { describe, expect, it } from '@jest/globals';
import { regrasDoEvento, type EventoOutbox } from './regras-notificacao.js';

const PEDIDO = '0190a000-0000-7000-8000-000000000001';
const evento = (tipo: EventoOutbox['tipo'], payload: Record<string, unknown> = {}): EventoOutbox => ({
  tipo,
  agregadoId: PEDIDO,
  payload: { pedidoId: PEDIDO, numeroPedido: 1042, ...payload },
});

describe('regras de Notificação por tipo de evento (RN-NOT-01..03, D-59)', () => {
  it('mudança de Status notifica só o Cliente do Pedido (RN-NOT-01)', () => {
    const regras = regrasDoEvento(evento('PEDIDO_STATUS_ALTERADO', { statusNovo: 'ENVIADO' }));
    expect(regras).toEqual([
      expect.objectContaining({ alvo: 'CLIENTE_DO_PEDIDO', tipo: 'STATUS_PEDIDO', pedidoId: PEDIDO, produtoId: null }),
    ]);
    expect(regras[0]?.texto).toContain('enviado');
    expect(regras[0]?.titulo).toContain('1042');
  });

  it('Enviado com payload de envio leva Transportadora e Código de Rastreio (TC-LOG-04)', () => {
    const [regra] = regrasDoEvento(
      evento('PEDIDO_STATUS_ALTERADO', { statusNovo: 'ENVIADO', transportadora: 'ENTREGA_PROPRIA', codigoRastreio: 'ABC123' }),
    );
    expect(regra?.texto).toContain('Entrega própria');
    expect(regra?.texto).toContain('ABC123');
    const [longo] = regrasDoEvento(
      evento('PEDIDO_STATUS_ALTERADO', { statusNovo: 'ENVIADO', transportadora: 'CORREIOS', codigoRastreio: 'x'.repeat(900) }),
    );
    expect(longo?.texto.length).toBeLessThanOrEqual(500);
  });

  it('Enviado sem payload de envio mantém o texto atual', () => {
    const [regra] = regrasDoEvento(evento('PEDIDO_STATUS_ALTERADO', { statusNovo: 'ENVIADO' }));
    expect(regra?.texto).not.toContain('Rastreio');
  });

  it('Pedido que passa a Pago notifica o Cliente e os Operadores Logísticos (RN-NOT-02)', () => {
    const regras = regrasDoEvento(evento('PEDIDO_STATUS_ALTERADO', { statusNovo: 'PAGO' }));
    expect(regras.map((r) => [r.alvo, r.tipo])).toEqual([
      ['CLIENTE_DO_PEDIDO', 'STATUS_PEDIDO'],
      ['OPERADOR_LOGISTICO', 'PEDIDO_PAGO'],
    ]);
  });

  it('Pagamento recusado e Estorno concluído notificam o Cliente (RN-NOT-01, D-59)', () => {
    const recusa = regrasDoEvento(evento('PAGAMENTO_RECUSADO', { motivoRecusa: 'Saldo insuficiente' }));
    expect(recusa).toEqual([expect.objectContaining({ alvo: 'CLIENTE_DO_PEDIDO', tipo: 'PAGAMENTO_RECUSADO' })]);
    expect(recusa[0]?.texto).toContain('Saldo insuficiente');
    expect(regrasDoEvento(evento('ESTORNO_CONCLUIDO'))).toEqual([
      expect.objectContaining({ alvo: 'CLIENTE_DO_PEDIDO', tipo: 'ESTORNO_CONCLUIDO', pedidoId: PEDIDO }),
    ]);
  });

  it('Estoque Mínimo notifica os Administradores com o Produto do agregado (RN-NOT-03)', () => {
    const regras = regrasDoEvento({ tipo: 'ESTOQUE_MINIMO_ATINGIDO', agregadoId: 'prod-1', payload: { nomeProduto: 'Mouse' } });
    expect(regras).toEqual([
      expect.objectContaining({ alvo: 'ADMINISTRADOR', tipo: 'ESTOQUE_MINIMO', produtoId: 'prod-1', pedidoId: null }),
    ]);
    expect(regras[0]?.texto).toContain('Mouse');
  });

  it('Ocorrência aberta notifica os Administradores com a Ocorrência do agregado e o Pedido do payload (RN-NOT-03)', () => {
    const regras = regrasDoEvento({
      tipo: 'OCORRENCIA_ABERTA',
      agregadoId: 'oc-1',
      payload: { pedidoId: PEDIDO, numeroPedido: 1042, ocorrenciaId: 'oc-1', tipo: 'AVARIA' },
    });
    expect(regras).toEqual([
      expect.objectContaining({ alvo: 'ADMINISTRADOR', tipo: 'OCORRENCIA_ABERTA', ocorrenciaId: 'oc-1', pedidoId: PEDIDO, produtoId: null }),
    ]);
    expect(regras[0]?.titulo).toContain('1042');
    expect(regras[0]?.texto).toContain('avaria');
  });

  it('as demais regras não levam Ocorrência', () => {
    expect(regrasDoEvento(evento('PEDIDO_STATUS_ALTERADO', { statusNovo: 'PAGO' })).map((r) => r.ocorrenciaId)).toEqual([null, null]);
  });

  it('respeita os limites do esquema: título 120 e texto 500', () => {
    const [regra] = regrasDoEvento(evento('PAGAMENTO_RECUSADO', { motivoRecusa: 'x'.repeat(2000) }));
    expect(regra?.titulo.length).toBeLessThanOrEqual(120);
    expect(regra?.texto.length).toBeLessThanOrEqual(500);
  });
});
