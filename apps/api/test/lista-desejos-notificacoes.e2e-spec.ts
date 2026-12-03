/**
 * Aceite do Marco 3 (X2) com PostgreSQL real: Lista de Desejos (TC-CAR-06) e Central de
 * Notificações (TC-NOT-02).
 *
 * Limite de 300 requisições por minuto por usuário: o preenchimento da Lista de Desejos até
 * perto do teto vai por SQL; só as adições que o caso mede passam pela API.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type { Response } from 'supertest';
import { AmbientePedidos, type ClienteCompra } from './apoio-pedidos.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

interface ItemDesejo {
  produtoId: string;
  produtoDesativado: boolean;
  emEstoque: boolean;
}

interface NotificacaoLida {
  id: string;
  lidaEm: string | null;
}

const crescente = (respostas: Response[]) => respostas.map((r) => r.status).sort((a, b) => a - b);

executar('Lista de Desejos e Notificações (PostgreSQL)', () => {
  const amb = new AmbientePedidos();

  beforeAll(() => amb.iniciar(), 60_000);
  afterAll(() => amb.encerrar(), 120_000);

  function desejar(auth: string, produtoId: string) {
    return amb.http().post('/v1/lista-desejos/itens').set('Authorization', auth).send({ produtoId });
  }

  async function itensDesejados(clienteId: string): Promise<number> {
    return amb.contar('SELECT count(*) AS n FROM itens_lista_desejos WHERE cliente_id = $1', [clienteId]);
  }

  async function movimentacoes(produtoIds: string[]): Promise<number> {
    return amb.contar('SELECT count(*) AS n FROM movimentacoes_estoque WHERE produto_id = ANY($1::uuid[])', [
      produtoIds,
    ]);
  }

  it(
    'TC-CAR-06 Lista de Desejos sem duplicata, sem Reserva de Estoque, com teto de 100 (inclusive em paralelo) e Produto Desativado/esgotado sinalizados',
    async () => {
      const a = await amb.criarProduto('car06-a', { estoque: 5 });
      const b = await amb.criarProduto('car06-b', { estoque: 3 });
      const c = await amb.criarProduto('car06-c', { estoque: 0 });
      const cliente = await amb.clienteCompra('car06');
      const saldosAntes = await amb.saldos([a, b, c]);
      const movimentacoesAntes = await movimentacoes([a, b, c]);

      // Passo 1: A duas vezes seguidas: aparece uma vez e o Estoque continua 5.
      const primeira = await desejar(cliente.auth, a).expect(201);
      expect(primeira.body).toMatchObject({ produtoId: a, produtoDesativado: false, emEstoque: true });
      const repetida = await desejar(cliente.auth, a).expect(409);
      expect(repetida.body.codigo).toBe('ITEM_JA_NA_LISTA_DESEJOS');

      // Duplicata em paralelo (B): só uma grava.
      const paralelas = await Promise.all([0, 1].map(() => desejar(cliente.auth, b).then((r) => r)));
      expect(crescente(paralelas)).toEqual([201, 409]);
      expect(paralelas.find((r) => r.status === 409)!.body.codigo).toBe('ITEM_JA_NA_LISTA_DESEJOS');

      // C esgotado entra na lista; depois B é Desativado.
      const esgotado = await desejar(cliente.auth, c).expect(201);
      expect(esgotado.body).toMatchObject({ produtoId: c, produtoDesativado: false, emEstoque: false });
      await amb.banco.query('UPDATE produtos SET ativo = false WHERE id = $1', [b]);

      // A Lista de Desejos não reserva Estoque (RN-CAR-06): nenhuma Movimentação nova.
      expect(await amb.estoque(a)).toBe(5);
      expect(await amb.saldos([a, b, c])).toEqual(saldosAntes);
      expect(await movimentacoes([a, b, c])).toBe(movimentacoesAntes);

      // Passo 3: a lista mostra A uma vez, B Desativado e C esgotado.
      const lista = await amb.http().get('/v1/lista-desejos').set('Authorization', cliente.auth).expect(200);
      expect(lista.body.total).toBe(3);
      const porProduto = new Map((lista.body.itens as ItemDesejo[]).map((i) => [i.produtoId, i]));
      expect(lista.body.itens.filter((i: ItemDesejo) => i.produtoId === a)).toHaveLength(1);
      expect(porProduto.get(a)).toMatchObject({ produtoDesativado: false, emEstoque: true });
      expect(porProduto.get(b)).toMatchObject({ produtoDesativado: true });
      expect(porProduto.get(c)).toMatchObject({ produtoDesativado: false, emEstoque: false });

      // Mover B ou C para o Carrinho é recusado.
      const moverB = await amb
        .http()
        .post('/v1/carrinho/itens')
        .set('Authorization', cliente.auth)
        .send({ produtoId: b, quantidade: 1 })
        .expect(409);
      expect(moverB.body.codigo).toBe('PRODUTO_INDISPONIVEL');
      const moverC = await amb
        .http()
        .post('/v1/carrinho/itens')
        .set('Authorization', cliente.auth)
        .send({ produtoId: c, quantidade: 1 })
        .expect(409);
      expect(moverC.body.codigo).toBe('ESTOQUE_INSUFICIENTE');
      expect(await amb.itensNoCarrinho(cliente.id)).toEqual([]);

      // Passo 2: teto de 100 (outro Cliente). 98 por SQL e 4 adições em paralelo: só 2 cabem.
      const cheio = await amb.clienteCompra('car06-teto');
      const produtos: string[] = [];
      for (let i = 0; i < 103; i++) produtos.push(await amb.criarProduto(`car06-t${i}`, { estoque: 0 }));
      await amb.banco.query(
        'INSERT INTO itens_lista_desejos (cliente_id, produto_id) SELECT $1, unnest($2::uuid[])',
        [cheio.id, produtos.slice(0, 98)],
      );
      expect(await itensDesejados(cheio.id)).toBe(98);
      const corrida = await Promise.all(produtos.slice(98, 102).map((p) => desejar(cheio.auth, p).then((r) => r)));
      expect(crescente(corrida)).toEqual([201, 201, 409, 409]);
      for (const r of corrida.filter((r) => r.status === 409)) expect(r.body.codigo).toBe('LIMITE_LISTA_DESEJOS_ATINGIDO');
      expect(await itensDesejados(cheio.id)).toBe(100);

      // O 101º, sozinho, também é recusado.
      const centesimoPrimeiro = await desejar(cheio.auth, produtos[102]!).expect(409);
      expect(centesimoPrimeiro.body.codigo).toBe('LIMITE_LISTA_DESEJOS_ATINGIDO');
      expect(await itensDesejados(cheio.id)).toBe(100);
      const listaCheia = await amb.http().get('/v1/lista-desejos?size=1').set('Authorization', cheio.auth).expect(200);
      expect(listaCheia.body.total).toBe(100);
    },
    120_000,
  );

  it(
    'TC-NOT-02 marca Notificação como lida (inclusive com Pedido inacessível), marcar todas zera totalNaoLidas e Clientes A e B ficam isolados',
    async () => {
      const clienteA = await amb.clienteCompra('not02-a');
      const clienteB = await amb.clienteCompra('not02-b');
      const pedidoA = await amb.criarPedido(clienteA.id, 'PIX');
      const pedidoB = await amb.criarPedido(clienteB.id, 'PIX');

      async function notificar(usuario: ClienteCompra, pedidoId: string, titulo: string): Promise<string> {
        return amb.id(
          "INSERT INTO notificacoes (usuario_id, tipo, titulo, texto, pedido_id) VALUES ($1, 'STATUS_PEDIDO', $2, $3, $4) RETURNING id",
          [usuario.id, titulo, `${titulo}: texto da Notificação.`, pedidoId],
        );
      }
      // N2 aponta para um Pedido que A não acessa (de B): o texto ainda tem de abrir sem erro.
      const n1 = await notificar(clienteA, pedidoA.id, 'N1 Pedido acessível');
      const n2 = await notificar(clienteA, pedidoB.id, 'N2 Pedido inacessível');
      const n3 = await notificar(clienteA, pedidoA.id, 'N3 continua não lida');
      const nb = await notificar(clienteB, pedidoB.id, 'NB do Cliente B');

      const listar = (auth: string, consulta = '') =>
        amb.http().get(`/v1/notificacoes${consulta}`).set('Authorization', auth).expect(200);
      const marcar = (auth: string, id: string) =>
        amb.http().patch(`/v1/notificacoes/${id}/leitura`).set('Authorization', auth);
      const lidaEm = async (id: string) =>
        ((await amb.banco.query('SELECT lida_em FROM notificacoes WHERE id = $1', [id])) as Array<{
          lida_em: Date | null;
        }>)[0]!.lida_em;

      const inicialA = await listar(clienteA.auth);
      expect(inicialA.body).toMatchObject({ total: 3, totalNaoLidas: 3 });
      expect((inicialA.body.itens as NotificacaoLida[]).map((n) => n.id).sort()).toEqual([n1, n2, n3].sort());
      const inicialB = await listar(clienteB.auth);
      expect(inicialB.body).toMatchObject({ total: 1, totalNaoLidas: 1 });
      expect((inicialB.body.itens as NotificacaoLida[]).map((n) => n.id)).toEqual([nb]);

      // Passo 1: abrir N1 marca como lida e devolve o link (pedidoId).
      const lidaN1 = await marcar(clienteA.auth, n1).expect(200);
      expect(lidaN1.body).toMatchObject({ id: n1, pedidoId: pedidoA.id, lidaEm: expect.any(String) });
      await amb.http().get(`/v1/pedidos/${pedidoA.id}`).set('Authorization', clienteA.auth).expect(200);
      // Repetir a marcação não muda o instante de leitura.
      const repetida = await marcar(clienteA.auth, n1).expect(200);
      expect(repetida.body.lidaEm).toBe(lidaN1.body.lidaEm);

      // Passo 2: o Pedido de N2 é inacessível para A, mas N2 abre e é marcada sem erro.
      await amb.http().get(`/v1/pedidos/${pedidoB.id}`).set('Authorization', clienteA.auth).expect(404);
      const lidaN2 = await marcar(clienteA.auth, n2).expect(200);
      expect(lidaN2.body).toMatchObject({
        id: n2,
        pedidoId: pedidoB.id,
        texto: 'N2 Pedido inacessível: texto da Notificação.',
        lidaEm: expect.any(String),
      });

      // Isolamento: Notificação de outro usuário é 404 nos dois sentidos e continua não lida.
      const deB = await marcar(clienteA.auth, nb).expect(404);
      expect(deB.body.codigo).toBe('RECURSO_NAO_ENCONTRADO');
      expect(await lidaEm(nb)).toBeNull();
      const deA = await marcar(clienteB.auth, n3).expect(404);
      expect(deA.body.codigo).toBe('RECURSO_NAO_ENCONTRADO');
      expect(await lidaEm(n3)).toBeNull();
      await marcar(clienteA.auth, '00000000-0000-4000-8000-000000000000').expect(404);

      const naoLidasA = await listar(clienteA.auth, '?apenasNaoLidas=true');
      expect(naoLidasA.body).toMatchObject({ total: 1, totalNaoLidas: 1 });
      expect((naoLidasA.body.itens as NotificacaoLida[]).map((n) => n.id)).toEqual([n3]);

      // Passo 3: marcar todas zera o contador de A e não toca nas de B.
      await amb.http().post('/v1/notificacoes/leitura-todas').set('Authorization', clienteA.auth).expect(204);
      const finalA = await listar(clienteA.auth);
      expect(finalA.body).toMatchObject({ total: 3, totalNaoLidas: 0 });
      expect((finalA.body.itens as NotificacaoLida[]).every((n) => n.lidaEm !== null)).toBe(true);
      expect((await listar(clienteA.auth, '?apenasNaoLidas=true')).body).toMatchObject({ total: 0, totalNaoLidas: 0 });
      const finalB = await listar(clienteB.auth);
      expect(finalB.body).toMatchObject({ total: 1, totalNaoLidas: 1 });
      expect(await lidaEm(nb)).toBeNull();
    },
    60_000,
  );
});
