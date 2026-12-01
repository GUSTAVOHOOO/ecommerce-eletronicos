import { Controller, Get, Inject, Param } from '@nestjs/common';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../common/auth/acesso.js';
import { ConsultaPagamentosService } from './consulta-pagamentos.service.js';

@Controller('pedidos/:pedidoId/pagamentos')
export class ConsultaPagamentosController {
  constructor(@Inject(ConsultaPagamentosService) private readonly service: ConsultaPagamentosService) {}

  @Get()
  @Papeis('CLIENTE')
  listar(@SessaoAtual() sessao: SessaoAutenticada, @Param('pedidoId') pedidoId: string) {
    return this.service.listar(sessao.usuarioId, pedidoId);
  }

  @Get(':pagamentoId')
  @Papeis('CLIENTE')
  detalhar(
    @SessaoAtual() sessao: SessaoAutenticada,
    @Param('pedidoId') pedidoId: string,
    @Param('pagamentoId') pagamentoId: string,
  ) {
    return this.service.detalhar(sessao.usuarioId, pedidoId, pagamentoId);
  }
}
