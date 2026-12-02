/**
 * Gate do Marco 3 (plano 8.6): matriz das 36 transições de Status por papel contra o PostgreSQL real.
 * TC-SEG-03 passo 2 (docs/requisitos/casos-de-teste.md); RN-PED-08, RNF-ADQ-04.
 *
 * 1a. `transicionarPedido` para os 36 pares (origem, destino) x 4 papéis (144 combinações).
 * 1b. UPDATE direto de `status` para os 36 pares: o gatilho tg_pedidos_transicao.
 * 1c. As rotas HTTP que transicionam (cancelamento do Cliente e do Administrador, separação,
 *     expedição e entrega) em cada um dos 6 Status de origem, com cada papel humano.
 *
 * O oráculo é a tabela de RN-PED-08 (docs/regras-de-negocio.md) escrita aqui de novo, e não o mapa
 * do helper: o teste não pode só conferir o mapa contra ele mesmo.
 *
 * Os Pedidos nascem por INSERT direto já no Status de origem (o gatilho só atua em UPDATE), com as
 * colunas que os CHECK ck_pedidos_* exigem e um item do Produto da suíte (`inserirPedidoNoStatus`).
 * Em 1a e 1b cada combinação roda numa transação real da API (papel ecommerce_app) que é desfeita no fim, depois de conferir o estado
 * DENTRO dela: um "não escreveu" conferido após o rollback não provaria nada. Em 1c os Pedidos são
 * gravados de verdade, porque a API os lê em outra conexão.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { isDeepStrictEqual } from 'node:util';
import { DataSource, type EntityManager } from 'typeorm';
import { ProblemaException } from '../src/common/errors/problema.exception.js';
import { transicionarPedido, type PapelTransicao } from '../src/modules/pedidos/transicao-pedido.js';
import {
  AmbientePagamentos,
  carimbosDoStatus,
  type ClienteTeste,
  type ExecutorSql,
  inserirPedidoNoStatus,
  STATUS_PEDIDO,
  type StatusPedidoTeste,
} from './apoio-pagamentos.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

const PAPEIS: readonly PapelTransicao[] = ['CLIENTE', 'ADMINISTRADOR', 'OPERADOR_LOGISTICO', 'SISTEMA'];

/** RN-PED-08 por papel: as 11 triplas aceitas (mesmas de ck_historico_transicao). */
const TRIPLAS_ACEITAS: ReadonlySet<string> = new Set([
  'AGUARDANDO_PAGAMENTO>PAGO>SISTEMA',
  'AGUARDANDO_PAGAMENTO>CANCELADO>CLIENTE',
  'AGUARDANDO_PAGAMENTO>CANCELADO>ADMINISTRADOR',
  'AGUARDANDO_PAGAMENTO>CANCELADO>SISTEMA',
  'PAGO>EM_SEPARACAO>OPERADOR_LOGISTICO',
  'PAGO>CANCELADO>CLIENTE',
  'PAGO>CANCELADO>ADMINISTRADOR',
  'EM_SEPARACAO>CANCELADO>CLIENTE',
  'EM_SEPARACAO>CANCELADO>ADMINISTRADOR',
  'EM_SEPARACAO>ENVIADO>OPERADOR_LOGISTICO',
  'ENVIADO>ENTREGUE>OPERADOR_LOGISTICO',
]);

/** RN-PED-08 em nível de Status: as 7 transições que o gatilho aceita. */
const PARES_ACEITOS: ReadonlySet<string> = new Set([
  'AGUARDANDO_PAGAMENTO>PAGO',
  'AGUARDANDO_PAGAMENTO>CANCELADO',
  'PAGO>EM_SEPARACAO',
  'PAGO>CANCELADO',
  'EM_SEPARACAO>CANCELADO',
  'EM_SEPARACAO>ENVIADO',
  'ENVIADO>ENTREGUE',
]);

const PARES: ReadonlyArray<readonly [StatusPedidoTeste, StatusPedidoTeste]> = STATUS_PEDIDO.flatMap((de) =>
  STATUS_PEDIDO.map((para) => [de, para] as const),
);

const OBSERVACAO = 'Motivo da matriz de transições';
const ENVIO = { transportadora: 'CORREIOS', codigoRastreio: 'BR123456789BR' } as const;
const SQLSTATE_GATILHO = '23514'; // check_violation, do RAISE de validar_transicao_pedido()

type PapelHumano = Exclude<PapelTransicao, 'SISTEMA'>;

interface LinhaHistorico {
  status_anterior: string | null;
  status_novo: string;
  autor_id: string | null;
  autor_papel: string;
}

interface EventoStatus {
  tipo: string;
  pedidoId: string;
  statusAnterior: string;
  statusNovo: string;
}

interface Retrato {
  pedido: Record<string, unknown>;
  historico: LinhaHistorico[];
  outbox: EventoStatus[];
}

/** Desfaz a transação de propósito, depois que o callback conferiu o que queria. */
class Desfazer extends Error {}

async function emTransacaoDesfeita<T>(banco: DataSource, fn: (m: EntityManager) => Promise<T>): Promise<T> {
  let saida: { valor: T } | undefined;
  try {
    await banco.transaction('READ COMMITTED', async (m) => {
      saida = { valor: await fn(m) };
      throw new Desfazer();
    });
  } catch (erro) {
    if (!(erro instanceof Desfazer)) throw erro;
  }
  if (!saida) throw new Error('Transação desfeita sem resultado.');
  return saida.valor;
}

/** Pedido, Histórico e eventos do outbox do Pedido, lidos por quem executa (dentro ou fora da transação). */
async function retratar(executor: ExecutorSql, pedidoId: string): Promise<Retrato> {
  const [pedido] = (await executor.query(
    `SELECT status, pago_em, enviado_em, entregue_em, cancelado_em, motivo_cancelamento, transportadora,
            codigo_rastreio, atualizado_em FROM pedidos WHERE id = $1`,
    [pedidoId],
  )) as Array<Record<string, unknown>>;
  const historico = (await executor.query(
    'SELECT status_anterior, status_novo, autor_id, autor_papel FROM historico_pedido WHERE pedido_id = $1 ORDER BY criado_em, id',
    [pedidoId],
  )) as LinhaHistorico[];
  const outbox = (await executor.query(
    `SELECT tipo, payload->>'pedidoId' AS "pedidoId", payload->>'statusAnterior' AS "statusAnterior",
            payload->>'statusNovo' AS "statusNovo" FROM outbox_eventos WHERE agregado_id = $1 ORDER BY sequencia`,
    [pedidoId],
  )) as EventoStatus[];
  return { pedido: pedido!, historico, outbox };
}

/** O que mudou entre dois retratos do mesmo Pedido. */
function diferenca(antes: Retrato, depois: Retrato) {
  return {
    statusFinal: depois.pedido.status,
    pedidoIgual: isDeepStrictEqual(antes.pedido, depois.pedido),
    historicoNovo: depois.historico.slice(antes.historico.length),
    outboxNovo: depois.outbox.slice(antes.outbox.length),
  };
}

function descreverErro(erro: unknown): string {
  if (erro instanceof ProblemaException) return `${erro.getStatus()} ${erro.codigo}`;
  return `erro inesperado: ${erro instanceof Error ? erro.message : String(erro)}`;
}

executar('Matriz das 36 transições de Status por papel (PostgreSQL)', () => {
  const amb = new AmbientePagamentos();
  let apiBanco: DataSource;
  let cliente: ClienteTeste;
  let autores: Record<PapelHumano, ClienteTeste>;
  /** Produto do item de cada Pedido inserido (nenhum Pedido de teste fica sem item). */
  let produto: string;

  beforeAll(async () => {
    await amb.iniciar();
    // Mesma conexão (papel ecommerce_app) que a API usa em produção.
    apiBanco = amb.app.get(DataSource);
    cliente = await amb.criarCliente('matriz');
    autores = {
      CLIENTE: cliente,
      ADMINISTRADOR: await amb.criarUsuarioInternoAutenticado('ADMINISTRADOR', 'matriz'),
      OPERADOR_LOGISTICO: await amb.criarUsuarioInternoAutenticado('OPERADOR_LOGISTICO', 'matriz'),
    };
    produto = await amb.produtoDosPedidos();
  }, 60_000);

  afterAll(() => amb.encerrar(), 60_000);

  function autorDe(papel: PapelTransicao): string | null {
    return papel === 'SISTEMA' ? null : autores[papel].id;
  }

  it('1a transicionarPedido: das 144 combinações, só as 11 triplas de RN-PED-08 mudam o Pedido', async () => {
    const observado: unknown[] = [];
    const esperado: unknown[] = [];
    const contagem = { aceitas: 0, recusadas: 0, iguais: 0 };

    for (const [de, para] of PARES) {
      for (const papel of PAPEIS) {
        const combinacao = `${de}>${para}>${papel}`;
        const { pedidoId, ...r } = await emTransacaoDesfeita(apiBanco, async (m) => {
          const id = await inserirPedidoNoStatus(m, cliente.id, de, produto);
          const antes = await retratar(m, id);
          let resultado: string;
          try {
            const saida = await transicionarPedido(m, {
              pedidoId: id,
              para,
              ator: { papel, usuarioId: autorDe(papel) },
              observacao: OBSERVACAO,
              envio: ENVIO,
            });
            resultado = saida.mudou ? `mudou de ${saida.de}` : `igual em ${saida.pedido.status}`;
          } catch (erro) {
            resultado = descreverErro(erro);
          }
          return { pedidoId: id, resultado, ...diferenca(antes, await retratar(m, id)) };
        });
        observado.push({ combinacao, ...r });

        if (de === para) {
          // O helper confere "já está no destino" antes do papel: igual para os 4 papéis, sem escrita.
          contagem.iguais++;
          esperado.push({
            combinacao,
            resultado: `igual em ${de}`,
            statusFinal: de,
            pedidoIgual: true,
            historicoNovo: [],
            outboxNovo: [],
          });
        } else if (TRIPLAS_ACEITAS.has(combinacao)) {
          contagem.aceitas++;
          esperado.push({
            combinacao,
            resultado: `mudou de ${de}`,
            statusFinal: para,
            pedidoIgual: false,
            historicoNovo: [{ status_anterior: de, status_novo: para, autor_id: autorDe(papel), autor_papel: papel }],
            outboxNovo: [{ tipo: 'PEDIDO_STATUS_ALTERADO', pedidoId, statusAnterior: de, statusNovo: para }],
          });
        } else {
          contagem.recusadas++;
          esperado.push({
            combinacao,
            resultado: '409 TRANSICAO_INVALIDA',
            statusFinal: de,
            pedidoIgual: true,
            historicoNovo: [],
            outboxNovo: [],
          });
        }
      }
    }

    expect(contagem).toEqual({ aceitas: 11, recusadas: 109, iguais: 24 });
    expect(observado).toEqual(esperado);
  }, 180_000);

  it('1b gatilho tg_pedidos_transicao: aceita as 7 transições de Status e recusa as outras 23 com o SQLSTATE dele', async () => {
    const observado: unknown[] = [];
    const esperado: unknown[] = [];
    const contagem = { aceitas: 0, recusadas: 0, iguais: 0 };

    for (const [de, para] of PARES) {
      const par = `${de}>${para}`;
      const r = await emTransacaoDesfeita(apiBanco, async (m) => {
        const pedidoId = await inserirPedidoNoStatus(m, cliente.id, de, produto);
        try {
          // Todas as colunas de carimbo vão ao valor do destino: nenhum CHECK ck_pedidos_* falha, então
          // uma recusa só pode vir do gatilho (BEFORE UPDATE, que ainda roda antes dos CHECK).
          await m.query(
            `UPDATE pedidos SET status = $2::status_pedido, pago_em = $3, enviado_em = $4, entregue_em = $5,
                    cancelado_em = $6, motivo_cancelamento = $7, transportadora = $8, codigo_rastreio = $9
              WHERE id = $1`,
            [pedidoId, para, ...carimbosDoStatus(para)],
          );
          const [linha] = (await m.query('SELECT status FROM pedidos WHERE id = $1', [pedidoId])) as Array<{
            status: string;
          }>;
          return { resultado: 'aceito', statusFinal: linha!.status };
        } catch (erro) {
          // QueryFailedError copia os campos do erro do node-pg (code, constraint) e guarda o original.
          const pg = erro as { code?: string; constraint?: string; message?: string; driverError?: { message?: string } };
          return {
            resultado: 'recusado',
            sqlstate: pg.code ?? null,
            constraint: pg.constraint ?? null,
            mensagem: pg.driverError?.message ?? pg.message ?? String(erro),
          };
        }
      });
      observado.push({ par, ...r });

      if (de === para) {
        // WHEN (OLD.status IS DISTINCT FROM NEW.status): o gatilho nem dispara e o UPDATE passa.
        contagem.iguais++;
        esperado.push({ par, resultado: 'aceito', statusFinal: para });
      } else if (PARES_ACEITOS.has(par)) {
        contagem.aceitas++;
        esperado.push({ par, resultado: 'aceito', statusFinal: para });
      } else {
        // Sem `constraint`: o 23514 vem do RAISE do gatilho, não de um CHECK.
        contagem.recusadas++;
        esperado.push({
          par,
          resultado: 'recusado',
          sqlstate: SQLSTATE_GATILHO,
          constraint: null,
          mensagem: `Transição de Pedido inválida: ${de} para ${para}`,
        });
      }
    }

    expect(contagem).toEqual({ aceitas: 7, recusadas: 23, iguais: 6 });
    expect(observado).toEqual(esperado);
  }, 120_000);

  it('1c rotas HTTP: cancelamento (Cliente e Administrador), separação, expedição e entrega em cada Status de origem, por papel', async () => {
    interface Rota {
      nome: string;
      papel: PapelHumano;
      destino: StatusPedidoTeste;
      /** Repetir sobre um Pedido já no destino devolve 200 sem efeitos (UC-COM-06 4b, UC-LOG-04 6a). */
      idempotente: boolean;
      chamar: (auth: string, pedidoId: string) => ReturnType<ReturnType<typeof amb.http>['post']>;
    }
    const ROTAS: Rota[] = [
      {
        nome: 'cancelarMeuPedido',
        papel: 'CLIENTE',
        destino: 'CANCELADO',
        idempotente: true,
        chamar: (auth, id) => amb.http().post(`/v1/pedidos/${id}/cancelamento`).set('Authorization', auth).send(),
      },
      {
        nome: 'adminCancelarPedido',
        papel: 'ADMINISTRADOR',
        destino: 'CANCELADO',
        idempotente: true,
        chamar: (auth, id) =>
          amb.http().post(`/v1/admin/pedidos/${id}/cancelamento`).set('Authorization', auth).send({ motivo: OBSERVACAO }),
      },
      {
        // Já Em Separação é 409 (UC-LOG-01 6a), e não 200: não é idempotente.
        nome: 'operacaoIniciarSeparacao',
        papel: 'OPERADOR_LOGISTICO',
        destino: 'EM_SEPARACAO',
        idempotente: false,
        chamar: (auth, id) => amb.http().post(`/v1/operacao/pedidos/${id}/separacao`).set('Authorization', auth).send(),
      },
      {
        // Já Enviado é 409 (UC-LOG-03 4c, D-62).
        nome: 'operacaoExpedirPedido',
        papel: 'OPERADOR_LOGISTICO',
        destino: 'ENVIADO',
        idempotente: false,
        chamar: (auth, id) =>
          amb.http().post(`/v1/operacao/pedidos/${id}/expedicao`).set('Authorization', auth).send(ENVIO),
      },
      {
        nome: 'operacaoConfirmarEntrega',
        papel: 'OPERADOR_LOGISTICO',
        destino: 'ENTREGUE',
        idempotente: true,
        chamar: (auth, id) => amb.http().post(`/v1/operacao/pedidos/${id}/entrega`).set('Authorization', auth).send(),
      },
    ];
    const HUMANOS: readonly PapelHumano[] = ['CLIENTE', 'ADMINISTRADOR', 'OPERADOR_LOGISTICO'];

    const observado: unknown[] = [];
    const esperado: unknown[] = [];
    const contagem = { chamadas: 0, aceitas: 0, idempotentes: 0, recusadas409: 0, negadas403: 0 };

    for (const rota of ROTAS) {
      for (const de of STATUS_PEDIDO) {
        const caso = `${rota.nome} em ${de}`;
        // Pedido do Cliente que chama, para o 404 de Pedido alheio não esconder a matriz.
        const pedidoId = await inserirPedidoNoStatus(amb.banco, cliente.id, de, produto);
        const antes = await retratar(amb.banco, pedidoId);

        // Papéis trocados primeiro: 403 sem tocar no Pedido.
        const respostas: Record<string, string> = {};
        for (const papel of HUMANOS) {
          if (papel === rota.papel) continue;
          const resposta = await rota.chamar(autores[papel].auth, pedidoId);
          respostas[papel] = `${resposta.status} ${String(resposta.body?.codigo ?? '')}`;
          contagem.chamadas++;
          contagem.negadas403++;
        }
        const resposta = await rota.chamar(autores[rota.papel].auth, pedidoId);
        // Sucesso devolve o detalhe do Pedido (status); erro devolve o Problem Details (codigo).
        respostas[rota.papel] = `${resposta.status} ${String(resposta.body?.codigo ?? resposta.body?.status ?? '')}`;
        contagem.chamadas++;
        observado.push({ caso, respostas, ...diferenca(antes, await retratar(amb.banco, pedidoId)) });

        const negadas = Object.fromEntries(
          HUMANOS.filter((p) => p !== rota.papel).map((p) => [p, '403 ACESSO_NEGADO']),
        );
        const semMudanca = { statusFinal: de, pedidoIgual: true, historicoNovo: [], outboxNovo: [] };
        if (de !== rota.destino && TRIPLAS_ACEITAS.has(`${de}>${rota.destino}>${rota.papel}`)) {
          contagem.aceitas++;
          esperado.push({
            caso,
            respostas: { ...negadas, [rota.papel]: `200 ${rota.destino}` },
            statusFinal: rota.destino,
            pedidoIgual: false,
            historicoNovo: [
              { status_anterior: de, status_novo: rota.destino, autor_id: autores[rota.papel].id, autor_papel: rota.papel },
            ],
            outboxNovo: [{ tipo: 'PEDIDO_STATUS_ALTERADO', pedidoId, statusAnterior: de, statusNovo: rota.destino }],
          });
        } else if (de === rota.destino && rota.idempotente) {
          contagem.idempotentes++;
          esperado.push({ caso, respostas: { ...negadas, [rota.papel]: `200 ${de}` }, ...semMudanca });
        } else {
          contagem.recusadas409++;
          esperado.push({ caso, respostas: { ...negadas, [rota.papel]: '409 TRANSICAO_INVALIDA' }, ...semMudanca });
        }
      }
    }

    // 5 rotas x 6 origens = 30 casos com o papel da rota (9 aceitos, 3 idempotentes, 18 recusados)
    // e 60 chamadas com os outros dois papéis humanos.
    expect(contagem).toEqual({ chamadas: 90, aceitas: 9, idempotentes: 3, recusadas409: 18, negadas403: 60 });
    expect(observado).toEqual(esperado);
  }, 180_000);
});
