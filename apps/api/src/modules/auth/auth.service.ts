import { createHash, createHmac, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { components } from '@loja/contrato';
import * as argon2 from 'argon2';
import { SignJWT, jwtVerify } from 'jose';
import { DataSource, type EntityManager } from 'typeorm';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import type { ApiEnv } from '../../config/env.js';

type Perfil = components['schemas']['UsuarioContaSaida'];
type Sessao = components['schemas']['SessaoSaida'];
type Usuario = {
  id: string;
  papel: Perfil['papel'];
  nome: string;
  email: string;
  senha_hash: string;
  cpf: string | null;
  telefone: string | null;
  email_verificado_em: Date | null;
  consentimento_marketing: boolean;
  troca_senha_obrigatoria: boolean;
  ativo: boolean;
  criado_em: Date;
};
type Token = {
  id: string;
  usuario_id: string;
  sessao_id: string;
  expira_em: Date;
  usado_em: Date | null;
  substituido_por_id: string | null;
  revogado_em: Date | null;
  criado_em: Date;
};
type CodigoFalhaAuth =
  | 'CREDENCIAIS_INVALIDAS'
  | 'NAO_AUTENTICADO'
  | 'TOKEN_RENOVACAO_INVALIDO'
  | 'SESSAO_REVOGADA'
  | 'LOGIN_BLOQUEADO';
type ResultadoSessao = { sessao: Sessao } | { falha: CodigoFalhaAuth };

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SQL_SESSAO_ATIVA = `
  SELECT 1
  FROM tokens_renovacao t
  JOIN usuarios u ON u.id = t.usuario_id
  WHERE t.sessao_id = $1 AND t.usuario_id = $2
    AND t.revogado_em IS NULL AND t.usado_em IS NULL
    AND t.expira_em > clock_timestamp() AND u.ativo
  LIMIT 1
`;
const SENTINELA =
  '$argon2id$v=19$m=19456,t=2,p=1$29UszmSQ4sSNotlmRlI5CA$oFgiVhvWqL1ULXR3/mhDfH5mhaIAwhIuFm+yc1z5oXE';
const hash = (token: string): Buffer => createHash('sha256').update(token).digest();
const erro = (codigo: CodigoFalhaAuth): ProblemaException =>
  new ProblemaException({
    status: codigo === 'LOGIN_BLOQUEADO' ? 429 : 401,
    codigo,
    title: codigo === 'LOGIN_BLOQUEADO' ? 'Login bloqueado' : 'Não autenticado',
    detail:
      codigo === 'CREDENCIAIS_INVALIDAS'
        ? 'E-mail ou senha inválidos.'
        : codigo === 'LOGIN_BLOQUEADO'
          ? 'Muitas tentativas. Tente novamente mais tarde.'
          : 'Sessão inválida ou encerrada.',
  });

@Injectable()
export class AuthService {
  private readonly chave: Uint8Array;

  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnv, true>,
  ) {
    this.chave = new TextEncoder().encode(config.get('JWT_SECRET', { infer: true }));
  }

  private async travar(manager: EntityManager, dominio: string, valor: string): Promise<void> {
    await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      `${dominio}:${valor}`,
    ]);
  }

  private perfil(u: Usuario): Perfil {
    return {
      id: u.id,
      papel: u.papel,
      nome: u.nome,
      email: u.email,
      cpf: u.cpf,
      telefone: u.telefone,
      emailVerificado: !!u.email_verificado_em,
      emailVerificadoEm: u.email_verificado_em?.toISOString() ?? null,
      consentimentoMarketing: u.consentimento_marketing,
      trocaSenhaObrigatoria: u.troca_senha_obrigatoria,
      criadoEm: u.criado_em.toISOString(),
    };
  }

  private async montarSessao(u: Usuario, t: Token, refresh: string): Promise<Sessao> {
    const iat = Math.floor(t.criado_em.getTime() / 1000);
    const exp = iat + this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
    const accessToken = await new SignJWT({ sessao_id: t.sessao_id })
      .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
      .setIssuer(this.config.get('JWT_ISSUER', { infer: true }))
      .setAudience(this.config.get('JWT_AUDIENCE', { infer: true }))
      .setSubject(u.id)
      .setJti(t.id)
      .setIssuedAt(iat)
      .setExpirationTime(exp)
      .sign(this.chave);
    return {
      usuario: this.perfil(u),
      accessToken,
      accessTokenExpiraEm: new Date(exp * 1000).toISOString(),
      refreshToken: refresh,
      refreshTokenExpiraEm: t.expira_em.toISOString(),
    };
  }

  // A reapresentação do token anterior recompõe o sucessor sem gravar o valor em claro.
  private derivarRefresh(anterior: string, sucessor: string): string {
    return createHmac('sha256', this.chave)
      .update('loja:refresh-rotacao:v1\0')
      .update(sucessor)
      .update('\0')
      .update(anterior)
      .digest('base64url');
  }

  private async criarToken(
    m: EntityManager,
    usuario: string,
    sessao: string,
    id: string,
    token: string,
  ): Promise<Token> {
    const [registro] = (await m.query(
      `
        INSERT INTO tokens_renovacao (id, usuario_id, sessao_id, token_hash, criado_em, expira_em)
        SELECT $1, $2, $3, $4, instante, instante + ($5 * interval '1 day')
        FROM (SELECT date_trunc('milliseconds', clock_timestamp()) AS instante) AS emissao
        RETURNING *
      `,
      [id, usuario, sessao, hash(token), this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true })],
    )) as Token[];
    if (!registro) throw new Error('Falha ao criar sessão');
    return registro;
  }

  private async emitirSessao(manager: EntityManager, usuario: Usuario): Promise<Sessao> {
    const refresh = randomBytes(32).toString('base64url');
    const [ids] = (await manager.query('SELECT uuidv7() AS sessao, uuidv7() AS token')) as {
      sessao: string;
      token: string;
    }[];
    if (!ids) throw new Error('Falha ao gerar identificadores');
    await manager.query('UPDATE usuarios SET ultimo_acesso_em = clock_timestamp() WHERE id = $1', [
      usuario.id,
    ]);
    const token = await this.criarToken(manager, usuario.id, ids.sessao, ids.token, refresh);
    return this.montarSessao(usuario, token, refresh);
  }

  async abrirSessao(manager: EntityManager, usuarioId: string): Promise<Sessao> {
    const [usuario] = (await manager.query(
      'SELECT * FROM usuarios WHERE id = $1 AND ativo FOR UPDATE',
      [usuarioId],
    )) as Usuario[];
    if (!usuario) throw erro('NAO_AUTENTICADO');
    return this.emitirSessao(manager, usuario);
  }

  async login(entrada: components['schemas']['LoginEntrada']): Promise<Sessao> {
    const email = entrada.email.normalize('NFC').toLowerCase();
    const resultado = await this.banco.transaction<ResultadoSessao>(async (m) => {
      await this.travar(m, 'login', email);
      await m.query('INSERT INTO tentativas_login (email) VALUES ($1) ON CONFLICT (email) DO NOTHING', [
        email,
      ]);
      const [tentativa] = (await m.query(
        'SELECT *, clock_timestamp() AS agora FROM tentativas_login WHERE email = $1 FOR UPDATE',
        [email],
      )) as { falhas: number; janela_inicio_em: Date; bloqueado_ate: Date | null; agora: Date }[];
      if (!tentativa) throw new Error('Falha ao consultar tentativas');
      const [u] = (await m.query('SELECT * FROM usuarios WHERE email = $1 FOR UPDATE', [
        email,
      ])) as Usuario[];
      const senhaCorreta = await argon2
        .verify(u?.ativo ? u.senha_hash : SENTINELA, entrada.senha.normalize('NFC'))
        .catch(() => false);
      if (tentativa.bloqueado_ate && tentativa.bloqueado_ate > tentativa.agora)
        return { falha: 'LOGIN_BLOQUEADO' };
      if (!u?.ativo || !senhaCorreta) {
        const reiniciar =
          tentativa.agora.getTime() - tentativa.janela_inicio_em.getTime() >= 15 * 60_000 ||
          !!tentativa.bloqueado_ate;
        const falhas = reiniciar ? 1 : tentativa.falhas + 1;
        await m.query(
          `
            UPDATE tentativas_login
            SET falhas = $2::smallint,
                janela_inicio_em = CASE WHEN $3 THEN clock_timestamp() ELSE janela_inicio_em END,
                bloqueado_ate = CASE WHEN $2::smallint >= 5
                  THEN clock_timestamp() + interval '15 minutes' ELSE NULL END
            WHERE email = $1
          `,
          [email, falhas, reiniciar],
        );
        return { falha: 'CREDENCIAIS_INVALIDAS' };
      }
      await m.query(
        'UPDATE tentativas_login SET falhas = 0, janela_inicio_em = clock_timestamp(), bloqueado_ate = NULL WHERE email = $1',
        [email],
      );
      return { sessao: await this.emitirSessao(m, u) };
    });
    if ('falha' in resultado) throw erro(resultado.falha);
    return resultado.sessao;
  }

  async renovar(refresh: string): Promise<Sessao> {
    const resultado = await this.banco.transaction<ResultadoSessao>(async (m) => {
      const [inicial] = (await m.query('SELECT * FROM tokens_renovacao WHERE token_hash = $1', [
        hash(refresh),
      ])) as Token[];
      if (!inicial) return { falha: 'TOKEN_RENOVACAO_INVALIDO' };
      await this.travar(m, 'sessao', inicial.sessao_id);
      const [u] = (await m.query('SELECT * FROM usuarios WHERE id = $1 FOR UPDATE', [
        inicial.usuario_id,
      ])) as Usuario[];
      const [t] = (await m.query('SELECT * FROM tokens_renovacao WHERE id = $1 FOR UPDATE', [
        inicial.id,
      ])) as Token[];
      if (!t || t.expira_em.getTime() <= Date.now())
        return { falha: 'TOKEN_RENOVACAO_INVALIDO' };
      if (!u?.ativo || t.revogado_em) return { falha: 'SESSAO_REVOGADA' };
      if (t.usado_em) {
        if (
          Date.now() - t.usado_em.getTime() <=
            this.config.get('REFRESH_CONCURRENCY_WINDOW_SECONDS', { infer: true }) * 1000 &&
          t.substituido_por_id
        ) {
          const [sucessor] = (await m.query('SELECT * FROM tokens_renovacao WHERE id = $1', [
            t.substituido_por_id,
          ])) as Token[];
          if (sucessor && !sucessor.revogado_em && sucessor.expira_em.getTime() > Date.now())
            return {
              sessao: await this.montarSessao(u, sucessor, this.derivarRefresh(refresh, sucessor.id)),
            };
        }
        await m.query(
          "UPDATE tokens_renovacao SET revogado_em = clock_timestamp(), motivo_revogacao = 'REUSO_DETECTADO' WHERE sessao_id = $1 AND revogado_em IS NULL",
          [t.sessao_id],
        );
        return { falha: 'SESSAO_REVOGADA' };
      }
      const [novoId] = (await m.query('SELECT uuidv7() AS id')) as { id: string }[];
      if (!novoId) throw new Error('Falha ao gerar identificador');
      const id = novoId.id;
      const novo = this.derivarRefresh(refresh, id);
      const sucessor = await this.criarToken(m, u.id, t.sessao_id, id, novo);
      await m.query(
        'UPDATE tokens_renovacao SET usado_em = clock_timestamp(), substituido_por_id = $2 WHERE id = $1',
        [t.id, id],
      );
      return { sessao: await this.montarSessao(u, sucessor, novo) };
    });
    if ('falha' in resultado) throw erro(resultado.falha);
    return resultado.sessao;
  }

  /** Validação reutilizável para rotas autenticadas; consulta o estado atual no banco. */
  async verificarSessao(
    autorizacao: string | undefined,
  ): Promise<{ usuarioId: string; sessaoId: string }> {
    const token = /^Bearer ([^\s]+)$/i.exec(autorizacao ?? '')?.[1];
    if (!token) throw erro('NAO_AUTENTICADO');
    let usuarioId: string;
    let sessaoId: string;
    try {
      const { payload, protectedHeader } = await jwtVerify(token, this.chave, {
        algorithms: ['HS256'],
        issuer: this.config.get('JWT_ISSUER', { infer: true }),
        audience: this.config.get('JWT_AUDIENCE', { infer: true }),
        requiredClaims: ['sub', 'iat', 'exp', 'sessao_id'],
      });
      if (
        protectedHeader.typ !== 'at+jwt' ||
        typeof payload.sub !== 'string' ||
        typeof payload.sessao_id !== 'string' ||
        !UUID_REGEX.test(payload.sub) ||
        !UUID_REGEX.test(payload.sessao_id)
      )
        throw new Error('Claims inválidas');
      usuarioId = payload.sub;
      sessaoId = payload.sessao_id;
    } catch {
      throw erro('NAO_AUTENTICADO');
    }
    const [ativa] = (await this.banco.query(SQL_SESSAO_ATIVA, [sessaoId, usuarioId])) as unknown[];
    if (!ativa) throw erro('SESSAO_REVOGADA');
    return { usuarioId, sessaoId };
  }

  async logout(autorizacao: string | undefined, refresh: string): Promise<void> {
    const { usuarioId, sessaoId } = await this.verificarSessao(autorizacao);
    const sucesso = await this.banco.transaction(async (m) => {
      await this.travar(m, 'sessao', sessaoId);
      await m.query('SELECT id FROM usuarios WHERE id = $1 FOR UPDATE', [usuarioId]);
      const [t] = (await m.query(
        'SELECT * FROM tokens_renovacao WHERE token_hash = $1 AND sessao_id = $2 AND usuario_id = $3 FOR UPDATE',
        [hash(refresh), sessaoId, usuarioId],
      )) as Token[];
      const [ativa] = (await m.query(SQL_SESSAO_ATIVA, [sessaoId, usuarioId])) as unknown[];
      if (!t || t.revogado_em || !ativa) return false;
      await m.query(
        "UPDATE tokens_renovacao SET revogado_em = clock_timestamp(), motivo_revogacao = 'LOGOUT' WHERE sessao_id = $1 AND usuario_id = $2 AND revogado_em IS NULL",
        [sessaoId, usuarioId],
      );
      return true;
    });
    if (!sucesso) throw erro('NAO_AUTENTICADO');
  }
}
