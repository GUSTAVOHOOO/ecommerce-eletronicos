import { Controller, Get, Headers, Inject, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../common/auth/acesso.js';
import { FluxoNotificacoesService } from './fluxo-notificacoes.service.js';

@Controller('notificacoes')
export class FluxoNotificacoesController {
  constructor(@Inject(FluxoNotificacoesService) private readonly fluxo: FluxoNotificacoesService) {}

  /** assinarFluxoNotificacoes: SSE escrito à mão para controlar cabeçalhos, heartbeat e o 429 antes de abrir. */
  @Get('stream')
  @Papeis('CLIENTE', 'ADMINISTRADOR', 'OPERADOR_LOGISTICO')
  assinar(
    @SessaoAtual() sessao: SessaoAutenticada,
    @Headers('last-event-id') lastEventId: string | undefined,
    @Req() requisicao: Request,
    @Res() resposta: Response,
  ): void {
    const encerrar = this.fluxo.conectar(sessao.usuarioId, lastEventId, {
      abrir: () => {
        resposta.status(200);
        resposta.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        resposta.setHeader('Cache-Control', 'no-cache, no-transform');
        resposta.setHeader('X-Accel-Buffering', 'no');
        resposta.setHeader('Connection', 'keep-alive');
        resposta.flushHeaders();
      },
      escrever: (quadro) => resposta.write(quadro),
      fechar: () => resposta.end(),
    });
    // Os dois sinais de queda do cliente; `encerrar` é idempotente e libera a vaga do limite (D-52).
    requisicao.on('close', encerrar);
    resposta.on('close', encerrar);
  }
}
