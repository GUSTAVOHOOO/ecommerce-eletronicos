import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import * as argon2 from 'argon2';
import { DataSource, type EntityManager } from 'typeorm';
import type { SessaoAutenticada } from '../../common/auth/acesso.js';
import { registrarAuditoria } from '../../common/auditoria/registrar-auditoria.js';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { SenhaService } from '../auth/senha.service.js';
import {
  credencialBloqueada,
  limparTentativasCredencial,
  registrarFalhaCredencial,
  travarTentativasCredencial,
} from '../auth/tentativas-credencial.js';
import { mapearUsuarioConta, type UsuarioContaLinha } from '../auth/usuario-conta.js';

type PerfilEntrada = components['schemas']['AtualizarContaEntrada'];
type SenhaEntrada = components['schemas']['AlterarSenhaEntrada'];
export type Usuario = UsuarioContaLinha & {
  senha_hash: string;
  ativo: boolean;
  consentimento_marketing_em: Date | null;
};
const FALHAS_CONTA = {
  SESSAO_REVOGADA: {
    status: 401,
    title: 'Sessão revogada',
    detail: 'Sessão inválida ou encerrada.',
  },
  CREDENCIAIS_INVALIDAS: {
    status: 401,
    title: 'Credenciais inválidas',
    detail: 'A senha atual está incorreta.',
  },
  LOGIN_BLOQUEADO: {
    status: 429,
    title: 'Login bloqueado',
    detail: 'Muitas tentativas. Tente novamente mais tarde.',
  },
  VALIDACAO_ENTRADA: {
    status: 400,
    title: 'Dados de entrada inválidos',
    detail: 'Informe a senha atual.',
    erros: [{ campo: 'senhaAtual', ponteiro: '/senhaAtual', mensagem: 'Informe a senha atual.' }],
  },
  TROCA_SENHA_OBRIGATORIA: {
    status: 403,
    title: 'Troca de senha obrigatória',
    detail: 'Troque sua senha antes de acessar este recurso.',
  },
  ACESSO_NEGADO: {
    status: 403,
    title: 'Acesso negado',
    detail: 'Apenas Clientes podem alterar o consentimento de marketing.',
  },
};
export type Falha = keyof typeof FALHAS_CONTA;

export function erro(codigo: Falha): ProblemaException {
  return new ProblemaException({ codigo, ...FALHAS_CONTA[codigo] });
}

/** Trava a linha do Usuário da sessão (FOR UPDATE); nulo se a conta ou a sessão não estão ativas. */
export async function travarUsuarioDaSessao(
  m: EntityManager,
  sessao: SessaoAutenticada,
): Promise<Usuario | undefined> {
  const [u] = (await m.query('SELECT * FROM usuarios WHERE id = $1 FOR UPDATE', [
    sessao.usuarioId,
  ])) as Usuario[];
  if (!u?.ativo) return undefined;
  const [ativa] = (await m.query(
    `SELECT 1 FROM tokens_renovacao WHERE usuario_id = $1 AND sessao_id = $2 AND revogado_em IS NULL AND usado_em IS NULL AND expira_em > clock_timestamp() LIMIT 1`,
    [sessao.usuarioId, sessao.sessaoId],
  )) as unknown[];
  return ativa ? u : undefined;
}

const consentimento = (u: Usuario) => ({
  consentimentoMarketing: u.consentimento_marketing,
  consentimentoMarketingEm: u.consentimento_marketing_em?.toISOString() ?? null,
  versaoTermo: '1.0',
});

@Injectable()
export class ContaService {
  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(SenhaService) private readonly senha: SenhaService,
  ) {}

  async obter(sessao: SessaoAutenticada) {
    const [u] = (await this.banco.query('SELECT * FROM usuarios WHERE id = $1 AND ativo', [
      sessao.usuarioId,
    ])) as Usuario[];
    if (!u) throw erro('SESSAO_REVOGADA');
    return mapearUsuarioConta(u);
  }

  async atualizar(sessao: SessaoAutenticada, entrada: PerfilEntrada) {
    return this.banco.transaction(async (m) => {
      const u = await travarUsuarioDaSessao(m, sessao);
      if (!u) throw erro('SESSAO_REVOGADA');
      if (u.troca_senha_obrigatoria) throw erro('TROCA_SENHA_OBRIGATORIA');
      if (entrada.consentimentoMarketing !== undefined && u.papel !== 'CLIENTE')
        throw erro('ACESSO_NEGADO');
      await m.query(
        `UPDATE usuarios SET nome = COALESCE($2, nome), telefone = COALESCE($3, telefone), consentimento_marketing_em = CASE WHEN $4::boolean IS NOT NULL AND consentimento_marketing IS DISTINCT FROM $4::boolean THEN clock_timestamp() ELSE consentimento_marketing_em END, consentimento_marketing = COALESCE($4::boolean, consentimento_marketing) WHERE id = $1`,
        [
          u.id,
          entrada.nome?.normalize('NFC') ?? null,
          entrada.telefone ?? null,
          entrada.consentimentoMarketing ?? null,
        ],
      );
      const [atualizado] = (await m.query('SELECT * FROM usuarios WHERE id = $1', [u.id])) as Usuario[];
      if (!atualizado) throw erro('SESSAO_REVOGADA');
      // P4 (plano M4): só o consentimento e a data, autor o Cliente da sessão.
      if (atualizado.consentimento_marketing !== u.consentimento_marketing)
        await registrarAuditoria(m, {
          entidade: 'usuarios',
          entidadeId: u.id,
          acao: 'ALTERACAO',
          antes: consentimento(u),
          depois: consentimento(atualizado),
        });
      return mapearUsuarioConta(atualizado);
    });
  }

  async alterarSenha(sessao: SessaoAutenticada, entrada: SenhaEntrada): Promise<void> {
    const [inicial] = (await this.banco.query('SELECT email FROM usuarios WHERE id = $1 AND ativo', [
      sessao.usuarioId,
    ])) as { email: string }[];
    if (!inicial?.email) throw erro('SESSAO_REVOGADA');
    const email = inicial.email.normalize('NFC').toLowerCase();
    const resultado = await this.banco.transaction(
      async (m): Promise<{ falha: 'CREDENCIAIS_INVALIDAS' | 'LOGIN_BLOQUEADO' } | { usuario: Usuario }> => {
        const tentativas = await travarTentativasCredencial(m, email);
        const u = await travarUsuarioDaSessao(m, sessao);
        if (!u || !u.ativo || !u.email || u.email.normalize('NFC').toLowerCase() !== email)
          throw erro('SESSAO_REVOGADA');
        if (credencialBloqueada(tentativas)) return { falha: 'LOGIN_BLOQUEADO' };
        const dispensada = u.papel !== 'CLIENTE' && u.troca_senha_obrigatoria;
        if (!dispensada && !entrada.senhaAtual) throw erro('VALIDACAO_ENTRADA');
        if (
          !dispensada &&
          !(await argon2.verify(u.senha_hash, entrada.senhaAtual!.normalize('NFC')).catch(() => false))
        ) {
          await registrarFalhaCredencial(m, email, tentativas);
          return { falha: 'CREDENCIAIS_INVALIDAS' };
        }
        if (!dispensada) await limparTentativasCredencial(m, email);
        return { usuario: u };
      },
    );
    if ('falha' in resultado) throw erro(resultado.falha);
    const snapshot = resultado.usuario;
    const hash = await this.senha.gerarHash(entrada.novaSenha, snapshot.papel);
    const sucesso = await this.banco.transaction(async (m) => {
      const u = await travarUsuarioDaSessao(m, sessao);
      if (
        !u ||
        u.senha_hash !== snapshot.senha_hash ||
        u.papel !== snapshot.papel ||
        u.troca_senha_obrigatoria !== snapshot.troca_senha_obrigatoria ||
        u.email !== snapshot.email
      )
        return false;
      await m.query(
        'UPDATE usuarios SET senha_hash = $2, troca_senha_obrigatoria = false WHERE id = $1',
        [u.id, hash],
      );
      await m.query(
        "UPDATE tokens_renovacao SET revogado_em = clock_timestamp(), motivo_revogacao = 'TROCA_SENHA' WHERE usuario_id = $1 AND sessao_id <> $2 AND revogado_em IS NULL",
        [u.id, sessao.sessaoId],
      );
      return true;
    });
    if (!sucesso) throw erro('SESSAO_REVOGADA');
  }
}
