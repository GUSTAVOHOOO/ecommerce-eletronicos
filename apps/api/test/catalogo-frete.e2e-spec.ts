import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { configurarAplicacao } from '../src/app.setup.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;
executar('Cotação pública de Frete (PostgreSQL)', () => {
  let app: INestApplication;
  let banco: DataSource;
  let usuario: string;
  let categoria: string;
  let subcategoria: string;
  let produto: string;
  let regiao: string;
  let faixas: string[] = [];
  let codigo: string;
  const sufixo = randomUUID();
  const cep = '01310100';

  beforeAll(async () => {
    banco = new DataSource({ type: 'postgres', url: process.env.DATABASE_URL_MIGRATIONS });
    await banco.initialize();
    usuario = (
      (await banco.query(
        "INSERT INTO usuarios (papel, nome, email, senha_hash) VALUES ('ADMINISTRADOR', 'Teste Frete', $1, 'hash') RETURNING id",
        [`frete-${sufixo}@example.com`],
      )) as { id: string }[]
    )[0]!.id;
    categoria = (
      (await banco.query(
        "INSERT INTO categorias (nivel, nome, slug) VALUES (1, 'Teste Frete', $1) RETURNING id",
        [`frete-${sufixo}`],
      )) as { id: string }[]
    )[0]!.id;
    subcategoria = (
      (await banco.query(
        "INSERT INTO categorias (categoria_pai_id, nivel, nivel_pai, nome, slug) VALUES ($1, 2, 1, 'Sub', $2) RETURNING id",
        [categoria, `sub-${sufixo}`],
      )) as { id: string }[]
    )[0]!.id;
    produto = (
      (await banco.query(
        "INSERT INTO produtos (categoria_id, nome, slug, marca, descricao, preco_centavos, peso_gramas, ativo) VALUES ($1, 'Produto', $2, 'Marca', 'Descricao', 29900, 1000, true) RETURNING id",
        [subcategoria, `produto-${sufixo}`],
      )) as { id: string }[]
    )[0]!.id;
    regiao = (
      (await banco.query("SELECT id FROM regioes_frete WHERE digito_cep = '0'")) as { id: string }[]
    )[0]!.id;
    faixas = (
      (await banco.query(
        'INSERT INTO faixas_frete (regiao_frete_id, peso_min_gramas, peso_max_gramas, valor_centavos) VALUES ($1, 0, 1000, 1000), ($1, 1000, NULL, 2000) RETURNING id',
        [regiao],
      )) as { id: string }[]
    ).map((x) => x.id);
    codigo = `FRETE-${sufixo}`;
    await banco.query(
      "INSERT INTO cupons (codigo, tipo, percentual, valido_de, valido_ate, acumula_com_promocao, criado_por_id) VALUES ($1, 'PERCENTUAL', 10, now() - interval '1 day', now() + interval '1 day', true, $2)",
      [codigo, usuario],
    );
    const { AppModule } = await import('../src/app.module.js');
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication();
    configurarAplicacao(app);
    await app.init();
  }, 30000);

  afterAll(async () => {
    if (app) await app.close();
    if (banco?.isInitialized) {
      if (codigo) await banco.query('DELETE FROM cupons WHERE codigo = $1', [codigo]);
      if (faixas.length)
        await banco.query('DELETE FROM faixas_frete WHERE id = ANY($1::uuid[])', [faixas]);
      if (produto) await banco.query('DELETE FROM produtos WHERE id = $1', [produto]);
      if (subcategoria) await banco.query('DELETE FROM categorias WHERE id = $1', [subcategoria]);
      if (categoria) await banco.query('DELETE FROM categorias WHERE id = $1', [categoria]);
      if (usuario) await banco.query('DELETE FROM usuarios WHERE id = $1', [usuario]);
      await banco.destroy();
    }
  });

  it('calcula a faixa no limite e aplica cupom sem consumi-lo', async () => {
    const body = { cep, itens: [{ produtoId: produto, quantidade: 1 }] };
    const resposta = await request(app.getHttpServer())
      .post('/v1/frete/calcular')
      .send(body)
      .expect(200);
    expect(resposta.body).toMatchObject({
      pesoTotalGramas: 1000,
      valorCentavos: 2000,
      freteGratis: false,
      faltaParaFreteGratisCentavos: 1,
    });
    const comCupom = await request(app.getHttpServer())
      .post('/v1/frete/calcular')
      .send({ ...body, cupomCodigo: codigo.toLowerCase() })
      .expect(200);
    expect(comCupom.body.faltaParaFreteGratisCentavos).toBe(2991);
    expect(
      (
        (await banco.query('SELECT usos FROM cupons WHERE codigo = $1', [codigo])) as { usos: number }[]
      )[0]?.usos,
    ).toBe(0);
    await request(app.getHttpServer())
      .post('/v1/frete/calcular')
      .send({ ...body, cep: '01310-100' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/v1/frete/calcular')
      .send({ ...body, itens: [{ produtoId: randomUUID(), quantidade: 1 }] })
      .expect(404);
  });
});
