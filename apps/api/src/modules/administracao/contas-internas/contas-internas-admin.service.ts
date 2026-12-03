import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, QueryFailedError, type EntityManager } from 'typeorm';
import { registrarAuditoria } from '../../../common/auditoria/registrar-auditoria.js';
import { ProblemaException } from '../../../common/errors/problema.exception.js';
import { SenhaService } from '../../auth/senha.service.js';

type S = components['schemas'];
type PapelInterno = S['PapelInterno'];
type Linha = {
  id: string;
  nome: string;
  email: string;
  papel: PapelInterno;
  ativo: boolean;
  troca_senha_obrigatoria: boolean;
  ultimo_acesso_em: Date | string | null;
  desativado_em: Date | string | null;
  criado_em: Date | string;
};
export type FiltroContas = { papel?: PapelInterno; ativo?: boolean; page: number; size: number };
export type NovaConta = { nome: string; email: string; papel: PapelInterno };
export type AtualizacaoConta = { papel?: PapelInterno; ativo?: boolean };
type MotivoRevogacao = 'MUDANCA_PAPEL' | 'DESATIVACAO' | 'TROCA_SENHA';

const COLUNAS = 'id, nome, email, papel, ativo, troca_senha_obrigatoria, ultimo_acesso_em, desativado_em, criado_em';
const INTERNO = `papel IN ('ADMINISTRADOR', 'OPERADOR_LOGISTICO')`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Os dois papéis internos têm o mesmo mínimo de 12 caracteres (RN-CON-03). */
const POLITICA_INTERNA: PapelInterno = 'ADMINISTRADOR';

const conflito = (codigo: 'EMAIL_JA_CADASTRADO' | 'AUTO_DESATIVACAO_PROIBIDA' | 'ULTIMO_ADMINISTRADOR_ATIVO', detail: string) =>
  new ProblemaException({ status: 409, codigo, title: 'Operação recusada', detail });
const emailJaCadastrado = () => conflito('EMAIL_JA_CADASTRADO', 'Este e-mail já pertence a outra conta.');
const naoEncontrada = () =>
  new ProblemaException({
    status: 404,
    codigo: 'RECURSO_NAO_ENCONTRADO',
    title: 'Recurso não encontrado',
    detail: 'Conta interna não encontrada.',
  });

const isoOuNulo = (v: Date | string | null) => (v === null ? null : new Date(v).toISOString());
function mapear(l: Linha): S['ContaInternaSaida'] {
  return {
    id: l.id,
    nome: l.nome,
    email: l.email,
    papel: l.papel,
    ativo: l.ativo,
    trocaSenhaObrigatoria: l.troca_senha_obrigatoria,
    ultimoAcessoEm: isoOuNulo(l.ultimo_acesso_em),
    desativadoEm: isoOuNulo(l.desativado_em),
    criadoEm: new Date(l.criado_em).toISOString(),
  };
}

/** 24 caracteres base64url (144 bits) de `crypto`, dentro dos 12..64 da política interna. */
const gerarSenhaTemporaria = () => randomBytes(18).toString('base64url');

/** RN-CON-09: encerra todas as sessões da conta, na transação da mudança. */
async function revogarSessoes(m: EntityManager, usuarioId: string, motivo: MotivoRevogacao): Promise<void> {
  await m.query(
    'UPDATE tokens_renovacao SET revogado_em = clock_timestamp(), motivo_revogacao = $2 WHERE usuario_id = $1 AND revogado_em IS NULL',
    [usuarioId, motivo],
  );
}

/**
 * UC-ADM-07. A senha temporária só sai na resposta: nunca vai para log nem para a auditoria, e o
 * hash (com a consulta à lista de vazadas) é calculado antes de abrir a transação.
 */
@Injectable()
export class ContasInternasAdminService {
  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(SenhaService) private readonly senha: SenhaService,
  ) {}

  async listar(f: FiltroContas): Promise<S['ContasInternasPaginadasSaida']> {
    const onde = `${INTERNO} AND ($1::text IS NULL OR papel = $1::text) AND ($2::boolean IS NULL OR ativo = $2::boolean)`;
    const filtros = [f.papel ?? null, f.ativo ?? null];
    return this.banco.transaction('REPEATABLE READ', async (m) => {
      await m.query('SET TRANSACTION READ ONLY');
      const linhas = (await m.query(
        `SELECT ${COLUNAS} FROM usuarios WHERE ${onde} ORDER BY nome ASC, id ASC
        LIMIT $3::int OFFSET $4::bigint`,
        [...filtros, f.size, (f.page - 1) * f.size],
      )) as Linha[];
      const [contagem] = (await m.query(`SELECT count(*)::int AS total FROM usuarios WHERE ${onde}`, filtros)) as Array<{
        total: number;
      }>;
      return { itens: linhas.map(mapear), page: f.page, size: f.size, total: contagem?.total ?? 0 };
    });
  }

  async criar(autorId: string, entrada: NovaConta): Promise<S['ContaInternaComSenhaTemporariaSaida']> {
    const email = entrada.email.normalize('NFC').toLowerCase();
    const existentes = (await this.banco.query('SELECT 1 FROM usuarios WHERE email = $1', [email])) as unknown[];
    if (existentes.length > 0) throw emailJaCadastrado();
    const senhaTemporaria = gerarSenhaTemporaria();
    const hash = await this.senha.gerarHash(senhaTemporaria, entrada.papel);
    return this.banco.transaction(async (m) => {
      let linha: Linha;
      try {
        [linha] = (await m.query(
          `INSERT INTO usuarios (papel, nome, email, senha_hash, troca_senha_obrigatoria, criado_por_id)
           VALUES ($1, $2, $3, $4, true, $5) RETURNING ${COLUNAS}`,
          [entrada.papel, entrada.nome, email, hash, autorId],
        )) as [Linha];
      } catch (e) {
        const origem = e instanceof QueryFailedError ? (e.driverError as { code?: string; constraint?: string }) : undefined;
        if (origem?.code === '23505' && origem.constraint === 'uq_usuarios_email') throw emailJaCadastrado();
        throw e;
      }
      await registrarAuditoria(m, {
        entidade: 'usuarios',
        entidadeId: linha.id,
        acao: 'CRIACAO',
        depois: { nome: linha.nome, email, papel: linha.papel, ativo: true, trocaSenhaObrigatoria: true, criadoPorId: autorId },
      });
      return { conta: mapear(linha), senhaTemporaria };
    });
  }

  async atualizar(autorId: string, id: string, entrada: AtualizacaoConta): Promise<S['ContaInternaAtualizadaSaida']> {
    if (!UUID.test(id)) throw naoEncontrada();
    const usuarioId = id.toLowerCase(); // o banco devolve uuid minúsculo; a autochecagem compara texto
    if (usuarioId === autorId && (entrada.ativo === false || entrada.papel === 'OPERADOR_LOGISTICO'))
      throw conflito('AUTO_DESATIVACAO_PROIBIDA', 'Você não pode desativar a própria conta nem mudar o próprio papel.');
    // A reativação pode precisar de senha nova (UC-ADM-07 *d); sem reativação de fato, o hash é descartado.
    const senhaTemporaria = entrada.ativo === true ? gerarSenhaTemporaria() : null;
    const hash = senhaTemporaria === null ? null : await this.senha.gerarHash(senhaTemporaria, POLITICA_INTERNA);
    return this.banco.transaction(async (m) => {
      // RN-CON-07 sem write skew: uma instrução trava, em ordem de id, todos os Administradores ativos e o alvo.
      const travadas = (await m.query(
        `SELECT ${COLUNAS} FROM usuarios
         WHERE (papel = 'ADMINISTRADOR' AND ativo) OR (id = $1 AND ${INTERNO}) ORDER BY id FOR UPDATE`,
        [usuarioId],
      )) as Linha[];
      const atual = travadas.find((l) => l.id === usuarioId);
      if (!atual) throw naoEncontrada();
      const novoPapel = entrada.papel !== undefined && entrada.papel !== atual.papel ? entrada.papel : null;
      const desativar = entrada.ativo === false && atual.ativo;
      const reativar = entrada.ativo === true && !atual.ativo;
      const adminsAtivos = travadas.filter((l) => l.papel === 'ADMINISTRADOR' && l.ativo).length;
      if (atual.papel === 'ADMINISTRADOR' && atual.ativo && (desativar || novoPapel) && adminsAtivos <= 1)
        throw conflito('ULTIMO_ADMINISTRADOR_ATIVO', 'A loja precisa manter pelo menos um Administrador ativo.');
      if (!novoPapel && !desativar && !reativar) return { conta: mapear(atual), senhaTemporaria: null };

      const [linha] = (await m.query(
        `WITH x AS (UPDATE usuarios SET papel = $2, ativo = $3::boolean,
           desativado_em = CASE WHEN $3::boolean THEN NULL WHEN ativo THEN clock_timestamp() ELSE desativado_em END,
           senha_hash = COALESCE($4::text, senha_hash),
           troca_senha_obrigatoria = troca_senha_obrigatoria OR $4::text IS NOT NULL
         WHERE id = $1 RETURNING ${COLUNAS}) SELECT ${COLUNAS} FROM x`,
        [usuarioId, novoPapel ?? atual.papel, reativar || (atual.ativo && !desativar), reativar ? hash : null],
      )) as [Linha];
      // O UPDATE só pega tokens ainda vivos: com papel e desativação juntos, vale o motivo da desativação.
      if (desativar) await revogarSessoes(m, usuarioId, 'DESATIVACAO');
      else if (novoPapel) await revogarSessoes(m, usuarioId, 'MUDANCA_PAPEL');

      const base = { entidade: 'usuarios', entidadeId: usuarioId } as const;
      if (novoPapel) await registrarAuditoria(m, { ...base, acao: 'ALTERACAO', antes: { papel: atual.papel }, depois: { papel: novoPapel } });
      if (desativar) await registrarAuditoria(m, { ...base, acao: 'DESATIVACAO', antes: { ativo: true }, depois: { ativo: false } });
      if (reativar)
        await registrarAuditoria(m, {
          ...base,
          acao: 'ATIVACAO',
          antes: { ativo: false },
          depois: { ativo: true, trocaSenhaObrigatoria: true },
        });
      return { conta: mapear(linha), senhaTemporaria: reativar ? senhaTemporaria : null };
    });
  }

  async redefinirSenha(id: string): Promise<S['SenhaTemporariaSaida']> {
    if (!UUID.test(id)) throw naoEncontrada();
    const usuarioId = id.toLowerCase();
    const senhaTemporaria = gerarSenhaTemporaria();
    const hash = await this.senha.gerarHash(senhaTemporaria, POLITICA_INTERNA);
    return this.banco.transaction(async (m) => {
      const [atual] = (await m.query(`SELECT ${COLUNAS} FROM usuarios WHERE id = $1 AND ${INTERNO} FOR UPDATE`, [
        usuarioId,
      ])) as Linha[];
      if (!atual) throw naoEncontrada();
      await m.query('UPDATE usuarios SET senha_hash = $2, troca_senha_obrigatoria = true WHERE id = $1', [usuarioId, hash]);
      await revogarSessoes(m, usuarioId, 'TROCA_SENHA');
      await registrarAuditoria(m, {
        entidade: 'usuarios',
        entidadeId: usuarioId,
        acao: 'ALTERACAO',
        antes: { trocaSenhaObrigatoria: atual.troca_senha_obrigatoria },
        depois: { trocaSenhaObrigatoria: true },
      });
      return { usuarioId, senhaTemporaria };
    });
  }
}
