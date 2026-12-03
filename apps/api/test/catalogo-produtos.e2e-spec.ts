import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { configurarAplicacao } from '../src/app.setup.js';
import { AppCoreModule } from '../src/app-core.module.js';
import { ProdutosController } from '../src/modules/catalogo/produtos.controller.js';
import { ProdutosService } from '../src/modules/catalogo/produtos.service.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;
executar('Catálogo de produtos (PostgreSQL)', () => {
  let app: INestApplication;
  let db: DataSource;
  const sufixo = randomUUID();
  const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const pai = randomUUID();
  const outroPai = randomUUID();
  const sub = randomUUID();
  const outraSub = randomUUID();
  const usuario = randomUUID();
  beforeAll(async () => {
    db = new DataSource({ type: 'postgres', url: process.env.DATABASE_URL_MIGRATIONS });
    await db.initialize();
    await db.query(`INSERT INTO categorias (id,nivel,nome,slug) VALUES ($1,1,$3,$3),($2,1,$4,$4)`, [
      pai,
      outroPai,
      `cat-${sufixo}`,
      `other-${sufixo}`,
    ]);
    await db.query(
      `INSERT INTO categorias (id,nivel,nivel_pai,categoria_pai_id,nome,slug) VALUES ($1,2,1,$3,$5,$5),($2,2,1,$4,$6,$6)`,
      [sub, outraSub, pai, outroPai, `sub-${sufixo}`, `sub2-${sufixo}`],
    );
    await db.query(
      `INSERT INTO produtos (id,categoria_id,nome,slug,marca,descricao,preco_centavos,peso_gramas,estoque,ativo,garantia_contratual_meses)
      VALUES ($1,$5,$7,$8,'Marca Teste','Descrição eletrônica',10000,100,3,true,12),
      ($2,$5,$9,$10,'Marca Teste','Descrição eletrônica',12000,100,0,true,NULL),
      ($3,$5,$11,$12,'Marca Teste','Descrição',9000,100,2,false,NULL),
      ($4,$6,$13,$14,'Marca Teste','Descrição',9000,100,2,true,NULL)`,
      [
        ...ids,
        sub,
        outraSub,
        `Notebook ${sufixo}`,
        `notebook-${sufixo}`,
        `Notebook B ${sufixo}`,
        `notebook-b-${sufixo}`,
        `Inativo ${sufixo}`,
        `inativo-${sufixo}`,
        `Outro ${sufixo}`,
        `outro-${sufixo}`,
      ],
    );
    await db.query(
      `INSERT INTO usuarios (id,papel,nome,email,senha_hash) VALUES ($1,'ADMINISTRADOR','Teste',$2,'hash')`,
      [usuario, `${sufixo}@example.com`],
    );
    await db.query(
      `INSERT INTO promocoes (produto_id,preco_promocional_centavos,inicio_em,fim_em,criado_por_id) VALUES ($1,10001,now()-interval '1 hour',now()+interval '1 hour',$2)`,
      [ids[1], usuario],
    );
    await db.query(
      `INSERT INTO imagens_produto (produto_id,arquivo,ordem,principal,largura_px,altura_px) VALUES ($1,$2,1,true,100,100)`,
      [ids[1], `${randomUUID()}.webp`],
    );
    await db.query(
      `INSERT INTO especificacoes_produto (produto_id,nome,valor,ordem) VALUES ($1,'Tela','15',2),($1,'Cor','Azul',1)`,
      [ids[1]],
    );
    const modulo = await Test.createTestingModule({
      imports: [AppCoreModule],
      controllers: [ProdutosController],
      providers: [ProdutosService, { provide: DataSource, useValue: db }],
    }).compile();
    app = modulo.createNestApplication();
    configurarAplicacao(app);
    await app.init();
  }, 30000);
  afterAll(async () => {
    if (app) await app.close();
    if (db?.isInitialized) {
      await db.query('DELETE FROM promocoes WHERE produto_id = ANY($1::uuid[])', [ids]);
      await db.query('DELETE FROM imagens_produto WHERE produto_id = ANY($1::uuid[])', [ids]);
      await db.query('DELETE FROM especificacoes_produto WHERE produto_id = ANY($1::uuid[])', [ids]);
      await db.query('DELETE FROM produtos WHERE id = ANY($1::uuid[])', [ids]);
      await db.query('DELETE FROM categorias WHERE id = ANY($1::uuid[])', [[sub, outraSub]]);
      await db.query('DELETE FROM categorias WHERE id = ANY($1::uuid[])', [[pai, outroPai]]);
      await db.query('DELETE FROM usuarios WHERE id = $1', [usuario]);
      await db.destroy();
    }
  });
  it('valida parâmetros, busca tolerante e paginação além da última página', async () => {
    await request(app.getHttpServer()).get('/v1/produtos?size=51').expect(400);
    await request(app.getHttpServer()).get('/v1/produtos?desconhecido=1').expect(400);
    const r = await request(app.getHttpServer())
      .get('/v1/produtos')
      .query({ busca: 'notbook', categoriaId: pai, size: 1, page: 999 })
      .expect(200);
    expect(r.body).toMatchObject({ page: 2, size: 1, total: 2 });
    const acento = await request(app.getHttpServer())
      .get('/v1/produtos')
      .query({ busca: 'ELETRONICA', categoriaId: pai })
      .expect(200);
    expect(acento.body.total).toBe(2);
  });
  it('retorna promoção e parcelas coerentes, imagens e especificações ordenadas', async () => {
    const r = await request(app.getHttpServer()).get(`/v1/produtos/notebook-b-${sufixo}`).expect(200);
    expect(r.body).toMatchObject({
      precoAtualCentavos: 10001,
      precoOriginalCentavos: 12000,
      categoriaSlug: `cat-${sufixo}`,
      subcategoriaSlug: `sub-${sufixo}`,
      estoqueDisponivel: 0,
      garantiaLegalDias: 90,
    });
    expect(r.body.promocaoVigente.precoPromocionalCentavos).toBe(10001);
    expect(r.body.opcoesParcelamento[1]).toMatchObject({
      parcelas: 2,
      valorParcelaCentavos: 5000,
      valorPrimeiraParcelaCentavos: 5001,
      totalCentavos: 10001,
    });
    expect(r.body.especificacoes.map((e: { nome: string }) => e.nome)).toEqual(['Cor', 'Tela']);
    expect(r.body.imagens[0].principal).toBe(true);
    const busca = await request(app.getHttpServer())
      .get('/v1/produtos')
      .query({ categoriaId: pai, precoMinCentavos: 10001, precoMaxCentavos: 10001 })
      .expect(200);
    expect(busca.body.itens.map((p: { id: string }) => p.id)).toEqual([ids[1]]);
    const ausente = await request(app.getHttpServer()).get(`/v1/produtos/inativo-${sufixo}`).expect(404);
    expect(ausente.body.codigo).toBe('PRODUTO_INDISPONIVEL');
  });
  it('valida e preserva a ordem da comparação e identifica indisponíveis', async () => {
    const r = await request(app.getHttpServer())
      .get('/v1/produtos/comparacao')
      .query({ ids: [ids[1], ids[2], ids[0]].join(',') })
      .expect(200);
    expect(r.body.produtos.map((p: { id: string }) => p.id)).toEqual([ids[1], ids[0]]);
    expect(r.body.indisponiveis).toEqual([ids[2]]);
    const erro = await request(app.getHttpServer())
      .get('/v1/produtos/comparacao')
      .query({ ids: [ids[0], ids[3]].join(',') })
      .expect(422);
    expect(erro.body.codigo).toBe('CATEGORIAS_DIFERENTES');
    await request(app.getHttpServer())
      .get('/v1/produtos/comparacao')
      .query({ ids: [ids[0], ids[0]].join(',') })
      .expect(400);
    const ausentes = await request(app.getHttpServer())
      .get('/v1/produtos/comparacao')
      .query({ ids: [randomUUID(), randomUUID()].join(',') })
      .expect(400);
    expect(ausentes.body.codigo).toBe('VALIDACAO_ENTRADA');
    await db.query('UPDATE produtos SET ativo = false WHERE id = $1', [ids[3]]);
    try {
      const inativoOutraCategoria = await request(app.getHttpServer())
        .get('/v1/produtos/comparacao')
        .query({ ids: [ids[3], ids[0]].join(',') })
        .expect(200);
      expect(inativoOutraCategoria.body.categoriaId).toBe(pai);
      expect(inativoOutraCategoria.body.indisponiveis).toEqual([ids[3]]);
    } finally {
      await db.query('UPDATE produtos SET ativo = true WHERE id = $1', [ids[3]]);
    }
  });
});
