import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';
import { ViaCepController } from './via-cep.controller.js';
import { ViaCepService } from './via-cep.service.js';
import { EmailService, SMTP_TRANSPORT } from './email.service.js';
import type { ApiEnv } from '../../config/env.js';

/**
 * Módulo de Integrações externas (D-68 — implementado no Marco 1).
 * Responsável pelo envio de e-mail via SMTP/Mailpit (verificação e recuperação)
 * e consulta de CEP via ViaCEP com timeout rígido e fallback manual.
 */
@Module({
  controllers: [ViaCepController],
  providers: [
    ViaCepService,
    EmailService,
    {
      provide: SMTP_TRANSPORT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService<ApiEnv, true>) => {
        const port = configService.get('SMTP_PORT', { infer: true });
        return nodemailer.createTransport({
          host: configService.get('SMTP_HOST', { infer: true }),
          port,
          secure: port === 465,
          connectionTimeout: 5_000,
          greetingTimeout: 5_000,
          socketTimeout: 10_000,
        });
      },
    },
  ],
  exports: [EmailService],
})
export class IntegracoesModule {}
