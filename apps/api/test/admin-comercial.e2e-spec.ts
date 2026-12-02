/**
 * Aceite do Marco 4 (X5): Promoções, Cupons, Frete e limites da loja no painel do Administrador.
 * TC-ADM-06, TC-ADM-07 e TC-ADM-08 (docs/requisitos/casos-de-teste.md).
 *
 * Banco compartilhado com as outras suítes: Produtos, Cupons e Clientes têm nomes únicos, as contagens
 * são filtradas pelos dados do próprio teste e a auditoria é lida por SQL (não há rota de consulta).
 * O TC-ADM-08 altera estado global (faixas da Região de dígito 4 e `configuracoes_loja`): o estado
 * original é fotografado antes e restaurado por SQL no `finally` do teste e de novo no afterAll.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type { ClienteTeste } from './apoio-pagamentos.js';
import { AmbientePedidos, type ClienteCompra } from './apoio-pedidos.js';
import { removerUsuariosDeTeste } from './apoio-usuarios.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

const DIA_MS = 86_400_000;
const daqui = (dias: number) => new Date(Date.now() + dias * DIA_MS).toISOString();

/**
 * Região do TC-ADM-08. A 0 (a do texto do caso) fica de fora: catalogo-frete insere faixas cruas nela
 * contando que esteja vazia. A 6 é a dos Pedidos e Pagamentos das outras suítes.
 */
const DIGITO = '4';
const CEP_REGIAO = '40000000';

type Linha = Record<string, unknown>;

interface LinhaAuditoria {
  acao: string;
  autor_id: string | null;
  antes: Linha | null;
  depois: Linha | null;
}

interface FotoFrete {
  regiao: Linha;
  faixas: Linha[];
  config: Linha;
}

interface Faixa {
  pesoMinGramas: number;
  pesoMaxGramas: number | null;
  valorCentavos: number;
}

/** Campos da configuração que o TC-ADM-08 muda e a restauração devolve. */
const CAMPOS_CONFIG = [
  'frete_gratis_acima_de_centavos',
  'max_unidades_por_produto',
  'max_pedidos_aguardando',
  'parcela_minima_centavos',
  'atualizado_por_id',
];

executar('Promoções, Cupons e Frete no painel (PostgreSQL)', () => {
  const amb = new AmbientePedidos();
  let adm: ClienteTeste | undefined;
  /** Estado original do TC-ADM-08 ainda por restaurar. */
  let pendente: FotoFrete | undefined;

  beforeAll(async () => {
    await amb.iniciar();
    adm = await amb.criarUsuarioInternoAutenticado('ADMINISTRADOR', `comercial-${amb.sufixo}`);
  }, 60_000);

  afterAll(async () => {
    try {
      if (amb.banco?.isInitialized) {
        await restaurarFrete();
        // O Administrador do teste é autor da auditoria (e de Promoções e Cupons): fica só inativo.
        // Sessões antes do helper: se nenhum teste chegou a auditar, ele apaga o Usuário.
        if (adm) {
          await amb.banco.query('DELETE FROM tokens_renovacao WHERE usuario_id = $1', [adm.id]);
          await removerUsuariosDeTeste(amb.banco, [adm.id]);
        }
      }
    } finally {
      await amb.encerrar();
    }
  }, 60_000);

  const admin = {
    get: (url: string) => amb.http().get(`/v1/admin${url}`).set('Authorization', adm!.auth),
    post: (url: string, corpo?: object) =>
      amb.http().post(`/v1/admin${url}`).set('Authorization', adm!.auth).send(corpo),
    put: (url: string, corpo: object) => amb.http().put(`/v1/admin${url}`).set('Authorization', adm!.auth).send(corpo),
    patch: (url: string, corpo: object) =>
      amb.http().patch(`/v1/admin${url}`).set('Authorization', adm!.auth).send(corpo),
    delete: (url: string) => amb.http().delete(`/v1/admin${url}`).set('Authorization', adm!.auth),
  };

  async function auditoria(entidade: string, entidadeId: string): Promise<LinhaAuditoria[]> {
    return (await amb.banco.query(
      'SELECT acao, autor_id, antes, depois FROM auditoria WHERE entidade = $1 AND entidade_id = $2 ORDER BY criado_em, id',
      [entidade, entidadeId],
    )) as LinhaAuditoria[];
  }

  async function slug(produtoId: string): Promise<string> {
    const [linha] = (await amb.banco.query('SELECT slug FROM produtos WHERE id = $1', [produtoId])) as Array<{
      slug: string;
    }>;
    return linha!.slug;
  }

  /** Valores cobrados do Pedido e do seu único item, como gravados na criação. */
  async function pedidoNoBanco(pedidoId: string): Promise<Linha> {
    const [linha] = (await amb.banco.query(
      `SELECT p.subtotal_centavos::int AS subtotal, p.desconto_cupom_centavos::int AS desconto, p.cupom_codigo::text AS cupom,
              p.frete_centavos::int AS frete, p.frete_gratis, p.total_centavos::int AS total, p.regiao_frete_digito AS regiao,
              p.prazo_entrega_dias_uteis AS prazo, i.preco_unitario_original_centavos::int AS preco_original,
              i.preco_unitario_centavos::int AS preco, i.promocao_id
         FROM pedidos p JOIN itens_pedido i ON i.pedido_id = p.id WHERE p.id = $1`,
      [pedidoId],
    )) as Linha[];
    return linha!;
  }

  // ------------------------------------------------------------ TC-ADM-08: foto e restauração

  async function fotografarFrete(): Promise<FotoFrete> {
    const [regiao] = (await amb.banco.query('SELECT to_jsonb(r) AS l FROM regioes_frete r WHERE digito_cep = $1', [
      DIGITO,
    ])) as Array<{ l: Linha }>;
    const faixas = (await amb.banco.query(
      'SELECT to_jsonb(f) AS l FROM faixas_frete f WHERE regiao_frete_id = $1 ORDER BY peso_min_gramas',
      [regiao!.l.id],
    )) as Array<{ l: Linha }>;
    const [config] = (await amb.banco.query('SELECT to_jsonb(c) AS l FROM configuracoes_loja c LIMIT 1')) as Array<{
      l: Linha;
    }>;
    return { regiao: regiao!.l, faixas: faixas.map((f) => f.l), config: config!.l };
  }

  /** Volta a Região e a configuração da loja às linhas fotografadas (ids e carimbos inclusive). */
  async function restaurarFrete(): Promise<void> {
    const foto = pendente;
    if (!foto) return;
    await amb.banco.transaction(async (m) => {
      await m.query('DELETE FROM faixas_frete WHERE regiao_frete_id = $1', [foto.regiao.id]);
      await m.query('INSERT INTO faixas_frete SELECT * FROM jsonb_populate_recordset(NULL::faixas_frete, $1::jsonb)', [
        JSON.stringify(foto.faixas),
      ]);
      await m.query(
        `UPDATE regioes_frete r SET prazo_entrega_dias_uteis = o.prazo_entrega_dias_uteis, atualizado_em = o.atualizado_em
           FROM jsonb_populate_record(NULL::regioes_frete, $1::jsonb) o WHERE r.id = o.id`,
        [JSON.stringify(foto.regiao)],
      );
      await m.query(
        `UPDATE configuracoes_loja c SET frete_gratis_acima_de_centavos = o.frete_gratis_acima_de_centavos,
                max_unidades_por_produto = o.max_unidades_por_produto, max_pedidos_aguardando = o.max_pedidos_aguardando,
                parcela_minima_centavos = o.parcela_minima_centavos, atualizado_por_id = o.atualizado_por_id,
                atualizado_em = o.atualizado_em
           FROM jsonb_populate_record(NULL::configuracoes_loja, $1::jsonb) o WHERE c.id = o.id`,
        [JSON.stringify(foto.config)],
      );
    });
    pendente = undefined;
  }

  // ------------------------------------------------------------------------------ TC-ADM-06

  it('TC-ADM-06 recusa preço inválido e sobreposição, cria e exclui Promoção futura e encerra a vigente sem mudar o Pedido antigo', async () => {
    const produto = await amb.criarProduto('adm06', { estoque: 10, precoCentavos: 50000 });
    const produtoSlug = await slug(produto);
    // PR1 vigente com início no passado: a API não cria Promoção retroativa, então nasce por SQL.
    const pr1 = await amb.id(
      `INSERT INTO promocoes (produto_id, preco_promocional_centavos, inicio_em, fim_em, criado_por_id)
       VALUES ($1, 40000, now() - interval '1 day', now() + interval '9 days', $2) RETURNING id`,
      [produto, amb.admin],
    );
    const vigente = await amb.http().get(`/v1/produtos/${produtoSlug}`).expect(200);
    expect(vigente.body).toMatchObject({
      precoOriginalCentavos: 50000,
      precoAtualCentavos: 40000,
      promocaoVigente: { id: pr1, precoPromocionalCentavos: 40000 },
    });

    // Pedido feito durante PR1 pela rota real.
    const cliente = await amb.clienteCompra('adm06');
    const pedido = await amb.pedidoPagoNoCartao(cliente, [{ produtoId: produto, quantidade: 1 }]);
    const pedidoAntes = await pedidoNoBanco(pedido.id);
    expect(pedidoAntes).toMatchObject({ preco_original: 50000, preco: 40000, promocao_id: pr1, subtotal: 40000 });

    const promocoesDoProduto = () => amb.contar('SELECT count(*) AS n FROM promocoes WHERE produto_id = $1', [produto]);
    const auditoriasDoProduto = () =>
      amb.contar(
        "SELECT count(*) AS n FROM auditoria WHERE entidade = 'promocoes' AND entidade_id IN (SELECT id FROM promocoes WHERE produto_id = $1)",
        [produto],
      );

    // Passo 1: preço igual ao do Produto (num período livre, para isolar a regra) e período sobreposto a PR1.
    const precoIgual = await admin
      .post(`/produtos/${produto}/promocoes`, { precoPromocionalCentavos: 50000, inicioEm: daqui(30), fimEm: daqui(31) })
      .expect(422);
    expect(precoIgual.body.codigo).toBe('PRECO_PROMOCIONAL_INVALIDO');
    expect(precoIgual.body.erros).toEqual([expect.objectContaining({ campo: 'precoPromocionalCentavos' })]);
    const sobreposta = await admin
      .post(`/produtos/${produto}/promocoes`, { precoPromocionalCentavos: 39000, inicioEm: daqui(4), fimEm: daqui(14) })
      .expect(409);
    expect(sobreposta.body).toMatchObject({
      codigo: 'PROMOCAO_SOBREPOSTA',
      promocaoConflitante: { id: pr1, precoPromocionalCentavos: 40000 },
    });
    expect(await promocoesDoProduto()).toBe(1);
    expect(await auditoriasDoProduto()).toBe(0);

    // Passo 2: PR2 futura, criada e excluída.
    const criada = await admin
      .post(`/produtos/${produto}/promocoes`, { precoPromocionalCentavos: 42000, inicioEm: daqui(10), fimEm: daqui(19) })
      .expect(201);
    const pr2 = criada.body.id as string;
    expect(criada.body).toMatchObject({ produtoId: produto, precoPromocionalCentavos: 42000, vigente: false });
    const lista = await admin.get(`/produtos/${produto}/promocoes`).expect(200);
    expect((lista.body.itens as Array<{ id: string }>).map((p) => p.id).sort()).toEqual([pr1, pr2].sort());
    await admin.delete(`/promocoes/${pr2}`).expect(204);
    expect(await amb.contar('SELECT count(*) AS n FROM promocoes WHERE id = $1', [pr2])).toBe(0);
    const auditoriaPr2 = await auditoria('promocoes', pr2);
    expect(auditoriaPr2).toEqual([
      expect.objectContaining({ acao: 'CRIACAO', autor_id: adm!.id, antes: null }),
      expect.objectContaining({ acao: 'EXCLUSAO', autor_id: adm!.id, depois: null }),
    ]);
    expect(auditoriaPr2[0]!.depois).toMatchObject({ produto_id: produto, preco_promocional_centavos: 42000 });
    expect(auditoriaPr2[1]!.antes).toMatchObject({ produto_id: produto, preco_promocional_centavos: 42000 });

    // Passo 3: encerra PR1 agora; o preço volta e o Pedido antigo fica como estava.
    const encerrada = await admin.post(`/promocoes/${pr1}/encerramento`).expect(200);
    expect(encerrada.body).toMatchObject({ id: pr1, vigente: false });
    expect(Date.parse(encerrada.body.fimEm as string)).toBeLessThanOrEqual(Date.now());
    expect(await amb.contar('SELECT count(*) AS n FROM promocoes WHERE id = $1 AND fim_em <= now()', [pr1])).toBe(1);
    const semPromocao = await amb.http().get(`/v1/produtos/${produtoSlug}`).expect(200);
    expect(semPromocao.body).toMatchObject({ precoAtualCentavos: 50000, promocaoVigente: null });
    const detalhe = await amb.http().get(`/v1/pedidos/${pedido.id}`).set('Authorization', cliente.auth).expect(200);
    expect(detalhe.body.itens).toEqual([
      expect.objectContaining({ precoUnitarioOriginalCentavos: 50000, precoUnitarioCentavos: 40000, promocaoId: pr1 }),
    ]);
    expect(await pedidoNoBanco(pedido.id)).toEqual(pedidoAntes);
    const auditoriaPr1 = await auditoria('promocoes', pr1);
    expect(auditoriaPr1).toEqual([expect.objectContaining({ acao: 'ALTERACAO', autor_id: adm!.id })]);
    expect(auditoriaPr1[0]!.antes!.fim_em).not.toEqual(auditoriaPr1[0]!.depois!.fim_em);
    // Já encerrada: não há o que encerrar de novo, e nada é auditado.
    const deNovo = await admin.post(`/promocoes/${pr1}/encerramento`).expect(409);
    expect(deNovo.body.codigo).toBe('PROMOCAO_NAO_VIGENTE');
    expect(await auditoria('promocoes', pr1)).toHaveLength(1);
  }, 60_000);

  // ------------------------------------------------------------------------------ TC-ADM-07

  it('TC-ADM-07 recusa código repetido e valores inválidos, trava tipo e valor após o uso e impede o uso desativado', async () => {
    // PROMO10 com sufixo da execução: o código é único no banco compartilhado.
    const codigo = `PROMO10${amb.sufixo}`.toUpperCase();
    const corpo = {
      codigo,
      tipo: 'PERCENTUAL',
      percentual: 10,
      tetoDescontoCentavos: 5000,
      validoDe: daqui(-1 / 24),
      validoAte: daqui(10),
      limiteUsos: 5,
      umUsoPorCliente: false,
      acumulaComPromocao: true,
    };
    const criado = await admin.post('/cupons', corpo).expect(201);
    const cupomId = criado.body.id as string;
    expect(criado.body).toMatchObject({ codigo, tipo: 'PERCENTUAL', percentual: 10, ativo: true, usos: 0, jaUtilizado: false });

    // Pré-condição: PROMO10 usado num Pedido real. 10% de R$ 800,00 passa do teto: o desconto fica em R$ 50,00.
    const produto = await amb.criarProduto('adm07', { estoque: 10, precoCentavos: 80000 });
    const cliente = await amb.clienteCompra('adm07');
    const pedido = await amb.pedidoPagoNoCartao(cliente, [{ produtoId: produto, quantidade: 1 }], codigo);
    const pedidoAntes = await pedidoNoBanco(pedido.id);
    expect(pedidoAntes).toMatchObject({ cupom: codigo, desconto: 5000, subtotal: 80000 });

    // Passo 1: código repetido sem diferenciar maiúsculas, percentual de 101% e fim antes do início.
    const repetido = await admin.post('/cupons', { ...corpo, codigo: codigo.toLowerCase() }).expect(409);
    expect(repetido.body.codigo).toBe('CUPOM_DUPLICADO');
    const p101 = `P101${amb.sufixo}`.toUpperCase();
    const acima = await admin.post('/cupons', { ...corpo, codigo: p101, percentual: 101 }).expect(400);
    expect(acima.body.codigo).toBe('VALIDACAO_ENTRADA');
    expect(acima.body.erros).toEqual(expect.arrayContaining([expect.objectContaining({ campo: 'percentual' })]));
    const pfim = `PFIM${amb.sufixo}`.toUpperCase();
    const invertido = await admin
      .post('/cupons', { ...corpo, codigo: pfim, validoDe: daqui(5), validoAte: daqui(1) })
      .expect(400);
    expect(invertido.body.codigo).toBe('VALIDACAO_ENTRADA');
    expect(invertido.body.erros).toEqual(expect.arrayContaining([expect.objectContaining({ campo: 'validoAte' })]));
    expect(
      await amb.contar('SELECT count(*) AS n FROM cupons WHERE codigo = ANY($1::citext[])', [[codigo, p101, pfim]]),
    ).toBe(1);

    // Passo 2: tipo e valor travados depois do primeiro uso (RN-PRC-15); validade e limite mudam.
    const tipo = await admin.patch(`/cupons/${cupomId}`, { tipo: 'VALOR_FIXO', valorCentavos: 1000 }).expect(409);
    expect(tipo.body.codigo).toBe('CUPOM_JA_UTILIZADO');
    const valor = await admin.patch(`/cupons/${cupomId}`, { percentual: 20 }).expect(409);
    expect(valor.body.codigo).toBe('CUPOM_JA_UTILIZADO');
    const novaValidade = daqui(20);
    const alterado = await admin.patch(`/cupons/${cupomId}`, { validoAte: novaValidade, limiteUsos: 10 }).expect(200);
    expect(alterado.body).toMatchObject({
      tipo: 'PERCENTUAL',
      percentual: 10,
      limiteUsos: 10,
      validoAte: novaValidade,
      ativo: true,
    });

    // Controle: antes de desativar, outro Cliente ainda consegue aplicar o Cupom.
    const outro = await amb.clienteCompra('adm07-b');
    await amb.encherCarrinho(outro.id, [{ produtoId: produto, quantidade: 1 }]);
    const entrada = { enderecoEntregaId: outro.enderecoId, formaPagamento: 'PIX' as const, cupomCodigo: codigo };
    const aceita = await amb.revisar(outro.auth, entrada).expect(200);
    expect(aceita.body.descontoCupomCentavos).toBe(5000);

    // Passo 3: desativa, consulta os usos e tenta aplicar de novo.
    const desativado = await admin.patch(`/cupons/${cupomId}`, { ativo: false }).expect(200);
    expect(desativado.body).toMatchObject({ ativo: false, usos: 1, jaUtilizado: true });
    const usos = await admin.get(`/cupons/${cupomId}/usos`).expect(200);
    expect(usos.body).toMatchObject({ total: 1, totalUsosAtivos: 1, totalDevolvidos: 0 });
    expect(usos.body.itens).toEqual([
      expect.objectContaining({ pedidoId: pedido.id, clienteId: cliente.id, descontoCentavos: 5000, devolvidoEm: null }),
    ]);
    const recusada = await amb.revisar(outro.auth, entrada).expect(422);
    expect(recusada.body.codigo).toBe('CUPOM_INVALIDO');
    const cotacao = await amb
      .http()
      .post('/v1/frete/calcular')
      .send({ cep: '60000000', itens: [{ produtoId: produto, quantidade: 1 }], cupomCodigo: codigo })
      .expect(422);
    expect(cotacao.body.codigo).toBe('CUPOM_INVALIDO');
    expect(await amb.pedidosDoCliente(outro.id)).toEqual([]);

    // O Pedido antigo e o uso dele continuam intactos.
    expect(await pedidoNoBanco(pedido.id)).toEqual(pedidoAntes);
    expect(
      await amb.contar(
        'SELECT count(*) AS n FROM usos_cupom WHERE cupom_id = $1 AND pedido_id = $2 AND devolvido_em IS NULL',
        [cupomId, pedido.id],
      ),
    ).toBe(1);

    // Auditoria: só as três mutações bem-sucedidas, todas do Administrador.
    const trilha = await auditoria('cupons', cupomId);
    expect(trilha.map((l) => [l.acao, l.autor_id])).toEqual([
      ['CRIACAO', adm!.id],
      ['ALTERACAO', adm!.id],
      ['DESATIVACAO', adm!.id],
    ]);
    expect(trilha[0]!.depois).toMatchObject({ codigo, tipo: 'PERCENTUAL', percentual: 10, teto_desconto_centavos: 5000 });
    expect(Object.keys(trilha[1]!.depois!).sort()).toEqual(['limite_usos', 'valido_ate']);
    expect(trilha[1]!.depois).toMatchObject({ limite_usos: 10 });
    expect(trilha[2]).toMatchObject({ antes: { ativo: true }, depois: { ativo: false } });
  }, 60_000);

  // ------------------------------------------------------------------------------ TC-ADM-08

  it('TC-ADM-08 recusa faixas e limites inválidos, grava os válidos para novos cálculos e não muda o Pedido antigo', async () => {
    const original = await fotografarFrete();
    pendente = original;
    const regiaoId = original.regiao.id as string;
    const configId = original.config.id as string;
    try {
      const produto = await amb.criarProduto('adm08', { estoque: 10, precoCentavos: 1000, pesoGramas: 500 });
      // O Produto fica abaixo do Frete grátis atual: o valor da faixa aparece na cotação.
      expect(Number(original.config.frete_gratis_acima_de_centavos)).toBeGreaterThan(1000);
      const cotar = () =>
        amb
          .http()
          .post('/v1/frete/calcular')
          .send({ cep: CEP_REGIAO, itens: [{ produtoId: produto, quantidade: 1 }] })
          .expect(200);
      const auditoriasDe = (entidade: string, id: string) =>
        amb.contar('SELECT count(*) AS n FROM auditoria WHERE entidade = $1 AND entidade_id = $2', [entidade, id]);
      const faixasNoBanco = async () =>
        (
          (await amb.banco.query(
            'SELECT to_jsonb(f) AS l FROM faixas_frete f WHERE regiao_frete_id = $1 ORDER BY peso_min_gramas',
            [regiaoId],
          )) as Array<{ l: Linha }>
        ).map((f) => f.l);
      const auditoriasRegiao = await auditoriasDe('regioes_frete', regiaoId);

      // Passo 1: começa em 100 g, buraco entre 1.000 g e 1.500 g, sobreposição e última faixa fechada.
      const faixa = (pesoMinGramas: number, pesoMaxGramas: number | null, valorCentavos: number): Faixa => ({
        pesoMinGramas,
        pesoMaxGramas,
        valorCentavos,
      });
      const invalidas: Array<[Faixa[], string]> = [
        [[faixa(100, 1000, 1500), faixa(1000, null, 2500)], 'faixas.0.pesoMinGramas'],
        [[faixa(0, 1000, 1500), faixa(1500, null, 2500)], 'faixas.1.pesoMinGramas'],
        [[faixa(0, 1000, 1500), faixa(800, null, 2500)], 'faixas.1.pesoMinGramas'],
        [[faixa(0, 1000, 1500), faixa(1000, 5000, 2500)], 'faixas.1.pesoMaxGramas'],
      ];
      for (const [faixas, campo] of invalidas) {
        const recusa = await admin.put(`/frete/regioes/${DIGITO}`, { prazoEntregaDiasUteis: 7, faixas }).expect(422);
        expect(recusa.body.codigo).toBe('FAIXAS_FRETE_INVALIDAS');
        expect(recusa.body.erros).toEqual(expect.arrayContaining([expect.objectContaining({ campo })]));
      }
      expect(await faixasNoBanco()).toEqual(original.faixas);
      expect(await auditoriasDe('regioes_frete', regiaoId)).toBe(auditoriasRegiao);

      // Passo 2: tabela válida de 0 g a 1.000 g e acima de 1.000 g, sem limite superior (enviada fora de ordem).
      const salva = await admin
        .put(`/frete/regioes/${DIGITO}`, {
          prazoEntregaDiasUteis: 7,
          faixas: [faixa(1000, null, 2549), faixa(0, 1000, 1537)],
        })
        .expect(200);
      expect(salva.body).toMatchObject({
        digitoCep: DIGITO,
        prazoEntregaDiasUteis: 7,
        faixas: [
          { pesoMinGramas: 0, pesoMaxGramas: 1000, valorCentavos: 1537 },
          { pesoMinGramas: 1000, pesoMaxGramas: null, valorCentavos: 2549 },
        ],
      });
      expect((await cotar()).body).toMatchObject({ valorCentavos: 1537, freteGratis: false, prazoEntregaDiasUteis: 7 });

      // Pedido antigo pela rota real, entregue na Região, com a tabela do passo 2.
      const base = await amb.clienteCompra('adm08');
      const enderecoId = await amb.id(
        `INSERT INTO enderecos_entrega (cliente_id, apelido, destinatario, cep, logradouro, numero, bairro, cidade, uf)
         VALUES ($1, 'Regiao ${DIGITO}', 'Cliente Frete', $2, 'Rua Teste', '45', 'Centro', 'Salvador', 'BA') RETURNING id`,
        [base.id, CEP_REGIAO],
      );
      const cliente: ClienteCompra = { ...base, enderecoId };
      const pedido = await amb.pedidoPagoNoCartao(cliente, [{ produtoId: produto, quantidade: 1 }]);
      const pedidoAntes = await pedidoNoBanco(pedido.id);
      expect(pedidoAntes).toMatchObject({ regiao: DIGITO, frete: 1537, frete_gratis: false, prazo: 7, total: 2537 });

      // Nova tabela: vale para a cotação seguinte, não para o Pedido já feito.
      await admin
        .put(`/frete/regioes/${DIGITO}`, {
          prazoEntregaDiasUteis: 9,
          faixas: [faixa(0, 500, 1111), faixa(500, 2000, 2222), faixa(2000, null, 3333)],
        })
        .expect(200);
      expect((await cotar()).body).toMatchObject({ valorCentavos: 2222, prazoEntregaDiasUteis: 9 });
      expect(await pedidoNoBanco(pedido.id)).toEqual(pedidoAntes);
      const trilhaRegiao = await auditoria('regioes_frete', regiaoId);
      expect(trilhaRegiao).toHaveLength(auditoriasRegiao + 2);
      expect(trilhaRegiao.slice(-2).map((l) => [l.acao, l.autor_id])).toEqual([
        ['ALTERACAO', adm!.id],
        ['ALTERACAO', adm!.id],
      ]);
      expect(trilhaRegiao.at(-1)).toMatchObject({
        antes: { prazo_entrega_dias_uteis: 7 },
        depois: { prazo_entrega_dias_uteis: 9 },
      });

      // Passo 3: Frete grátis = 0 e limite de unidades = -1 são recusados; depois, valores positivos.
      const atual = (await admin.get('/configuracoes').expect(200)).body as {
        freteGratisAcimaDeCentavos: number;
        maxUnidadesPorProduto: number;
        maxPedidosAguardando: number;
        parcelaMinimaCentavos: number;
        atualizadoEm: string;
      };
      const validos = {
        freteGratisAcimaDeCentavos: atual.freteGratisAcimaDeCentavos,
        maxUnidadesPorProduto: atual.maxUnidadesPorProduto,
        maxPedidosAguardando: atual.maxPedidosAguardando,
        parcelaMinimaCentavos: atual.parcelaMinimaCentavos,
      };
      const auditoriasConfig = await auditoriasDe('configuracoes_loja', configId);
      const freteZero = await admin.put('/configuracoes', { ...validos, freteGratisAcimaDeCentavos: 0 }).expect(400);
      expect(freteZero.body.codigo).toBe('VALIDACAO_ENTRADA');
      expect(freteZero.body.erros).toEqual([expect.objectContaining({ campo: 'freteGratisAcimaDeCentavos' })]);
      const unidades = await admin.put('/configuracoes', { ...validos, maxUnidadesPorProduto: -1 }).expect(400);
      expect(unidades.body.codigo).toBe('VALIDACAO_ENTRADA');
      expect(unidades.body.erros).toEqual([expect.objectContaining({ campo: 'maxUnidadesPorProduto' })]);
      expect((await admin.get('/configuracoes').expect(200)).body).toEqual(atual);
      expect(await auditoriasDe('configuracoes_loja', configId)).toBe(auditoriasConfig);

      // Frete grátis a partir de R$ 0,50 (abaixo do preço do Produto) e limite de unidades diferente do atual.
      const maxUnidades = validos.maxUnidadesPorProduto === 100 ? 99 : validos.maxUnidadesPorProduto + 1;
      const gravada = await admin
        .put('/configuracoes', { ...validos, freteGratisAcimaDeCentavos: 50, maxUnidadesPorProduto: maxUnidades })
        .expect(200);
      expect(gravada.body).toMatchObject({ ...validos, freteGratisAcimaDeCentavos: 50, maxUnidadesPorProduto: maxUnidades });
      expect((await cotar()).body).toMatchObject({ valorCentavos: 0, freteGratis: true });
      expect(await pedidoNoBanco(pedido.id)).toEqual(pedidoAntes);
      const trilhaConfig = await auditoria('configuracoes_loja', configId);
      expect(trilhaConfig).toHaveLength(auditoriasConfig + 1);
      expect(trilhaConfig.at(-1)).toMatchObject({
        acao: 'ALTERACAO',
        autor_id: adm!.id,
        depois: { frete_gratis_acima_de_centavos: 50, max_unidades_por_produto: maxUnidades },
      });
    } finally {
      await restaurarFrete();
    }

    // A restauração devolveu as faixas, o prazo e a configuração originais.
    const restaurado = await fotografarFrete();
    expect(restaurado.faixas).toEqual(original.faixas);
    expect(restaurado.regiao.prazo_entrega_dias_uteis).toBe(original.regiao.prazo_entrega_dias_uteis);
    for (const campo of CAMPOS_CONFIG) expect(restaurado.config[campo]).toEqual(original.config[campo]);
  }, 90_000);
});
