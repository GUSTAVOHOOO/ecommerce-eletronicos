/**
 * Aceite do Marco 4 (X7): trilha de auditoria do painel e RN-CON-07 sob corrida. TC-ADM-14
 * (docs/requisitos/casos-de-teste.md); RF-ADM-14, RN-CON-01, RN-CON-07, RNF-SEG-22.
 *
 * TC-ADM-14: o Administrador do teste altera o preço de um Produto, cria uma Promoção, desativa um Cupom
 * e muda o papel de uma conta interna, tudo pelas rotas do painel. Sem rota de consulta da trilha no
 * contrato, cada linha é lida por SQL: autor, `criado_em` (timestamptz, conferido em UTC contra o relógio
 * do teste), entidade, entidade_id, antes e depois. Depois, o papel da API (DATABASE_URL_API) tenta UPDATE
 * e DELETE numa dessas linhas e é recusado por falta de privilégio (REVOKE da migração); o owner também é
 * recusado, pelo gatilho `tg_auditoria_imutavel`.
 *
 * RN-CON-07 sob corrida: em chamadas sequenciais o 409 ULTIMO_ADMINISTRADOR_ATIVO não aparece (o caso de
 * desativar a si mesmo cai antes em AUTO_DESATIVACAO_PROIBIDA). Com exatamente 2 Administradores ativos
 * (A e B; os outros são desativados por SQL, com os ids guardados, e reativados no `finally` de cada rodada
 * e no afterAll), A desativa B e B desativa A em paralelo (Promise.all). Exatamente uma chamada dá 200 e a
 * outra 409 ULTIMO_ADMINISTRADOR_ATIVO, e sobram 1 Administrador ativo e 1 auditoria DESATIVACAO. São 5
 * rodadas, cada uma com um par novo.
 *
 * Barreira da corrida: o guard confere a sessão no banco a cada requisição. Se uma desativação fizer COMMIT
 * antes de a outra requisição passar pelo guard, a perdedora recebe 401 SESSAO_REVOGADA (a sessão dela foi
 * revogada) e o 409 nunca é exercitado. Por isso o teste segura, numa transação própria, as linhas de A e B
 * com FOR UPDATE antes de disparar as duas chamadas, espera as duas transações da API ficarem presas nessa
 * trava (pg_blocking_pids) e só então a solta. As duas já passaram pelo guard; a ordem entre elas continua
 * sendo decidida pelo banco.
 *
 * Limpeza: os Administradores do teste são autores de auditoria e só ficam inativos (removerUsuariosDeTeste);
 * os que não escreveram nada são apagados.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type { Response } from 'supertest';
import { DataSource } from 'typeorm';
import { AmbienteAdminCatalogo } from './apoio-admin-catalogo.js';
import type { ClienteTeste } from './apoio-pagamentos.js';
import { removerUsuariosDeTeste } from './apoio-usuarios.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

const RODADAS_DA_CORRIDA = 5;
/** Folga entre o relógio do teste e o `now()` do PostgreSQL (mesma máquina). */
const FOLGA_MS = 2_000;

interface LinhaTrilha {
  id: string;
  acao: string;
  autor_id: string | null;
  entidade: string;
  entidade_id: string;
  antes: Record<string, unknown> | null;
  depois: Record<string, unknown> | null;
  tipo: string;
  criado_utc: string;
}

executar('Trilha de auditoria do painel e último Administrador ativo sob corrida (PostgreSQL)', () => {
  const amb = new AmbienteAdminCatalogo();
  /** Usuários internos criados por este spec (fora o Administrador do ambiente). */
  const internos: string[] = [];
  /** Administradores de fora desativados por SQL na rodada em curso, ainda por reativar. */
  let desativadosPeloTeste: string[] = [];

  beforeAll(() => amb.iniciar(), 60_000);

  afterAll(async () => {
    try {
      if (amb.banco?.isInitialized) {
        await reativarOutrosAdministradores();
        await amb.banco.query(
          'DELETE FROM tentativas_login WHERE email IN (SELECT email FROM usuarios WHERE id = ANY($1::uuid[]))',
          [internos],
        );
        await amb.banco.query('DELETE FROM tokens_renovacao WHERE usuario_id = ANY($1::uuid[])', [internos]);
        await removerUsuariosDeTeste(amb.banco, internos);
      }
    } finally {
      await amb.encerrar();
    }
  }, 60_000);

  async function reativarOutrosAdministradores(): Promise<void> {
    if (desativadosPeloTeste.length === 0) return;
    await amb.banco.query('UPDATE usuarios SET ativo = true, desativado_em = NULL WHERE id = ANY($1::uuid[]) AND NOT ativo', [
      desativadosPeloTeste,
    ]);
    desativadosPeloTeste = [];
  }

  /** Linhas da trilha da entidade, da mais antiga à mais nova (o id é uuidv7). */
  async function trilha(entidade: string, entidadeId: string): Promise<LinhaTrilha[]> {
    return (await amb.banco.query(
      `SELECT id, acao, autor_id, entidade, entidade_id, antes, depois, pg_typeof(criado_em)::text AS tipo,
              to_char(criado_em AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS criado_utc
         FROM auditoria WHERE entidade = $1 AND entidade_id = $2 ORDER BY criado_em, id`,
      [entidade, entidadeId],
    )) as LinhaTrilha[];
  }

  /** Executa a ação e devolve a resposta com a janela de tempo em que ela aconteceu. */
  async function cronometrar(acao: () => PromiseLike<Response>): Promise<{ resposta: Response; inicio: number; fim: number }> {
    const inicio = Date.now();
    const resposta = await acao();
    return { resposta, inicio, fim: Date.now() };
  }

  /** A última linha é a da ação: autor, timestamptz em UTC dentro da janela, entidade e id. */
  function conferirCarimbo(linha: LinhaTrilha | undefined, entidade: string, entidadeId: string, janela: { inicio: number; fim: number }) {
    expect(linha).toBeDefined();
    const instante = Date.parse(linha!.criado_utc);
    expect({
      autor: linha!.autor_id,
      entidade: linha!.entidade,
      entidadeId: linha!.entidade_id,
      tipo: linha!.tipo,
      dentroDaJanela: instante >= janela.inicio - FOLGA_MS && instante <= janela.fim + FOLGA_MS,
    }).toEqual({
      autor: amb.administrador.id,
      entidade,
      entidadeId,
      tipo: 'timestamp with time zone',
      dentroDaJanela: true,
    });
  }

  it('TC-ADM-14: preço, Promoção, Cupom desativado e papel de conta interna deixam autor, data UTC, entidade, antes e depois', async () => {
    const subcategoria = await amb.subcategoriaDoTeste('X7 auditoria');
    const produto = await amb.criarProdutoAdmin(subcategoria, 'x7-auditoria', { precoCentavos: 10000 });

    // Ação 1: preço do Produto.
    const preco = await cronometrar(() => amb.painel('patch', `/produtos/${produto.id}`).send({ precoCentavos: 12990 }));
    expect(preco.resposta.status).toBe(200);
    const trilhaProduto = await trilha('produtos', produto.id);
    expect(trilhaProduto.map((l) => l.acao)).toEqual(['CRIACAO', 'ALTERACAO']);
    conferirCarimbo(trilhaProduto[1], 'produtos', produto.id, preco);
    expect([trilhaProduto[1]!.antes, trilhaProduto[1]!.depois]).toEqual([{ preco_centavos: 10000 }, { preco_centavos: 12990 }]);

    // Ação 2: criação de Promoção.
    const inicioEm = new Date(Date.now() + 86_400_000).toISOString();
    const fimEm = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const promocao = await cronometrar(() =>
      amb.painel('post', `/produtos/${produto.id}/promocoes`).send({ precoPromocionalCentavos: 9990, inicioEm, fimEm }),
    );
    expect(promocao.resposta.status).toBe(201);
    const promocaoId = promocao.resposta.body.id as string;
    const trilhaPromocao = await trilha('promocoes', promocaoId);
    expect(trilhaPromocao.map((l) => l.acao)).toEqual(['CRIACAO']);
    conferirCarimbo(trilhaPromocao[0], 'promocoes', promocaoId, promocao);
    expect(trilhaPromocao[0]!.antes).toBeNull();
    expect(trilhaPromocao[0]!.depois).toEqual({
      produto_id: produto.id,
      preco_promocional_centavos: 9990,
      inicio_em: inicioEm,
      fim_em: fimEm,
    });

    // Ação 3: desativação de Cupom (criado pelo painel, para a trilha ter as duas linhas).
    const agora = Date.now();
    const cupom = await amb
      .painel('post', '/cupons')
      .send({
        codigo: `X7AUD-${amb.sufixo}`,
        tipo: 'VALOR_FIXO',
        valorCentavos: 500,
        validoDe: new Date(agora - 3_600_000).toISOString(),
        validoAte: new Date(agora + 86_400_000).toISOString(),
        umUsoPorCliente: false,
        acumulaComPromocao: true,
      })
      .expect(201);
    const cupomId = cupom.body.id as string;
    const desativacao = await cronometrar(() => amb.painel('patch', `/cupons/${cupomId}`).send({ ativo: false }));
    expect(desativacao.resposta.status).toBe(200);
    const trilhaCupom = await trilha('cupons', cupomId);
    expect(trilhaCupom.map((l) => l.acao)).toEqual(['CRIACAO', 'DESATIVACAO']);
    conferirCarimbo(trilhaCupom[1], 'cupons', cupomId, desativacao);
    expect([trilhaCupom[1]!.antes, trilhaCupom[1]!.depois]).toEqual([{ ativo: true }, { ativo: false }]);

    // Ação 4: papel de conta interna (Operador Logístico promovido a Administrador).
    const operadorId = await amb.criarUsuarioInterno('OPERADOR_LOGISTICO', `x7-aud-${amb.sufixo}`);
    internos.push(operadorId);
    const papel = await cronometrar(() => amb.painel('patch', `/contas-internas/${operadorId}`).send({ papel: 'ADMINISTRADOR' }));
    expect(papel.resposta.status).toBe(200);
    const trilhaConta = await trilha('usuarios', operadorId);
    expect(trilhaConta.map((l) => l.acao)).toEqual(['ALTERACAO']);
    conferirCarimbo(trilhaConta[0], 'usuarios', operadorId, papel);
    expect([trilhaConta[0]!.antes, trilhaConta[0]!.depois]).toEqual([{ papel: 'OPERADOR_LOGISTICO' }, { papel: 'ADMINISTRADOR' }]);

    // Imutabilidade: o papel da API não tem UPDATE nem DELETE; o owner esbarra no gatilho.
    const alvo = trilhaProduto[1]!.id;
    const linha = 'SELECT to_jsonb(a) AS linha FROM auditoria a WHERE id = $1';
    const [antes] = (await amb.banco.query(linha, [alvo])) as unknown[];
    const api = new DataSource({ type: 'postgres', url: process.env.DATABASE_URL_API });
    await api.initialize();
    try {
      await expect(api.query(`UPDATE auditoria SET depois = '{}'::jsonb WHERE id = $1`, [alvo])).rejects.toMatchObject({
        driverError: { code: '42501' },
      });
      await expect(api.query('DELETE FROM auditoria WHERE id = $1', [alvo])).rejects.toMatchObject({
        driverError: { code: '42501' },
      });
    } finally {
      await api.destroy();
    }
    await expect(amb.banco.query(`UPDATE auditoria SET depois = '{}'::jsonb WHERE id = $1`, [alvo])).rejects.toThrow();
    await expect(amb.banco.query('DELETE FROM auditoria WHERE id = $1', [alvo])).rejects.toThrow();
    const [depois] = (await amb.banco.query(linha, [alvo])) as unknown[];
    expect(depois).toEqual(antes);
  }, 90_000);

  /** Processos presos, direta ou indiretamente, atrás da transação `pid`. */
  async function presosAtras(pid: number): Promise<number> {
    return amb.contar(
      `WITH RECURSIVE presos(pid) AS (
         SELECT pid FROM pg_stat_activity WHERE $1::int = ANY(pg_blocking_pids(pid))
         UNION
         SELECT a.pid FROM pg_stat_activity a JOIN presos p ON p.pid = ANY(pg_blocking_pids(a.pid))
       ) SELECT count(*) AS n FROM presos`,
      [pid],
    );
  }

  const desativar = (autor: ClienteTeste, alvoId: string) =>
    amb.http().patch(`/v1/admin/contas-internas/${alvoId}`).set('Authorization', autor.auth).send({ ativo: false });

  /** A desativa B e B desativa A ao mesmo tempo, com as duas transações soltas juntas (ver a barreira acima). */
  async function corrida(a: ClienteTeste, b: ClienteTeste): Promise<[Response, Response]> {
    const trava = amb.banco.createQueryRunner();
    await trava.connect();
    let chamadas: Promise<[Response, Response]> | undefined;
    let falha: unknown;
    try {
      await trava.startTransaction();
      const [{ pid }] = (await trava.query('SELECT pg_backend_pid() AS pid')) as [{ pid: number }];
      await trava.query('SELECT id FROM usuarios WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE', [[a.id, b.id]]);
      chamadas = Promise.all([desativar(a, b.id), desativar(b, a.id)]);
      await amb.aguardar(async () => (await presosAtras(pid)) >= 2, 'as duas desativações presas na trava do teste');
      await trava.commitTransaction();
    } catch (erro) {
      falha = erro;
    } finally {
      if (trava.isTransactionActive) await trava.rollbackTransaction();
      await trava.release();
    }
    // Mesmo com falha, as chamadas já disparadas terminam antes de a rodada restaurar os Administradores.
    const respostas = chamadas ? await chamadas : undefined;
    if (falha !== undefined || !respostas) throw falha ?? new Error('As desativações não foram disparadas.');
    return respostas;
  }

  it('RN-CON-07 sob corrida: com 2 Administradores, um desativa o outro e a outra chamada recebe 409 ULTIMO_ADMINISTRADOR_ATIVO', async () => {
    const vencedores: string[] = [];
    for (let rodada = 1; rodada <= RODADAS_DA_CORRIDA; rodada++) {
      const a = await amb.criarUsuarioInternoAutenticado('ADMINISTRADOR', `x7-corrida-${rodada}a-${amb.sufixo}`);
      const b = await amb.criarUsuarioInternoAutenticado('ADMINISTRADOR', `x7-corrida-${rodada}b-${amb.sufixo}`);
      internos.push(a.id, b.id);
      try {
        // Pré-condição: A e B são os únicos Administradores ativos.
        const desativados = (await amb.banco.query(
          `WITH x AS (UPDATE usuarios SET ativo = false, desativado_em = clock_timestamp()
            WHERE papel = 'ADMINISTRADOR' AND ativo AND id <> ALL($1::uuid[]) RETURNING id) SELECT id FROM x`,
          [[a.id, b.id]],
        )) as Array<{ id: string }>;
        desativadosPeloTeste = desativados.map((l) => l.id);
        expect(await amb.contar("SELECT count(*) AS n FROM usuarios WHERE papel = 'ADMINISTRADOR' AND ativo", [])).toBe(2);

        const [deA, deB] = await corrida(a, b);
        const porStatus = [
          { autor: a, alvo: b, resposta: deA },
          { autor: b, alvo: a, resposta: deB },
        ].sort((x, y) => x.resposta.status - y.resposta.status);
        expect(porStatus.map((p) => [p.resposta.status, p.resposta.body?.codigo ?? null])).toEqual([
          [200, null],
          [409, 'ULTIMO_ADMINISTRADOR_ATIVO'],
        ]);
        const [venceu] = porStatus;
        expect(venceu!.resposta.body.conta).toMatchObject({ id: venceu!.alvo.id, ativo: false });

        // Sobra 1 Administrador ativo (o vencedor) e 1 auditoria DESATIVACAO, dele sobre o outro.
        const ativos = (await amb.banco.query(
          "SELECT id FROM usuarios WHERE papel = 'ADMINISTRADOR' AND ativo",
        )) as Array<{ id: string }>;
        expect(ativos.map((l) => l.id)).toEqual([venceu!.autor.id]);
        const desativacoes = (await amb.banco.query(
          `SELECT autor_id, entidade_id, antes, depois FROM auditoria
            WHERE entidade = 'usuarios' AND acao = 'DESATIVACAO' AND entidade_id = ANY($1::uuid[])`,
          [[a.id, b.id]],
        )) as Array<Record<string, unknown>>;
        expect(desativacoes).toEqual([
          { autor_id: venceu!.autor.id, entidade_id: venceu!.alvo.id, antes: { ativo: true }, depois: { ativo: false } },
        ]);
        vencedores.push(venceu!.autor === a ? 'A' : 'B');
      } finally {
        await reativarOutrosAdministradores();
      }
    }
    expect(vencedores).toHaveLength(RODADAS_DA_CORRIDA);
  }, 180_000);
});
