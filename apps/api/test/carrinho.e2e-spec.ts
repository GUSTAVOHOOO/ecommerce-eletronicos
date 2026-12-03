import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { configurarAplicacao } from '../src/app.setup.js';
import { STORAGE_LIMITE_TAXA } from '../src/common/rate-limit/limite-global.service.js';
import { LimpezaCarrinhosJob } from '../src/modules/carrinho/limpeza-carrinhos.job.js';
import { criarProdutoDosPedidos, inserirPedidoSql } from './apoio-pagamentos.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

executar('Carrinho e Pedidos (PostgreSQL)', () => {
  let app: INestApplication;
  let banco: DataSource;
  let categoria: string;
  let subcategoria: string;
  let produto: string;
  let produtoDesativavel: string;
  let cliente: string;
  let admin: string;
  let faixa: string | undefined;
  /** Produto do item dos Pedidos criados por SQL; nunca um Produto cujo Estoque a suíte confere. */
  let produtoDosPedidos: Promise<string> | undefined;
  const carrinhos = new Set<string>();
  const sufixo = randomUUID();
  const email = `cliente-${sufixo}@example.com`;
  const emailAdmin = `admin-${sufixo}@example.com`;
  const senha = 'Senha segura para teste 1';
  const cupom = `CARRINHO-${sufixo}`;
  const cep = '60000000';
  const http = () => request(app.getHttpServer());

  async function id(sql: string, params: unknown[]): Promise<string> {
    const [linha] = (await banco.query(sql, params)) as Array<{ id: string }>;
    return linha!.id;
  }

  async function visitante(produtoId = produto, quantidade = 1) {
    const resposta = await http().post('/v1/carrinho/itens').send({ produtoId, quantidade }).expect(200);
    const token: string = resposta.body.tokenVisitante;
    const carrinho: string = resposta.body.id;
    expect(token.length).toBeGreaterThanOrEqual(16);
    carrinhos.add(carrinho);
    return { token, carrinho };
  }

  /**
   * Pedido por SQL sempre com item (`inserirPedidoSql`). Pedidos ficam no banco: o item é imutável
   * e prende o Pedido por FK RESTRICT, e o Pedido prende o Cliente.
   */
  async function inserirPedido(dados: Omit<Parameters<typeof inserirPedidoSql>[1], 'produtoId'>): Promise<string> {
    produtoDosPedidos ??= criarProdutoDosPedidos(banco, admin);
    return (await inserirPedidoSql(banco, { ...dados, produtoId: await produtoDosPedidos })).id;
  }

  async function login(emailLogin = email) {
    const resposta = await http().post('/v1/auth/login').send({ email: emailLogin, senha }).expect(200);
    return `Bearer ${resposta.body.accessToken}`;
  }

  beforeAll(async () => {
    banco = new DataSource({ type: 'postgres', url: process.env.DATABASE_URL_MIGRATIONS });
    await banco.initialize();
    const hash = await argon2.hash(senha);
    cliente = await id(
      "INSERT INTO usuarios (papel, nome, email, senha_hash, cpf, telefone) VALUES ('CLIENTE', 'Teste Carrinho', $1, $2, $3, '11999999999') RETURNING id",
      [email, hash, String(randomInt(10000000000, 100000000000))],
    );
    admin = await id(
      "INSERT INTO usuarios (papel, nome, email, senha_hash) VALUES ('ADMINISTRADOR', 'Teste Carrinho', $1, $2) RETURNING id",
      [emailAdmin, hash],
    );
    categoria = await id(
      "INSERT INTO categorias (nivel, nome, slug) VALUES (1, 'Teste Carrinho', $1) RETURNING id",
      [`carrinho-${sufixo}`],
    );
    subcategoria = await id(
      "INSERT INTO categorias (categoria_pai_id, nivel, nivel_pai, nome, slug) VALUES ($1, 2, 1, 'Sub', $2) RETURNING id",
      [categoria, `sub-carrinho-${sufixo}`],
    );
    const sqlProduto =
      "INSERT INTO produtos (categoria_id, nome, slug, marca, descricao, preco_centavos, peso_gramas, estoque, ativo) VALUES ($1, 'Produto', $2, 'Marca', 'Descricao', 29900, 100, 2, true) RETURNING id";
    produto = await id(sqlProduto, [subcategoria, `principal-${sufixo}`]);
    produtoDesativavel = await id(sqlProduto, [subcategoria, `desativavel-${sufixo}`]);
    const regiao = await id("SELECT id FROM regioes_frete WHERE digito_cep = '6'", []);
    if (
      (await banco.query('SELECT id FROM faixas_frete WHERE regiao_frete_id = $1 LIMIT 1', [regiao]))
        .length === 0
    ) {
      faixa = await id(
        'INSERT INTO faixas_frete (regiao_frete_id, peso_min_gramas, valor_centavos) VALUES ($1, 0, 1590) RETURNING id',
        [regiao],
      );
    }
    await banco.query(
      "INSERT INTO cupons (codigo, tipo, valor_centavos, valido_de, valido_ate, acumula_com_promocao, criado_por_id) VALUES ($1, 'VALOR_FIXO', 30000, now() - interval '1 day', now() + interval '1 day', true, $2)",
      [cupom, admin],
    );
    const { AppModule } = await import('../src/app.module.js');
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication();
    configurarAplicacao(app);
    await app.init();
  }, 30_000);

  beforeEach(() => {
    (app.get(STORAGE_LIMITE_TAXA) as { onApplicationShutdown(): void }).onApplicationShutdown();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (!banco?.isInitialized) return;
    await banco.query('DELETE FROM carrinhos WHERE id = ANY($1::uuid[]) OR cliente_id = $2', [
      [...carrinhos],
      cliente ?? null,
    ]);
    await banco.query('DELETE FROM cupons WHERE codigo = $1', [cupom]);
    if (faixa) await banco.query('DELETE FROM faixas_frete WHERE id = $1', [faixa]);
    await banco.query('DELETE FROM produtos WHERE id = ANY($1::uuid[])', [
      [produto, produtoDesativavel].filter(Boolean),
    ]);
    if (subcategoria) await banco.query('DELETE FROM categorias WHERE id = $1', [subcategoria]);
    if (categoria) await banco.query('DELETE FROM categorias WHERE id = $1', [categoria]);
    await banco.query('DELETE FROM tokens_renovacao WHERE usuario_id IN ($1, $2)', [
      cliente ?? null,
      admin ?? null,
    ]);
    await banco.query('DELETE FROM tentativas_login WHERE email IN ($1, $2)', [email, emailAdmin]);
    // O Cliente fica preso pelos Pedidos (itens imutáveis), e o Administrador pela ENTRADA de Estoque
    // do Produto dos Pedidos: os dois só saem se nenhum Pedido foi criado.
    if (!produtoDosPedidos)
      await banco.query('DELETE FROM usuarios WHERE id IN ($1, $2)', [cliente ?? null, admin ?? null]);
    await banco.destroy();
  });

  it('TC-CAR-01 TC-CAR-02 persiste só o hash, serializa inclusões simultâneas e não reserva estoque', async () => {
    const { token, carrinho } = await visitante();
    const [persistido] = (await banco.query('SELECT token_visitante_hash FROM carrinhos WHERE id = $1', [
      carrinho,
    ])) as { token_visitante_hash: Buffer }[];
    expect(persistido!.token_visitante_hash).toEqual(createHash('sha256').update(token).digest());
    const adicionar = () =>
      http()
        .post('/v1/carrinho/itens')
        .set('X-Carrinho-Id', token)
        .send({ produtoId: produto, quantidade: 1 });
    const respostas = await Promise.all([adicionar(), adicionar()]);
    expect(respostas.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(respostas.find((r) => r.status === 409)?.body.codigo).toBe('ESTOQUE_INSUFICIENTE');
    const leitura = await http().get('/v1/carrinho').set('X-Carrinho-Id', token).expect(200);
    expect(leitura.body).toMatchObject({
      id: carrinho,
      tokenVisitante: null,
      itens: [{ quantidade: 2, estoqueDisponivel: 2 }],
    });
    await http()
      .patch(`/v1/carrinho/itens/${produto}`)
      .set('X-Carrinho-Id', token)
      .send({ quantidade: 1, precoAtualCentavos: 1 })
      .expect(400);
    const atualizacao = await http()
      .patch(`/v1/carrinho/itens/${produto}`)
      .set('X-Carrinho-Id', token)
      .send({ quantidade: 1 })
      .expect(200);
    expect(atualizacao.body.itens).toMatchObject([{ quantidade: 1 }]);
    const removido = await http()
      .delete(`/v1/carrinho/itens/${produto}`)
      .set('X-Carrinho-Id', token)
      .expect(200);
    expect(removido.body.itens).toEqual([]);
    await http().delete(`/v1/carrinho/itens/${produto}`).set('X-Carrinho-Id', token).expect(404);
    expect(await banco.query('SELECT estoque FROM produtos WHERE id = $1', [produto])).toEqual([
      { estoque: 2 },
    ]);
    expect(
      await banco.query('SELECT id FROM movimentacoes_estoque WHERE produto_id = $1', [produto]),
    ).toEqual([]);
  });

  it('TC-CAR-04 simula cupom sem consumir uso nem desconto sobre o frete e mostra mudança de preço', async () => {
    const { token } = await visitante();
    try {
      await banco.query('UPDATE produtos SET preco_centavos = 30500 WHERE id = $1', [produto]);
      const resposta = await http()
        .get('/v1/carrinho')
        .set('X-Carrinho-Id', token)
        .query({ cupomCodigo: cupom.toLowerCase(), cep })
        .expect(200);
      expect(resposta.body).toMatchObject({
        subtotalCentavos: 30500,
        descontoCupomCentavos: 30000,
        cupomAplicado: cupom,
        itens: [{ precoAnteriorCentavos: 29900, precoAtualCentavos: 30500, precoAlterado: true }],
        freteSimulado: { freteGratis: false },
        avisos: expect.arrayContaining([expect.objectContaining({ tipo: 'PRECO_ALTERADO' })]),
      });
      expect(resposta.body.totalEstimadoCentavos).toBe(500 + resposta.body.freteSimulado.valorCentavos);
      expect(await banco.query('SELECT usos FROM cupons WHERE codigo = $1', [cupom])).toEqual([
        { usos: 0 },
      ]);
      await http()
        .get('/v1/carrinho')
        .set('X-Carrinho-Id', token)
        .query({ cupomCodigo: 'INEXISTENTE' })
        .expect(422);
    } finally {
      await banco.query('UPDATE produtos SET preco_centavos = 29900 WHERE id = $1', [produto]);
    }
  });

  it('TC-CAR-02 aplica a expiração e limpa visitantes sem afetar o carrinho de Cliente', async () => {
    const { token, carrinho } = await visitante();
    const authorization = await login();
    const resposta = await http()
      .post('/v1/carrinho/itens')
      .set('Authorization', authorization)
      .send({ produtoId: produto, quantidade: 1 })
      .expect(200);
    const carrinhoCliente: string = resposta.body.id;
    carrinhos.add(carrinhoCliente);
    await banco.query(
      "UPDATE carrinhos SET ultimo_uso_em = now() - interval '31 days' WHERE id IN ($1, $2)",
      [carrinho, carrinhoCliente],
    );
    const expirado = await http().get('/v1/carrinho').set('X-Carrinho-Id', token).expect(200);
    expect(expirado.body).toMatchObject({ id: null, itens: [] });
    await app.get(LimpezaCarrinhosJob).limpar();
    expect(await banco.query('SELECT id FROM carrinhos WHERE id = $1', [carrinho])).toEqual([]);
    expect(await banco.query('SELECT id FROM carrinhos WHERE id = $1', [carrinhoCliente])).toHaveLength(
      1,
    );
    await banco.query('DELETE FROM carrinhos WHERE id = $1', [carrinhoCliente]);
  });

  it('TC-CAR-01 soma quantidades repetidas sem reservar Estoque e recusa acima do Estoque, do limite por Produto e Produto Desativado', async () => {
    // A API recusa com 409 (em vez de limitar a quantidade com aviso): o item fica como estava.
    const produtoB = await id(
      "INSERT INTO produtos (categoria_id, nome, slug, marca, descricao, preco_centavos, peso_gramas, estoque, ativo) VALUES ($1, 'Produto B', $2, 'Marca', 'Descricao', 5000, 100, 20, true) RETURNING id",
      [subcategoria, `car01-b-${sufixo}`],
    );
    const { token, carrinho } = await visitante(produto, 1);
    const adicionar = (produtoId: string, quantidade: number) =>
      http().post('/v1/carrinho/itens').set('X-Carrinho-Id', token).send({ produtoId, quantidade });
    try {
      const somado = await adicionar(produto, 1).expect(200);
      expect(somado.body.itens).toMatchObject([{ produtoId: produto, quantidade: 2 }]);
      expect(await banco.query('SELECT estoque FROM produtos WHERE id = $1', [produto])).toEqual([{ estoque: 2 }]);
      const acimaDoEstoque = await adicionar(produto, 1).expect(409);
      expect(acimaDoEstoque.body.codigo).toBe('ESTOQUE_INSUFICIENTE');
      const acimaDoLimite = await adicionar(produtoB, 6).expect(409);
      expect(acimaDoLimite.body.codigo).toBe('LIMITE_QUANTIDADE_PRODUTO');
      await adicionar(produtoB, 5).expect(200);
      expect((await adicionar(produtoB, 1).expect(409)).body.codigo).toBe('LIMITE_QUANTIDADE_PRODUTO');
      await banco.query('UPDATE produtos SET ativo = false WHERE id = $1', [produtoDesativavel]);
      const desativado = await adicionar(produtoDesativavel, 1).expect(409);
      expect(desativado.body.codigo).toBe('PRODUTO_INDISPONIVEL');
      const leitura = await http().get('/v1/carrinho').set('X-Carrinho-Id', token).expect(200);
      expect(
        (leitura.body.itens as Array<{ produtoId: string; quantidade: number }>)
          .map((i) => ({ produtoId: i.produtoId, quantidade: i.quantidade }))
          .sort((a, b) => (a.produtoId < b.produtoId ? -1 : 1)),
      ).toEqual(
        [
          { produtoId: produto, quantidade: 2 },
          { produtoId: produtoB, quantidade: 5 },
        ].sort((a, b) => (a.produtoId < b.produtoId ? -1 : 1)),
      );
      expect(
        await banco.query('SELECT id FROM movimentacoes_estoque WHERE produto_id = ANY($1::uuid[])', [
          [produto, produtoB],
        ]),
      ).toEqual([]);
      expect(await banco.query('SELECT estoque FROM produtos WHERE id = $1', [produtoB])).toEqual([{ estoque: 20 }]);
    } finally {
      await banco.query('UPDATE produtos SET ativo = true WHERE id = $1', [produtoDesativavel]);
      await banco.query('DELETE FROM carrinhos WHERE id = $1', [carrinho]);
      await banco.query('DELETE FROM produtos WHERE id = $1', [produtoB]);
    }
  });

  it('TC-CAR-04 aplica percentual com teto só a itens elegíveis e informa o motivo de cada recusa', async () => {
    await banco.query('DELETE FROM carrinhos WHERE cliente_id = $1', [cliente]);
    const auth = await login();
    const sql = (tipo: string) =>
      `INSERT INTO cupons (codigo, tipo, valor_centavos, percentual, teto_desconto_centavos, valor_minimo_pedido_centavos, um_uso_por_cliente, acumula_com_promocao, valido_de, valido_ate, criado_por_id)
       VALUES ($1, '${tipo}', $2, $3, $4, $5, $6, $7, now() - interval '2 days', $8, $9) RETURNING id`;
    const vigente = new Date(Date.now() + 86_400_000);
    const codigos = {
      perc: `PERC20TETO30-${sufixo}`,
      min: `MIN500-${sufixo}`,
      vencido: `VENCIDO-${sufixo}`,
      usado: `USADO-${sufixo}`,
    };
    const promovido = await id(
      "INSERT INTO produtos (categoria_id, nome, slug, marca, descricao, preco_centavos, peso_gramas, estoque, ativo) VALUES ($1, 'Produto B', $2, 'Marca', 'Descricao', 20000, 100, 5, true) RETURNING id",
      [subcategoria, `car04-b-${sufixo}`],
    );
    const semPromocao = await id(
      "INSERT INTO produtos (categoria_id, nome, slug, marca, descricao, preco_centavos, peso_gramas, estoque, ativo) VALUES ($1, 'Produto A', $2, 'Marca', 'Descricao', 20000, 100, 5, true) RETURNING id",
      [subcategoria, `car04-a-${sufixo}`],
    );
    const promocao = await id(
      "INSERT INTO promocoes (produto_id, preco_promocional_centavos, inicio_em, fim_em, criado_por_id) VALUES ($1, 15000, now() - interval '1 day', now() + interval '1 day', $2) RETURNING id",
      [promovido, admin],
    );
    const cupomPerc = await id(sql('PERCENTUAL'), [codigos.perc, null, 20, 3000, null, false, false, vigente, admin]);
    await id(sql('VALOR_FIXO'), [codigos.min, 1000, null, null, 50000, false, true, vigente, admin]);
    await id(sql('VALOR_FIXO'), [codigos.vencido, 1000, null, null, null, false, true, new Date(Date.now() - 86_400_000), admin]);
    const cupomUsado = await id(sql('VALOR_FIXO'), [codigos.usado, 1000, null, null, null, true, true, vigente, admin]);
    let pedidoUso: string | undefined;
    try {
      pedidoUso = await inserirPedido({
        clienteId: cliente,
        subtotalCentavos: 10000,
        descontoCupomCentavos: 1000,
        cupomCodigo: codigos.usado,
      });
      await banco.query(
        'INSERT INTO usos_cupom (cupom_id, cliente_id, pedido_id, exclusivo_por_cliente, desconto_centavos) VALUES ($1, $2, $3, true, 1000)',
        [cupomUsado, cliente, pedidoUso],
      );
      const simular = (cupomCodigo: string) =>
        http().get('/v1/carrinho').set('Authorization', auth).query({ cupomCodigo, cep });

      // Passo 1: A sem Promoção e B em Promoção; 20% de A (R$ 40,00) limitado ao teto de R$ 30,00.
      for (const produtoId of [semPromocao, promovido]) {
        await http().post('/v1/carrinho/itens').set('Authorization', auth).send({ produtoId, quantidade: 1 }).expect(200);
      }
      const percentual = await simular(codigos.perc).expect(200);
      expect(percentual.body).toMatchObject({ subtotalCentavos: 35000, descontoCupomCentavos: 3000 });
      expect(percentual.body.totalEstimadoCentavos).toBe(
        35000 - 3000 + percentual.body.freteSimulado.valorCentavos,
      );

      // Passo 2: só B (em Promoção) no Carrinho; cada recusa traz o motivo.
      await http().delete(`/v1/carrinho/itens/${semPromocao}`).set('Authorization', auth).expect(200);
      const motivos: Array<[string, string]> = [
        [codigos.min, 'O valor mínimo do Cupom não foi atingido.'],
        [codigos.vencido, 'Cupom fora da validade.'],
        [codigos.usado, 'Este Cupom já foi utilizado pelo Cliente.'],
        [codigos.perc, 'Nenhum item do Carrinho é elegível para este Cupom.'],
      ];
      for (const [codigo, motivo] of motivos) {
        const recusa = await simular(codigo).expect(422);
        expect(recusa.body).toMatchObject({ codigo: 'CUPOM_INVALIDO', detail: motivo });
      }
      expect(await banco.query('SELECT usos FROM cupons WHERE id = $1', [cupomPerc])).toEqual([{ usos: 0 }]);
    } finally {
      await banco.query('DELETE FROM carrinhos WHERE cliente_id = $1', [cliente]);
      // O Pedido de uso fica (item imutável); sem o uso, o Cupom sai.
      await banco.query('DELETE FROM usos_cupom WHERE cupom_id = $1', [cupomUsado]);
      await banco.query('DELETE FROM cupons WHERE codigo = ANY($1::citext[])', [Object.values(codigos)]);
      await banco.query('DELETE FROM promocoes WHERE id = $1', [promocao]);
      await banco.query('DELETE FROM produtos WHERE id = ANY($1::uuid[])', [[promovido, semPromocao]]);
    }
  });

  it('isola o acesso e une os carrinhos com limites e avisos', async () => {
    const { token, carrinho } = await visitante(produto, 2);
    const authorization = await login();
    const authAdmin = await login(emailAdmin);
    await http()
      .get('/v1/carrinho')
      .set('Authorization', 'Bearer invalido')
      .set('X-Carrinho-Id', token)
      .expect(401);
    await http().get('/v1/carrinho').set('Authorization', authAdmin).expect(403);
    await http().post('/v1/carrinho/uniao').set('X-Carrinho-Id', token).expect(401);
    await http()
      .post('/v1/carrinho/itens')
      .set('X-Carrinho-Id', token)
      .send({ produtoId: produtoDesativavel, quantidade: 1 })
      .expect(200);
    const clienteAntes = await http()
      .get('/v1/carrinho')
      .set('Authorization', authorization)
      .set('X-Carrinho-Id', token)
      .expect(200);
    expect(clienteAntes.body.id).not.toBe(carrinho);
    await http()
      .post('/v1/carrinho/itens')
      .set('Authorization', authorization)
      .send({ produtoId: produto, quantidade: 1 })
      .expect(200);
    try {
      await banco.query('UPDATE produtos SET ativo = false WHERE id = $1', [produtoDesativavel]);
      const resultado = await http()
        .post('/v1/carrinho/uniao')
        .set('Authorization', authorization)
        .set('X-Carrinho-Id', token)
        .expect(200);
      expect(resultado.body.carrinho.itens).toMatchObject([{ produtoId: produto, quantidade: 2 }]);
      expect(resultado.body.avisos).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ tipo: 'QUANTIDADE_REDUZIDA', produtoId: produto }),
          expect.objectContaining({ tipo: 'PRODUTO_DESATIVADO', produtoId: produtoDesativavel }),
        ]),
      );
      expect(await banco.query('SELECT id FROM carrinhos WHERE id = $1', [carrinho])).toEqual([]);
    } finally {
      await banco.query('UPDATE produtos SET ativo = true WHERE id = $1', [produtoDesativavel]);
    }
  });

  it('revisa em uma fotografia consistente sem reservar Estoque ou consumir Cupom', async () => {
    await banco.query('DELETE FROM carrinhos WHERE cliente_id = $1', [cliente]);
    const auth = await login();
    const endereco = await id(
      `INSERT INTO enderecos_entrega (cliente_id, apelido, destinatario, cep, logradouro, numero, bairro, cidade, uf)
       VALUES ($1, 'Casa', 'Cliente Teste', $2, 'Rua Teste', '123', 'Centro', 'Fortaleza', 'CE') RETURNING id`,
      [cliente, cep],
    );
    const outroEndereco = await id(
      `INSERT INTO enderecos_entrega (cliente_id, apelido, destinatario, cep, logradouro, numero, bairro, cidade, uf)
       VALUES ($1, 'Outro', 'Outro Usuário', $2, 'Rua Teste', '124', 'Centro', 'Fortaleza', 'CE') RETURNING id`,
      [admin, cep],
    );
    const entrada = { enderecoEntregaId: endereco, formaPagamento: 'PIX', cupomCodigo: cupom };
    const revisar = () => http().post('/v1/pedidos/revisao').set('Authorization', auth);
    try {
      const carrinhoCriado = await http()
        .post('/v1/carrinho/itens')
        .set('Authorization', auth)
        .send({ produtoId: produto, quantidade: 1 })
        .expect(200);
      const carrinhoId: string = carrinhoCriado.body.id;
      const consultaUso = 'SELECT ultimo_uso_em FROM carrinhos WHERE id = $1';
      const usoAntes = await banco.query(consultaUso, [carrinhoId]);
      const consultaPedidos = 'SELECT id FROM pedidos WHERE cliente_id = $1 ORDER BY id';
      const consultaMovimentacoes =
        'SELECT id FROM movimentacoes_estoque WHERE produto_id = $1 ORDER BY id';
      const consultaCupom = 'SELECT usos FROM cupons WHERE codigo = $1';
      const pedidosAntes = await banco.query(consultaPedidos, [cliente]);
      const movimentacoesAntes = await banco.query(consultaMovimentacoes, [produto]);
      const cupomAntes = await banco.query(consultaCupom, [cupom]);
      const naoVerificado = await revisar().send(entrada).expect(403);
      expect(naoVerificado.body.codigo).toBe('EMAIL_NAO_VERIFICADO');
      await banco.query('UPDATE usuarios SET email_verificado_em = now() WHERE id = $1', [cliente]);
      await revisar()
        .send({ ...entrada, totalCentavos: 1 })
        .expect(400);
      await revisar()
        .send({ ...entrada, enderecoEntregaId: outroEndereco })
        .expect(404);
      await revisar()
        .send({ ...entrada, parcelas: 2 })
        .expect(422);
      const primeira = await revisar().send(entrada).expect(200);
      expect(primeira.body).toMatchObject({
        formaPagamento: 'PIX',
        parcelas: 1,
        subtotalCentavos: 29900,
        descontoCupomCentavos: 29900,
        cupomCodigo: cupom,
        freteGratis: false,
        regiaoFreteDigito: '6',
        pesoTotalGramas: 100,
        enderecoEntrega: { cep, destinatario: 'Cliente Teste' },
        itens: [{ produtoId: produto, quantidade: 1, descontoCupomCentavos: 29900, totalCentavos: 0 }],
      });
      expect(primeira.body.totalCentavos).toBe(primeira.body.freteCentavos);
      expect(primeira.body.revisaoHash).toMatch(/^[0-9a-f]{64}$/);
      const repetida = await revisar()
        .send({ ...entrada, parcelas: 1 })
        .expect(200);
      expect(repetida.body.revisaoHash).toBe(primeira.body.revisaoHash);

      await banco.query('UPDATE produtos SET estoque = 1 WHERE id = $1', [produto]);
      const alterada = await revisar().send(entrada).expect(200);
      // R2: o hash não inclui o Estoque; com Estoque ainda suficiente, hash e total não mudam.
      expect(alterada.body.revisaoHash).toBe(primeira.body.revisaoHash);
      expect(alterada.body.totalCentavos).toBe(primeira.body.totalCentavos);
      expect(await banco.query('SELECT estoque FROM produtos WHERE id = $1', [produto])).toEqual([
        { estoque: 1 },
      ]);
      // A revisão não cria Pedido, Movimentação nem uso de Cupom (comparado ao estado anterior).
      expect(await banco.query(consultaPedidos, [cliente])).toEqual(pedidosAntes);
      expect(await banco.query(consultaMovimentacoes, [produto])).toEqual(movimentacoesAntes);
      expect(await banco.query(consultaCupom, [cupom])).toEqual(cupomAntes);
      expect(await banco.query(consultaUso, [carrinhoId])).toEqual(usoAntes);
      await banco.query('UPDATE produtos SET estoque = 0 WHERE id = $1', [produto]);
      const indisponivel = await revisar().send(entrada).expect(409);
      expect(indisponivel.body).toMatchObject({
        codigo: 'ESTOQUE_INSUFICIENTE',
        itensSemEstoque: [{ produtoId: produto, quantidadeSolicitada: 1, estoqueDisponivel: 0 }],
      });
    } finally {
      await banco.query('UPDATE produtos SET estoque = 2 WHERE id = $1', [produto]);
      await banco.query('UPDATE usuarios SET email_verificado_em = NULL WHERE id = $1', [cliente]);
      await banco.query('DELETE FROM enderecos_entrega WHERE id IN ($1, $2)', [endereco, outroEndereco]);
    }
  });

  it('consulta Pedido e comprovante pelo titular a partir dos dados copiados', async () => {
    const auth = await login();
    const outroEmail = `outro-cliente-${sufixo}@example.com`;
    const [credencial] = (await banco.query('SELECT senha_hash FROM usuarios WHERE id = $1', [
      cliente,
    ])) as Array<{ senha_hash: string }>;
    const outroCliente = await id(
      "INSERT INTO usuarios (papel, nome, email, senha_hash, cpf, telefone) VALUES ('CLIENTE', 'Outro', $1, $2, $3, '11999999999') RETURNING id",
      [outroEmail, credencial!.senha_hash, String(randomInt(10000000000, 100000000000))],
    );
    let pedido: string | undefined;
    try {
      pedido = await inserirPedido({
        clienteId: cliente,
        subtotalCentavos: 10000,
        descontoCupomCentavos: 500,
        cupomCodigo: 'EXEMPLO',
        freteCentavos: 1500,
        destinatario: 'Nome no Pedido',
        logradouro: 'Rua copiada',
      });
      const rota = `/v1/pedidos/${pedido}`;
      const pagamento = await id(
        `INSERT INTO pagamentos (pedido_id, forma, valor_centavos, pix_copia_e_cola, expira_em)
         VALUES ($1, 'PIX', 11000, 'pix-simulado', now() + interval '30 minutes') RETURNING id`,
        [pedido],
      );
      const outroAuth = await login(outroEmail);
      await http().get(rota).expect(401);
      const erroOutro = await http().get(rota).set('Authorization', outroAuth).expect(404);
      const erroAusente = await http()
        .get(`/v1/pedidos/${randomUUID()}`)
        .set('Authorization', outroAuth)
        .expect(404);
      expect(erroOutro.body.codigo).toBe(erroAusente.body.codigo);
      await http().get(`${rota}/comprovante`).set('Authorization', outroAuth).expect(404);
      const detalhe = await http().get(rota).set('Authorization', auth).expect(200);
      expect(detalhe.body).toMatchObject({
        id: pedido,
        status: 'AGUARDANDO_PAGAMENTO',
        subtotalCentavos: 10000,
        descontoCupomCentavos: 500,
        freteCentavos: 1500,
        totalCentavos: 11000,
        enderecoEntrega: { cep, logradouro: 'Rua copiada' },
        pagamentos: [{ id: pagamento, forma: 'PIX', status: 'PENDENTE', valorCentavos: 11000 }],
        estornos: [],
        historico: [],
        itens: [
          {
            produtoId: await produtoDosPedidos,
            produtoNome: 'Produto dos Pedidos por SQL',
            quantidade: 1,
            precoUnitarioOriginalCentavos: 10000,
            precoUnitarioCentavos: 10000,
            descontoCupomCentavos: 500,
            totalCentavos: 9500,
          },
        ],
      });
      const comprovante = await http().get(`${rota}/comprovante`).set('Authorization', auth).expect(200);
      expect(comprovante.body).toMatchObject({
        pedidoId: pedido,
        numero: detalhe.body.numero,
        totalCentavos: 11000,
        enderecoEntrega: { cep, logradouro: 'Rua copiada' },
        loja: { cnpj: expect.any(String), razaoSocial: expect.any(String) },
        avisoGarantiaLegal: expect.any(String),
        avisoDireitoArrependimento: expect.any(String),
      });
      expect(comprovante.body).not.toHaveProperty('pagamentos');
    } finally {
      await banco.query('DELETE FROM tokens_renovacao WHERE usuario_id = $1', [outroCliente]);
      await banco.query('DELETE FROM tentativas_login WHERE email = $1', [outroEmail]);
      await banco.query('DELETE FROM usuarios WHERE id = $1', [outroCliente]);
    }
  });
});
