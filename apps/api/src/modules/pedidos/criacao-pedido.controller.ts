import { Body, Controller, Headers, HttpCode, Inject, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../common/auth/acesso.js';
import { executarIdempotente, validarIdempotencyKey } from '../../common/idempotencia/idempotencia.js';
import { LimiteTaxa } from '../../common/rate-limit/limite-taxa.decorator.js';
import { validarEntrada } from '../auth/validar-entrada.js';
import { CriacaoPedidoService } from './criacao-pedido.service.js';
import { revisaoPedidoSchema } from './revisao-pedido.controller.js';

export const criarPedidoSchema = revisaoPedidoSchema.extend({
  revisaoHash: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/)
    .transform((valor) => valor.toLowerCase()),
});

@Controller('pedidos')
export class CriacaoPedidoController {
  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(CriacaoPedidoService) private readonly servico: CriacaoPedidoService,
  ) {}

  @Post()
  @HttpCode(201)
  @Papeis('CLIENTE')
  @LimiteTaxa('CRIAR_PEDIDO')
  async criar(
    @SessaoAtual() sessao: SessaoAutenticada,
    @Headers('idempotency-key') cabecalho: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) resposta: Response,
  ) {
    const chave = validarIdempotencyKey(cabecalho);
    const dto = validarEntrada(criarPedidoSchema, body);
    const entrada = { ...dto, enderecoEntregaId: dto.enderecoEntregaId.toLowerCase() };
    const resultado = await this.banco.transaction('READ COMMITTED', (manager) =>
      executarIdempotente(
        manager,
        {
          usuarioId: sessao.usuarioId,
          chave,
          operacao: 'CRIAR_PEDIDO',
          recursoEfetivo: null,
          dto: entrada,
        },
        async (transacao) => {
          const pedido = await this.servico.criar(transacao, sessao.usuarioId, entrada);
          return { status: 201, corpo: pedido, recursoId: pedido.id };
        },
      ),
    );
    resposta.status(resultado.status).setHeader('Idempotency-Key', chave);
    return resultado.corpo;
  }
}
