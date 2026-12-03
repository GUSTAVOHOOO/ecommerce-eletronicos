import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource } from 'typeorm';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { EmailService } from '../integracoes/email.service.js';
import { SenhaService } from './senha.service.js';

type Papel = components['schemas']['PapelUsuario'];
type Candidato = { id: string; usuario_id: string; papel: Papel };
const digest = (token: string): Buffer => createHash('sha256').update(token).digest();

function tokenInvalido(): ProblemaException {
  return new ProblemaException({
    status: 410,
    codigo: 'TOKEN_EXPIRADO_OU_USADO',
    title: 'Link expirado ou usado',
    detail: 'O link expirou ou já foi utilizado. Solicite um novo link.',
  });
}

@Injectable()
export class RecuperacaoSenhaService {
  private readonly logger = new Logger(RecuperacaoSenhaService.name);

  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(EmailService) private readonly email: EmailService,
    @Inject(SenhaService) private readonly senha: SenhaService,
  ) {}

  async solicitar(
    entrada: components['schemas']['SolicitarRecuperacaoSenhaEntrada'],
  ): Promise<components['schemas']['MensagemSaida']> {
    const email = entrada.email.normalize('NFC').toLowerCase();
    const token = randomBytes(32).toString('base64url');
    const enviar = await this.banco.transaction(async (m) => {
      const [usuario] = (await m.query('SELECT id FROM usuarios WHERE email = $1 AND ativo FOR UPDATE', [
        email,
      ])) as { id: string }[];
      if (!usuario) return false;
      const [limite] = (await m.query(
        "SELECT count(*)::int AS total FROM tokens_recuperacao_senha WHERE usuario_id = $1 AND criado_em > clock_timestamp() - interval '15 minutes'",
        [usuario.id],
      )) as { total: number }[];
      if (!limite || limite.total >= 3) return false;
      await m.query(
        "INSERT INTO tokens_recuperacao_senha (usuario_id, token_hash, criado_em, expira_em) SELECT $1, $2, instante, instante + interval '30 minutes' FROM (SELECT clock_timestamp() AS instante) AS emissao",
        [usuario.id, digest(token)],
      );
      return true;
    });
    if (enviar) {
      // Executa depois do commit e nunca deixa uma falha SMTP escapar para a resposta.
      void this.email.enviarRecuperacaoSenha(email, token).catch(() => {
        this.logger.warn('Falha ao enviar e-mail de recuperação.');
      });
    }
    return { mensagem: 'Se houver uma conta com esse e-mail, enviamos um link de recuperação.' };
  }

  async confirmar(entrada: components['schemas']['RedefinirSenhaPorTokenEntrada']): Promise<void> {
    const tokenHash = digest(entrada.token);
    // A verificação preliminar evita trabalho de senha para links inválidos; não toma locks.
    while (true) {
      const [candidato] = (await this.banco.query(
        `SELECT t.id, t.usuario_id, u.papel FROM tokens_recuperacao_senha t
         JOIN usuarios u ON u.id = t.usuario_id
         WHERE t.token_hash = $1 AND t.usado_em IS NULL AND t.invalidado_em IS NULL
           AND t.expira_em > clock_timestamp() AND u.ativo`,
        [tokenHash],
      )) as Candidato[];
      if (!candidato) throw tokenInvalido();
      const senhaHash = await this.senha.gerarHash(entrada.novaSenha, candidato.papel);
      const resultado = await this.banco.transaction(async (m) => {
        const [usuario] = (await m.query('SELECT papel, ativo FROM usuarios WHERE id = $1 FOR UPDATE', [
          candidato.usuario_id,
        ])) as { papel: Papel; ativo: boolean }[];
        if (!usuario?.ativo) return 'invalido' as const;
        const [token] = (await m.query(
          `SELECT id FROM tokens_recuperacao_senha WHERE id = $1 AND usuario_id = $2 AND token_hash = $3
           AND usado_em IS NULL AND invalidado_em IS NULL AND expira_em > clock_timestamp() FOR UPDATE`,
          [candidato.id, candidato.usuario_id, tokenHash],
        )) as { id: string }[];
        if (!token) return 'invalido' as const;
        if (usuario.papel !== candidato.papel) return 'papel_alterado' as const;
        await m.query(
          'UPDATE usuarios SET senha_hash = $2, troca_senha_obrigatoria = false WHERE id = $1',
          [candidato.usuario_id, senhaHash],
        );
        await m.query('UPDATE tokens_recuperacao_senha SET usado_em = clock_timestamp() WHERE id = $1', [
          token.id,
        ]);
        await m.query(
          'UPDATE tokens_recuperacao_senha SET invalidado_em = clock_timestamp() WHERE usuario_id = $1 AND id <> $2 AND usado_em IS NULL AND invalidado_em IS NULL',
          [candidato.usuario_id, token.id],
        );
        await m.query(
          "UPDATE tokens_renovacao SET revogado_em = clock_timestamp(), motivo_revogacao = 'TROCA_SENHA' WHERE usuario_id = $1 AND revogado_em IS NULL",
          [candidato.usuario_id],
        );
        return 'concluido' as const;
      });
      if (resultado === 'invalido') throw tokenInvalido();
      if (resultado === 'concluido') return;
      // O papel mudou enquanto calculávamos o hash; valide novamente para o novo papel.
    }
  }
}
