/**
 * Aceite do Marco 4 (X6): moderação de Avaliações pelo Administrador (TC-AVA-03), com PostgreSQL real.
 *
 * Produto próprio do teste, para a nota média ser determinística no banco compartilhado. As duas
 * Avaliações (notas 1 e 5) nascem pelas rotas reais, depois de Pedidos Entregues pelo ciclo completo
 * (cartão 4242…, separação, expedição e entrega). Nada é simulado por SQL; a trilha de auditoria é
 * lida por SQL porque o contrato não tem rota para ela.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { AmbienteAdminOperacao } from './apoio-admin-operacao.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

executar('Moderação de Avaliações (PostgreSQL)', () => {
  const amb = new AmbienteAdminOperacao();

  beforeAll(() => amb.iniciar(), 60_000);
  afterAll(() => amb.encerrar(), 120_000);

  function avaliar(auth: string, produtoId: string, corpo: object) {
    return amb.http().post(`/v1/produtos/${produtoId}/avaliacoes`).set('Authorization', auth).send(corpo);
  }

  function ocultar(avaliacaoId: string, corpo: object) {
    return amb.http().post(`/v1/admin/avaliacoes/${avaliacaoId}/ocultacao`).set('Authorization', amb.adm1.auth).send(corpo);
  }

  /** Página pública do Produto (sem sessão): nota média, total e as Avaliações listadas. */
  async function publico(produtoId: string) {
    const pagina = await amb.http().get(`/v1/produtos/${await amb.slug(produtoId)}`).expect(200);
    const lista = await amb.http().get(`/v1/produtos/${produtoId}/avaliacoes`).query({ size: 50 }).expect(200);
    return {
      notaMedia: pagina.body.notaMedia as number | null,
      totalAvaliacoes: pagina.body.totalAvaliacoes as number,
      ids: (lista.body.itens as Array<{ id: string }>).map((a) => a.id).sort(),
    };
  }

  it(
    'TC-AVA-03 exige motivo, oculta da página e da média (3,0 -> 5,0), mostra ao autor com o motivo e reexibe (3,0)',
    async () => {
      const produto = await amb.criarProduto('ava03', { estoque: 10 });
      const item = [{ produtoId: produto, quantidade: 1 }];
      const clienteB = await amb.clienteCompra('ava03-b');
      const clienteC = await amb.clienteCompra('ava03-c');
      await amb.pedidoEntregue(clienteB, item);
      await amb.pedidoEntregue(clienteC, item);
      const a1 = (await avaliar(clienteB.auth, produto, { nota: 1, comentario: 'Pessimo, veio quebrado' }).expect(201)).body
        .id as string;
      const a2 = (await avaliar(clienteC.auth, produto, { nota: 5, comentario: 'Excelente' }).expect(201)).body.id as string;
      expect(await publico(produto)).toEqual({ notaMedia: 3, totalAvaliacoes: 2, ids: [a1, a2].sort() });

      const moderacao = await amb
        .ler(amb.adm1.auth, '/v1/admin/avaliacoes', { produtoId: produto, oculta: false })
        .expect(200);
      expect((moderacao.body.itens as Array<{ id: string }>).map((a) => a.id).sort()).toEqual([a1, a2].sort());

      // Passo 1: motivo vazio, só espaços ou ausente é 400 e nada muda.
      for (const corpo of [{ motivo: '' }, { motivo: '    ' }, {}]) {
        const recusa = await ocultar(a1, corpo).expect(400);
        expect(recusa.body.codigo).toBe('VALIDACAO_ENTRADA');
      }
      expect(await amb.contar('SELECT count(*) AS n FROM avaliacoes WHERE id = $1 AND oculta', [a1])).toBe(0);
      expect(await amb.auditoria('avaliacoes', a1)).toEqual([]);
      const inexistente = await ocultar(randomUUID(), { motivo: 'Linguagem ofensiva' }).expect(404);
      expect(inexistente.body.codigo).toBe('RECURSO_NAO_ENCONTRADO');

      // Passo 2: oculta com motivo.
      const oculta = await ocultar(a1, { motivo: 'Linguagem ofensiva' }).expect(200);
      expect(oculta.body).toMatchObject({
        id: a1,
        produtoId: produto,
        clienteId: clienteB.id,
        nota: 1,
        oculta: true,
        motivoOcultacao: 'Linguagem ofensiva',
        ocultadaEm: expect.any(String),
      });
      expect(oculta.body.ocultadaPorNome).toEqual(expect.any(String));
      expect(await amb.auditoria('avaliacoes', a1)).toEqual([{ acao: 'ALTERACAO', autor_id: amb.adm1.id }]);

      // Passo 3: some da página pública e da média; o autor ainda a vê, marcada como oculta e com o motivo.
      expect(await publico(produto)).toEqual({ notaMedia: 5, totalAvaliacoes: 1, ids: [a2] });
      const minhas = await amb.ler(clienteB.auth, '/v1/avaliacoes/minhas').expect(200);
      expect(minhas.body.itens).toEqual([
        expect.objectContaining({ id: a1, produtoId: produto, nota: 1, oculta: true, motivoOcultacao: 'Linguagem ofensiva' }),
      ]);
      const ocultas = await amb.ler(amb.adm1.auth, '/v1/admin/avaliacoes', { produtoId: produto, oculta: true }).expect(200);
      expect((ocultas.body.itens as Array<{ id: string }>).map((a) => a.id)).toEqual([a1]);

      // Passo 4: volta a exibir e a média retorna a 3,0.
      const exibida = await amb
        .http()
        .post(`/v1/admin/avaliacoes/${a1}/exibicao`)
        .set('Authorization', amb.adm1.auth)
        .expect(200);
      expect(exibida.body).toMatchObject({ id: a1, oculta: false, motivoOcultacao: null });
      expect(await publico(produto)).toEqual({ notaMedia: 3, totalAvaliacoes: 2, ids: [a1, a2].sort() });
      const minhasDepois = await amb.ler(clienteB.auth, '/v1/avaliacoes/minhas').expect(200);
      expect(minhasDepois.body.itens).toEqual([expect.objectContaining({ id: a1, oculta: false, motivoOcultacao: null })]);
      expect(await amb.auditoria('avaliacoes', a1)).toEqual([
        { acao: 'ALTERACAO', autor_id: amb.adm1.id },
        { acao: 'ALTERACAO', autor_id: amb.adm1.id },
      ]);
    },
    180_000,
  );
});
