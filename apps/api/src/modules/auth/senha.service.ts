import { tamanhoSenhaValido } from './senha-validacao.js';
import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { components } from '@loja/contrato';
import * as argon2 from 'argon2';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import type { ApiEnv } from '../../config/env.js';

// O contrato usa SENHA_VAZADA para recusas da política de senha no status 422.
function problemaPoliticaSenha(detail: string): ProblemaException {
  return new ProblemaException({ status: 422, codigo: 'SENHA_VAZADA', title: 'Senha inválida', detail });
}

@Injectable()
export class SenhaService {
  constructor(@Inject(ConfigService) private readonly config: ConfigService<ApiEnv, true>) {}

  async gerarHash(senha: string, papel: components['schemas']['PapelUsuario']): Promise<string> {
    const normalizada = senha.normalize('NFC');
    const minimo = papel === 'CLIENTE' ? 8 : 12;
    if (!tamanhoSenhaValido(normalizada, minimo)) {
      throw problemaPoliticaSenha(`A senha deve ter entre ${minimo} e 64 caracteres.`);
    }

    const digest = createHash('sha1').update(normalizada, 'utf8').digest('hex').toUpperCase();
    const prefixo = digest.slice(0, 5);
    const sufixo = digest.slice(5);
    let vazada: boolean;
    try {
      const base = this.config.get('SENHAS_VAZADAS_BASE_URL', { infer: true });
      const resposta = await fetch(`${base}/range/${prefixo}`, {
        headers: { 'Add-Padding': 'true', 'User-Agent': 'loja-eletronicos-api' },
        redirect: 'error',
        signal: AbortSignal.timeout(3000),
      });
      if (!resposta.ok) throw new Error();
      const corpo = await resposta.text();
      const linhas = corpo.split(/\r?\n/);
      if (linhas.at(-1) === '') linhas.pop();
      if (linhas.length === 0) throw new Error();
      vazada = false;
      for (const linha of linhas) {
        const registro = /^([A-Fa-f0-9]{35}):([0-9]+)$/.exec(linha);
        if (!registro) throw new Error();
        if (registro[1]!.toUpperCase() === sufixo && /[1-9]/.test(registro[2]!)) vazada = true;
      }
    } catch {
      // Não propagar erros de transporte: podem conter URL ou prefixo do digest.
      throw new Error('Falha ao verificar senha.');
    }
    if (vazada)
      throw problemaPoliticaSenha('Esta senha consta em uma lista de vazamentos. Escolha outra.');
    return argon2.hash(normalizada, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
  }
}
