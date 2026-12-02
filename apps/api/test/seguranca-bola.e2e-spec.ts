/**
 * Aceite do Marco 4 (X7): BOLA/IDOR entre Clientes. TC-SEG-01 (docs/requisitos/casos-de-teste.md);
 * RNF-SEG-01, RN-CON-08, RF-CON-13.
 *
 * O Cliente B tem Pedido (pago no cartão, com Pagamento, e outro aguardando pagamento), Endereço de
 * Entrega, item no Carrinho, item na Lista de Desejos, Avaliação e exportação LGPD. Autenticado como A,
 * cada rota do contrato que recebe um desses identificadores é chamada com o id de B (GET, PATCH, DELETE
 * e POST onde a rota existe). Toda resposta é 403 ou 404 e idêntica (status, código e detalhe) à da
 * mesma chamada com um id inexistente, então nada revela que o recurso de B existe. O estado de B é
 * lido por SQL antes e depois e tem de ser idêntico.
 *
 * Carrinho e Lista de Desejos não têm id próprio no contrato: os itens são endereçados pelo Produto, sempre
 * no Carrinho/Lista de quem chama. A exportação LGPD não tem rota por id (`POST /conta/exportacao` exporta
 * o próprio Cliente); por isso a conferência é que a exportação de A não traz nenhum dado de B. As leituras
 * sem id (Carrinho, Avaliações) de A também não trazem nada de B.
 *
 * Pedido, Endereço e Avaliação de B ficam no banco: Pedidos prendem o Cliente por FK RESTRICT, como nas
 * outras suítes de Pedido.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import type { Response, Test } from 'supertest';
import { inserirPedidoSql, SENHA } from './apoio-pagamentos.js';
import { AmbientePedidos, type ClienteCompra } from './apoio-pedidos.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

interface Tentativa {
  rotulo: string;
  /** Monta a chamada com os ids dados (os de B ou inexistentes). */
  chamar: (ids: IdsDeB) => Test;
}

interface IdsDeB {
  pedidoPago: string;
  pagamento: string;
  pedidoAguardando: string;
  endereco: string;
  produtoNoCarrinho: string;
  produtoNaLista: string;
  avaliacao: string;
}

/** Status, código e detalhe: o que a resposta diz sobre o recurso. */
function resumo(resposta: Response) {
  return {
    status: resposta.status,
    codigo: resposta.body?.codigo as unknown,
    detail: resposta.body?.detail as unknown,
  };
}

executar('BOLA: um Cliente não lê nem altera recursos de outro (PostgreSQL)', () => {
  const amb = new AmbientePedidos();
  let a: ClienteCompra;
  let b: ClienteCompra;
  let idsDeB: IdsDeB;
  let cpfDeB: string;

  beforeAll(async () => {
    await amb.iniciar();
    a = await amb.clienteCompra(`x7-bola-a-${amb.sufixo}`);
    b = await amb.clienteCompra(`x7-bola-b-${amb.sufixo}`);
    const produtoAvaliado = await amb.criarProduto(`x7-bola-av-${amb.sufixo}`, { estoque: 20 });
    const produtoComprado = await amb.criarProduto(`x7-bola-car-${amb.sufixo}`, { estoque: 20 });

    // Pedido real pago no cartão (com Pagamento) e, depois dele, o item que fica no Carrinho de B.
    const pago = await amb.pedidoPagoNoCartao(b, [{ produtoId: produtoComprado, quantidade: 1 }]);
    await amb.encherCarrinho(b.id, [{ produtoId: produtoComprado, quantidade: 2 }]);
    const aguardando = await amb.criarPedido(b.id, 'PIX');
    // Pedido Entregue com o Produto avaliado: torna B elegível para a Avaliação (RN-AVA-01).
    await inserirPedidoSql(amb.banco, { clienteId: b.id, produtoId: produtoAvaliado, status: 'ENTREGUE' });
    const avaliacao = await amb
      .http()
      .post(`/v1/produtos/${produtoAvaliado}/avaliacoes`)
      .set('Authorization', b.auth)
      .send({ nota: 5, comentario: 'Produto excelente, recomendo.' })
      .expect(201);
    await amb
      .http()
      .post('/v1/lista-desejos/itens')
      .set('Authorization', b.auth)
      .send({ produtoId: produtoAvaliado })
      .expect((r) => expect(r.status).toBeLessThan(300));
    await amb.http().post('/v1/conta/exportacao').set('Authorization', b.auth).send({ senhaAtual: SENHA }).expect(200);

    idsDeB = {
      pedidoPago: pago.id,
      pagamento: pago.pagamentoId,
      pedidoAguardando: aguardando.id,
      endereco: b.enderecoId,
      produtoNoCarrinho: produtoComprado,
      produtoNaLista: produtoAvaliado,
      avaliacao: avaliacao.body.id as string,
    };
    const [linha] = (await amb.banco.query('SELECT cpf FROM usuarios WHERE id = $1', [b.id])) as Array<{ cpf: string }>;
    cpfDeB = linha!.cpf;
  }, 120_000);

  afterAll(() => amb.encerrar(), 60_000);

  /** Tudo o que é de B, por SQL, numa forma comparável (linhas inteiras em jsonb, ordenadas por id). */
  async function estadoDeB(): Promise<Record<string, unknown>> {
    const linhas = async (sql: string) => {
      const [{ linhas: valor }] = (await amb.banco.query(
        `SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.id), '[]'::jsonb) AS linhas FROM (${sql}) t`,
        [b.id],
      )) as [{ linhas: unknown }];
      return valor;
    };
    const pedidosDeB = 'SELECT id FROM pedidos WHERE cliente_id = $1';
    return {
      usuario: await linhas('SELECT * FROM usuarios WHERE id = $1'),
      pedidos: await linhas('SELECT * FROM pedidos WHERE cliente_id = $1'),
      itensPedido: await linhas(`SELECT * FROM itens_pedido WHERE pedido_id IN (${pedidosDeB})`),
      historico: await linhas(`SELECT * FROM historico_pedido WHERE pedido_id IN (${pedidosDeB})`),
      pagamentos: await linhas(`SELECT * FROM pagamentos WHERE pedido_id IN (${pedidosDeB})`),
      enderecos: await linhas('SELECT * FROM enderecos_entrega WHERE cliente_id = $1'),
      carrinho: await linhas('SELECT * FROM carrinhos WHERE cliente_id = $1'),
      itensCarrinho: await linhas(
        'SELECT i.* FROM itens_carrinho i JOIN carrinhos c ON c.id = i.carrinho_id WHERE c.cliente_id = $1',
      ),
      listaDesejos: await linhas('SELECT * FROM itens_lista_desejos WHERE cliente_id = $1'),
      avaliacoes: await linhas('SELECT * FROM avaliacoes WHERE cliente_id = $1'),
      exportacoes: await linhas('SELECT id, cliente_id, tamanho_bytes, criado_em FROM exportacoes_dados WHERE cliente_id = $1'),
    };
  }

  const comA = (requisicao: Test) => requisicao.set('Authorization', a.auth);

  const tentativas: Tentativa[] = [
    { rotulo: 'GET /pedidos/{id}', chamar: (ids) => comA(amb.http().get(`/v1/pedidos/${ids.pedidoPago}`)) },
    { rotulo: 'GET /pedidos/{id}/comprovante', chamar: (ids) => comA(amb.http().get(`/v1/pedidos/${ids.pedidoPago}/comprovante`)) },
    { rotulo: 'GET /pedidos/{id}/pagamentos', chamar: (ids) => comA(amb.http().get(`/v1/pedidos/${ids.pedidoPago}/pagamentos`)) },
    {
      rotulo: 'GET /pedidos/{id}/pagamentos/{pagamentoId}',
      chamar: (ids) => comA(amb.http().get(`/v1/pedidos/${ids.pedidoPago}/pagamentos/${ids.pagamento}`)),
    },
    {
      rotulo: 'POST /pedidos/{id}/cancelamento',
      chamar: (ids) => comA(amb.http().post(`/v1/pedidos/${ids.pedidoAguardando}/cancelamento`)),
    },
    {
      rotulo: 'POST /pedidos/{id}/pagamentos',
      chamar: (ids) =>
        comA(amb.http().post(`/v1/pedidos/${ids.pedidoAguardando}/pagamentos`))
          .set('Idempotency-Key', randomUUID())
          .send({ forma: 'PIX' }),
    },
    {
      rotulo: 'PATCH /conta/enderecos/{id}',
      chamar: (ids) => comA(amb.http().patch(`/v1/conta/enderecos/${ids.endereco}`)).send({ apelido: 'Invasão' }),
    },
    { rotulo: 'DELETE /conta/enderecos/{id}', chamar: (ids) => comA(amb.http().delete(`/v1/conta/enderecos/${ids.endereco}`)) },
    {
      rotulo: 'POST /pedidos/revisao (Endereço de B)',
      chamar: (ids) => comA(amb.http().post('/v1/pedidos/revisao')).send({ enderecoEntregaId: ids.endereco, formaPagamento: 'PIX' }),
    },
    {
      rotulo: 'PATCH /carrinho/itens/{produtoId}',
      chamar: (ids) => comA(amb.http().patch(`/v1/carrinho/itens/${ids.produtoNoCarrinho}`)).send({ quantidade: 5 }),
    },
    {
      rotulo: 'DELETE /carrinho/itens/{produtoId}',
      chamar: (ids) => comA(amb.http().delete(`/v1/carrinho/itens/${ids.produtoNoCarrinho}`)),
    },
    {
      rotulo: 'DELETE /lista-desejos/itens/{produtoId}',
      chamar: (ids) => comA(amb.http().delete(`/v1/lista-desejos/itens/${ids.produtoNaLista}`)),
    },
    {
      rotulo: 'PATCH /avaliacoes/{id}',
      chamar: (ids) => comA(amb.http().patch(`/v1/avaliacoes/${ids.avaliacao}`)).send({ nota: 1, comentario: 'Alterado por outro' }),
    },
  ];

  it('passo 1: A com os ids de B recebe 403/404 idêntico ao de um id inexistente, e nada de B muda', async () => {
    const antes = await estadoDeB();
    const inexistentes: IdsDeB = {
      pedidoPago: randomUUID(),
      pagamento: randomUUID(),
      pedidoAguardando: randomUUID(),
      endereco: randomUUID(),
      produtoNoCarrinho: randomUUID(),
      produtoNaLista: randomUUID(),
      avaliacao: randomUUID(),
    };
    const observado: unknown[] = [];
    const esperado: unknown[] = [];
    for (const tentativa of tentativas) {
      const deB = resumo(await tentativa.chamar(idsDeB));
      const inexistente = resumo(await tentativa.chamar(inexistentes));
      observado.push({ rota: tentativa.rotulo, negado: [403, 404].includes(deB.status), resposta: deB });
      esperado.push({ rota: tentativa.rotulo, negado: true, resposta: inexistente });
    }
    expect(observado).toEqual(esperado);
    // Passo 2: todos os recursos de B continuam como estavam.
    expect(await estadoDeB()).toEqual(antes);
  }, 120_000);

  it('as leituras e a exportação LGPD de A, que não recebem id, não trazem nada de B', async () => {
    const antes = await estadoDeB();
    // A não tem Pedido, Carrinho, Lista nem Avaliação: nenhum id de B (nem os Produtos dele) pode aparecer.
    const marcasDeB = [b.id, b.email, cpfDeB, ...Object.values(idsDeB)];

    const exportacao = await comA(amb.http().post('/v1/conta/exportacao')).send({ senhaAtual: SENHA }).expect(200);
    const carrinho = await comA(amb.http().get('/v1/carrinho')).expect(200);
    const avaliacoes = await comA(amb.http().get('/v1/avaliacoes/minhas')).expect(200);
    const listaDesejos = await comA(amb.http().get('/v1/lista-desejos')).expect(200);
    const pedidos = await comA(amb.http().get('/v1/pedidos')).expect(200);
    const enderecos = await comA(amb.http().get('/v1/conta/enderecos')).expect(200);

    const vazamentos = (rotulo: string, resposta: Response) => {
      const texto = JSON.stringify(resposta.body);
      return { rotulo, vazou: marcasDeB.filter((marca) => texto.toLowerCase().includes(marca.toLowerCase())) };
    };
    expect(
      [
        vazamentos('exportação', exportacao),
        vazamentos('carrinho', carrinho),
        vazamentos('avaliações', avaliacoes),
        vazamentos('lista de desejos', listaDesejos),
        vazamentos('pedidos', pedidos),
        vazamentos('endereços', enderecos),
      ],
    ).toEqual(
      ['exportação', 'carrinho', 'avaliações', 'lista de desejos', 'pedidos', 'endereços'].map((rotulo) => ({ rotulo, vazou: [] })),
    );
    // A exportação de A não toca nas exportações de B.
    expect(await estadoDeB()).toEqual(antes);
  }, 60_000);
});
