/**
 * Aceite do Marco 4 (X6): LGPD do Cliente com PostgreSQL real.
 * TC-LEG-03 (exportação em JSON, janela de 24 h e só a mais recente guardada, D-66) e TC-LEG-04
 * (exclusão bloqueada por Pedido ativo, anonimização, retenção dos Pedidos e e-mail/CPF liberados).
 *
 * Simulado por SQL: o "relógio controlado" do caso vira o recuo de `exportacoes_dados.criado_em`
 * (decisão 7 do plano-m4: a janela é conferida em SQL). Pedidos, Pagamentos, Avaliações, Lista de
 * Desejos, Carrinho, consentimento, Notificações (relay do outbox) e o novo cadastro passam pelas rotas
 * e jobs reais. O `SenhaService` é trocado só para o cadastro não depender da consulta de senhas vazadas
 * na rede (como em conta-perfil.e2e-spec.ts).
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomInt } from 'node:crypto';
import * as argon2 from 'argon2';
import { SenhaService } from '../src/modules/auth/senha.service.js';
import { AmbienteAdminOperacao, gerarCpfValido } from './apoio-admin-operacao.js';
import { SENHA } from './apoio-pagamentos.js';
import { removerUsuariosDeTeste } from './apoio-usuarios.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

/** Chaves que nunca podem aparecer na exportação (RNF-SEG-18); `trocaSenhaObrigatoria` é permitida. */
const CHAVE_PROIBIDA = /^senha|hash|token|cvv|numero_?cartao/i;

/** Todas as chaves do JSON, em qualquer nível. */
function chaves(valor: unknown): string[] {
  if (Array.isArray(valor)) return valor.flatMap(chaves);
  if (valor && typeof valor === 'object')
    return Object.entries(valor).flatMap(([chave, filho]) => [chave, ...chaves(filho)]);
  return [];
}

executar('LGPD: exportação e exclusão de conta (PostgreSQL)', () => {
  const amb = new AmbienteAdminOperacao((modulo) =>
    modulo.overrideProvider(SenhaService).useValue({
      gerarHash: (senha: string) => argon2.hash(senha.normalize('NFC'), { type: argon2.argon2id }),
    }),
  );
  /** Usuários criados pelo cadastro da API (fora da limpeza do ambiente). */
  const cadastrados: string[] = [];

  beforeAll(() => amb.iniciar(), 60_000);
  afterAll(async () => {
    // Falha na limpeza nunca pode deixar a app aberta (o Jest ficaria pendurado).
    try {
      if (amb.banco?.isInitialized && cadastrados.length) {
        await amb.banco.query('DELETE FROM tokens_renovacao WHERE usuario_id = ANY($1::uuid[])', [cadastrados]);
        await removerUsuariosDeTeste(amb.banco, cadastrados);
      }
    } finally {
      await amb.encerrar();
    }
  }, 120_000);

  function exportar(auth: string, senhaAtual: string) {
    return amb.http().post('/v1/conta/exportacao').set('Authorization', auth).send({ senhaAtual });
  }

  function excluir(auth: string, corpo: object) {
    return amb.http().post('/v1/conta/exclusao').set('Authorization', auth).send(corpo);
  }

  function login(email: string, senha = SENHA) {
    return amb.http().post('/v1/auth/login').send({ email, senha });
  }

  function desejar(auth: string, produtoId: string) {
    return amb.http().post('/v1/lista-desejos/itens').set('Authorization', auth).send({ produtoId }).expect(201);
  }

  function avaliar(auth: string, produtoId: string, nota: number) {
    return amb
      .http()
      .post(`/v1/produtos/${produtoId}/avaliacoes`)
      .set('Authorization', auth)
      .send({ nota, comentario: 'Avaliacao do teste LGPD' })
      .expect(201);
  }

  async function exportacoesDe(clienteId: string): Promise<Array<{ id: string; criado_em: Date }>> {
    return (await amb.banco.query('SELECT id, criado_em FROM exportacoes_dados WHERE cliente_id = $1', [clienteId])) as Array<{
      id: string;
      criado_em: Date;
    }>;
  }

  it(
    'TC-LEG-03 exige senha, exporta só os dados do titular sem senha/hash/token, reaproveita em 24 h e guarda só a mais recente',
    async () => {
      const produto = await amb.criarProduto('leg03', { estoque: 10 });
      const item = [{ produtoId: produto, quantidade: 1 }];
      const titular = await amb.clienteCompra('leg03');
      const pedido = (await amb.pedidoEntregue(titular, item)).id;
      const avaliacao = (await avaliar(titular.auth, produto, 4)).body.id as string;
      await desejar(titular.auth, produto);
      await amb.http().patch('/v1/conta').set('Authorization', titular.auth).send({ consentimentoMarketing: true }).expect(200);
      const sessaoExtra = await login(titular.email).expect(200);
      // Outro Cliente com dados próprios: nada dele pode vazar na exportação do titular.
      const outro = await amb.clienteCompra('leg03-outro');
      const pedidoOutro = await amb.pedidoAguardando(outro, item);
      await desejar(outro.auth, produto);

      // Passo 1: senha incorreta é recusada e não gera exportação.
      const errada = await exportar(titular.auth, 'Senha errada do titular').expect(401);
      expect(errada.body.codigo).toBe('CREDENCIAIS_INVALIDAS');
      expect(await exportacoesDe(titular.id)).toEqual([]);

      // Passo 2: JSON completo do próprio Cliente.
      const primeira = await exportar(titular.auth, SENHA).expect(200);
      expect(primeira.body).toMatchObject({ id: expect.any(String), criadoEm: expect.any(String), reutilizada: false });
      const dados = primeira.body.dados as {
        conta: { id: string; email: string; consentimentoMarketing: boolean };
        enderecos: Array<{ id: string }>;
        pedidos: Array<{ id: string }>;
        avaliacoes: Array<{ id: string }>;
        listaDesejos: Array<{ produtoId: string }>;
      };
      expect(dados.conta).toMatchObject({ id: titular.id, email: titular.email, consentimentoMarketing: true });
      expect(dados.enderecos.map((e) => e.id)).toEqual([titular.enderecoId]);
      expect(dados.pedidos.map((p) => p.id)).toEqual([pedido]);
      expect(dados.avaliacoes.map((a) => a.id)).toEqual([avaliacao]);
      expect(dados.listaDesejos).toEqual([expect.objectContaining({ produtoId: produto })]);

      // Varredura recursiva: nenhuma chave de credencial e nenhum valor de senha, hash ou token.
      expect(chaves(dados).filter((chave) => CHAVE_PROIBIDA.test(chave))).toEqual([]);
      const [{ senha_hash: senhaHash }] = (await amb.banco.query('SELECT senha_hash FROM usuarios WHERE id = $1', [
        titular.id,
      ])) as [{ senha_hash: string }];
      const texto = JSON.stringify(primeira.body);
      for (const segredo of [
        SENHA,
        senhaHash,
        '$argon2',
        titular.auth.replace(/^Bearer /, ''),
        sessaoExtra.body.accessToken as string,
        sessaoExtra.body.refreshToken as string,
      ])
        expect(texto.includes(segredo)).toBe(false);
      for (const alheio of [outro.id, outro.email, outro.enderecoId, pedidoOutro]) expect(texto.includes(alheio)).toBe(false);
      expect((await exportacoesDe(titular.id)).map((e) => e.id)).toEqual([primeira.body.id]);

      // Passo 3: "1 hora depois" (criado_em recuado por SQL) devolve a mesma exportação, sem gerar outra.
      await amb.banco.query("UPDATE exportacoes_dados SET criado_em = now() - interval '1 hour' WHERE cliente_id = $1", [
        titular.id,
      ]);
      const reaproveitada = await exportar(titular.auth, SENHA).expect(200);
      expect(reaproveitada.body).toMatchObject({ id: primeira.body.id, reutilizada: true });
      expect(reaproveitada.body.dados).toEqual(dados);
      expect((await exportacoesDe(titular.id)).map((e) => e.id)).toEqual([primeira.body.id]);

      // Passo 4: 25 h depois (SQL) gera outra e só a mais recente fica no banco (D-66).
      await amb.banco.query("UPDATE exportacoes_dados SET criado_em = now() - interval '25 hours' WHERE cliente_id = $1", [
        titular.id,
      ]);
      const nova = await exportar(titular.auth, SENHA).expect(200);
      expect(nova.body.reutilizada).toBe(false);
      expect(nova.body.id).not.toBe(primeira.body.id);
      const guardadas = await exportacoesDe(titular.id);
      expect(guardadas.map((e) => e.id)).toEqual([nova.body.id]);
      expect(Date.now() - new Date(guardadas[0]!.criado_em).getTime()).toBeLessThan(10 * 60_000);
    },
    180_000,
  );

  it(
    'TC-LEG-04 bloqueia com Pedido ativo, anonimiza B (sem dado pessoal no outbox), revoga sessões, mantém Pedido e Avaliação e libera e-mail/CPF',
    async () => {
      const produto = await amb.criarProduto('leg04', { estoque: 20 });
      const item = [{ produtoId: produto, quantidade: 1 }];

      // Cliente A com 1 Pedido Em Separação.
      const clienteA = await amb.clienteCompra('leg04-a');
      const pedidoA = (await amb.pedidoEmSeparacao(clienteA, item)).id;

      // Cliente B: nome, CPF (válido, para o recadastro) e telefone únicos.
      const clienteB = await amb.clienteCompra('leg04-b');
      const nomeB = `Cliente Leg04 ${amb.sufixo}`;
      const cpfB = gerarCpfValido();
      const telefoneB = `11${String(randomInt(900_000_000, 1_000_000_000))}`;
      await amb.banco.query('UPDATE usuarios SET nome = $2, cpf = $3, telefone = $4 WHERE id = $1', [
        clienteB.id,
        nomeB,
        cpfB,
        telefoneB,
      ]);
      // Pedido Entregue + Avaliação; outro Pedido com Pagamento recusado e cancelado pelo próprio B.
      const entregue = (await amb.pedidoEntregue(clienteB, item)).id;
      const avaliacao = (await avaliar(clienteB.auth, produto, 2)).body.id as string;
      const recusado = await amb.pedidoAguardando(clienteB, item);
      const tentativa = await amb
        .criarPagamento(clienteB.auth, recusado, {
          forma: 'CARTAO_CREDITO',
          parcelas: 1,
          cartao: { numero: '4000000000000002', nomeTitular: nomeB, validadeMes: 12, validadeAno: 2030, cvv: '8427' },
        })
        .expect(201);
      expect(tentativa.body.status).toBe('RECUSADO');
      await amb.cancelarComoCliente(clienteB.auth, recusado).expect(200);
      const pedidosB = [entregue, recusado];
      // Carrinho, Lista de Desejos, Notificações (relay real do outbox) e 1 exportação salva.
      await amb.adicionarAoCarrinho(clienteB.auth, produto);
      await desejar(clienteB.auth, produto);
      const eventosB = (
        (await amb.banco.query('SELECT id FROM outbox_eventos WHERE agregado_id = ANY($1::uuid[])', [pedidosB])) as Array<{
          id: string;
        }>
      ).map((e) => e.id);
      expect(eventosB.length).toBeGreaterThan(0);
      await amb.publicar(eventosB);
      await exportar(clienteB.auth, SENHA).expect(200);
      const contarDeB = async () => ({
        enderecos: await amb.contar('SELECT count(*) AS n FROM enderecos_entrega WHERE cliente_id = $1', [clienteB.id]),
        carrinho: await amb.contar('SELECT count(*) AS n FROM carrinhos WHERE cliente_id = $1', [clienteB.id]),
        desejos: await amb.contar('SELECT count(*) AS n FROM itens_lista_desejos WHERE cliente_id = $1', [clienteB.id]),
        notificacoes: await amb.contar('SELECT count(*) AS n FROM notificacoes WHERE usuario_id = $1', [clienteB.id]),
        exportacoes: await amb.contar('SELECT count(*) AS n FROM exportacoes_dados WHERE cliente_id = $1', [clienteB.id]),
        sessoesAtivas: await amb.contar(
          'SELECT count(*) AS n FROM tokens_renovacao WHERE usuario_id = $1 AND revogado_em IS NULL',
          [clienteB.id],
        ),
      });
      const sessaoExtra = await login(clienteB.email).expect(200);
      const antes = await contarDeB();
      for (const [tabela, n] of Object.entries(antes)) expect([tabela, n > 0]).toEqual([tabela, true]);
      const publicaAntes = await amb.http().get(`/v1/produtos/${produto}/avaliacoes`).query({ size: 50 }).expect(200);
      expect(publicaAntes.body.itens).toEqual(expect.arrayContaining([expect.objectContaining({ id: avaliacao, autorNome: nomeB })]));

      // Passo 1: A tem Pedido Em Separação e a exclusão é bloqueada com a lista.
      const bloqueada = await excluir(clienteA.auth, { senhaAtual: SENHA, confirmacao: true }).expect(409);
      expect(bloqueada.body).toMatchObject({
        codigo: 'PEDIDOS_NAO_FINALIZADOS',
        pedidosPendentes: [{ id: pedidoA, numero: await amb.numero(pedidoA), status: 'EM_SEPARACAO' }],
      });
      expect(
        await amb.contar('SELECT count(*) AS n FROM usuarios WHERE id = $1 AND ativo AND anonimizado_em IS NULL AND email = $2', [
          clienteA.id,
          clienteA.email,
        ]),
      ).toBe(1);

      // Passo 2: senha errada recusa sem mudar nada; a correta anonimiza e apaga.
      const errada = await excluir(clienteB.auth, { senhaAtual: 'Senha errada do Cliente B', confirmacao: true }).expect(401);
      expect(errada.body.codigo).toBe('CREDENCIAIS_INVALIDAS');
      expect(await contarDeB()).toEqual(antes);
      await excluir(clienteB.auth, { senhaAtual: SENHA }).expect(400);
      await excluir(clienteB.auth, { senhaAtual: SENHA, confirmacao: true }).expect(204);

      const [linhaB] = (await amb.banco.query(
        `SELECT nome, email, cpf, telefone, senha_hash, ativo, consentimento_marketing,
                anonimizado_em IS NOT NULL AS anonimizado, desativado_em IS NOT NULL AS desativado
           FROM usuarios WHERE id = $1`,
        [clienteB.id],
      )) as Array<Record<string, unknown>>;
      expect(linhaB).toEqual({
        nome: 'Cliente',
        email: null,
        cpf: null,
        telefone: null,
        senha_hash: null,
        ativo: false,
        consentimento_marketing: false,
        anonimizado: true,
        desativado: true,
      });
      expect(await contarDeB()).toEqual({
        enderecos: 0,
        carrinho: 0,
        desejos: 0,
        notificacoes: 0,
        exportacoes: 0,
        sessoesAtivas: 0,
      });
      expect(
        await amb.contar(
          "SELECT count(*) AS n FROM tokens_renovacao WHERE usuario_id = $1 AND motivo_revogacao = 'EXCLUSAO_CONTA'",
          [clienteB.id],
        ),
      ).toBeGreaterThanOrEqual(2);
      expect(await amb.auditoria('usuarios', clienteB.id)).toEqual(
        expect.arrayContaining([{ acao: 'DESATIVACAO', autor_id: clienteB.id }]),
      );
      // Pedidos guardados por 5 anos, sem perder itens nem Histórico.
      expect(await amb.contar('SELECT count(*) AS n FROM pedidos WHERE cliente_id = $1', [clienteB.id])).toBe(2);
      // Nenhum payload do outbox dos Pedidos de B leva e-mail, nome, CPF ou telefone dele.
      expect(
        await amb.contar(
          `SELECT count(*) AS n FROM outbox_eventos
            WHERE (agregado_id = ANY($1::uuid[]) OR payload->>'pedidoId' = ANY($1::text[]))
              AND (strpos(payload::text, $2) > 0 OR strpos(payload::text, $3) > 0
                OR strpos(payload::text, $4) > 0 OR strpos(payload::text, $5) > 0)`,
          [pedidosB, clienteB.email, nomeB, cpfB, telefoneB],
        ),
      ).toBe(0);

      // Passo 3: sessões revogadas e login antigo recusado.
      await amb.ler(clienteB.auth, '/v1/conta').expect(401);
      await amb.ler(`Bearer ${sessaoExtra.body.accessToken as string}`, '/v1/conta').expect(401);
      await amb.http().post('/v1/auth/renovacao').send({ refreshToken: sessaoExtra.body.refreshToken }).expect(401);
      await login(clienteB.email).expect(401);

      // A Avaliação continua publicada, agora como "Cliente".
      const publica = await amb.http().get(`/v1/produtos/${produto}/avaliacoes`).query({ size: 50 }).expect(200);
      expect(publica.body.itens).toEqual(expect.arrayContaining([expect.objectContaining({ id: avaliacao, autorNome: 'Cliente' })]));

      // O Administrador ainda consulta o Pedido de B com o Endereço gravado.
      const detalhe = await amb.ler(amb.adm1.auth, `/v1/admin/pedidos/${entregue}`).expect(200);
      expect(detalhe.body).toMatchObject({
        id: entregue,
        status: 'ENTREGUE',
        cliente: { id: clienteB.id, nome: 'Cliente', email: null, anonimizado: true },
        enderecoEntrega: {
          destinatario: 'Cliente Pedidos',
          cep: '60000000',
          logradouro: 'Rua Teste',
          numero: '123',
          bairro: 'Centro',
          cidade: 'Fortaleza',
          uf: 'CE',
        },
      });
      expect(detalhe.body.itens).toEqual([expect.objectContaining({ produtoId: produto })]);

      // E-mail e CPF liberados: novo cadastro com os mesmos dados é aceito.
      const cadastro = await amb
        .http()
        .post('/v1/auth/cadastro')
        .send({ nome: 'Cliente Novo', cpf: cpfB, email: clienteB.email, telefone: telefoneB, senha: SENHA })
        .expect(201);
      const novoId = cadastro.body.usuario.id as string;
      cadastrados.push(novoId);
      expect(novoId).not.toBe(clienteB.id);
      expect(cadastro.body.usuario).toMatchObject({ email: clienteB.email, cpf: cpfB });
    },
    240_000,
  );
});
