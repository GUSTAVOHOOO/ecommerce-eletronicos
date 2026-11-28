import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Transporter } from 'nodemailer';
import type { ApiEnv } from '../../config/env.js';

export const SMTP_TRANSPORT = Symbol('SMTP_TRANSPORT');

@Injectable()
export class EmailService {
  private readonly appBaseUrl: string;
  private readonly remetente: string;

  constructor(
    @Inject(ConfigService) configService: ConfigService<ApiEnv, true>,
    @Inject(SMTP_TRANSPORT) private readonly transport: Transporter,
  ) {
    this.appBaseUrl = configService.get('APP_BASE_URL', { infer: true });
    this.remetente = configService.get('SMTP_FROM', { infer: true });
  }

  async enviarVerificacaoEmail(destinatario: string, token: string): Promise<void> {
    const link = this.criarLink('/verificar-email', token);

    await this.transport.sendMail({
      from: this.remetente,
      to: destinatario,
      subject: 'Verifique seu e-mail',
      text: [
        'Olá!',
        '',
        'Para confirmar seu endereço de e-mail na Loja de Eletrônicos, acesse o link abaixo:',
        link,
        '',
        'Se você não criou uma conta, ignore esta mensagem.',
      ].join('\n'),
    });
  }

  async enviarRecuperacaoSenha(destinatario: string, token: string): Promise<void> {
    const link = this.criarLink('/recuperar-senha', token);

    await this.transport.sendMail({
      from: this.remetente,
      to: destinatario,
      subject: 'Recupere sua senha',
      text: [
        'Olá!',
        '',
        'Recebemos um pedido para redefinir a senha da sua conta na Loja de Eletrônicos.',
        'Para escolher uma nova senha, acesse o link abaixo:',
        link,
        '',
        'Se você não pediu a recuperação da senha, ignore esta mensagem.',
      ].join('\n'),
    });
  }

  private criarLink(caminho: string, token: string): string {
    const link = new URL(caminho, this.appBaseUrl);
    link.searchParams.set('token', token);
    return link.toString();
  }
}
