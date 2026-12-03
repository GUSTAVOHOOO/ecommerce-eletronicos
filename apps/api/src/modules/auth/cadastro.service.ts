import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, type EntityManager } from 'typeorm';
import { registrarAuditoria } from '../../common/auditoria/registrar-auditoria.js';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { EmailService } from '../integracoes/email.service.js';
import { AuthService } from './auth.service.js';
import { SenhaService } from './senha.service.js';

type Entrada = components['schemas']['CadastrarClienteEntrada'];
type Sessao = components['schemas']['SessaoSaida'];
type Mensagem = components['schemas']['MensagemSaida'];
const hash = (token: string) => createHash('sha256').update(token).digest();
const criarToken = () => randomBytes(32).toString('base64url');
const expirado = () =>
  new ProblemaException({
    status: 410,
    codigo: 'TOKEN_EXPIRADO_OU_USADO',
    title: 'Token expirado ou usado',
    detail: 'Solicite um novo link de verificação.',
  });

@Injectable()
export class CadastroService {
  private readonly logger = new Logger(CadastroService.name);
  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(SenhaService) private readonly senha: SenhaService,
    @Inject(EmailService) private readonly email: EmailService,
  ) {}

  private async emitir(m: EntityManager, usuarioId: string, token: string): Promise<void> {
    await m.query(
      `INSERT INTO tokens_verificacao_email (usuario_id, token_hash, criado_em, expira_em)
      SELECT $1, $2, instante, instante + interval '24 hours'
      FROM (SELECT clock_timestamp() AS instante) emissao`,
      [usuarioId, hash(token)],
    );
  }

  private async enviar(destinatario: string, token: string): Promise<void> {
    try {
      await this.email.enviarVerificacaoEmail(destinatario, token);
    } catch {
      this.logger.warn('Falha ao enviar e-mail de verificação.');
    }
  }

  async cadastrar(entrada: Entrada): Promise<Sessao> {
    const senhaHash = await this.senha.gerarHash(entrada.senha, 'CLIENTE');
    const endereco = entrada.email.normalize('NFC').toLowerCase();
    const token = criarToken();
    const sessao = await this.banco.transaction(async (m) => {
      const [usuario] = (await m.query(
        `INSERT INTO usuarios
          (papel, nome, cpf, email, telefone, senha_hash, consentimento_marketing, consentimento_marketing_em)
          VALUES ('CLIENTE', $1, $2, $3, $4, $5, $6, CASE WHEN $6 THEN clock_timestamp() ELSE NULL END)
          ON CONFLICT DO NOTHING RETURNING id, consentimento_marketing_em`,
        [
          entrada.nome.normalize('NFC'),
          entrada.cpf,
          endereco,
          entrada.telefone,
          senhaHash,
          entrada.consentimentoMarketing ?? false,
        ],
      )) as { id: string; consentimento_marketing_em: Date | null }[];
      if (!usuario) {
        const [conflito] = (await m.query(
          'SELECT id FROM usuarios WHERE email = $1 OR cpf = $2 LIMIT 1',
          [endereco, entrada.cpf],
        )) as { id: string }[];
        if (conflito)
          throw new ProblemaException({
            status: 422,
            codigo: 'CADASTRO_NAO_CONCLUIDO',
            title: 'Cadastro não concluído',
            detail: 'Não foi possível concluir o cadastro com os dados informados.',
          });
        throw new Error('Falha ao criar usuário');
      }
      if (entrada.consentimentoMarketing === true) {
        await registrarAuditoria(m, {
          autorId: usuario.id,
          entidade: 'usuarios',
          entidadeId: usuario.id,
          acao: 'CRIACAO',
          depois: {
            consentimentoMarketing: true,
            consentimentoMarketingEm: usuario.consentimento_marketing_em?.toISOString() ?? null,
            versaoTermo: '1.0',
          },
        });
      }
      await this.emitir(m, usuario.id, token);
      return this.auth.abrirSessao(m, usuario.id);
    });
    void this.enviar(endereco, token);
    return sessao;
  }

  async verificar(token: string): Promise<Mensagem> {
    await this.banco.transaction(async (m) => {
      const [inicial] = (await m.query(
        'SELECT id, usuario_id FROM tokens_verificacao_email WHERE token_hash = $1',
        [hash(token)],
      )) as { id: string; usuario_id: string }[];
      if (!inicial) throw expirado();
      const [usuario] = (await m.query(
        'SELECT id, ativo, email_verificado_em FROM usuarios WHERE id = $1 FOR UPDATE',
        [inicial.usuario_id],
      )) as { id: string; ativo: boolean; email_verificado_em: Date | null }[];
      if (!usuario?.ativo) throw expirado();
      if (usuario.email_verificado_em) return;
      const [valido] = (await m.query(
        `SELECT id FROM tokens_verificacao_email WHERE id = $1 AND usuario_id = $2
        AND usado_em IS NULL AND invalidado_em IS NULL AND expira_em > clock_timestamp() FOR UPDATE`,
        [inicial.id, usuario.id],
      )) as { id: string }[];
      if (!valido) throw expirado();
      await m.query('UPDATE tokens_verificacao_email SET usado_em = clock_timestamp() WHERE id = $1', [
        valido.id,
      ]);
      await m.query(
        'UPDATE usuarios SET email_verificado_em = COALESCE(email_verificado_em, clock_timestamp()) WHERE id = $1',
        [usuario.id],
      );
    });
    return { mensagem: 'E-mail verificado com sucesso.' };
  }

  async reenviar(autorizacao: string | undefined): Promise<Mensagem> {
    const { usuarioId } = await this.auth.verificarSessao(autorizacao);
    const token = criarToken();
    const destinatario = await this.banco.transaction(async (m) => {
      const [usuario] = (await m.query(
        'SELECT id, papel, ativo, email, email_verificado_em FROM usuarios WHERE id = $1 FOR UPDATE',
        [usuarioId],
      )) as {
        id: string;
        papel: string;
        ativo: boolean;
        email: string | null;
        email_verificado_em: Date | null;
      }[];
      if (!usuario?.ativo)
        throw new ProblemaException({
          status: 401,
          codigo: 'NAO_AUTENTICADO',
          title: 'Não autenticado',
          detail: 'Sessão inválida ou encerrada.',
        });
      if (usuario.papel !== 'CLIENTE')
        throw new ProblemaException({
          status: 403,
          codigo: 'ACESSO_NEGADO',
          title: 'Acesso negado',
          detail: 'Acesso permitido apenas a clientes.',
        });
      if (usuario.email_verificado_em)
        throw new ProblemaException({
          status: 409,
          codigo: 'EMAIL_JA_VERIFICADO',
          title: 'E-mail já verificado',
          detail: 'O e-mail já foi verificado.',
        });
      const [recente] = (await m.query(
        `SELECT id FROM tokens_verificacao_email WHERE usuario_id = $1 AND criado_em > clock_timestamp() - interval '60 seconds' LIMIT 1`,
        [usuario.id],
      )) as { id: string }[];
      if (recente)
        throw new ProblemaException({
          status: 429,
          codigo: 'LIMITE_REQUISICOES_EXCEDIDO',
          title: 'Limite de requisições excedido',
          detail: 'Aguarde antes de solicitar outro envio.',
        });
      if (!usuario.email) throw new Error('Usuário sem e-mail');
      await m.query(
        'UPDATE tokens_verificacao_email SET invalidado_em = clock_timestamp() WHERE usuario_id = $1 AND usado_em IS NULL AND invalidado_em IS NULL',
        [usuario.id],
      );
      await this.emitir(m, usuario.id, token);
      return usuario.email;
    });
    void this.enviar(destinatario, token);
    return { mensagem: 'E-mail de verificação enfileirado.' };
  }
}
