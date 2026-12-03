/**
 * Aceite do Marco 4 (X6): Pedidos e Ocorrências no painel do Administrador, com PostgreSQL real.
 * TC-ADM-11 (filtros, atraso e detalhe completo) e TC-ADM-12 (resolução única de Ocorrência, inclusive
 * em corrida, e a decisão P1 do plano-m4: cancelamento com Ocorrência aberta).
 *
 * Banco compartilhado (decisão 10 do plano-m4): toda lista é filtrada pelo Cliente do teste, com nome
 * único. O relógio da API não é controlável: "Pago há 3 dias úteis" é simulado recuando `pago_em`
 * (e `criado_em`/`prazo_pagamento_em` juntos) por SQL. O resto passa pelas rotas reais.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { inicioDoAtraso } from '../src/common/tempo/dias-uteis.js';
import { AmbienteAdminOperacao } from './apoio-admin-operacao.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

executar('Pedidos e Ocorrências do Administrador (PostgreSQL)', () => {
  const amb = new AmbienteAdminOperacao();

  beforeAll(() => amb.iniciar(), 60_000);
  afterAll(() => amb.encerrar(), 120_000);

  type Resumo = {
    id: string;
    clienteId: string;
    atrasado: boolean;
    temOcorrenciaAberta: boolean;
    temEstornoComFalha: boolean;
    status: string;
  };

  async function listar(query: Record<string, string | number | boolean>): Promise<Resumo[]> {
    const resposta = await amb.ler(amb.adm1.auth, '/v1/admin/pedidos', { size: 50, ...query }).expect(200);
    return resposta.body.itens as Resumo[];
  }

  const ids = (itens: Array<{ id: string }>) => itens.map((i) => i.id).sort();

  it(
    'TC-ADM-11 filtra por Status, período, nome/e-mail/CPF, número, atraso e Ocorrência, e detalha o Pedido atrasado por inteiro',
    async () => {
      const produto = await amb.criarProduto('adm11', { estoque: 20 });
      const item = [{ produtoId: produto, quantidade: 1 }];
      const cliente = await amb.clienteCompra('adm11');
      // Todos os Clientes do apoio se chamam "Teste Pagamentos": nome único para a busca por nome.
      const nome = `Cliente Adm11 ${amb.sufixo}`;
      await amb.banco.query('UPDATE usuarios SET nome = $2 WHERE id = $1', [cliente.id, nome]);
      const [{ cpf }] = (await amb.banco.query('SELECT cpf FROM usuarios WHERE id = $1', [cliente.id])) as [{ cpf: string }];

      // Pedido atrasado: 1 Pagamento recusado e 1 aprovado, Ocorrência aberta e Pago há 3 dias úteis (SQL).
      const atrasado = await amb.pedidoRecusadoEPago(cliente, item);
      const ocorrencia = await amb.abrirOcorrencia(atrasado);
      const pagoEm = inicioDoAtraso(new Date(), 3);
      await amb.recuarPagamento(atrasado, pagoEm);
      // Outros Status do mesmo Cliente: Aguardando Pagamento e Cancelado pelo Administrador com Estorno FALHOU.
      const aguardando = await amb.pedidoAguardando(cliente, item);
      const cancelado = (await amb.pedidoPago(cliente, item)).id;
      await amb.cancelarComoAdmin(amb.adm1.auth, cancelado, 'Cancelado para o TC-ADM-11').expect(200);
      const estornoFalho = await amb.finalizarEstorno(cancelado, 'ESTORNO_FALHOU');

      const doCliente = { clienteBusca: cliente.email };
      const todos = await listar(doCliente);
      expect(ids(todos)).toEqual([aguardando, atrasado, cancelado].sort());
      expect(todos.every((p) => p.clienteId === cliente.id)).toBe(true);
      expect(todos.find((p) => p.id === cancelado)?.temEstornoComFalha).toBe(true);
      expect(todos.filter((p) => p.id !== cancelado).every((p) => !p.temEstornoComFalha)).toBe(true);
      expect(ids(await listar({ ...doCliente, estornoComFalha: true }))).toEqual([cancelado]);
      expect(ids(await listar({ ...doCliente, estornoComFalha: false }))).toEqual([aguardando, atrasado].sort());

      // Passo 1: cada filtro, sempre restrito ao Cliente do teste.
      expect(ids(await listar({ ...doCliente, status: 'PAGO' }))).toEqual([atrasado]);
      expect(ids(await listar({ ...doCliente, status: 'CANCELADO' }))).toEqual([cancelado]);
      expect(ids(await listar({ ...doCliente, status: 'AGUARDANDO_PAGAMENTO' }))).toEqual([aguardando]);
      const criadoEm = new Date(pagoEm.getTime() - 10 * 60_000);
      const periodo = {
        criadoDe: new Date(criadoEm.getTime() - 60_000).toISOString(),
        criadoAte: new Date(criadoEm.getTime() + 60_000).toISOString(),
      };
      expect(ids(await listar({ ...doCliente, ...periodo }))).toEqual([atrasado]);
      expect(ids(await listar({ clienteBusca: nome.toLowerCase() }))).toEqual([aguardando, atrasado, cancelado].sort());
      const cpfFormatado = `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`;
      const porCpf = await listar({ clienteBusca: cpfFormatado });
      expect(ids(porCpf)).toEqual([aguardando, atrasado, cancelado].sort());
      const numero = await amb.numero(atrasado);
      expect(ids(await listar({ numero }))).toEqual([atrasado]);
      expect(ids(await listar({ ...doCliente, numero: await amb.numero(aguardando) }))).toEqual([aguardando]);

      const atrasados = await listar({ ...doCliente, atrasado: true });
      expect(atrasados).toEqual([
        expect.objectContaining({ id: atrasado, status: 'PAGO', atrasado: true, temOcorrenciaAberta: true }),
      ]);
      expect(ids(await listar({ ...doCliente, atrasado: false }))).toEqual([aguardando, cancelado].sort());
      expect(ids(await listar({ ...doCliente, ocorrenciaAberta: true }))).toEqual([atrasado]);
      const invalido = await amb.ler(amb.adm1.auth, '/v1/admin/pedidos', { atrasado: 'talvez' }).expect(400);
      expect(invalido.body.codigo).toBe('VALIDACAO_ENTRADA');

      // Passo 2: detalhe completo do atrasado.
      const detalhe = await amb.ler(amb.adm1.auth, `/v1/admin/pedidos/${atrasado}`).expect(200);
      expect(detalhe.body).toMatchObject({
        id: atrasado,
        numero,
        status: 'PAGO',
        atrasado: true,
        totalCentavos: await amb.totalPedido(atrasado),
        pagoEm: pagoEm.toISOString(),
        cliente: { id: cliente.id, nome, email: cliente.email, anonimizado: false },
        enderecoEntrega: {
          destinatario: 'Cliente Pedidos',
          cep: '60000000',
          logradouro: 'Rua Teste',
          numero: '123',
          bairro: 'Centro',
          cidade: 'Fortaleza',
          uf: 'CE',
        },
        estornos: [],
      });
      expect(detalhe.body.itens).toEqual([expect.objectContaining({ produtoId: produto, quantidade: 1 })]);
      expect((detalhe.body.pagamentos as Array<{ status: string }>).map((p) => p.status).sort()).toEqual([
        'APROVADO',
        'RECUSADO',
      ]);
      expect(detalhe.body.historico).toEqual(
        expect.arrayContaining([expect.objectContaining({ statusAnterior: 'AGUARDANDO_PAGAMENTO', statusNovo: 'PAGO' })]),
      );
      expect(detalhe.body.ocorrencias).toEqual([
        expect.objectContaining({ id: ocorrencia, status: 'ABERTA', tipo: 'AVARIA', resolucao: null, abertaPorId: amb.operador.id }),
      ]);

      // Estornos com falha também aparecem no detalhe (D-57).
      const comFalha = await amb.ler(amb.adm1.auth, `/v1/admin/pedidos/${cancelado}`).expect(200);
      expect(comFalha.body).toMatchObject({
        status: 'CANCELADO',
        motivoCancelamento: 'Cancelado para o TC-ADM-11',
        atrasado: false,
      });
      expect(comFalha.body.estornos).toEqual([
        expect.objectContaining({ id: estornoFalho, status: 'FALHOU', valorCentavos: await amb.totalPedido(cancelado) }),
      ]);

      const inexistente = await amb.ler(amb.adm1.auth, `/v1/admin/pedidos/${randomUUID()}`).expect(404);
      expect(inexistente.body.codigo).toBe('RECURSO_NAO_ENCONTRADO');
    },
    180_000,
  );

  it(
    'TC-ADM-12 libera com observação (destrava a expedição), recusa a 2ª resolução com a decisão de A1 e cancela com devolução de Estoque/Cupom e Estorno',
    async () => {
      const produto1 = await amb.criarProduto('adm12-p1', { estoque: 10 });
      const produto2 = await amb.criarProduto('adm12-p2', { estoque: 10 });
      const cupom = await amb.criarCupom('adm12', { tipo: 'VALOR_FIXO', valorCentavos: 1000 });
      const c1 = await amb.clienteCompra('adm12-c1');
      const c2 = await amb.clienteCompra('adm12-c2');
      const p1 = (await amb.pedidoEmSeparacao(c1, [{ produtoId: produto1, quantidade: 1 }])).id;
      const o1 = await amb.abrirOcorrencia(p1);
      const p2 = (await amb.pedidoPagoNoCartao(c2, [{ produtoId: produto2, quantidade: 2 }], cupom.codigo)).id;
      const o2 = await amb.abrirOcorrencia(p2, 'Produto nao encontrado na prateleira');
      expect(await amb.estoque(produto2)).toBe(8);
      expect(await amb.contar('SELECT usos AS n FROM cupons WHERE id = $1', [cupom.id])).toBe(1);

      // Passo 1: sem observação (ausente, vazia ou só espaços) é 400 e nada muda.
      for (const corpo of [
        { resolucao: 'SEPARACAO_LIBERADA' },
        { resolucao: 'SEPARACAO_LIBERADA', observacao: '' },
        { resolucao: 'SEPARACAO_LIBERADA', observacao: '     ' },
      ]) {
        const recusa = await amb.resolverOcorrencia(amb.adm1.auth, o1, corpo).expect(400);
        expect(recusa.body.codigo).toBe('VALIDACAO_ENTRADA');
      }
      expect(await amb.contar("SELECT count(*) AS n FROM ocorrencias WHERE id = $1 AND status = 'ABERTA'", [o1])).toBe(1);
      const travado = await amb.expedir(amb.operador.auth, p1).expect(409);
      expect(travado.body.codigo).toBe('PEDIDO_COM_OCORRENCIA_ABERTA');

      const liberada = await amb
        .resolverOcorrencia(amb.adm1.auth, o1, { resolucao: 'SEPARACAO_LIBERADA', observacao: 'Estoque conferido' })
        .expect(200);
      expect(liberada.body).toMatchObject({
        id: o1,
        pedidoId: p1,
        status: 'RESOLVIDA',
        resolucao: 'SEPARACAO_LIBERADA',
        observacaoResolucao: 'Estoque conferido',
        resolvidaPorId: amb.adm1.id,
        resolvidaEm: expect.any(String),
      });
      expect(await amb.statusPedido(p1)).toBe('EM_SEPARACAO');
      expect(
        await amb.banco.query(
          `SELECT status_anterior, status_novo, autor_id, autor_papel, observacao FROM historico_pedido
            WHERE pedido_id = $1 AND observacao = 'Estoque conferido'`,
          [p1],
        ),
      ).toEqual([
        {
          status_anterior: 'EM_SEPARACAO',
          status_novo: 'EM_SEPARACAO',
          autor_id: amb.adm1.id,
          autor_papel: 'ADMINISTRADOR',
          observacao: 'Estoque conferido',
        },
      ]);

      // Passo 2: A2 tenta de novo e recebe a decisão já tomada por A1.
      const segunda = await amb
        .resolverOcorrencia(amb.adm2.auth, o1, { resolucao: 'PEDIDO_CANCELADO', observacao: 'Cancelar por garantia' })
        .expect(409);
      expect(segunda.body).toMatchObject({
        codigo: 'OCORRENCIA_JA_RESOLVIDA',
        resolucao: 'SEPARACAO_LIBERADA',
        resolvidaEm: liberada.body.resolvidaEm,
      });
      expect(await amb.statusPedido(p1)).toBe('EM_SEPARACAO');
      expect(await amb.auditoria('ocorrencias', o1)).toEqual([{ acao: 'ALTERACAO', autor_id: amb.adm1.id }]);
      // P1 destravado: a expedição passa.
      await amb.expedir(amb.operador.auth, p1).expect(200);

      // Passo 3: cancelar o Pedido resolve O2 e devolve Estoque, Cupom e Pagamento (Estorno SOLICITADO).
      const cancelada = await amb
        .resolverOcorrencia(amb.adm1.auth, o2, { resolucao: 'PEDIDO_CANCELADO', observacao: 'Ruptura física' })
        .expect(200);
      expect(cancelada.body).toMatchObject({
        id: o2,
        status: 'RESOLVIDA',
        resolucao: 'PEDIDO_CANCELADO',
        observacaoResolucao: 'Ruptura física',
        resolvidaPorId: amb.adm1.id,
      });
      expect(await amb.statusPedido(p2)).toBe('CANCELADO');
      const [pedido2] = (await amb.banco.query('SELECT motivo_cancelamento FROM pedidos WHERE id = $1', [p2])) as [
        { motivo_cancelamento: string },
      ];
      expect(pedido2.motivo_cancelamento).toBe('Ruptura física');
      expect(await amb.estoque(produto2)).toBe(10);
      const [saldo] = await amb.saldos([produto2]);
      expect(saldo!.soma).toBe(saldo!.estoque);
      expect(
        await amb.contar(
          "SELECT count(*) AS n FROM movimentacoes_estoque WHERE pedido_id = $1 AND tipo = 'DEVOLUCAO' AND quantidade = 2",
          [p2],
        ),
      ).toBe(1);
      expect(await amb.contar('SELECT usos AS n FROM cupons WHERE id = $1', [cupom.id])).toBe(0);
      expect(
        await amb.contar('SELECT count(*) AS n FROM usos_cupom WHERE pedido_id = $1 AND devolvido_em IS NOT NULL', [p2]),
      ).toBe(1);
      expect(await amb.estornosDoPedido(p2)).toEqual([
        expect.objectContaining({
          status: 'SOLICITADO',
          valor_centavos: await amb.totalPedido(p2),
          motivo: 'Ruptura física',
          solicitado_por_id: amb.adm1.id,
        }),
      ]);
      expect(await amb.auditoria('ocorrencias', o2)).toEqual([{ acao: 'ALTERACAO', autor_id: amb.adm1.id }]);
      expect(await amb.auditoria('pedidos', p2)).toEqual([{ acao: 'ALTERACAO', autor_id: amb.adm1.id }]);
    },
    180_000,
  );

  it(
    'TC-ADM-12 corrida: A1 libera e A2 cancela a mesma Ocorrência ao mesmo tempo; exatamente uma decisão vence',
    async () => {
      const produto = await amb.criarProduto('adm12-corrida', { estoque: 10 });
      const cliente = await amb.clienteCompra('adm12-corrida');
      const pedido = (await amb.pedidoPago(cliente, [{ produtoId: produto, quantidade: 1 }])).id;
      const ocorrencia = await amb.abrirOcorrencia(pedido);

      const respostas: Response[] = await Promise.all([
        amb.resolverOcorrencia(amb.adm1.auth, ocorrencia, { resolucao: 'SEPARACAO_LIBERADA', observacao: 'Liberado por A1' }),
        amb.resolverOcorrencia(amb.adm2.auth, ocorrencia, { resolucao: 'PEDIDO_CANCELADO', observacao: 'Cancelado por A2' }),
      ]);
      expect(respostas.map((r) => r.status).sort()).toEqual([200, 409]);
      const vencedora = respostas.find((r) => r.status === 200)!;
      const perdedora = respostas.find((r) => r.status === 409)!;
      expect(perdedora.body).toMatchObject({
        codigo: 'OCORRENCIA_JA_RESOLVIDA',
        resolucao: vencedora.body.resolucao,
        resolvidaEm: vencedora.body.resolvidaEm,
      });
      const autor = vencedora.body.resolucao === 'SEPARACAO_LIBERADA' ? amb.adm1.id : amb.adm2.id;
      expect(vencedora.body.resolvidaPorId).toBe(autor);
      expect(await amb.auditoria('ocorrencias', ocorrencia)).toEqual([{ acao: 'ALTERACAO', autor_id: autor }]);
      const cancelou = vencedora.body.resolucao === 'PEDIDO_CANCELADO';
      expect(await amb.statusPedido(pedido)).toBe(cancelou ? 'CANCELADO' : 'PAGO');
      expect(await amb.estornosDoPedido(pedido)).toHaveLength(cancelou ? 1 : 0);
      expect(
        await amb.contar("SELECT count(*) AS n FROM historico_pedido WHERE pedido_id = $1 AND autor_papel = 'ADMINISTRADOR'", [
          pedido,
        ]),
      ).toBe(1);
    },
    120_000,
  );

  it(
    'TC-ADM-12 decisão P1: o cancelamento pelo Administrador resolve a Ocorrência; após o cancelamento pelo Cliente, PEDIDO_CANCELADO só fecha a Ocorrência',
    async () => {
      const produto = await amb.criarProduto('adm12-p1dec', { estoque: 10 });
      const item = [{ produtoId: produto, quantidade: 1 }];
      const cliente = await amb.clienteCompra('adm12-p1dec');

      // Administrador cancela: a Ocorrência aberta vira PEDIDO_CANCELADO com o mesmo motivo, na mesma transação.
      const pelaAdmin = (await amb.pedidoPago(cliente, item)).id;
      const o4 = await amb.abrirOcorrencia(pelaAdmin);
      const motivo = 'Cliente desistiu por telefone';
      const cancelado = await amb.cancelarComoAdmin(amb.adm2.auth, pelaAdmin, motivo).expect(200);
      expect(cancelado.body.status).toBe('CANCELADO');
      expect(cancelado.body.ocorrencias).toEqual([
        expect.objectContaining({
          id: o4,
          status: 'RESOLVIDA',
          resolucao: 'PEDIDO_CANCELADO',
          observacaoResolucao: motivo,
          resolvidaPorId: amb.adm2.id,
        }),
      ]);
      expect(await amb.auditoria('ocorrencias', o4)).toEqual([{ acao: 'ALTERACAO', autor_id: amb.adm2.id }]);
      const repetida = await amb
        .resolverOcorrencia(amb.adm1.auth, o4, { resolucao: 'PEDIDO_CANCELADO', observacao: 'Tentativa tardia' })
        .expect(409);
      expect(repetida.body).toMatchObject({ codigo: 'OCORRENCIA_JA_RESOLVIDA', resolucao: 'PEDIDO_CANCELADO' });

      // Cliente cancela: a Ocorrência fica aberta, e o Administrador a fecha sem cancelar de novo.
      const peloCliente = (await amb.pedidoPago(cliente, item)).id;
      const o5 = await amb.abrirOcorrencia(peloCliente);
      await amb.cancelarComoCliente(cliente.auth, peloCliente).expect(200);
      expect(await amb.contar("SELECT count(*) AS n FROM ocorrencias WHERE id = $1 AND status = 'ABERTA'", [o5])).toBe(1);
      const estornosAntes = await amb.estornosDoPedido(peloCliente);
      expect(estornosAntes).toHaveLength(1);
      const fechada = await amb
        .resolverOcorrencia(amb.adm1.auth, o5, {
          resolucao: 'PEDIDO_CANCELADO',
          observacao: 'Pedido ja cancelado pelo Cliente',
        })
        .expect(200);
      expect(fechada.body).toMatchObject({ status: 'RESOLVIDA', resolucao: 'PEDIDO_CANCELADO', resolvidaPorId: amb.adm1.id });
      expect(await amb.statusPedido(peloCliente)).toBe('CANCELADO');
      expect(
        await amb.contar("SELECT count(*) AS n FROM historico_pedido WHERE pedido_id = $1 AND status_novo = 'CANCELADO'", [
          peloCliente,
        ]),
      ).toBe(1);
      expect((await amb.estornosDoPedido(peloCliente)).map((e) => e.id)).toEqual(estornosAntes.map((e) => e.id));
      expect(await amb.auditoria('pedidos', peloCliente)).toEqual([]);
      expect(await amb.auditoria('ocorrencias', o5)).toEqual([{ acao: 'ALTERACAO', autor_id: amb.adm1.id }]);
    },
    180_000,
  );
});
