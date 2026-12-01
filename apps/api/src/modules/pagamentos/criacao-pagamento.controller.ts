import { Body, Controller, Headers, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../common/auth/acesso.js';
import { executarIdempotente, validarIdempotencyKey } from '../../common/idempotencia/idempotencia.js';
import { validarEntrada } from '../auth/validar-entrada.js';
import { CriacaoPagamentoService, dtoIdempotente, type CriarPagamentoDto } from './criacao-pagamento.service.js';

const parcelas = z.int().min(1).max(12);
const cartaoSchema = z.strictObject({
  numero: z.string().regex(/^[0-9]{13,19}$/),
  nomeTitular: z.string().min(2).max(100),
  validadeMes: z.int().min(1).max(12),
  validadeAno: z.int().min(2026).max(2099),
  cvv: z.string().regex(/^[0-9]{3,4}$/),
});
const criarPagamentoSchema: z.ZodType<CriarPagamentoDto> = z.discriminatedUnion('forma', [
  z.strictObject({ forma: z.literal('CARTAO_CREDITO'), parcelas, cartao: cartaoSchema }),
  z.strictObject({ forma: z.enum(['PIX', 'BOLETO']), parcelas: parcelas.default(1) }),
]);

@Controller('pedidos/:pedidoId/pagamentos')
export class CriacaoPagamentoController {
  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(CriacaoPagamentoService) private readonly servico: CriacaoPagamentoService,
  ) {}

  @Post()
  @HttpCode(201)
  @Papeis('CLIENTE')
  async criar(
    @SessaoAtual() sessao: SessaoAutenticada,
    @Param('pedidoId') pedidoId: string,
    @Headers('idempotency-key') cabecalho: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) resposta: Response,
  ) {
    const chave = validarIdempotencyKey(cabecalho);
    const dto = validarEntrada(criarPagamentoSchema, body);
    const resultado = await this.banco.transaction('READ COMMITTED', (manager) =>
      executarIdempotente(
        manager,
        {
          usuarioId: sessao.usuarioId,
          chave,
          operacao: 'CRIAR_PAGAMENTO',
          recursoEfetivo: pedidoId,
          dto: dtoIdempotente(dto),
        },
        (transacao) => this.servico.criar(transacao, sessao.usuarioId, pedidoId.toLowerCase(), chave, dto),
      ),
    );
    resposta.status(resultado.status).setHeader('Idempotency-Key', chave);
    return resultado.corpo;
  }
}
