/**
 * Aceite do Marco 4 (X4) com PostgreSQL real: Categorias (TC-ADM-01), Produtos (TC-ADM-02) e
 * ativação/desativação de Produto (TC-ADM-04), pelas rotas do painel.
 *
 * Banco compartilhado: as Categorias têm nomes únicos por execução e `ordem` alta; o menu público é
 * conferido só entre as Categorias criadas aqui. Toda mutação bem-sucedida confere a sua linha em
 * `auditoria` (entidade, entidade_id, ação e autor), lida por SQL.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import {
  AmbienteAdminCatalogo,
  camposComErro,
  ORDEM_BASE,
  type LinhaAuditoria,
} from './apoio-admin-catalogo.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

interface CategoriaMenu {
  id: string;
  nome: string;
  subcategorias: Array<{ id: string; nome: string }>;
}

interface ItemPedido {
  produtoId: string;
  produtoNome: string;
  precoUnitarioCentavos: number;
  precoUnitarioOriginalCentavos: number;
  quantidade: number;
}

const acoes = (linhas: LinhaAuditoria[]) => linhas.map((l) => l.acao);

executar('Painel: Categorias e Produtos (PostgreSQL)', () => {
  const amb = new AmbienteAdminCatalogo();
  /** Categorias do TC-ADM-01, na ordem de criação (apagadas da mais nova para a mais antiga). */
  const categoriasTemporarias: string[] = [];
  const produtosTemporarios: string[] = [];

  beforeAll(() => amb.iniciar(), 60_000);
  afterAll(async () => {
    try {
      if (amb.banco?.isInitialized) {
        // Produto do TC-ADM-01 sem nenhuma referência (nunca ativado, sem imagem, Estoque nem Pedido):
        // sai para que as Categorias do teste não fiquem no menu público, que é global.
        if (produtosTemporarios.length) {
          await amb.banco.query('DELETE FROM produtos WHERE id = ANY($1::uuid[])', [produtosTemporarios]);
        }
        for (const id of [...categoriasTemporarias].reverse()) {
          await amb.banco.query('DELETE FROM categorias WHERE id = $1', [id]);
        }
      }
    } finally {
      await amb.encerrar();
    }
  }, 120_000);

  function esperarAuditoria(linha: LinhaAuditoria | undefined, acao: string): void {
    expect(linha?.acao).toBe(acao);
    expect(linha?.autor_id).toBe(amb.administrador.id);
  }

  async function menuDoTeste(ids: string[]): Promise<CategoriaMenu[]> {
    const resposta = await amb.http().get('/v1/categorias').expect(200);
    return (resposta.body.itens as CategoriaMenu[]).filter((c) => ids.includes(c.id));
  }

  it(
    'TC-ADM-01 Categorias: 2 níveis, nome único entre irmãs sem diferenciar maiúsculas (D-65), ordem no menu e exclusão bloqueada',
    async () => {
      const s = amb.sufixo;
      // Pré-condições pelo painel: Informática > Notebooks (1 Produto Desativado) e Celulares.
      const informatica = await amb.criarCategoria(`Informática ${s}`, { ordem: ORDEM_BASE + 1 }).expect(201);
      const informaticaId = informatica.body.id as string;
      categoriasTemporarias.push(informaticaId);
      expect(informatica.body).toMatchObject({ nivel: 1, categoriaPaiId: null, nome: `Informática ${s}` });
      const celulares = await amb.criarCategoria(`Celulares ${s}`, { ordem: ORDEM_BASE + 2 }).expect(201);
      const celularesId = celulares.body.id as string;
      categoriasTemporarias.push(celularesId);
      const notebooks = await amb.criarCategoria('Notebooks', { paiId: informaticaId, ordem: 1 }).expect(201);
      const notebooksId = notebooks.body.id as string;
      categoriasTemporarias.push(notebooksId);
      expect(notebooks.body).toMatchObject({ nivel: 2, categoriaPaiId: informaticaId });
      const desativado = await amb.criarProdutoAdmin(notebooksId, 'adm01-desativado');
      produtosTemporarios.push(desativado.id);

      // Passo 1: 3º nível e nome repetido só com outra caixa (mesmo sufixo; só a 1ª letra muda).
      const terceiroNivel = await amb.criarCategoria('Gamer', { paiId: notebooksId }).expect(422);
      expect(terceiroNivel.body.codigo).toBe('HIERARQUIA_CATEGORIA_INVALIDA');
      const duplicada = await amb.criarCategoria(`informática ${s}`).expect(409);
      expect(duplicada.body.codigo).toBe('CATEGORIA_DUPLICADA');
      expect(await amb.contar('SELECT count(*) AS n FROM categorias WHERE categoria_pai_id = $1', [notebooksId])).toBe(0);
      expect(
        await amb.contar('SELECT count(*) AS n FROM categorias WHERE lower(nome) = lower($1)', [`Informática ${s}`]),
      ).toBe(1);

      // Passo 2: "Acessórios" sob pais diferentes; "acessórios" de novo sob Informática é recusada.
      const acessoriosInfo = await amb.criarCategoria('Acessórios', { paiId: informaticaId, ordem: 2 }).expect(201);
      const acessoriosInfoId = acessoriosInfo.body.id as string;
      categoriasTemporarias.push(acessoriosInfoId);
      const acessoriosCel = await amb.criarCategoria('Acessórios', { paiId: celularesId }).expect(201);
      const acessoriosCelId = acessoriosCel.body.id as string;
      categoriasTemporarias.push(acessoriosCelId);
      const repetida = await amb.criarCategoria('acessórios', { paiId: informaticaId }).expect(409);
      expect(repetida.body.codigo).toBe('CATEGORIA_DUPLICADA');
      expect(
        await amb.contar('SELECT count(*) AS n FROM categorias WHERE categoria_pai_id = $1', [informaticaId]),
      ).toBe(2);

      const meus = [informaticaId, celularesId];
      const antes = await menuDoTeste(meus);
      expect(antes.map((c) => c.id)).toEqual([informaticaId, celularesId]);
      expect(antes[0]!.subcategorias.map((c) => c.id)).toEqual([notebooksId, acessoriosInfoId]);

      // Passo 3: renomeia Informática, inverte a ordem das raízes e das Subcategorias de Informática.
      const novoNome = `Informática e Games ${s}`;
      const renomeada = await amb
        .painel('patch', `/categorias/${informaticaId}`)
        .send({ nome: novoNome, ordem: ORDEM_BASE + 3 })
        .expect(200);
      expect(renomeada.body).toMatchObject({ nome: novoNome, ordem: ORDEM_BASE + 3 });
      await amb.painel('patch', `/categorias/${celularesId}`).send({ ordem: ORDEM_BASE }).expect(200);
      await amb.painel('patch', `/categorias/${notebooksId}`).send({ ordem: 5 }).expect(200);
      const depois = await menuDoTeste(meus);
      expect(depois.map((c) => c.id)).toEqual([celularesId, informaticaId]);
      expect(depois[1]!.nome).toBe(novoNome);
      expect(depois[1]!.subcategorias.map((c) => c.id)).toEqual([acessoriosInfoId, notebooksId]);

      // Passo 4: exclusões recusadas com as contagens (o Produto Desativado conta).
      const comProduto = await amb.painel('delete', `/categorias/${notebooksId}`).expect(409);
      expect(comProduto.body).toMatchObject({ codigo: 'CATEGORIA_NAO_VAZIA', totalSubcategorias: 0, totalProdutos: 1 });
      const comSubcategorias = await amb.painel('delete', `/categorias/${informaticaId}`).expect(409);
      expect(comSubcategorias.body).toMatchObject({
        codigo: 'CATEGORIA_NAO_VAZIA',
        totalSubcategorias: 2,
        totalProdutos: 0,
      });
      expect(
        await amb.contar('SELECT count(*) AS n FROM categorias WHERE id = ANY($1::uuid[])', [[notebooksId, informaticaId]]),
      ).toBe(2);

      // Passo 5: Subcategoria vazia "Cabos" é excluída.
      const cabos = await amb.criarCategoria('Cabos', { paiId: informaticaId }).expect(201);
      const cabosId = cabos.body.id as string;
      await amb.painel('delete', `/categorias/${cabosId}`).expect(204);
      expect(await amb.contar('SELECT count(*) AS n FROM categorias WHERE id = $1', [cabosId])).toBe(0);

      // Auditoria: criação, alterações e exclusão, com o Administrador como autor.
      const audInformatica = await amb.auditorias('categorias', informaticaId);
      expect(acoes(audInformatica)).toEqual(['CRIACAO', 'ALTERACAO']);
      audInformatica.forEach((l) => expect(l.autor_id).toBe(amb.administrador.id));
      expect(audInformatica[1]!.antes).toEqual({ nome: `Informática ${s}`, ordem: ORDEM_BASE + 1 });
      expect(audInformatica[1]!.depois).toEqual({ nome: novoNome, ordem: ORDEM_BASE + 3 });
      const audCelulares = await amb.auditorias('categorias', celularesId);
      expect(acoes(audCelulares)).toEqual(['CRIACAO', 'ALTERACAO']);
      audCelulares.forEach((l) => expect(l.autor_id).toBe(amb.administrador.id));
      expect(audCelulares[1]!.depois).toEqual({ ordem: ORDEM_BASE });
      const audNotebooks = await amb.auditorias('categorias', notebooksId);
      expect(acoes(audNotebooks)).toEqual(['CRIACAO', 'ALTERACAO']);
      audNotebooks.forEach((l) => expect(l.autor_id).toBe(amb.administrador.id));
      for (const id of [acessoriosInfoId, acessoriosCelId]) {
        const linhas = await amb.auditorias('categorias', id);
        expect(acoes(linhas)).toEqual(['CRIACAO']);
        esperarAuditoria(linhas[0], 'CRIACAO');
      }
      const audCabos = await amb.auditorias('categorias', cabosId);
      expect(acoes(audCabos)).toEqual(['CRIACAO', 'EXCLUSAO']);
      audCabos.forEach((l) => expect(l.autor_id).toBe(amb.administrador.id));
      expect(audCabos[1]!.antes).toMatchObject({ nome: 'Cabos', categoria_pai_id: informaticaId });
      esperarAuditoria((await amb.auditorias('produtos', desativado.id))[0], 'CRIACAO');
    },
    60_000,
  );

  it(
    'TC-ADM-02 Produto: campos obrigatórios, nasce desativado com Estoque 0 e Mínimo 5, e o Pedido antigo guarda nome e preço',
    async () => {
      const sub = await amb.subcategoriaDoTeste('Adm02');
      // Pré-condição: P1 a R$ 500,00, ativo, num Pedido feito pela rota real.
      const p1 = await amb.criarProdutoAdmin(sub, 'adm02-p1', { precoCentavos: 50_000 });
      await amb.ativarComImagem(p1.id);
      await amb.movimentarPeloPainel(p1.id, { tipo: 'ENTRADA', quantidade: 10, motivo: 'Recebimento do fornecedor' }).expect(201);
      const cliente = await amb.clienteCompra('adm02');
      const pedidoId = await amb.pedidoPelaRota(cliente, [{ produtoId: p1.id, quantidade: 1 }]);
      const pedidoAntes = await amb.http().get(`/v1/pedidos/${pedidoId}`).set('Authorization', cliente.auth).expect(200);

      // Passo 1: sem Subcategoria, preço 0 e peso 0 numa requisição: 400 apontando cada campo.
      const nomeInvalido = `Produto invalido ${amb.sufixo}`;
      const invalido = await amb
        .painel('post', '/produtos')
        .send({ nome: nomeInvalido, marca: 'Marca', descricao: 'Descricao', precoCentavos: 0, pesoGramas: 0 })
        .expect(400);
      expect(invalido.body.codigo).toBe('VALIDACAO_ENTRADA');
      expect(camposComErro(invalido)).toEqual(['categoriaId', 'pesoGramas', 'precoCentavos']);
      // Cada erro também sozinho, com o resto válido.
      const base = {
        nome: nomeInvalido,
        marca: 'Marca',
        descricao: 'Descricao',
        precoCentavos: 100,
        pesoGramas: 100,
        categoriaId: sub,
      };
      const { categoriaId: _semCategoria, ...semCategoria } = base;
      expect(camposComErro(await amb.painel('post', '/produtos').send(semCategoria).expect(400))).toEqual(['categoriaId']);
      expect(
        camposComErro(await amb.painel('post', '/produtos').send({ ...base, precoCentavos: 0 }).expect(400)),
      ).toEqual(['precoCentavos']);
      expect(camposComErro(await amb.painel('post', '/produtos').send({ ...base, pesoGramas: 0 }).expect(400))).toEqual([
        'pesoGramas',
      ]);
      expect(await amb.contar('SELECT count(*) AS n FROM produtos WHERE nome = $1', [nomeInvalido])).toBe(0);

      // Passo 2: P2 válido sem Estoque Mínimo nasce desativado, com Estoque 0 e Mínimo 5.
      const nomeP2 = `Produto adm02-p2 ${amb.sufixo}`;
      const p2 = await amb
        .painel('post', '/produtos')
        .send({
          nome: nomeP2,
          marca: 'Marca X4',
          descricao: 'Novo Produto',
          precoCentavos: 12_990,
          pesoGramas: 250,
          categoriaId: sub,
        })
        .expect(201);
      const p2Id = p2.body.id as string;
      expect(p2.body).toMatchObject({ nome: nomeP2, ativo: false, estoque: 0, estoqueMinimo: 5, subcategoriaId: sub });
      const linhaP2 = (await amb.banco.query(
        'SELECT ativo, estoque, estoque_minimo, categoria_id FROM produtos WHERE id = $1',
        [p2Id],
      )) as Array<{ ativo: boolean; estoque: number; estoque_minimo: number; categoria_id: string }>;
      expect(linhaP2).toEqual([{ ativo: false, estoque: 0, estoque_minimo: 5, categoria_id: sub }]);
      const audP2 = await amb.auditorias('produtos', p2Id);
      expect(acoes(audP2)).toEqual(['CRIACAO']);
      esperarAuditoria(audP2[0], 'CRIACAO');
      expect(audP2[0]!.depois).toMatchObject({ estoque: 0, ativo: false, estoque_minimo: 5, preco_centavos: 12_990 });

      // Passo 3: nome e preço de P1 mudam (R$ 650,00); o Pedido antigo segue com a cópia.
      const novoNome = `Produto adm02-p1 renomeado ${amb.sufixo}`;
      const editado = await amb
        .painel('patch', `/produtos/${p1.id}`)
        .send({ nome: novoNome, precoCentavos: 65_000 })
        .expect(200);
      expect(editado.body).toMatchObject({ nome: novoNome, precoCentavos: 65_000, slug: p1.slug });
      const pedidoDepois = await amb.http().get(`/v1/pedidos/${pedidoId}`).set('Authorization', cliente.auth).expect(200);
      expect((pedidoDepois.body.itens as ItemPedido[])[0]).toMatchObject({
        produtoId: p1.id,
        produtoNome: p1.nome,
        quantidade: 1,
        precoUnitarioCentavos: 50_000,
        precoUnitarioOriginalCentavos: 50_000,
      });
      expect(pedidoDepois.body.itens).toEqual(pedidoAntes.body.itens);
      expect(pedidoDepois.body.subtotalCentavos).toBe(50_000);
      expect(pedidoDepois.body.totalCentavos).toBe(pedidoAntes.body.totalCentavos);

      const audP1 = await amb.auditorias('produtos', p1.id);
      expect(acoes(audP1)).toEqual(['CRIACAO', 'ATIVACAO', 'ALTERACAO']);
      audP1.forEach((l) => expect(l.autor_id).toBe(amb.administrador.id));
      expect(audP1[0]!.depois).toMatchObject({ preco_centavos: 50_000, ativo: false, estoque: 0 });
      expect(audP1[2]!.antes).toEqual({ nome: p1.nome, preco_centavos: 50_000 });
      expect(audP1[2]!.depois).toEqual({ nome: novoNome, preco_centavos: 65_000 });
      // A imagem e a Movimentação de ENTRADA do preparo também ficaram auditadas.
      await amb.conferirAuditoriaDoPreparo(p1.id);
    },
    60_000,
  );

  it(
    'TC-ADM-04 ativação exige imagem; desativação tira da busca, marca indisponível no Carrinho e na Lista de Desejos e preserva Pedido e linha',
    async () => {
      const sub = await amb.subcategoriaDoTeste('Adm04');

      // Passo 1: P1 sem imagem não ativa; com 1 imagem, ativa.
      const p1 = await amb.criarProdutoAdmin(sub, 'adm04-p1');
      const semImagem = await amb.ativar(p1.id).expect(409);
      expect(semImagem.body.codigo).toBe('PRODUTO_SEM_IMAGEM');
      const ainda = (await amb.banco.query('SELECT ativo FROM produtos WHERE id = $1', [p1.id])) as Array<{
        ativo: boolean;
      }>;
      expect(ainda).toEqual([{ ativo: false }]);
      expect(acoes(await amb.auditorias('produtos', p1.id))).toEqual(['CRIACAO']);
      await amb.ativarComImagem(p1.id);
      const ativado = await amb.painel('get', `/produtos/${p1.id}`).expect(200);
      expect(ativado.body.ativo).toBe(true);
      const audP1 = await amb.auditorias('produtos', p1.id);
      expect(acoes(audP1)).toEqual(['CRIACAO', 'ATIVACAO']);
      esperarAuditoria(audP1[1], 'ATIVACAO');

      // Pré-condição do passo 2: P2 ativo num Pedido antigo, no Carrinho e na Lista de Desejos.
      const p2 = await amb.criarProdutoAdmin(sub, 'adm04-p2', { precoCentavos: 30_000 });
      await amb.ativarComImagem(p2.id);
      await amb.movimentarPeloPainel(p2.id, { tipo: 'ENTRADA', quantidade: 20, motivo: 'Recebimento do fornecedor' }).expect(201);
      const cliente = await amb.clienteCompra('adm04');
      // O Pedido vem antes: a criação esvazia o Carrinho.
      const pedidoId = await amb.pedidoPelaRota(cliente, [{ produtoId: p2.id, quantidade: 2 }]);
      const pedidoAntes = await amb.http().get(`/v1/pedidos/${pedidoId}`).set('Authorization', cliente.auth).expect(200);
      await amb.adicionarAoCarrinho(cliente.auth, p2.id, 1);
      await amb
        .http()
        .post('/v1/lista-desejos/itens')
        .set('Authorization', cliente.auth)
        .send({ produtoId: p2.id })
        .expect(201);
      const buscaAntes = await amb.http().get(`/v1/produtos?categoriaId=${sub}`).expect(200);
      expect((buscaAntes.body.itens as Array<{ id: string }>).map((p) => p.id).sort()).toEqual([p1.id, p2.id].sort());
      await amb.http().get(`/v1/produtos/${p2.slug}`).expect(200);

      // Passo 2: desativa P2.
      const desativado = await amb.painel('post', `/produtos/${p2.id}/desativacao`).expect(200);
      expect(desativado.body.ativo).toBe(false);

      // Some da busca pública (P1 continua) e do detalhe por slug.
      const buscaDepois = await amb.http().get(`/v1/produtos?categoriaId=${sub}`).expect(200);
      expect((buscaDepois.body.itens as Array<{ id: string }>).map((p) => p.id)).toEqual([p1.id]);
      await amb.http().get(`/v1/produtos/${p2.slug}`).expect(404);

      // Carrinho e Lista de Desejos mantêm P2, marcado como indisponível.
      const carrinho = await amb.http().get('/v1/carrinho').set('Authorization', cliente.auth).expect(200);
      const noCarrinho = (carrinho.body.itens as Array<{ produtoId: string; produtoDesativado: boolean }>).find(
        (i) => i.produtoId === p2.id,
      );
      expect(noCarrinho?.produtoDesativado).toBe(true);
      const lista = await amb.http().get('/v1/lista-desejos').set('Authorization', cliente.auth).expect(200);
      const naLista = (lista.body.itens as Array<{ produtoId: string; produtoDesativado: boolean }>).find(
        (i) => i.produtoId === p2.id,
      );
      expect(naLista?.produtoDesativado).toBe(true);

      // Pedido antigo intacto.
      const pedidoDepois = await amb.http().get(`/v1/pedidos/${pedidoId}`).set('Authorization', cliente.auth).expect(200);
      expect(pedidoDepois.body.itens).toEqual(pedidoAntes.body.itens);
      expect((pedidoDepois.body.itens as ItemPedido[])[0]).toMatchObject({
        produtoId: p2.id,
        produtoNome: p2.nome,
        quantidade: 2,
        precoUnitarioCentavos: 30_000,
      });
      expect(pedidoDepois.body.totalCentavos).toBe(pedidoAntes.body.totalCentavos);

      // A linha continua no banco (sem exclusão física), só desativada.
      const linhas = (await amb.banco.query('SELECT ativo, nome FROM produtos WHERE id = $1', [p2.id])) as Array<{
        ativo: boolean;
        nome: string;
      }>;
      expect(linhas).toEqual([{ ativo: false, nome: p2.nome }]);

      const audP2 = await amb.auditorias('produtos', p2.id);
      expect(acoes(audP2)).toEqual(['CRIACAO', 'ATIVACAO', 'DESATIVACAO']);
      audP2.forEach((l) => expect(l.autor_id).toBe(amb.administrador.id));
      expect(audP2[2]!.antes).toEqual({ ativo: true });
      expect(audP2[2]!.depois).toEqual({ ativo: false });
      // Imagens e ENTRADA do preparo de P1 e P2 também auditadas.
      await amb.conferirAuditoriaDoPreparo(p1.id);
      await amb.conferirAuditoriaDoPreparo(p2.id);
    },
    90_000,
  );
});
