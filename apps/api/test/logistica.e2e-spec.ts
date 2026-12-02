/**
 * Aceite do Marco 3 (X2): ações do Operador Logístico com PostgreSQL real.
 * TC-LOG-02 (separação), TC-LOG-03 (Ocorrência), TC-LOG-04 (expedição) e TC-LOG-05 (entrega).
 *
 * Os Pedidos seguem as rotas reais (cartão 4242… aprovado, separação, expedição, entrega).
 * Corridas usam Promise.all sobre o servidor já escutando; a trava FOR UPDATE do Pedido
 * (AcoesLogisticasService.travado) é o que decide o vencedor.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type { Response } from 'supertest';
import { AmbienteLogistica, codigoRastreio } from './apoio-logistica.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

const crescente = (respostas: Response[]) => respostas.map((r) => r.status).sort((a, b) => a - b);

executar('Ações do Operador Logístico (PostgreSQL)', () => {
  const amb = new AmbienteLogistica();

  beforeAll(() => amb.iniciar(), 60_000);
  afterAll(() => amb.encerrar(), 120_000);

  async function ocorrencias(pedidoId: string): Promise<number> {
    return amb.contar('SELECT count(*) AS n FROM ocorrencias WHERE pedido_id = $1', [pedidoId]);
  }

  async function envio(pedidoId: string) {
    const [linha] = (await amb.banco.query(
      'SELECT status, transportadora, codigo_rastreio, enviado_em IS NOT NULL AS enviado FROM pedidos WHERE id = $1',
      [pedidoId],
    )) as Array<{ status: string; transportadora: string | null; codigo_rastreio: string | null; enviado: boolean }>;
    return linha!;
  }

  const semEnvio = (status: string) => ({ status, transportadora: null, codigo_rastreio: null, enviado: false });

  it(
    'TC-LOG-02 inicia a separação (PAGO -> EM_SEPARACAO), recusa com Ocorrência aberta e só um de dois Operadores simultâneos vence',
    async () => {
      const produto = await amb.criarProduto('log02', { estoque: 10 });
      const cliente = await amb.clienteCompra('log02');
      const p1 = await amb.pedidoPago(cliente, [{ produtoId: produto, quantidade: 1 }]);
      const p2 = await amb.pedidoPago(cliente, [{ produtoId: produto, quantidade: 1 }]);

      // Passo 1: P2 com Ocorrência aberta não entra em separação e continua Pago.
      await amb.registrarOcorrencia(amb.operador.auth, p2.id).expect(201);
      const bloqueado = await amb.separar(amb.operador.auth, p2.id).expect(409);
      expect(bloqueado.body.codigo).toBe('PEDIDO_COM_OCORRENCIA_ABERTA');
      expect(await amb.statusPedido(p2.id)).toBe('PAGO');
      expect((await amb.historico(p2.id)).map((h) => h.status_novo)).toEqual(['AGUARDANDO_PAGAMENTO', 'PAGO']);
      expect(await amb.eventosDeStatus(p2.id, 'EM_SEPARACAO')).toEqual([]);

      // Passo 2: O1 e O2 ao mesmo tempo em P1: exatamente um 200 e um 409.
      const operadores = [amb.operador, amb.operador2];
      const respostas = await Promise.all(operadores.map((o) => amb.separar(o.auth, p1.id).then((r) => r)));
      expect(crescente(respostas)).toEqual([200, 409]);
      const indiceVencedor = respostas.findIndex((r) => r.status === 200);
      const vencedora = respostas[indiceVencedor]!;
      const perdedora = respostas[1 - indiceVencedor]!;
      expect(vencedora.body).toMatchObject({ id: p1.id, status: 'EM_SEPARACAO' });
      expect(perdedora.body.codigo).toBe('TRANSICAO_INVALIDA');
      const [vencedor] = (await amb.banco.query('SELECT nome FROM usuarios WHERE id = $1', [
        operadores[indiceVencedor]!.id,
      ])) as Array<{ nome: string }>;
      expect(perdedora.body.detail).toBe(`A separação já foi iniciada por ${vencedor?.nome}.`);
      expect(await amb.statusPedido(p1.id)).toBe('EM_SEPARACAO');
      expect(await amb.historico(p1.id)).toEqual([
        { status_anterior: null, status_novo: 'AGUARDANDO_PAGAMENTO', autor_id: cliente.id, autor_papel: 'CLIENTE' },
        { status_anterior: 'AGUARDANDO_PAGAMENTO', status_novo: 'PAGO', autor_id: null, autor_papel: 'SISTEMA' },
        {
          status_anterior: 'PAGO',
          status_novo: 'EM_SEPARACAO',
          autor_id: operadores[indiceVencedor]!.id,
          autor_papel: 'OPERADOR_LOGISTICO',
        },
      ]);
      expect(await amb.eventosDeStatus(p1.id, 'EM_SEPARACAO')).toHaveLength(1);
    },
    120_000,
  );

  it(
    'TC-LOG-03 registra Ocorrência sem mudar o Status, aceita uma aberta só (inclusive em paralelo), trava a expedição e notifica os Administradores',
    async () => {
      const produto = await amb.criarProduto('log03', { estoque: 10 });
      const cliente = await amb.clienteCompra('log03');
      const p1 = await amb.pedidoEmSeparacao(cliente, [{ produtoId: produto, quantidade: 1 }]);
      const p2 = await amb.pedidoEnviado(cliente, [{ produtoId: produto, quantidade: 1 }]);
      const p3 = await amb.pedidoPago(cliente, [{ produtoId: produto, quantidade: 1 }]);

      // Passo 1: Pedido Enviado e descrição vazia são recusados sem gravar nada.
      const enviado = await amb.registrarOcorrencia(amb.operador.auth, p2.id).expect(409);
      expect(enviado.body.codigo).toBe('TRANSICAO_INVALIDA');
      const vazia = await amb
        .registrarOcorrencia(amb.operador.auth, p1.id, { tipo: 'AVARIA', descricao: '    ' })
        .expect(400);
      expect(vazia.body.codigo).toBe('VALIDACAO_ENTRADA');
      expect(await ocorrencias(p1.id)).toBe(0);
      expect(await ocorrencias(p2.id)).toBe(0);

      // Passo 2: Ocorrência de avaria em P1, que continua Em Separação.
      const criada = await amb
        .registrarOcorrencia(amb.operador.auth, p1.id, { tipo: 'AVARIA', descricao: 'Caixa violada' })
        .expect(201);
      expect(criada.body).toMatchObject({
        pedidoId: p1.id,
        tipo: 'AVARIA',
        descricao: 'Caixa violada',
        status: 'ABERTA',
        abertaPorId: amb.operador.id,
        resolucao: null,
      });
      const ocorrenciaId = criada.body.id as string;
      expect(await amb.statusPedido(p1.id)).toBe('EM_SEPARACAO');
      expect((await amb.historico(p1.id)).map((h) => h.status_novo)).toEqual([
        'AGUARDANDO_PAGAMENTO',
        'PAGO',
        'EM_SEPARACAO',
      ]);

      // Passo 3: segunda aberta e expedição recusadas; o Pedido não sai de Em Separação.
      const segunda = await amb
        .registrarOcorrencia(amb.operador2.auth, p1.id, { tipo: 'ESTOQUE_DIVERGENTE', descricao: 'Faltou uma unidade' })
        .expect(409);
      expect(segunda.body.codigo).toBe('OCORRENCIA_JA_ABERTA');
      const expedicao = await amb.expedir(amb.operador.auth, p1.id).expect(409);
      expect(expedicao.body.codigo).toBe('PEDIDO_COM_OCORRENCIA_ABERTA');
      expect(await envio(p1.id)).toEqual(semEnvio('EM_SEPARACAO'));
      expect(await ocorrencias(p1.id)).toBe(1);

      // Duas Ocorrências em paralelo no mesmo Pedido (P3, Pago): só uma grava.
      const paralelas = await Promise.all(
        [amb.operador, amb.operador2].map((o) =>
          amb
            .registrarOcorrencia(o.auth, p3.id, { tipo: 'ESTOQUE_DIVERGENTE', descricao: 'Faltou uma unidade' })
            .then((r) => r),
        ),
      );
      expect(crescente(paralelas)).toEqual([201, 409]);
      expect(paralelas.find((r) => r.status === 409)!.body.codigo).toBe('OCORRENCIA_JA_ABERTA');
      expect(await ocorrencias(p3.id)).toBe(1);
      expect(await amb.statusPedido(p3.id)).toBe('PAGO');

      // Notificação OCORRENCIA_ABERTA para cada Administrador ativo, com ocorrencia_id e pedido_id.
      const [evento] = (await amb.banco.query(
        "SELECT id, payload FROM outbox_eventos WHERE tipo = 'OCORRENCIA_ABERTA' AND agregado_id = $1",
        [ocorrenciaId],
      )) as Array<{ id: string; payload: Record<string, unknown> }>;
      expect(evento!.payload).toMatchObject({ pedidoId: p1.id, ocorrenciaId, tipo: 'AVARIA' });
      const administradores = await amb.ativos('ADMINISTRADOR');
      expect(administradores).toBeGreaterThanOrEqual(1);
      await amb.publicar([evento!.id]);
      const notificacoes = (await amb.banco.query(
        `SELECT n.usuario_id, n.tipo, n.pedido_id, n.ocorrencia_id, u.papel
           FROM notificacoes n JOIN usuarios u ON u.id = n.usuario_id WHERE n.evento_id = $1`,
        [evento!.id],
      )) as Array<{ usuario_id: string; tipo: string; pedido_id: string; ocorrencia_id: string; papel: string }>;
      expect(notificacoes).toHaveLength(administradores);
      expect(new Set(notificacoes.map((n) => n.usuario_id)).size).toBe(administradores);
      expect(notificacoes.map((n) => n.usuario_id)).toContain(amb.admin);
      for (const n of notificacoes)
        expect(n).toMatchObject({
          tipo: 'OCORRENCIA_ABERTA',
          papel: 'ADMINISTRADOR',
          pedido_id: p1.id,
          ocorrencia_id: ocorrenciaId,
        });
    },
    120_000,
  );

  it(
    'TC-LOG-04 expede com Transportadora da lista e Código de Rastreio imutável, recusa entrada inválida e só um vence a corrida com o cancelamento',
    async () => {
      const produto = await amb.criarProduto('log04', { estoque: 10 });
      const cliente = await amb.clienteCompra('log04');
      const p1 = await amb.pedidoPago(cliente, [{ produtoId: produto, quantidade: 1 }]);
      const p2 = await amb.pedidoEmSeparacao(cliente, [{ produtoId: produto, quantidade: 1 }]);

      // Passo 1: Pedido Pago não é expedido.
      const pago = await amb.expedir(amb.operador.auth, p1.id).expect(409);
      expect(pago.body.codigo).toBe('TRANSICAO_INVALIDA');
      expect(await amb.statusPedido(p1.id)).toBe('PAGO');

      // Passo 2: Transportadora fora da lista fixa e rastreio vazio são 400.
      const invalidos = [
        { transportadora: 'FEDEX', codigoRastreio: codigoRastreio() },
        { transportadora: 'correios', codigoRastreio: codigoRastreio() },
        { transportadora: 'CORREIOS', codigoRastreio: '' },
        { transportadora: 'CORREIOS', codigoRastreio: '    ' },
      ];
      for (const corpo of invalidos) {
        const resposta = await amb.expedir(amb.operador.auth, p2.id, corpo).expect(400);
        expect(resposta.body.codigo).toBe('VALIDACAO_ENTRADA');
      }
      expect(await envio(p2.id)).toEqual(semEnvio('EM_SEPARACAO'));

      // Passo 3: expedição válida grava Transportadora, rastreio e Histórico.
      const rastreio = codigoRastreio();
      const expedido = await amb
        .expedir(amb.operador.auth, p2.id, { transportadora: 'CORREIOS', codigoRastreio: rastreio })
        .expect(200);
      expect(expedido.body).toMatchObject({
        id: p2.id,
        status: 'ENVIADO',
        transportadora: 'CORREIOS',
        codigoRastreio: rastreio,
        enviadoEm: expect.any(String),
      });
      const enviadoCorreios = { status: 'ENVIADO', transportadora: 'CORREIOS', codigo_rastreio: rastreio, enviado: true };
      expect(await envio(p2.id)).toEqual(enviadoCorreios);
      expect((await amb.historico(p2.id)).at(-1)).toEqual({
        status_anterior: 'EM_SEPARACAO',
        status_novo: 'ENVIADO',
        autor_id: amb.operador.id,
        autor_papel: 'OPERADOR_LOGISTICO',
      });

      // Segunda expedição (outro Operador, outro rastreio) é 409 e não muda o envio (D-62).
      const segunda = await amb
        .expedir(amb.operador2.auth, p2.id, { transportadora: 'JADLOG', codigoRastreio: codigoRastreio() })
        .expect(409);
      expect(segunda.body.codigo).toBe('TRANSICAO_INVALIDA');
      expect(await envio(p2.id)).toEqual(enviadoCorreios);
      const eventosEnvio = await amb.eventosDeStatus(p2.id, 'ENVIADO');
      expect(eventosEnvio).toHaveLength(1);

      // O Cliente recebe a Notificação de Pedido Enviado.
      await amb.publicar(eventosEnvio);
      expect(
        await amb.contar(
          "SELECT count(*) AS n FROM notificacoes WHERE evento_id = $1 AND usuario_id = $2 AND tipo = 'STATUS_PEDIDO' AND pedido_id = $3",
          [eventosEnvio[0], cliente.id, p2.id],
        ),
      ).toBe(1);
      const [texto] = (await amb.banco.query(
        'SELECT texto FROM notificacoes WHERE evento_id = $1 AND usuario_id = $2',
        [eventosEnvio[0], cliente.id],
      )) as Array<{ texto: string }>;
      expect(texto?.texto).toContain('Correios');
      expect(texto?.texto).toContain(rastreio);

      // Passo 4: Pedido Em Separação cancelado pelo Cliente não é expedido.
      const p3 = await amb.pedidoEmSeparacao(cliente, [{ produtoId: produto, quantidade: 1 }]);
      await amb.cancelarComoCliente(cliente.auth, p3.id).expect(200);
      const cancelado = await amb.expedir(amb.operador.auth, p3.id).expect(409);
      expect(cancelado.body.codigo).toBe('TRANSICAO_INVALIDA');
      expect(await envio(p3.id)).toEqual(semEnvio('CANCELADO'));

      // Corrida expedição x cancelamento pelo Cliente: exatamente um vence.
      const p4 = await amb.pedidoEmSeparacao(cliente, [{ produtoId: produto, quantidade: 1 }]);
      const rastreioCorrida = codigoRastreio();
      const [expedicao, cancelamento] = await Promise.all([
        amb.expedir(amb.operador.auth, p4.id, { transportadora: 'LOGGI', codigoRastreio: rastreioCorrida }).then((r) => r),
        amb.cancelarComoCliente(cliente.auth, p4.id).then((r) => r),
      ]);
      expect(crescente([expedicao, cancelamento])).toEqual([200, 409]);
      const perdedora = expedicao.status === 200 ? cancelamento : expedicao;
      expect(perdedora.body.codigo).toBe('TRANSICAO_INVALIDA');
      const saidas = (await amb.historico(p4.id)).filter((h) => h.status_anterior === 'EM_SEPARACAO');
      expect(saidas).toHaveLength(1);
      if (expedicao.status === 200) {
        expect(await envio(p4.id)).toEqual({
          status: 'ENVIADO',
          transportadora: 'LOGGI',
          codigo_rastreio: rastreioCorrida,
          enviado: true,
        });
        expect(saidas[0]).toMatchObject({ status_novo: 'ENVIADO', autor_id: amb.operador.id });
      } else {
        expect(await envio(p4.id)).toEqual(semEnvio('CANCELADO'));
        expect(saidas[0]).toMatchObject({ status_novo: 'CANCELADO', autor_id: cliente.id, autor_papel: 'CLIENTE' });
      }
    },
    120_000,
  );

  it(
    'TC-LOG-05 confirma a entrega (ENVIADO -> ENTREGUE) uma vez só mesmo com dois Operadores juntos e recusa outra origem',
    async () => {
      const produto = await amb.criarProduto('log05', { estoque: 10 });
      const cliente = await amb.clienteCompra('log05');
      const p1 = await amb.pedidoEnviado(cliente, [{ produtoId: produto, quantidade: 1 }]);
      const emSeparacao = await amb.pedidoEmSeparacao(cliente, [{ produtoId: produto, quantidade: 1 }]);
      const pago = await amb.pedidoPago(cliente, [{ produtoId: produto, quantidade: 1 }]);

      // Outra origem: Em Separação e Pago não vão para Entregue.
      for (const pedido of [emSeparacao, pago]) {
        const resposta = await amb.entregar(amb.operador.auth, pedido.id).expect(409);
        expect(resposta.body.codigo).toBe('TRANSICAO_INVALIDA');
      }
      expect(await amb.statusPedido(emSeparacao.id)).toBe('EM_SEPARACAO');
      expect(await amb.statusPedido(pago.id)).toBe('PAGO');

      // O1 e O2 confirmam juntos: os dois 200 com Entregue e um único registro no Histórico.
      const respostas = await Promise.all(
        [amb.operador, amb.operador2].map((o) => amb.entregar(o.auth, p1.id).then((r) => r)),
      );
      expect(crescente(respostas)).toEqual([200, 200]);
      for (const r of respostas)
        expect(r.body).toMatchObject({ id: p1.id, status: 'ENTREGUE', entregueEm: expect.any(String) });
      // Confirmação repetida depois também devolve o estado atual.
      await amb.entregar(amb.operador.auth, p1.id).expect(200);

      const entregas = (await amb.historico(p1.id)).filter((h) => h.status_novo === 'ENTREGUE');
      expect(entregas).toHaveLength(1);
      expect(entregas[0]).toMatchObject({ status_anterior: 'ENVIADO', autor_papel: 'OPERADOR_LOGISTICO' });
      expect([amb.operador.id, amb.operador2.id]).toContain(entregas[0]!.autor_id);
      expect(await amb.eventosDeStatus(p1.id, 'ENTREGUE')).toHaveLength(1);
      expect(
        await amb.contar('SELECT count(*) AS n FROM pedidos WHERE id = $1 AND entregue_em IS NOT NULL', [p1.id]),
      ).toBe(1);

      // Entregue é final: separação, expedição e cancelamento são 409.
      await amb.separar(amb.operador.auth, p1.id).expect(409);
      await amb.expedir(amb.operador.auth, p1.id).expect(409);
      const cancelamento = await amb.cancelarComoCliente(cliente.auth, p1.id).expect(409);
      expect(cancelamento.body.codigo).toBe('TRANSICAO_INVALIDA');
      expect(await amb.statusPedido(p1.id)).toBe('ENTREGUE');
    },
    120_000,
  );
});
