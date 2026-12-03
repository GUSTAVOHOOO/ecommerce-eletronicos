import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { opcoesParcelamento } from '../src/modules/catalogo/parcelamento.js';
import { AmbientePagamentos } from './apoio-pagamentos.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

/** Cartões do Gateway Simulado (docs/guia-desenvolvimento.md 5.1). */
const APROVA = '4242424242424242';
const RECUSA = '4000000000000002';
const TIMEOUT_NA_PRIMEIRA = '4000000000000069';
/** CVV de 4 dígitos: reduz falso positivo na busca textual (uuids, timestamps). */
const CVV = '8427';

function cartao(numero: string) {
  return { numero, nomeTitular: 'Cliente Pagamentos', validadeMes: 12, validadeAno: 2030, cvv: CVV };
}

executar('Pagamentos (PostgreSQL)', () => {
  const amb = new AmbientePagamentos();

  beforeAll(async () => {
    await amb.iniciar();
  }, 30_000);

  afterAll(async () => {
    await amb.encerrar();
  });

  it('TC-PAG-02 cartão aprovado em 3x muda o Pedido para PAGO sem persistir número completo nem CVV', async () => {
    const cliente = await amb.criarCliente('pag02');
    const [config] = (await amb.banco.query(
      'SELECT parcela_minima_centavos FROM configuracoes_loja LIMIT 1',
    )) as Array<{ parcela_minima_centavos: string }>;
    const minimo = Number(config!.parcela_minima_centavos);
    const total = Math.max(60000, minimo * 4);
    expect(opcoesParcelamento(total, minimo).some((o) => o.parcelas === 3)).toBe(true);
    const pedido = await amb.criarPedido(cliente.id, 'CARTAO_CREDITO', { totalCentavos: total, parcelas: 3 });

    // Passo 1: número que falha no Luhn é recusado sem criar Pagamento.
    const luhn = await amb
      .criarPagamento(cliente.auth, pedido.id, {
        forma: 'CARTAO_CREDITO',
        parcelas: 3,
        cartao: cartao('4242424242424241'),
      })
      .expect(400);
    expect(luhn.body.codigo).toBe('VALIDACAO_ENTRADA');
    expect(JSON.stringify(luhn.body)).not.toContain('4242424242424241');
    expect(await amb.contar('SELECT count(*) AS n FROM pagamentos WHERE pedido_id = $1', [pedido.id])).toBe(0);

    // Passo 2: cartão de aprovação.
    const resposta = await amb
      .criarPagamento(cliente.auth, pedido.id, { forma: 'CARTAO_CREDITO', parcelas: 3, cartao: cartao(APROVA) })
      .expect(201);
    expect(resposta.body).toMatchObject({
      pedidoId: pedido.id,
      forma: 'CARTAO_CREDITO',
      status: 'APROVADO',
      valorCentavos: total,
      parcelas: 3,
      cartaoBandeira: 'VISA',
      cartaoUltimos4: '4242',
      aprovadoEm: expect.any(String),
    });
    const textoResposta = JSON.stringify(resposta.body);
    expect(textoResposta).not.toContain(APROVA);
    expect(textoResposta).not.toContain(CVV);
    expect(await amb.statusPedido(pedido.id)).toBe('PAGO');
    expect(
      await amb.banco.query(
        'SELECT status_anterior, status_novo, autor_id, autor_papel FROM historico_pedido WHERE pedido_id = $1',
        [pedido.id],
      ),
    ).toEqual([{ status_anterior: 'AGUARDANDO_PAGAMENTO', status_novo: 'PAGO', autor_id: null, autor_papel: 'SISTEMA' }]);
    const detalhe = await amb.http().get(`/v1/pedidos/${pedido.id}`).set('Authorization', cliente.auth).expect(200);
    expect(detalhe.body.status).toBe('PAGO');
    await amb.http().get(`/v1/pedidos/${pedido.id}/comprovante`).set('Authorization', cliente.auth).expect(200);

    // Passo 3: só bandeira e 4 últimos dígitos no banco.
    expect(
      await amb.banco.query('SELECT cartao_bandeira, cartao_ultimos4 FROM pagamentos WHERE pedido_id = $1', [pedido.id]),
    ).toEqual([{ cartao_bandeira: 'VISA', cartao_ultimos4: '4242' }]);
    // Número completo: em TODAS as linhas das tabelas (linha convertida em texto).
    for (const tabela of ['pagamentos', 'idempotency_keys', 'outbox_eventos', 'historico_pedido']) {
      expect([
        tabela,
        await amb.contar(`SELECT count(*) AS n FROM ${tabela} x WHERE x::text LIKE $1`, [`%${APROVA}%`]),
      ]).toEqual([tabela, 0]);
    }
    // CVV (e a chave "cvv"): nas linhas deste teste, com o CVV como token isolado.
    // Hífen e ponto não delimitam: grupos de uuid e microssegundos não dão falso positivo.
    const cvvIsolado = `(^|[^0-9A-Za-z.-])${CVV}([^0-9A-Za-z.-]|$)`;
    const linhasDoTeste: Array<[string, string, string]> = [
      ['pagamentos', 'pedido_id', pedido.id],
      ['idempotency_keys', 'usuario_id', cliente.id],
      ['outbox_eventos', 'agregado_id', pedido.id],
      ['historico_pedido', 'pedido_id', pedido.id],
    ];
    for (const [tabela, coluna, valor] of linhasDoTeste) {
      const linhas = await amb.contar(`SELECT count(*) AS n FROM ${tabela} x WHERE x.${coluna} = $1`, [valor]);
      expect([tabela, linhas]).toEqual([tabela, 1]);
      const vazamentos = await amb.contar(
        `SELECT count(*) AS n FROM ${tabela} x WHERE x.${coluna} = $1 AND (x::text ~ $2 OR x::text ILIKE '%cvv%')`,
        [valor, cvvIsolado],
      );
      expect([tabela, vazamentos]).toEqual([tabela, 0]);
    }
  });

  it('TC-PAG-04 timeout do gateway (503) e repetição com a mesma Idempotency-Key geram 1 Pagamento aprovado', async () => {
    const cliente = await amb.criarCliente('pag04');
    const pedido = await amb.criarPedido(cliente.id, 'CARTAO_CREDITO');
    const chave = randomUUID();
    const corpo = { forma: 'CARTAO_CREDITO', parcelas: 1, cartao: cartao(TIMEOUT_NA_PRIMEIRA) };

    const falha = await amb.criarPagamento(cliente.auth, pedido.id, corpo, chave).expect(503);
    expect(falha.body.codigo).toBe('GATEWAY_PAGAMENTO_INDISPONIVEL');
    expect(await amb.contar('SELECT count(*) AS n FROM pagamentos WHERE pedido_id = $1', [pedido.id])).toBe(0);
    expect(await amb.statusPedido(pedido.id)).toBe('AGUARDANDO_PAGAMENTO');

    const repeticao = await amb.criarPagamento(cliente.auth, pedido.id, corpo, chave).expect(201);
    expect(repeticao.headers['idempotency-key']).toBe(chave);
    expect(repeticao.body).toMatchObject({ status: 'APROVADO', cartaoUltimos4: '0069' });
    // Nova repetição devolve a resposta registrada, sem outra chamada ao gateway.
    const replay = await amb.criarPagamento(cliente.auth, pedido.id, corpo, chave).expect(201);
    expect(replay.body.id).toBe(repeticao.body.id);

    expect(
      await amb.banco.query('SELECT id, status FROM pagamentos WHERE pedido_id = $1', [pedido.id]),
    ).toEqual([{ id: repeticao.body.id, status: 'APROVADO' }]);
    expect(await amb.statusPedido(pedido.id)).toBe('PAGO');
    expect(
      await amb.contar("SELECT count(*) AS n FROM historico_pedido WHERE pedido_id = $1 AND status_novo = 'PAGO'", [
        pedido.id,
      ]),
    ).toBe(1);
  });

  it('TC-PAG-05 boleto vence no Prazo de Pagamento (3 dias corridos) e não troca de/para boleto', async () => {
    const cliente = await amb.criarCliente('pag05');
    const pedido = await amb.criarPedido(cliente.id, 'BOLETO');
    const [prazo] = (await amb.banco.query(
      "SELECT prazo_pagamento_em, prazo_pagamento_em - criado_em = interval '3 days' AS tres_dias FROM pedidos WHERE id = $1",
      [pedido.id],
    )) as Array<{ prazo_pagamento_em: Date; tres_dias: boolean }>;
    expect(prazo!.tres_dias).toBe(true);

    const boleto = await amb.criarPagamento(cliente.auth, pedido.id, { forma: 'BOLETO' }).expect(201);
    expect(boleto.body).toMatchObject({
      pedidoId: pedido.id,
      forma: 'BOLETO',
      status: 'PENDENTE',
      valorCentavos: pedido.totalCentavos,
      parcelas: 1,
      boletoLinhaDigitavel: expect.any(String),
      pixCopiaECola: null,
      cartaoUltimos4: null,
    });
    expect(new Date(boleto.body.expiraEm).toISOString()).toBe(new Date(prazo!.prazo_pagamento_em).toISOString());
    // O mesmo boleto em aberto é reaproveitado (RN-PAG-05).
    const outraVez = await amb.criarPagamento(cliente.auth, pedido.id, { forma: 'BOLETO' }).expect(201);
    expect(outraVez.body.id).toBe(boleto.body.id);

    // Passo 2: PIX ou cartão para o Pedido com boleto.
    const pix = await amb.criarPagamento(cliente.auth, pedido.id, { forma: 'PIX' }).expect(409);
    expect(pix.body.codigo).toBe('FORMA_PAGAMENTO_NAO_PERMITIDA');
    const comCartao = await amb
      .criarPagamento(cliente.auth, pedido.id, { forma: 'CARTAO_CREDITO', parcelas: 1, cartao: cartao(APROVA) })
      .expect(409);
    expect(comCartao.body.codigo).toBe('FORMA_PAGAMENTO_NAO_PERMITIDA');

    const lista = await amb.http().get(`/v1/pedidos/${pedido.id}/pagamentos`).set('Authorization', cliente.auth).expect(200);
    expect(lista.body.itens).toHaveLength(1);
    expect(lista.body.itens[0]).toMatchObject({ id: boleto.body.id, forma: 'BOLETO', status: 'PENDENTE' });

    // Passo 3: Pedido com cartão, recusado, não troca para boleto.
    const pedidoCartao = await amb.criarPedido(cliente.id, 'CARTAO_CREDITO');
    const recusado = await amb
      .criarPagamento(cliente.auth, pedidoCartao.id, { forma: 'CARTAO_CREDITO', parcelas: 1, cartao: cartao(RECUSA) })
      .expect(201);
    expect(recusado.body).toMatchObject({ status: 'RECUSADO', motivoRecusa: expect.any(String) });
    const paraBoleto = await amb.criarPagamento(cliente.auth, pedidoCartao.id, { forma: 'BOLETO' }).expect(409);
    expect(paraBoleto.body.codigo).toBe('FORMA_PAGAMENTO_NAO_PERMITIDA');
    expect(
      await amb.banco.query('SELECT forma, status FROM pagamentos WHERE pedido_id = $1', [pedidoCartao.id]),
    ).toEqual([{ forma: 'CARTAO_CREDITO', status: 'RECUSADO' }]);
    expect(await amb.statusPedido(pedidoCartao.id)).toBe('AGUARDANDO_PAGAMENTO');
  });

  it('lista e detalha as tentativas de Pagamento só para o titular do Pedido (listarPagamentosPedido, detalharPagamento)', async () => {
    const titular = await amb.criarCliente('consulta');
    const outro = await amb.criarCliente('outro');
    const pedido = await amb.criarPedido(titular.id, 'PIX');
    const criado = await amb.criarPagamento(titular.auth, pedido.id, { forma: 'PIX' }).expect(201);
    const pagamentoId: string = criado.body.id;
    const rotaLista = `/v1/pedidos/${pedido.id}/pagamentos`;
    const rotaDetalhe = `${rotaLista}/${pagamentoId}`;

    const lista = await amb.http().get(rotaLista).set('Authorization', titular.auth).expect(200);
    expect(lista.body).toEqual({ itens: [criado.body] });
    const detalhe = await amb.http().get(rotaDetalhe).set('Authorization', titular.auth).expect(200);
    expect(detalhe.body).toEqual(criado.body);
    expect(detalhe.body).toMatchObject({ forma: 'PIX', status: 'PENDENTE', pixCopiaECola: expect.any(String) });

    await amb.http().get(rotaLista).expect(401);
    const listaOutro = await amb.http().get(rotaLista).set('Authorization', outro.auth).expect(404);
    expect(listaOutro.body.codigo).toBe('RECURSO_NAO_ENCONTRADO');
    const detalheOutro = await amb.http().get(rotaDetalhe).set('Authorization', outro.auth).expect(404);
    expect(detalheOutro.body.codigo).toBe('RECURSO_NAO_ENCONTRADO');
    await amb.http().get(`${rotaLista}/${randomUUID()}`).set('Authorization', titular.auth).expect(404);
    await amb.http().get(`/v1/pedidos/${randomUUID()}/pagamentos`).set('Authorization', titular.auth).expect(404);
  });
});
