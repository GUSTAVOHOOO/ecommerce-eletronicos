/**
 * Apoio dos e2e de aceite do Marco 4 (X6): Pedidos admin, Ocorrências, Painel, Moderação e LGPD.
 * Não é um spec: o jest-e2e só executa arquivos `*.e2e-spec.ts`.
 *
 * Estende o ambiente de Logística (Operadores, Pedidos pelas rotas reais) com dois Administradores
 * autenticados (A1 e A2, TC-ADM-12) e atalhos das rotas `/v1/admin/*` e da LGPD.
 *
 * Limpeza: os Administradores saem por `removerUsuariosDeTeste`, que só desativa quem é autor de
 * `auditoria` (e, por isso, de Histórico, Ocorrência resolvida, Estorno ou ocultação) e apaga os demais.
 * Clientes ficam no banco como nas outras suítes de Pedido (Pedidos e Histórico os prendem por FK).
 */
import { randomInt } from 'node:crypto';
import { cpfValido } from '../src/modules/auth/cpf.js';
import { AmbienteLogistica, CARTAO_APROVA } from './apoio-logistica.js';
import type { ClienteTeste } from './apoio-pagamentos.js';
import type { ClienteCompra, ItemCarrinhoTeste } from './apoio-pedidos.js';
import { removerUsuariosDeTeste } from './apoio-usuarios.js';

/** Cartão recusado pelo Gateway Simulado (docs/guia-desenvolvimento.md 5.1). */
export const CARTAO_RECUSA = '4000000000000002';

/** CPF com dígitos verificadores válidos (RN-CON-02), aleatório: o cadastro pela API o exige. */
export function gerarCpfValido(): string {
  for (;;) {
    const base = String(randomInt(100_000_000, 1_000_000_000));
    for (let dv = 0; dv < 100; dv++) {
      const cpf = `${base}${String(dv).padStart(2, '0')}`;
      if (cpfValido(cpf)) return cpf;
    }
  }
}

export function cartao(numero: string) {
  return { numero, nomeTitular: 'Cliente Admin', validadeMes: 12, validadeAno: 2030, cvv: '8427' };
}

export class AmbienteAdminOperacao extends AmbienteLogistica {
  /** Administradores A1 e A2 já autenticados. */
  adm1!: ClienteTeste;
  adm2!: ClienteTeste;

  override async iniciar(): Promise<void> {
    await super.iniciar();
    this.adm1 = await this.criarUsuarioInternoAutenticado('ADMINISTRADOR', `x6-a1-${this.sufixo}`);
    this.adm2 = await this.criarUsuarioInternoAutenticado('ADMINISTRADOR', `x6-a2-${this.sufixo}`);
  }

  /**
   * Antes de fechar, ainda com a app no ar: os Administradores saem por `removerUsuariosDeTeste`. Uma
   * falha nessa limpeza não pode pendurar o Jest: a app e as conexões fecham no `finally`.
   */
  override async encerrar(): Promise<void> {
    try {
      if (this.banco?.isInitialized) {
        const ids = [this.adm1?.id, this.adm2?.id].filter((id): id is string => !!id);
        // Sessões e chaves antes: o Administrador que só leu é apagado de verdade.
        await this.banco.query('DELETE FROM tokens_renovacao WHERE usuario_id = ANY($1::uuid[])', [ids]);
        await this.banco.query('DELETE FROM idempotency_keys WHERE usuario_id = ANY($1::uuid[])', [ids]);
        await removerUsuariosDeTeste(this.banco, ids);
      }
    } finally {
      await this.fecharMesmoComFalha();
    }
  }

  /**
   * `super.encerrar()` (limpeza do AmbientePedidos e do AmbientePagamentos); se ela falhar, fecha a app
   * e o banco mesmo assim (esta suíte não abre instâncias extras) e devolve o erro original.
   */
  private async fecharMesmoComFalha(): Promise<void> {
    try {
      await super.encerrar();
    } catch (erro) {
      await this.app?.close().catch(() => undefined);
      if (this.banco?.isInitialized) await this.banco.destroy().catch(() => undefined);
      throw erro;
    }
  }

  /** GET autenticado. */
  ler(auth: string, caminho: string, query: Record<string, string | number | boolean> = {}) {
    return this.http().get(caminho).query(query).set('Authorization', auth);
  }

  /** POST /v1/admin/ocorrencias/:id/resolucao */
  resolverOcorrencia(auth: string, ocorrenciaId: string, corpo: object) {
    return this.http().post(`/v1/admin/ocorrencias/${ocorrenciaId}/resolucao`).set('Authorization', auth).send(corpo);
  }

  /** POST /v1/admin/pedidos/:id/cancelamento */
  cancelarComoAdmin(auth: string, pedidoId: string, motivo: string) {
    return this.http().post(`/v1/admin/pedidos/${pedidoId}/cancelamento`).set('Authorization', auth).send({ motivo });
  }

  /** Abre Ocorrência (AVARIA) pelo Operador O1 e devolve o id. */
  async abrirOcorrencia(pedidoId: string, descricao = 'Caixa violada na separacao'): Promise<string> {
    const resposta = await this.registrarOcorrencia(this.operador.auth, pedidoId, { tipo: 'AVARIA', descricao }).expect(201);
    return resposta.body.id as string;
  }

  /**
   * Pedido no cartão pelas rotas reais com duas tentativas de Pagamento: a 1ª recusada (cartão 4000…0002)
   * e a 2ª aprovada (4242…). Termina Pago.
   */
  async pedidoRecusadoEPago(cliente: ClienteCompra, itens: ItemCarrinhoTeste[]): Promise<string> {
    const pedidoId = await this.pedidoAguardando(cliente, itens);
    const recusado = await this.criarPagamento(cliente.auth, pedidoId, {
      forma: 'CARTAO_CREDITO',
      parcelas: 1,
      cartao: cartao(CARTAO_RECUSA),
    }).expect(201);
    if (recusado.body.status !== 'RECUSADO') throw new Error(`Pagamento não recusado: ${String(recusado.body.status)}`);
    const aprovado = await this.criarPagamento(cliente.auth, pedidoId, {
      forma: 'CARTAO_CREDITO',
      parcelas: 1,
      cartao: cartao(CARTAO_APROVA),
    }).expect(201);
    if (aprovado.body.status !== 'APROVADO') throw new Error(`Pagamento não aprovado: ${String(aprovado.body.status)}`);
    return pedidoId;
  }

  /** Pedido no cartão criado pelas rotas reais (revisão no serviço, POST /v1/pedidos), sem Pagamento. */
  async pedidoAguardando(cliente: ClienteCompra, itens: ItemCarrinhoTeste[]): Promise<string> {
    await this.banco.query(
      'DELETE FROM itens_carrinho WHERE carrinho_id IN (SELECT id FROM carrinhos WHERE cliente_id = $1)',
      [cliente.id],
    );
    await this.encherCarrinho(cliente.id, itens);
    const entrada = { enderecoEntregaId: cliente.enderecoId, formaPagamento: 'CARTAO_CREDITO' as const, parcelas: 1 };
    const revisaoHash = await this.revisaoHash(cliente.id, entrada);
    const criado = await this.criarPedidoHttp(cliente.auth, { ...entrada, revisaoHash }).expect(201);
    return criado.body.id as string;
  }

  /**
   * Simula, por SQL, um Pagamento feito no instante `pagoEm` (o relógio da API não é controlável):
   * `criado_em` recua para 10 minutos antes e o Prazo de Pagamento acompanha (ck_pedidos_prazo).
   */
  async recuarPagamento(pedidoId: string, pagoEm: Date): Promise<void> {
    await this.banco.query(
      `UPDATE pedidos SET pago_em = $2::timestamptz, criado_em = $2::timestamptz - interval '10 minutes',
              prazo_pagamento_em = $2::timestamptz + interval '20 minutes'
        WHERE id = $1`,
      [pedidoId, pagoEm],
    );
  }

  async numero(pedidoId: string): Promise<number> {
    const [linha] = (await this.banco.query('SELECT numero FROM pedidos WHERE id = $1', [pedidoId])) as Array<{
      numero: string;
    }>;
    return Number(linha!.numero);
  }

  async totalPedido(pedidoId: string): Promise<number> {
    const [linha] = (await this.banco.query('SELECT total_centavos FROM pedidos WHERE id = $1', [pedidoId])) as Array<{
      total_centavos: string;
    }>;
    return Number(linha!.total_centavos);
  }

  /** Linhas de `auditoria` de uma entidade (a trilha não tem rota no contrato). */
  async auditoria(entidade: string, entidadeId: string): Promise<Array<{ acao: string; autor_id: string | null }>> {
    return (await this.banco.query(
      'SELECT acao, autor_id FROM auditoria WHERE entidade = $1 AND entidade_id = $2 ORDER BY criado_em, id',
      [entidade, entidadeId],
    )) as Array<{ acao: string; autor_id: string | null }>;
  }

  /**
   * Leva o Estorno (único) do Pedido ao status final pelo webhook do Gateway (D-57): espera o envio
   * pós-commit gravar a referência e manda ESTORNO_CONCLUIDO ou ESTORNO_FALHOU assinado.
   */
  async finalizarEstorno(pedidoId: string, tipo: 'ESTORNO_CONCLUIDO' | 'ESTORNO_FALHOU'): Promise<string> {
    const [estorno, ...outros] = await this.estornosDoPedido(pedidoId);
    if (!estorno || outros.length) throw new Error(`Pedido ${pedidoId} sem Estorno único`);
    const referencia = await this.referenciaDoEstorno(estorno.id);
    await this.enviarWebhook(this.evento(tipo, referencia, estorno.valor_centavos)).expect(200);
    await this.aguardar(async () => {
      const [atual] = await this.estornosDoPedido(pedidoId);
      return atual!.status === (tipo === 'ESTORNO_CONCLUIDO' ? 'CONCLUIDO' : 'FALHOU');
    }, `Estorno ${estorno.id} em ${tipo}`);
    return estorno.id;
  }
}
