import { Controller, Headers, HttpCode, Inject, Post, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { Publico } from '../../common/auth/acesso.js';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { validarWebhook } from '../../common/webhook/hmac-webhook.js';
import type { ApiEnv } from '../../config/env.js';
import { validarEntrada } from '../auth/validar-entrada.js';
import { EnvioEstornosJob } from './envio-estornos.job.js';
import {
  WebhookPagamentosService,
  type WebhookPagamentoEntrada,
} from './webhook-pagamentos.service.js';

const webhookPagamentoSchema: z.ZodType<WebhookPagamentoEntrada> = z.strictObject({
  provedor: z.string().min(1).max(40),
  eventoId: z.string().min(1).max(100),
  tipo: z.enum([
    'PAGAMENTO_APROVADO',
    'PAGAMENTO_RECUSADO',
    'PAGAMENTO_EXPIRADO',
    'ESTORNO_CONCLUIDO',
    'ESTORNO_FALHOU',
  ]),
  referenciaExterna: z.string().min(1).max(100),
  valorCentavos: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  ocorridoEm: z.iso.datetime({ offset: true }),
  motivoRecusa: z.string().max(200).nullable().optional(),
});

const PROBLEMAS = {
  WEBHOOK_TIMESTAMP_EXPIRADO: ['Timestamp do webhook expirado', 'X-Webhook-Timestamp fora da janela de 5 minutos.'],
  WEBHOOK_ASSINATURA_INVALIDA: ['Assinatura de webhook inválida', 'X-Webhook-Signature não confere com o corpo bruto.'],
} as const;

@Controller('webhooks/pagamentos')
export class WebhookPagamentosController {
  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(WebhookPagamentosService) private readonly servico: WebhookPagamentosService,
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnv, true>,
    @Inject(EnvioEstornosJob) private readonly envioEstornos: EnvioEstornosJob,
  ) {}

  /** UC-SIS-01: a assinatura é conferida sobre os bytes brutos antes de interpretar o JSON. */
  @Post()
  @HttpCode(200)
  @Publico()
  async receber(
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('x-webhook-timestamp') timestamp: string | undefined,
    @Headers('x-webhook-signature') assinatura: string | undefined,
  ) {
    const verificacao = validarWebhook({
      // Sem rawBody não há o que conferir: nunca re-serializar req.body.
      rawBody: req.rawBody ?? Buffer.alloc(0),
      timestampHeader: timestamp,
      signatureHeader: assinatura,
      secret: this.config.get('WEBHOOK_HMAC_SECRET', { infer: true }),
      toleranciaSegundos: this.config.get('WEBHOOK_TOLERANCE_SECONDS', { infer: true }),
    });
    if (!verificacao.ok) {
      const [title, detail] = PROBLEMAS[verificacao.codigo];
      throw new ProblemaException({ status: verificacao.status, codigo: verificacao.codigo, title, detail });
    }
    const entrada = validarEntrada(webhookPagamentoSchema, req.body);
    const { saida, estornos } = await this.banco.transaction('READ COMMITTED', (m) =>
      this.servico.processar(m, entrada),
    );
    // Só depois do commit e sem aguardar: o Gateway nunca é chamado dentro da transação (RN-PAG-08).
    for (const id of estornos) void this.envioEstornos.enviar(id);
    return saida;
  }
}
