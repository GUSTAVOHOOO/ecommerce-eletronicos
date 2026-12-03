/**
 * Aceite do Marco 3 (X2): Avaliações do Cliente com PostgreSQL real.
 * TC-AVA-01 (elegibilidade, validação, recálculo e duplicata) e TC-AVA-02 (edição pelo autor).
 *
 * Cada caso usa um Produto próprio, para a nota média ser determinística. Os Pedidos chegam a
 * Entregue só pelas rotas reais (cartão 4242…, separação, expedição e entrega).
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { AmbienteLogistica } from './apoio-logistica.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

executar('Avaliações do Cliente (PostgreSQL)', () => {
  const amb = new AmbienteLogistica();

  beforeAll(() => amb.iniciar(), 60_000);
  afterAll(() => amb.encerrar(), 120_000);

  function avaliar(auth: string, produtoId: string, corpo: object) {
    return amb.http().post(`/v1/produtos/${produtoId}/avaliacoes`).set('Authorization', auth).send(corpo);
  }

  function editar(auth: string, avaliacaoId: string, corpo: object) {
    return amb.http().patch(`/v1/avaliacoes/${avaliacaoId}`).set('Authorization', auth).send(corpo);
  }

  /** Leitura pública do Produto (GET /v1/produtos/:slug, sem sessão). */
  async function resumoPublico(produtoId: string): Promise<{ notaMedia: number | null; totalAvaliacoes: number }> {
    const resposta = await amb.http().get(`/v1/produtos/${await amb.slug(produtoId)}`).expect(200);
    return { notaMedia: resposta.body.notaMedia, totalAvaliacoes: resposta.body.totalAvaliacoes };
  }

  async function avaliacoesDe(clienteId: string, produtoId: string): Promise<number> {
    return amb.contar('SELECT count(*) AS n FROM avaliacoes WHERE cliente_id = $1 AND produto_id = $2', [
      clienteId,
      produtoId,
    ]);
  }

  it(
    'TC-AVA-01 exige Pedido Entregue com o Produto, valida nota e comentário, recalcula a nota média na hora e recusa duplicata (inclusive em paralelo)',
    async () => {
      const produto = await amb.criarProduto('ava01', { estoque: 10 });
      const item = [{ produtoId: produto, quantidade: 1 }];
      const clienteA = await amb.clienteCompra('ava01-a');
      const clienteB = await amb.clienteCompra('ava01-b');
      const clienteC = await amb.clienteCompra('ava01-c');
      await amb.pedidoEnviado(clienteA, item);
      await amb.pedidoEntregue(clienteB, item);
      await amb.pedidoEntregue(clienteC, item);
      expect(await resumoPublico(produto)).toEqual({ notaMedia: null, totalAvaliacoes: 0 });

      // Passo 1: Pedido só Enviado não libera a Avaliação.
      const naoPermitida = await avaliar(clienteA.auth, produto, { nota: 5, comentario: 'Ainda não chegou' }).expect(403);
      expect(naoPermitida.body.codigo).toBe('AVALIACAO_NAO_PERMITIDA');
      expect(await avaliacoesDe(clienteA.id, produto)).toBe(0);

      // Passo 2: nota fora de 1..5 (ou não inteira) e comentário com mais de 2.000 caracteres são 400.
      const invalidas = [
        { nota: 6 },
        { nota: 0 },
        { nota: 4.5 },
        { nota: 5, comentario: 'a'.repeat(2001) },
      ];
      for (const corpo of invalidas) {
        const resposta = await avaliar(clienteB.auth, produto, corpo).expect(400);
        expect(resposta.body.codigo).toBe('VALIDACAO_ENTRADA');
      }
      expect(await avaliacoesDe(clienteB.id, produto)).toBe(0);
      expect(await resumoPublico(produto)).toEqual({ notaMedia: null, totalAvaliacoes: 0 });

      // Passo 3: Avaliação válida (nota 5, comentário de 200 caracteres) publica e recalcula na hora.
      const comentario = 'b'.repeat(200);
      const criada = await avaliar(clienteB.auth, produto, { nota: 5, comentario }).expect(201);
      expect(criada.body).toMatchObject({
        produtoId: produto,
        nota: 5,
        comentario,
        oculta: false,
        motivoOcultacao: null,
      });
      expect(await resumoPublico(produto)).toEqual({ notaMedia: 5, totalAvaliacoes: 1 });

      // Duplicata do mesmo Cliente é 409.
      const duplicata = await avaliar(clienteB.auth, produto, { nota: 1 }).expect(409);
      expect(duplicata.body.codigo).toBe('AVALIACAO_JA_EXISTE');
      expect(await avaliacoesDe(clienteB.id, produto)).toBe(1);

      // Duplicata em paralelo (Cliente C): só uma grava.
      const paralelas = await Promise.all(
        [0, 1, 2].map(() => avaliar(clienteC.auth, produto, { nota: 2, comentario: 'Esperava mais' }).then((r) => r)),
      );
      expect(paralelas.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409, 409]);
      for (const r of paralelas.filter((r) => r.status === 409)) expect(r.body.codigo).toBe('AVALIACAO_JA_EXISTE');
      expect(await avaliacoesDe(clienteC.id, produto)).toBe(1);
      expect(await resumoPublico(produto)).toEqual({ notaMedia: 3.5, totalAvaliacoes: 2 });
    },
    180_000,
  );

  it(
    'TC-AVA-02 o autor edita a Avaliação única e a nota média é recalculada; outro Cliente recebe 404 e não surge segunda Avaliação',
    async () => {
      const produto = await amb.criarProduto('ava02', { estoque: 10 });
      const item = [{ produtoId: produto, quantidade: 1 }];
      const autor = await amb.clienteCompra('ava02-b');
      const outro = await amb.clienteCompra('ava02-c');
      // Dois Pedidos Entregues com o mesmo Produto: comprar de novo não dá direito a outra Avaliação.
      await amb.pedidoEntregue(autor, item);
      await amb.pedidoEntregue(autor, item);
      await amb.pedidoEntregue(outro, item);

      const criada = await avaliar(autor.auth, produto, { nota: 5, comentario: 'Excelente' }).expect(201);
      const avaliacaoId = criada.body.id as string;
      expect(await resumoPublico(produto)).toEqual({ notaMedia: 5, totalAvaliacoes: 1 });

      // Passo 1: segunda Avaliação do mesmo autor é recusada.
      const segunda = await avaliar(autor.auth, produto, { nota: 1, comentario: 'Outra opinião' }).expect(409);
      expect(segunda.body.codigo).toBe('AVALIACAO_JA_EXISTE');

      // Outro Cliente (mesmo com Pedido Entregue do Produto) não edita a Avaliação alheia: 404.
      const alheia = await editar(outro.auth, avaliacaoId, { nota: 1, comentario: 'Invasão' }).expect(404);
      expect(alheia.body.codigo).toBe('RECURSO_NAO_ENCONTRADO');
      expect(
        await amb.banco.query('SELECT nota, comentario FROM avaliacoes WHERE id = $1', [avaliacaoId]),
      ).toEqual([{ nota: 5, comentario: 'Excelente' }]);
      expect(await resumoPublico(produto)).toEqual({ notaMedia: 5, totalAvaliacoes: 1 });

      // Passo 2: o autor edita a existente (nota 3) e a média vai para 3.
      const editada = await editar(autor.auth, avaliacaoId, { nota: 3, comentario: 'Bom, mas esquenta' }).expect(200);
      expect(editada.body).toMatchObject({
        id: avaliacaoId,
        produtoId: produto,
        nota: 3,
        comentario: 'Bom, mas esquenta',
        oculta: false,
      });
      expect(await resumoPublico(produto)).toEqual({ notaMedia: 3, totalAvaliacoes: 1 });
      expect(await avaliacoesDe(autor.id, produto)).toBe(1);
      expect(await avaliacoesDe(outro.id, produto)).toBe(0);
      expect(await amb.contar('SELECT count(*) AS n FROM avaliacoes WHERE produto_id = $1', [produto])).toBe(1);

      // "Minhas Avaliações" mostra a única Avaliação do autor para o Produto, já editada.
      const minhas = await amb.http().get('/v1/avaliacoes/minhas').set('Authorization', autor.auth).expect(200);
      expect(minhas.body.itens.filter((a: { produtoId: string }) => a.produtoId === produto)).toEqual([
        expect.objectContaining({ id: avaliacaoId, nota: 3 }),
      ]);
    },
    180_000,
  );
});
