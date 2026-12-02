import { afterAll, afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import type { Subscription } from 'rxjs';
import { BarramentoEventos } from '../src/modules/notificacoes/barramento-eventos.js';
import { MAX_TENTATIVAS_OUTBOX, RelayOutboxJob } from '../src/modules/notificacoes/relay-outbox.job.js';
import { AmbientePagamentos } from './apoio-pagamentos.js';
import {
  ClienteSse,
  type ConexaoSse,
  drenarOutbox,
  esperar,
  type EventoOutboxTeste,
  type EventoSse,
  inserirEventoOutbox,
  pendentesDe,
} from './apoio-sse.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

executar('Relay do outbox e SSE de Notificações (PostgreSQL)', () => {
  const amb = new AmbientePagamentos();
  const sse = new ClienteSse(() => amb.porta());
  let relay: RelayOutboxJob;

  beforeAll(async () => {
    await amb.iniciar();
    relay = amb.app.get(RelayOutboxJob);
  }, 30_000);

  // Conexões SSE abortadas ANTES do app.close(): o stream não termina sozinho.
  afterEach(() => {
    sse.fecharTodas();
  });

  afterAll(async () => {
    sse.fecharTodas();
    await amb.encerrar();
  }, 30_000);

  async function ativos(papel: 'ADMINISTRADOR' | 'OPERADOR_LOGISTICO'): Promise<number> {
    return amb.contar('SELECT count(*) AS n FROM usuarios WHERE papel = $1 AND ativo', [papel]);
  }

  /** Produto real (FK de notificacoes.produto_id) para eventos de Estoque Mínimo. */
  async function criarProduto(rotulo: string): Promise<string> {
    const sufixo = randomUUID();
    const pai = await amb.id('INSERT INTO categorias (nivel, nome, slug) VALUES (1, $1, $2) RETURNING id', [
      `Teste ${rotulo} ${sufixo}`,
      `${rotulo}-${sufixo}`,
    ]);
    const sub = await amb.id(
      "INSERT INTO categorias (categoria_pai_id, nivel, nivel_pai, nome, slug) VALUES ($1, 2, 1, 'Sub', $2) RETURNING id",
      [pai, `${rotulo}-sub-${sufixo}`],
    );
    return amb.id(
      "INSERT INTO produtos (categoria_id, nome, slug, marca, descricao, preco_centavos, peso_gramas, estoque, estoque_minimo, ativo) VALUES ($1, 'Produto Relay', $2, 'Marca', 'Descricao', 10000, 100, 0, 5, true) RETURNING id",
      [sub, `${rotulo}-p-${sufixo}`],
    );
  }

  /** Evento de Pedido do Cliente no outbox (o relay notifica o dono do Pedido). */
  function eventoDePedido(pedidoId: string, tipo: string, payload: Record<string, unknown> = {}) {
    return inserirEventoOutbox(amb.banco, tipo, 'PEDIDO', pedidoId, { pedidoId, ...payload });
  }

  const ids = (eventos: EventoOutboxTeste[]) => eventos.map((e) => e.id);
  const sequencias = (eventos: EventoOutboxTeste[]) => eventos.map((e) => String(e.sequencia));

  it(
    'TC-SIS-08 duas instâncias do relay publicam cada evento uma vez, em lotes de até 50, sem Notificação duplicada',
    async () => {
      const segunda = await amb.novaInstancia();
      const apps = [amb.app, segunda];
      const relays = apps.map((app) => app.get(RelayOutboxJob));
      // Quantas vezes cada sequência chegou ao barramento (somando as duas instâncias).
      const publicacoes = new Map<number, number>();
      const assinaturas: Subscription[] = apps.map((app) =>
        app.get(BarramentoEventos).eventos$.subscribe((e) => {
          publicacoes.set(e.sequencia, (publicacoes.get(e.sequencia) ?? 0) + 1);
        }),
      );
      try {
        const cliente = await amb.criarCliente('sis08a');
        const operadorId = await amb.criarUsuarioInterno('OPERADOR_LOGISTICO', 'sis08a');
        await amb.criarUsuarioInterno('ADMINISTRADOR', 'sis08a');
        const produtoId = await criarProduto('sis08a');

        // 30 Pedidos x 4 eventos (Pago, Pagamento recusado, Estorno concluído, Ocorrência aberta) + 4 Estoque Mínimo = 124.
        // Desde a L2 a Ocorrência aberta notifica os Administradores com `ocorrencia_id` (FK fk_notificacoes_ocorrencia):
        // o evento precisa de uma Ocorrência real como agregado, com o payload que a ação do Operador grava.
        const eventos: EventoOutboxTeste[] = [];
        const porTipo = new Map<string, number>();
        const registrar = (tipo: string, evento: EventoOutboxTeste) => {
          eventos.push(evento);
          porTipo.set(tipo, (porTipo.get(tipo) ?? 0) + 1);
        };
        for (let i = 0; i < 30; i++) {
          const pedido = await amb.criarPedido(cliente.id, 'PIX');
          registrar(
            'PEDIDO_STATUS_ALTERADO',
            await eventoDePedido(pedido.id, 'PEDIDO_STATUS_ALTERADO', {
              statusAnterior: 'AGUARDANDO_PAGAMENTO',
              statusNovo: 'PAGO',
            }),
          );
          registrar(
            'PAGAMENTO_RECUSADO',
            await eventoDePedido(pedido.id, 'PAGAMENTO_RECUSADO', {
              statusPagamento: 'RECUSADO',
              motivoRecusa: 'Saldo insuficiente',
            }),
          );
          registrar('ESTORNO_CONCLUIDO', await eventoDePedido(pedido.id, 'ESTORNO_CONCLUIDO'));
          const ocorrenciaId = await amb.id(
            "INSERT INTO ocorrencias (pedido_id, tipo, descricao, aberta_por_id) VALUES ($1, 'AVARIA', 'Caixa violada no teste do relay', $2) RETURNING id",
            [pedido.id, operadorId],
          );
          const numeroPedido = await amb.contar('SELECT numero AS n FROM pedidos WHERE id = $1', [pedido.id]);
          // Mesmo payload de AcoesLogisticasService.registrarOcorrencia.
          registrar(
            'OCORRENCIA_ABERTA',
            await inserirEventoOutbox(amb.banco, 'OCORRENCIA_ABERTA', 'OCORRENCIA', ocorrenciaId, {
              pedidoId: pedido.id,
              numeroPedido,
              ocorrenciaId,
              tipo: 'AVARIA',
            }),
          );
        }
        for (let i = 0; i < 4; i++)
          registrar(
            'ESTOQUE_MINIMO_ATINGIDO',
            await inserirEventoOutbox(amb.banco, 'ESTOQUE_MINIMO_ATINGIDO', 'PRODUTO', produtoId, {
              nomeProduto: 'Produto Relay',
            }),
          );
        expect(eventos.length).toBeGreaterThanOrEqual(120);
        const operadores = await ativos('OPERADOR_LOGISTICO');
        const administradores = await ativos('ADMINISTRADOR');
        expect(operadores).toBeGreaterThanOrEqual(1);
        expect(administradores).toBeGreaterThanOrEqual(1);

        // Rodadas com as duas instâncias em paralelo até publicar todos (o banco pode ter sobras de outras suítes).
        const lotes: number[] = [];
        for (let rodada = 0; (await pendentesDe(amb.banco, ids(eventos))) > 0; rodada++) {
          if (rodada >= 60) throw new Error('Relay não publicou os eventos do teste em 60 rodadas');
          lotes.push(...(await Promise.all(relays.map((r) => r.processarLote()))));
        }
        expect(Math.max(...lotes)).toBeLessThanOrEqual(50);
        expect(lotes.reduce((soma, n) => soma + n, 0)).toBeGreaterThanOrEqual(eventos.length);

        // Cada evento chegou ao barramento uma única vez e foi marcado publicado sem falha.
        expect(eventos.map((e) => [e.sequencia, publicacoes.get(e.sequencia) ?? 0])).toEqual(
          eventos.map((e) => [e.sequencia, 1]),
        );
        expect(
          await amb.banco.query(
            'SELECT count(*)::int AS n, count(publicado_em)::int AS publicados, max(tentativas) AS tentativas FROM outbox_eventos WHERE id = ANY($1::uuid[])',
            [ids(eventos)],
          ),
        ).toEqual([{ n: eventos.length, publicados: eventos.length, tentativas: 0 }]);

        // Exatamente 1 Notificação por destinatário correto (uq_notificacoes_evento).
        const linhas = (await amb.banco.query(
          `SELECT o.tipo AS evento, n.tipo AS notificacao, u.papel, count(*)::int AS n,
             count(DISTINCT n.evento_id::text || ':' || n.usuario_id::text)::int AS distintas
           FROM outbox_eventos o JOIN notificacoes n ON n.evento_id = o.id JOIN usuarios u ON u.id = n.usuario_id
           WHERE o.id = ANY($1::uuid[]) GROUP BY 1, 2, 3`,
          [ids(eventos)],
        )) as Array<{ evento: string; notificacao: string; papel: string; n: number; distintas: number }>;
        expect(linhas.filter((l) => l.n !== l.distintas)).toEqual([]);
        expect(Object.fromEntries(linhas.map((l) => [`${l.evento}/${l.notificacao}/${l.papel}`, l.n]))).toEqual({
          'PEDIDO_STATUS_ALTERADO/STATUS_PEDIDO/CLIENTE': porTipo.get('PEDIDO_STATUS_ALTERADO'),
          'PEDIDO_STATUS_ALTERADO/PEDIDO_PAGO/OPERADOR_LOGISTICO': porTipo.get('PEDIDO_STATUS_ALTERADO')! * operadores,
          'PAGAMENTO_RECUSADO/PAGAMENTO_RECUSADO/CLIENTE': porTipo.get('PAGAMENTO_RECUSADO'),
          'ESTORNO_CONCLUIDO/ESTORNO_CONCLUIDO/CLIENTE': porTipo.get('ESTORNO_CONCLUIDO'),
          'ESTOQUE_MINIMO_ATINGIDO/ESTOQUE_MINIMO/ADMINISTRADOR': porTipo.get('ESTOQUE_MINIMO_ATINGIDO')! * administradores,
          'OCORRENCIA_ABERTA/OCORRENCIA_ABERTA/ADMINISTRADOR': porTipo.get('OCORRENCIA_ABERTA')! * administradores,
        });
        // A Notificação de Ocorrência aponta para a Ocorrência do evento e para o Pedido do payload.
        expect(
          await amb.contar(
            `SELECT count(*) AS n FROM notificacoes n JOIN outbox_eventos o ON o.id = n.evento_id
              WHERE o.id = ANY($1::uuid[]) AND o.tipo = 'OCORRENCIA_ABERTA'
                AND (n.ocorrencia_id IS DISTINCT FROM o.agregado_id OR n.pedido_id::text IS DISTINCT FROM o.payload->>'pedidoId')`,
            [ids(eventos)],
          ),
        ).toBe(0);
        // As Notificações de Cliente são do dono dos Pedidos.
        expect(
          await amb.contar(
            "SELECT count(*) AS n FROM notificacoes n JOIN usuarios u ON u.id = n.usuario_id WHERE n.evento_id = ANY($1::uuid[]) AND u.papel = 'CLIENTE' AND n.usuario_id <> $2",
            [ids(eventos), cliente.id],
          ),
        ).toBe(0);
      } finally {
        for (const assinatura of assinaturas) assinatura.unsubscribe();
      }
    },
    120_000,
  );

  it(
    'TC-SIS-08 evento com falha não trava os seguintes e para no teto de tentativas',
    async () => {
      const cliente = await amb.criarCliente('sis08b');
      // Garante um Operador ativo: a Notificação dele para um Pedido inexistente viola fk_notificacoes_pedido.
      await amb.criarUsuarioInterno('OPERADOR_LOGISTICO', 'sis08b');
      const pedido = await amb.criarPedido(cliente.id, 'PIX');
      await drenarOutbox(relay);

      const envenenado = await inserirEventoOutbox(amb.banco, 'PEDIDO_STATUS_ALTERADO', 'PEDIDO', randomUUID(), {
        statusAnterior: 'AGUARDANDO_PAGAMENTO',
        statusNovo: 'PAGO',
      });
      const seguintes = [
        await eventoDePedido(pedido.id, 'PAGAMENTO_RECUSADO', { statusPagamento: 'RECUSADO', motivoRecusa: 'Saldo insuficiente' }),
        await eventoDePedido(pedido.id, 'PEDIDO_STATUS_ALTERADO', { statusAnterior: 'PAGO', statusNovo: 'EM_SEPARACAO' }),
        await eventoDePedido(pedido.id, 'ESTORNO_CONCLUIDO'),
      ];
      expect(seguintes.every((e) => e.sequencia > envenenado.sequencia)).toBe(true);
      const estado = async () =>
        (await amb.banco.query('SELECT publicado_em, tentativas, ultimo_erro FROM outbox_eventos WHERE id = $1', [
          envenenado.id,
        ])) as Array<{ publicado_em: Date | null; tentativas: number; ultimo_erro: string | null }>;

      // Um lote: o envenenado falha e os seguintes, no mesmo lote, são publicados.
      await relay.processarLote();
      expect(await pendentesDe(amb.banco, ids(seguintes))).toBe(0);
      expect(
        await amb.contar('SELECT count(*) AS n FROM notificacoes WHERE evento_id = ANY($1::uuid[]) AND usuario_id = $2', [
          ids(seguintes),
          cliente.id,
        ]),
      ).toBe(3);
      expect(await estado()).toEqual([
        { publicado_em: null, tentativas: 1, ultimo_erro: expect.stringContaining('fk_notificacoes_pedido') },
      ]);

      // Novas tentativas até o teto; depois dele o evento não volta ao lote.
      for (let tentativa = 1; tentativa < MAX_TENTATIVAS_OUTBOX; tentativa++) await relay.processarLote();
      expect(await estado()).toEqual([
        { publicado_em: null, tentativas: MAX_TENTATIVAS_OUTBOX, ultimo_erro: expect.any(String) },
      ]);
      await relay.processarLote();
      expect(await estado()).toEqual([
        { publicado_em: null, tentativas: MAX_TENTATIVAS_OUTBOX, ultimo_erro: expect.any(String) },
      ]);
      expect(await amb.contar('SELECT count(*) AS n FROM notificacoes WHERE evento_id = $1', [envenenado.id])).toBe(0);
    },
    60_000,
  );

  it(
    'TC-SIS-08 reconexão com Last-Event-ID recebe só os eventos que faltaram, em ordem',
    async () => {
      const cliente = await amb.criarCliente('sis08c');
      const pedido = await amb.criarPedido(cliente.id, 'PIX');
      await drenarOutbox(relay);

      const primeira = await sse.abrir(cliente.auth);
      expect(primeira.status).toBe(200);
      const antes = [
        await eventoDePedido(pedido.id, 'PEDIDO_STATUS_ALTERADO', { statusAnterior: 'PAGO', statusNovo: 'EM_SEPARACAO' }),
        await eventoDePedido(pedido.id, 'PEDIDO_STATUS_ALTERADO', { statusAnterior: 'EM_SEPARACAO', statusNovo: 'ENVIADO' }),
        await eventoDePedido(pedido.id, 'PEDIDO_STATUS_ALTERADO', { statusAnterior: 'ENVIADO', statusNovo: 'ENTREGUE' }),
      ];
      await drenarOutbox(relay);
      await primeira.aguardar((eventos) => eventos.length >= antes.length);
      expect(primeira.eventos.map((e) => e.id)).toEqual(sequencias(antes));
      expect(primeira.eventos.map((e) => [e.evento, e.dados.statusNovo, e.dados.pedidoId])).toEqual([
        ['PEDIDO_STATUS_ALTERADO', 'EM_SEPARACAO', pedido.id],
        ['PEDIDO_STATUS_ALTERADO', 'ENVIADO', pedido.id],
        ['PEDIDO_STATUS_ALTERADO', 'ENTREGUE', pedido.id],
      ]);
      const ultimoId = primeira.eventos[primeira.eventos.length - 1]!.id!;
      primeira.fechar();

      // Publicados com o Cliente desconectado: só chegam pelo replay.
      const depois = [
        await eventoDePedido(pedido.id, 'PAGAMENTO_RECUSADO', { statusPagamento: 'RECUSADO', motivoRecusa: 'Saldo insuficiente' }),
        await eventoDePedido(pedido.id, 'ESTORNO_CONCLUIDO'),
      ];
      await drenarOutbox(relay);
      expect(await pendentesDe(amb.banco, ids(depois))).toBe(0);

      const segunda = await sse.abrir(cliente.auth, ultimoId);
      expect(segunda.status).toBe(200);
      await segunda.aguardar((eventos) => eventos.length >= depois.length);
      await esperar(300); // nada além dos que faltaram (sem repetir os já recebidos)
      expect(segunda.eventos.map((e) => e.id)).toEqual(sequencias(depois));
      expect(segunda.eventos.map((e) => e.evento)).toEqual(['PAGAMENTO_RECUSADO', 'ESTORNO_CONCLUIDO']);
      const notificacoes = (await amb.banco.query(
        'SELECT n.id FROM notificacoes n JOIN outbox_eventos o ON o.id = n.evento_id WHERE o.id = ANY($1::uuid[]) AND n.usuario_id = $2 ORDER BY o.sequencia',
        [ids(depois), cliente.id],
      )) as Array<{ id: string }>;
      expect(segunda.eventos.map((e) => e.dados.notificacaoId)).toEqual(notificacoes.map((n) => n.id));
      segunda.fechar();
    },
    60_000,
  );

  it(
    'TC-SIS-08 a 6ª conexão simultânea do mesmo Usuário recebe 429 LIMITE_CONEXOES_SSE e fechar uma libera vaga',
    async () => {
      const cliente = await amb.criarCliente('sis08d');
      const abertas: ConexaoSse[] = [];
      for (let i = 0; i < 5; i++) {
        const conexao = await sse.abrir(cliente.auth);
        expect(conexao.status).toBe(200);
        abertas.push(conexao);
      }
      const sexta = await sse.abrir(cliente.auth);
      expect(sexta.status).toBe(429);
      expect(sexta.corpo).toMatchObject({ codigo: 'LIMITE_CONEXOES_SSE' });

      // O servidor percebe o fechamento do socket de forma assíncrona: tenta de novo por até 2 s.
      abertas[0]!.fechar();
      let nova = await sse.abrir(cliente.auth);
      for (let tentativa = 0; nova.status === 429 && tentativa < 40; tentativa++) {
        await esperar(50);
        nova = await sse.abrir(cliente.auth);
      }
      expect(nova.status).toBe(200);
      // De volta ao limite: a próxima é recusada outra vez.
      const outra = await sse.abrir(cliente.auth);
      expect(outra.status).toBe(429);
      expect(outra.corpo).toMatchObject({ codigo: 'LIMITE_CONEXOES_SSE' });
    },
    30_000,
  );

  it(
    'TC-PED-10 (API) aprovação de PIX por webhook chega ao stream do Cliente como Pedido Pago em até 2 s',
    async () => {
      const cliente = await amb.criarCliente('ped10');
      const pedido = await amb.criarPedido(cliente.id, 'PIX');
      const pagamento = await amb.criarPagamento(cliente.auth, pedido.id, { forma: 'PIX' }).expect(201);
      expect(pagamento.body.status).toBe('PENDENTE');
      const referencia = await amb.referenciaExterna(pagamento.body.id);
      await drenarOutbox(relay);

      const stream = await sse.abrir(cliente.auth);
      expect(stream.status).toBe(200);
      const ehPago = (e: EventoSse) =>
        e.evento === 'PEDIDO_STATUS_ALTERADO' && e.dados.pedidoId === pedido.id && e.dados.statusNovo === 'PAGO';

      const inicio = Date.now();
      await amb.enviarWebhook(amb.evento('PAGAMENTO_APROVADO', referencia, pedido.totalCentavos)).expect(200);
      const [evento] = (await amb.banco.query(
        "SELECT id, sequencia FROM outbox_eventos WHERE agregado_id = $1 AND tipo = 'PEDIDO_STATUS_ALTERADO'",
        [pedido.id],
      )) as Array<{ id: string; sequencia: string }>;
      for (let rodada = 0; (await pendentesDe(amb.banco, [evento!.id])) > 0 && rodada < 20; rodada++)
        await relay.processarLote();
      await stream.aguardar((eventos) => eventos.some(ehPago), 5000);
      const decorrido = Date.now() - inicio;
      expect(decorrido).toBeLessThanOrEqual(2000);

      const recebido = stream.eventos.find(ehPago)!;
      expect(recebido.id).toBe(String(Number(evento!.sequencia)));
      const [notificacao] = (await amb.banco.query(
        "SELECT id, tipo FROM notificacoes WHERE evento_id = $1 AND usuario_id = $2",
        [evento!.id, cliente.id],
      )) as Array<{ id: string; tipo: string }>;
      expect(recebido.dados).toMatchObject({
        sequencia: Number(evento!.sequencia),
        tipo: 'PEDIDO_STATUS_ALTERADO',
        pedidoId: pedido.id,
        numeroPedido: expect.any(Number),
        statusNovo: 'PAGO',
        notificacaoId: notificacao!.id,
        titulo: expect.any(String),
        texto: expect.any(String),
      });
      expect(notificacao!.tipo).toBe('STATUS_PEDIDO');
      // O sino dos Operadores Logísticos ativos também recebe o Pedido pago.
      expect(
        await amb.contar("SELECT count(*) AS n FROM notificacoes WHERE evento_id = $1 AND tipo = 'PEDIDO_PAGO'", [
          evento!.id,
        ]),
      ).toBe(await ativos('OPERADOR_LOGISTICO'));
      stream.fechar();
    },
    30_000,
  );
});
