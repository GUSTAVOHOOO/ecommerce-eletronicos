/**
 * Aceite do Marco 4 (X5): contas internas no painel do Administrador.
 * TC-ADM-09 e TC-ADM-10 (docs/requisitos/casos-de-teste.md).
 *
 * Sessões reais: O1 e os Administradores A1 entram por POST /v1/auth/login; O2 e A2 nascem pela API
 * com senha temporária e entram com ela. A sessão antiga é testada com 200 antes e 401 depois de
 * cada redefinição, mudança de papel ou desativação.
 *
 * O SenhaService é trocado por um hash argon2 local: o real consulta a lista de senhas vazadas na
 * rede (o mesmo recurso do e2e de perfil). A senha temporária continua sendo gerada pela API.
 *
 * Estado global: o TC-ADM-10 precisa de um único Administrador ativo, então desativa por SQL os outros
 * Administradores ativos do banco, guarda os ids e os reativa no `finally` do teste e de novo no
 * afterAll. Nenhuma conta é apagada por ele; a limpeza dos Usuários do teste usa removerUsuariosDeTeste.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import type { Response } from 'supertest';
import { SenhaService } from '../src/modules/auth/senha.service.js';
import { AmbientePagamentos, SENHA, type ClienteTeste } from './apoio-pagamentos.js';
import { removerUsuariosDeTeste } from './apoio-usuarios.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

type PapelInterno = 'ADMINISTRADOR' | 'OPERADOR_LOGISTICO';

interface LinhaAuditoria {
  acao: string;
  autor_id: string | null;
  antes: Record<string, unknown> | null;
  depois: Record<string, unknown> | null;
}

/** Rota que exige o papel e não está liberada durante a troca obrigatória de senha. */
const ROTA_DO_PAPEL: Record<PapelInterno, string> = {
  ADMINISTRADOR: '/v1/admin/contas-internas?size=1',
  OPERADOR_LOGISTICO: '/v1/operacao/pedidos?size=1',
};

executar('Contas internas no painel (PostgreSQL)', () => {
  const amb = new AmbientePagamentos((modulo) =>
    modulo.overrideProvider(SenhaService).useValue({
      gerarHash: (valor: string) =>
        argon2.hash(valor.normalize('NFC'), { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 }),
    }),
  );
  const sufixo = randomUUID().replace(/-/g, '').slice(0, 12);
  /** Todo Usuário criado pelo teste, por SQL ou pela API. */
  const criados: string[] = [];
  const emailsCriados: string[] = [];
  /** Senhas temporárias devolvidas pela API: nunca podem aparecer na auditoria nem num corpo de erro. */
  const senhasTemporarias: string[] = [];
  const corposDeErro: unknown[] = [];
  /** Administradores desativados pelo TC-ADM-10 ainda por reativar. */
  let desativadosPeloTeste: string[] = [];

  beforeAll(() => amb.iniciar(), 60_000);

  afterAll(async () => {
    try {
      if (amb.banco?.isInitialized) {
        await reativarOutrosAdministradores();
        await amb.banco.query('DELETE FROM tokens_renovacao WHERE usuario_id = ANY($1::uuid[])', [criados]);
        await amb.banco.query('DELETE FROM tentativas_login WHERE email = ANY($1::text[])', [emailsCriados]);
        await removerUsuariosDeTeste(amb.banco, criados);
      }
    } finally {
      await amb.encerrar();
    }
  }, 60_000);

  async function reativarOutrosAdministradores(): Promise<void> {
    if (desativadosPeloTeste.length === 0) return;
    await amb.banco.query(
      'UPDATE usuarios SET ativo = true, desativado_em = NULL WHERE id = ANY($1::uuid[]) AND NOT ativo',
      [desativadosPeloTeste],
    );
    desativadosPeloTeste = [];
  }

  async function interno(papel: PapelInterno, rotulo: string): Promise<ClienteTeste> {
    const usuario = await amb.criarUsuarioInternoAutenticado(papel, `${rotulo}-${sufixo}`);
    criados.push(usuario.id);
    return usuario;
  }

  function erro(resposta: Response): Response {
    corposDeErro.push(resposta.body);
    return resposta;
  }

  const contas = (admin: ClienteTeste) => ({
    criar: (corpo: object) =>
      amb.http().post('/v1/admin/contas-internas').set('Authorization', admin.auth).send(corpo),
    atualizar: (id: string, corpo: object) =>
      amb.http().patch(`/v1/admin/contas-internas/${id}`).set('Authorization', admin.auth).send(corpo),
    redefinir: (id: string) =>
      amb.http().post(`/v1/admin/contas-internas/${id}/redefinicao-senha`).set('Authorization', admin.auth),
  });

  /** Cria a conta pela API, como o Administrador dado, e guarda a senha temporária devolvida. */
  async function criarConta(admin: ClienteTeste, papel: PapelInterno, rotulo: string) {
    const email = `ci-${rotulo}-${sufixo}@example.com`;
    const resposta = await contas(admin).criar({ nome: `Conta ${rotulo}`, email, papel }).expect(201);
    const id = resposta.body.conta.id as string;
    criados.push(id);
    emailsCriados.push(email);
    const senha = resposta.body.senhaTemporaria as string;
    senhasTemporarias.push(senha);
    expect(resposta.body.conta).toMatchObject({ email, papel, ativo: true, trocaSenhaObrigatoria: true, desativadoEm: null });
    expect(senha.length).toBeGreaterThanOrEqual(12);
    return { id, email, senha };
  }

  function login(email: string, senha: string) {
    return amb.http().post('/v1/auth/login').send({ email, senha });
  }

  const conta = (auth: string) => amb.http().get('/v1/conta').set('Authorization', auth);

  /**
   * Primeiro acesso com a senha temporária: a sessão nasce com troca obrigatória, a rota do papel
   * recusa com 403 até a troca e passa logo depois, na mesma sessão. Devolve a sessão e a senha nova.
   */
  async function primeiroAcesso(
    email: string,
    senhaTemporaria: string,
    papel: PapelInterno,
  ): Promise<{ auth: string; novaSenha: string }> {
    const entrada = await login(email, senhaTemporaria).expect(200);
    expect(entrada.body.usuario).toMatchObject({ email, papel, trocaSenhaObrigatoria: true });
    const auth = `Bearer ${entrada.body.accessToken as string}`;
    const bloqueada = erro(await amb.http().get(ROTA_DO_PAPEL[papel]).set('Authorization', auth).expect(403));
    expect(bloqueada.body.codigo).toBe('TROCA_SENHA_OBRIGATORIA');
    const novaSenha = `Senha nova ${randomUUID()}`;
    await amb.http().put('/v1/conta/senha').set('Authorization', auth).send({ novaSenha }).expect(204);
    await amb.http().get(ROTA_DO_PAPEL[papel]).set('Authorization', auth).expect(200);
    expect((await conta(auth).expect(200)).body.trocaSenhaObrigatoria).toBe(false);
    return { auth, novaSenha };
  }

  async function auditoria(entidadeId: string): Promise<LinhaAuditoria[]> {
    return (await amb.banco.query(
      "SELECT acao, autor_id, antes, depois FROM auditoria WHERE entidade = 'usuarios' AND entidade_id = $1 ORDER BY criado_em, id",
      [entidadeId],
    )) as LinhaAuditoria[];
  }

  async function motivosDeRevogacao(usuarioId: string): Promise<string[]> {
    const linhas = (await amb.banco.query(
      'SELECT DISTINCT motivo_revogacao FROM tokens_renovacao WHERE usuario_id = $1 AND revogado_em IS NOT NULL',
      [usuarioId],
    )) as Array<{ motivo_revogacao: string }>;
    return linhas.map((l) => l.motivo_revogacao);
  }

  /** Nenhuma senha temporária na auditoria inteira nem nos corpos de erro recebidos. */
  async function semVazamentoDeSenha(): Promise<void> {
    expect(senhasTemporarias.length).toBeGreaterThan(0);
    for (const senha of senhasTemporarias) {
      const vazamentos = await amb.contar(
        "SELECT count(*) AS n FROM auditoria WHERE strpos(coalesce(antes::text, '') || coalesce(depois::text, ''), $1) > 0",
        [senha],
      );
      expect(vazamentos).toBe(0);
      for (const corpo of corposDeErro) expect(JSON.stringify(corpo)).not.toContain(senha);
    }
  }

  // ------------------------------------------------------------------------------ TC-ADM-09

  it('TC-ADM-09 cria Operador com senha temporária única, recusa e-mail repetido, redefine a senha encerrando a sessão e reativa com senha nova', async () => {
    const a1 = await interno('ADMINISTRADOR', 'adm09-a1');
    const o1 = await interno('OPERADOR_LOGISTICO', 'adm09-o1');

    // Passo 1: O2 com e-mail novo; o mesmo e-mail (em maiúsculas) é recusado.
    const o2 = await criarConta(a1, 'OPERADOR_LOGISTICO', 'adm09-o2');
    const repetido = erro(
      await contas(a1).criar({ nome: 'Outro O2', email: o2.email.toUpperCase(), papel: 'OPERADOR_LOGISTICO' }).expect(409),
    );
    expect(repetido.body.codigo).toBe('EMAIL_JA_CADASTRADO');
    expect(repetido.body).not.toHaveProperty('senhaTemporaria');
    expect(await amb.contar('SELECT count(*) AS n FROM usuarios WHERE lower(email) = $1', [o2.email])).toBe(1);
    // Troca obrigatória no primeiro acesso de O2.
    const acessoO2 = await primeiroAcesso(o2.email, o2.senha, 'OPERADOR_LOGISTICO');
    expect(await auditoria(o2.id)).toEqual([expect.objectContaining({ acao: 'CRIACAO', autor_id: a1.id, antes: null })]);
    expect((await auditoria(o2.id))[0]!.depois).toMatchObject({
      email: o2.email,
      papel: 'OPERADOR_LOGISTICO',
      ativo: true,
      trocaSenhaObrigatoria: true,
    });

    // Passo 2: redefinição da senha de O1 encerra a sessão aberta.
    await conta(o1.auth).expect(200);
    const redefinida = await contas(a1).redefinir(o1.id).expect(200);
    expect(redefinida.body.usuarioId).toBe(o1.id);
    const senhaO1 = redefinida.body.senhaTemporaria as string;
    senhasTemporarias.push(senhaO1);
    expect(senhaO1.length).toBeGreaterThanOrEqual(12);
    erro(await conta(o1.auth).expect(401));
    expect(await motivosDeRevogacao(o1.id)).toEqual(['TROCA_SENHA']);
    erro(await login(o1.email, SENHA).expect(401));
    await primeiroAcesso(o1.email, senhaO1, 'OPERADOR_LOGISTICO');
    expect(await auditoria(o1.id)).toEqual([
      expect.objectContaining({
        acao: 'ALTERACAO',
        autor_id: a1.id,
        antes: { trocaSenhaObrigatoria: false },
        depois: { trocaSenhaObrigatoria: true },
      }),
    ]);

    // Passo 3: desativação de O2 encerra a sessão; a reativação gera outra senha temporária.
    await conta(acessoO2.auth).expect(200);
    const desativada = await contas(a1).atualizar(o2.id, { ativo: false }).expect(200);
    expect(desativada.body).toMatchObject({ conta: { id: o2.id, ativo: false }, senhaTemporaria: null });
    expect(desativada.body.conta.desativadoEm).toEqual(expect.any(String));
    erro(await conta(acessoO2.auth).expect(401));
    expect(await motivosDeRevogacao(o2.id)).toEqual(['DESATIVACAO']);
    // A senha que O2 definiu no primeiro acesso é a vigente: a recusa vem da desativação.
    erro(await login(o2.email, acessoO2.novaSenha).expect(401));
    const reativada = await contas(a1).atualizar(o2.id, { ativo: true }).expect(200);
    expect(reativada.body.conta).toMatchObject({ id: o2.id, ativo: true, desativadoEm: null, trocaSenhaObrigatoria: true });
    const novaSenhaO2 = reativada.body.senhaTemporaria as string;
    senhasTemporarias.push(novaSenhaO2);
    expect(novaSenhaO2.length).toBeGreaterThanOrEqual(12);
    expect(novaSenhaO2).not.toBe(o2.senha);
    // A reativação trocou o hash: a senha anterior de O2 não entra mais.
    erro(await login(o2.email, acessoO2.novaSenha).expect(401));
    const reacessoO2 = await primeiroAcesso(o2.email, novaSenhaO2, 'OPERADOR_LOGISTICO');
    await conta(reacessoO2.auth).expect(200);

    const trilhaO2 = await auditoria(o2.id);
    expect(trilhaO2.map((l) => [l.acao, l.autor_id])).toEqual([
      ['CRIACAO', a1.id],
      ['DESATIVACAO', a1.id],
      ['ATIVACAO', a1.id],
    ]);
    expect(trilhaO2[1]).toMatchObject({ antes: { ativo: true }, depois: { ativo: false } });
    expect(trilhaO2[2]).toMatchObject({ antes: { ativo: false }, depois: { ativo: true, trocaSenhaObrigatoria: true } });
    await semVazamentoDeSenha();
  }, 90_000);

  // ------------------------------------------------------------------------------ TC-ADM-10

  it('TC-ADM-10 recusa a auto-desativação do único Administrador, muda papel e desativa encerrando sessões sem apagar contas', async () => {
    const a1 = await interno('ADMINISTRADOR', 'adm10-a1');
    const o1 = await interno('OPERADOR_LOGISTICO', 'adm10-o1');
    try {
      // Pré-condição: A1 é o único Administrador ativo. Os outros ficam inativos só durante o teste.
      const desativados = (await amb.banco.query(
        `WITH x AS (UPDATE usuarios SET ativo = false, desativado_em = clock_timestamp()
          WHERE papel = 'ADMINISTRADOR' AND ativo AND id <> $1 RETURNING id) SELECT id FROM x`,
        [a1.id],
      )) as Array<{ id: string }>;
      desativadosPeloTeste = desativados.map((l) => l.id);
      expect(await amb.contar("SELECT count(*) AS n FROM usuarios WHERE papel = 'ADMINISTRADOR' AND ativo", [])).toBe(1);

      // Passo 1: A1 não desativa a si mesmo nem muda o próprio papel.
      const autoDesativacao = erro(await contas(a1).atualizar(a1.id, { ativo: false }).expect(409));
      expect(autoDesativacao.body.codigo).toBe('AUTO_DESATIVACAO_PROIBIDA');
      const autoPapel = erro(await contas(a1).atualizar(a1.id, { papel: 'OPERADOR_LOGISTICO' }).expect(409));
      expect(autoPapel.body.codigo).toBe('AUTO_DESATIVACAO_PROIBIDA');
      await conta(a1.auth).expect(200);
      expect(
        await amb.contar("SELECT count(*) AS n FROM usuarios WHERE id = $1 AND papel = 'ADMINISTRADOR' AND ativo", [a1.id]),
      ).toBe(1);
      expect(await auditoria(a1.id)).toEqual([]);

      // Passo 2: A1 cria A2 (que entra e troca a senha), promove O1 e desativa A2.
      const a2Criada = await criarConta(a1, 'ADMINISTRADOR', 'adm10-a2');
      const sessaoA2 = (await primeiroAcesso(a2Criada.email, a2Criada.senha, 'ADMINISTRADOR')).auth;
      await conta(o1.auth).expect(200);
      const promovido = await contas(a1).atualizar(o1.id, { papel: 'ADMINISTRADOR' }).expect(200);
      expect(promovido.body).toMatchObject({ conta: { id: o1.id, papel: 'ADMINISTRADOR', ativo: true }, senhaTemporaria: null });
      erro(await conta(o1.auth).expect(401));
      expect(await motivosDeRevogacao(o1.id)).toEqual(['MUDANCA_PAPEL']);
      // O1 entra de novo, já como Administrador.
      const novaEntradaO1 = await login(o1.email, SENHA).expect(200);
      expect(novaEntradaO1.body.usuario).toMatchObject({ id: o1.id, papel: 'ADMINISTRADOR' });
      await conta(sessaoA2).expect(200);
      const a2Desativada = await contas(a1).atualizar(a2Criada.id, { ativo: false }).expect(200);
      expect(a2Desativada.body).toMatchObject({ conta: { id: a2Criada.id, ativo: false }, senhaTemporaria: null });

      // Passo 3: a sessão de A2 caiu e a conta só foi desativada.
      erro(await conta(sessaoA2).expect(401));
      expect(await motivosDeRevogacao(a2Criada.id)).toEqual(['DESATIVACAO']);
      const [a2] = (await amb.banco.query(
        'SELECT papel, email, ativo, desativado_em IS NOT NULL AS desativada FROM usuarios WHERE id = $1',
        [a2Criada.id],
      )) as Array<Record<string, unknown>>;
      expect(a2).toEqual({ papel: 'ADMINISTRADOR', email: a2Criada.email, ativo: false, desativada: true });

      // Nenhuma conta foi apagada: as do teste e os Administradores desativados temporariamente.
      const todos = [a1.id, o1.id, a2Criada.id, ...desativadosPeloTeste];
      expect(await amb.contar('SELECT count(*) AS n FROM usuarios WHERE id = ANY($1::uuid[])', [todos])).toBe(todos.length);

      // Auditoria das mutações bem-sucedidas, todas de A1.
      expect((await auditoria(o1.id)).map((l) => [l.acao, l.autor_id, l.antes, l.depois])).toEqual([
        ['ALTERACAO', a1.id, { papel: 'OPERADOR_LOGISTICO' }, { papel: 'ADMINISTRADOR' }],
      ]);
      const trilhaA2 = await auditoria(a2Criada.id);
      expect(trilhaA2.map((l) => [l.acao, l.autor_id])).toEqual([
        ['CRIACAO', a1.id],
        ['DESATIVACAO', a1.id],
      ]);
      expect(trilhaA2[0]!.depois).toMatchObject({ email: a2Criada.email, papel: 'ADMINISTRADOR' });
      await semVazamentoDeSenha();
    } finally {
      await reativarOutrosAdministradores();
    }
  }, 90_000);
});
