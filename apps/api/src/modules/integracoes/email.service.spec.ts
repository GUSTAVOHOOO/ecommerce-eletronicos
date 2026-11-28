import { describe, expect, it, jest } from '@jest/globals';
import type { ConfigService } from '@nestjs/config';
import type { Transporter } from 'nodemailer';
import type { ApiEnv } from '../../config/env.js';
import { EmailService } from './email.service.js';

describe('EmailService', () => {
  const baseConfig = {
    APP_BASE_URL: 'https://loja.example/ignored/path',
    SMTP_FROM: 'Loja de Eletrônicos <nao-responda@example.com>',
  };

  function criarServico() {
    const sendMail = jest.fn<(message: Record<string, unknown>) => Promise<unknown>>().mockResolvedValue({});
    const configService = {
      get: (chave: keyof typeof baseConfig) => baseConfig[chave],
    } as unknown as ConfigService<ApiEnv, true>;
    const transport = { sendMail } as unknown as Transporter;

    return { service: new EmailService(configService, transport), sendMail };
  }

  it('envia verificação em texto com link no host configurado e token codificado', async () => {
    const { service, sendMail } = criarServico();
    const token = 'abc +/=&';

    await service.enviarVerificacaoEmail('cliente@example.com', token);

    expect(sendMail).toHaveBeenCalledTimes(1);
    const mensagem = sendMail.mock.calls[0]?.[0];
    expect(mensagem).toMatchObject({
      from: baseConfig.SMTP_FROM,
      to: 'cliente@example.com',
      subject: 'Verifique seu e-mail',
    });
    const texto = String(mensagem?.text ?? '');
    expect(texto).toContain('Olá!');
    const url = new URL(texto.match(/https:\/\/[^\s]+/)?.[0] ?? '');
    expect(url.origin).toBe('https://loja.example');
    expect(url.pathname).toBe('/verificar-email');
    expect(url.searchParams.get('token')).toBe(token);
  });

  it('envia recuperação de senha em texto com link no host configurado', async () => {
    const { service, sendMail } = criarServico();

    await service.enviarRecuperacaoSenha('cliente@example.com', 'token-recuperacao');

    expect(sendMail).toHaveBeenCalledTimes(1);
    const mensagem = sendMail.mock.calls[0]?.[0];
    expect(mensagem).toMatchObject({
      from: baseConfig.SMTP_FROM,
      to: 'cliente@example.com',
      subject: 'Recupere sua senha',
    });
    const texto = String(mensagem?.text ?? '');
    expect(texto).toContain('Recebemos um pedido para redefinir a senha');
    const url = new URL(texto.match(/https:\/\/[^\s]+/)?.[0] ?? '');
    expect(url.origin).toBe('https://loja.example');
    expect(url.pathname).toBe('/recuperar-senha');
    expect(url.searchParams.get('token')).toBe('token-recuperacao');
  });
});
