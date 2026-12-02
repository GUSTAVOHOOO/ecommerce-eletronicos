/**
 * Aceite do Marco 4 (X4) com PostgreSQL real: upload de imagens de Produto (TC-ADM-03) e
 * Movimentações de Estoque com Notificação de Estoque Mínimo (TC-ADM-05), pelas rotas do painel.
 *
 * As imagens são geradas no teste com o sharp. O endpoint recebe 1 arquivo por requisição
 * (`files: 1`), então o "lote" do passo 2 do TC-ADM-03 são 3 envios.
 *
 * Os jobs ficam desligados nos e2e: o relay do outbox roda por `processarLote()`. Como o relay manda
 * a Notificação a todo Administrador ativo (número global), a conta é por Produto e pelo Administrador
 * do teste, mais o evento no outbox e a ausência de repetição para qualquer destinatário.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { DataSource, QueryFailedError } from 'typeorm';
import {
  AmbienteAdminCatalogo,
  binario,
  camposComErro,
  jpegComExifGps,
  LIMITE_UPLOAD_BYTES,
  metadados,
  NOME_UUID_WEBP,
  pngComTamanho,
  SVG_DISFARCADO,
  temGps,
  type LinhaAuditoria,
} from './apoio-admin-catalogo.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

interface ImagemSaida {
  id: string;
  url: string;
  arquivo: string;
  ordem: number;
  principal: boolean;
}

/** Código do PostgreSQL de um comando recusado (o teste falha se o comando passar). */
async function codigoDaRecusa(comando: Promise<unknown>): Promise<string | undefined> {
  try {
    await comando;
  } catch (erro) {
    if (erro instanceof QueryFailedError) return (erro.driverError as { code?: string }).code;
    throw erro;
  }
  throw new Error('O banco aceitou um comando que deveria recusar.');
}

executar('Painel: imagens de Produto e Estoque (PostgreSQL)', () => {
  const amb = new AmbienteAdminCatalogo();
  /** Produto do TC-ADM-03 (desativado): a galeria sai pelo painel no fim, para não sobrar arquivo no disco. */
  let produtoImagens: string | undefined;

  beforeAll(() => amb.iniciar(), 60_000);
  afterAll(async () => {
    try {
      if (produtoImagens && amb.app) {
        const restantes = (await amb.banco.query('SELECT id FROM imagens_produto WHERE produto_id = $1', [
          produtoImagens,
        ])) as Array<{ id: string }>;
        for (const { id } of restantes) await amb.painel('delete', `/produtos/${produtoImagens}/imagens/${id}`).expect(204);
      }
    } finally {
      await amb.encerrar();
    }
  }, 120_000);

  function esperarAuditoria(linha: LinhaAuditoria | undefined, acao: string): void {
    expect(linha?.acao).toBe(acao);
    expect(linha?.autor_id).toBe(amb.administrador.id);
  }

  async function imagensDoProduto(produtoId: string): Promise<number> {
    return amb.contar('SELECT count(*) AS n FROM imagens_produto WHERE produto_id = $1', [produtoId]);
  }

  it(
    'TC-ADM-03 upload: 403 para Cliente, SVG disfarçado 400, PNG acima de 5 MB 413, JPEG vira WebP sem EXIF fora da pasta pública, 9ª imagem recusada',
    async () => {
      const sub = await amb.subcategoriaDoTeste('Adm03');
      const produto = await amb.criarProdutoAdmin(sub, 'adm03');
      produtoImagens = produto.id;
      const cliente = await amb.criarCliente('adm03');

      // Passo 1: Cliente autenticado não envia imagem.
      const jpeg = await jpegComExifGps();
      expect(await temGps(jpeg)).toBe(true);
      const negado = await amb.enviarImagem(produto.id, jpeg, 'foto.jpg', 'image/jpeg', cliente.auth).expect(403);
      expect(negado.body.status).toBe(403);
      expect(await imagensDoProduto(produto.id)).toBe(0);

      // Passo 2: "lote" de 3 envios (1 arquivo por requisição).
      const svg = await amb.enviarImagem(produto.id, SVG_DISFARCADO, 'vetor.jpg', 'image/jpeg').expect(400);
      expect(svg.body.codigo).toBe('ARQUIVO_IMAGEM_INVALIDO');
      const png = await pngComTamanho(LIMITE_UPLOAD_BYTES + 1);
      expect(png.length).toBe(5 * 1024 * 1024 + 1);
      expect((await metadados(png)).format).toBe('png');
      const grande = await amb.enviarImagem(produto.id, png, 'grande.png', 'image/png').expect(413);
      expect(grande.body.codigo).toBe('ARQUIVO_MUITO_GRANDE');
      expect(await imagensDoProduto(produto.id)).toBe(0);

      const aceito = await amb.enviarImagem(produto.id, jpeg, 'foto.jpg', 'image/jpeg').expect(201);
      const imagem = aceito.body as ImagemSaida;
      expect(imagem.arquivo).toMatch(NOME_UUID_WEBP);
      expect(imagem.url).toBe(`/imagens/${imagem.arquivo}`);
      expect(imagem).toMatchObject({ ordem: 1, principal: true });
      expect(await imagensDoProduto(produto.id)).toBe(1);

      // O arquivo gravado: WebP de verdade, sem EXIF (nem GPS), nome UUID, no armazenamento fora da pasta pública.
      const raiz = resolve(amb.app.get(ConfigService).getOrThrow<string>('STORAGE_DIR'));
      const caminho = resolve(raiz, imagem.arquivo);
      expect(caminho.startsWith(raiz + sep)).toBe(true);
      expect(caminho.split(sep).map((p) => p.toLowerCase())).not.toContain('public');
      const gravado = await readFile(caminho);
      expect(gravado.toString('latin1', 0, 4)).toBe('RIFF');
      expect(gravado.toString('latin1', 8, 12)).toBe('WEBP');
      const meta = await metadados(gravado);
      expect(meta.format).toBe('webp');
      expect(meta.exif).toBeUndefined();
      expect(await temGps(gravado)).toBe(false);
      expect(gravado.includes(Buffer.from('Fotografo e2e'))).toBe(false);
      expect([meta.width, meta.height]).toEqual([64, 48]);

      // Servido só pela rota /imagens da API (Next repassa em /imagens/...), com os cabeçalhos de segurança.
      const servido = await amb
        .http()
        .get(`/v1/imagens/${imagem.arquivo}`)
        .buffer(true)
        .parse(binario)
        .expect(200);
      expect(servido.headers['content-type']).toBe('image/webp');
      expect(servido.headers['x-content-type-options']).toBe('nosniff');
      expect(Buffer.compare(servido.body as Buffer, gravado)).toBe(0);
      await amb.http().get(`/${imagem.arquivo}`).expect(404);
      await amb.http().get(`/imagens/${imagem.arquivo}`).expect(404);

      // Passo 3: mais 7 imagens válidas (total 8); a 9ª é recusada.
      for (let i = 0; i < 7; i++) {
        await amb.enviarImagem(produto.id, await jpegComExifGps(100 + i * 10), `foto-${i}.jpg`).expect(201);
      }
      expect(await imagensDoProduto(produto.id)).toBe(8);
      const nona = await amb.enviarImagem(produto.id, await jpegComExifGps(30), 'foto-9.jpg').expect(409);
      expect(nona.body.codigo).toBe('LIMITE_IMAGENS_ATINGIDO');
      expect(await imagensDoProduto(produto.id)).toBe(8);
      const ordens = (await amb.banco.query(
        'SELECT ordem, principal FROM imagens_produto WHERE produto_id = $1 ORDER BY ordem',
        [produto.id],
      )) as Array<{ ordem: number; principal: boolean }>;
      expect(ordens.map((o) => o.ordem)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      expect(ordens.filter((o) => o.principal)).toHaveLength(1);

      // Auditoria: uma CRIACAO por imagem aceita, do Administrador; nenhuma das recusadas.
      const ids = (await amb.banco.query('SELECT id FROM imagens_produto WHERE produto_id = $1', [produto.id])) as Array<{
        id: string;
      }>;
      for (const { id } of ids) {
        const linhas = await amb.auditorias('imagens_produto', id);
        expect(linhas).toHaveLength(1);
        esperarAuditoria(linhas[0], 'CRIACAO');
        expect(linhas[0]!.depois).toMatchObject({ produto_id: produto.id });
      }
      expect(
        await amb.contar("SELECT count(*) AS n FROM auditoria WHERE entidade = 'imagens_produto' AND depois->>'produto_id' = $1", [
          produto.id,
        ]),
      ).toBe(8);
    },
    120_000,
  );

  it(
    'TC-ADM-05 Estoque: ajuste exige motivo e quantidade, não fica negativo, avisa uma vez ao cruzar o Mínimo, ledger imutável e Estoque = soma',
    async () => {
      const sub = await amb.subcategoriaDoTeste('Adm05');
      // Pré-condição: P com Estoque 8 (ENTRADA pelo painel) e Estoque Mínimo 5.
      const p = await amb.criarProdutoAdmin(sub, 'adm05', { estoqueMinimo: 5 });
      const entrada = await amb.movimentarPeloPainel(p.id, { tipo: 'ENTRADA', quantidade: 8, motivo: 'Recebimento inicial' }).expect(201);
      expect(entrada.body).toMatchObject({ tipo: 'ENTRADA', quantidade: 8, estoqueResultante: 8 });
      // 0 → 8 não cruza o Mínimo para baixo.
      expect(await amb.eventosEstoqueMinimo(p.id)).toBe(0);
      const movimentacoes = () =>
        amb.contar('SELECT count(*) AS n FROM movimentacoes_estoque WHERE produto_id = $1', [p.id]);

      // Passo 1: sem motivo, quantidade 0 e -10 (deixaria negativo): todos recusados, Estoque segue 8.
      const semMotivo = await amb.movimentarPeloPainel(p.id, { tipo: 'AJUSTE', quantidade: -1 }).expect(400);
      expect(camposComErro(semMotivo)).toEqual(['motivo']);
      const zero = await amb.movimentarPeloPainel(p.id, { tipo: 'AJUSTE', quantidade: 0, motivo: 'Contagem' }).expect(400);
      expect(camposComErro(zero)).toEqual(['quantidade']);
      const negativo = await amb.movimentarPeloPainel(p.id, { tipo: 'AJUSTE', quantidade: -10, motivo: 'Contagem' }).expect(409);
      expect(negativo.body).toMatchObject({ codigo: 'ESTOQUE_INSUFICIENTE', estoqueAtual: 8 });
      expect(await amb.estoque(p.id)).toBe(8);
      expect(await movimentacoes()).toBe(1);

      // Passo 2: -3 "Avaria" (8 → 5) cruza o Mínimo: 1 evento e 1 Notificação ao Administrador do teste.
      const avaria = await amb.movimentarPeloPainel(p.id, { tipo: 'AJUSTE', quantidade: -3, motivo: 'Avaria' }).expect(201);
      expect(avaria.body).toMatchObject({ tipo: 'AJUSTE', quantidade: -3, estoqueResultante: 5, motivo: 'Avaria' });
      expect(avaria.body.autorId).toBe(amb.administrador.id);
      expect(await amb.eventosEstoqueMinimo(p.id)).toBe(1);
      await amb.publicarEventosEstoque(p.id, 1);
      expect(await amb.notificacoesEstoqueMinimo(p.id, amb.administrador.id)).toBe(1);
      expect(await amb.maiorRepeticaoEstoqueMinimo(p.id)).toBe(1);

      // -1 (5 → 4) não cruza de novo: nada a mais no outbox nem nas Notificações.
      const menosUm = await amb.movimentarPeloPainel(p.id, { tipo: 'AJUSTE', quantidade: -1, motivo: 'Avaria' }).expect(201);
      expect(menosUm.body.estoqueResultante).toBe(4);
      expect(await amb.eventosEstoqueMinimo(p.id)).toBe(1);
      await amb.publicarEventosEstoque(p.id, 1);
      expect(await amb.notificacoesEstoqueMinimo(p.id, amb.administrador.id)).toBe(1);
      expect(await amb.maiorRepeticaoEstoqueMinimo(p.id)).toBe(1);
      const notificacao = (await amb.banco.query(
        "SELECT titulo FROM notificacoes WHERE tipo = 'ESTOQUE_MINIMO' AND produto_id = $1 AND usuario_id = $2",
        [p.id, amb.administrador.id],
      )) as Array<{ titulo: string }>;
      expect(notificacao).toEqual([{ titulo: 'Estoque mínimo atingido' }]);

      // Passo 3: UPDATE e DELETE direto no ledger recusados, pelo owner (gatilho) e pelo papel da API (sem privilégio).
      expect(await codigoDaRecusa(amb.banco.query('UPDATE movimentacoes_estoque SET quantidade = 100 WHERE produto_id = $1', [p.id]))).toBe(
        '23001',
      );
      expect(await codigoDaRecusa(amb.banco.query('DELETE FROM movimentacoes_estoque WHERE produto_id = $1', [p.id]))).toBe('23001');
      const api = amb.app.get(DataSource);
      expect(await codigoDaRecusa(api.query('UPDATE movimentacoes_estoque SET quantidade = 100 WHERE produto_id = $1', [p.id]))).toBe(
        '42501',
      );
      expect(await codigoDaRecusa(api.query('DELETE FROM movimentacoes_estoque WHERE produto_id = $1', [p.id]))).toBe('42501');
      expect(await movimentacoes()).toBe(3);
      expect(await amb.saldos([p.id])).toEqual([{ id: p.id, estoque: 4, soma: 4 }]);

      // Auditoria de cada Movimentação registrada (as recusadas não gravam).
      const ids = (await amb.banco.query('SELECT id FROM movimentacoes_estoque WHERE produto_id = $1 ORDER BY criado_em, id', [
        p.id,
      ])) as Array<{ id: string }>;
      for (const { id } of ids) {
        const linhas = await amb.auditorias('movimentacoes_estoque', id);
        expect(linhas).toHaveLength(1);
        esperarAuditoria(linhas[0], 'CRIACAO');
      }
      expect((await amb.auditorias('movimentacoes_estoque', ids[1]!.id))[0]!.depois).toMatchObject({
        tipo: 'AJUSTE',
        quantidade: -3,
        estoque_resultante: 5,
        motivo: 'Avaria',
      });
      esperarAuditoria((await amb.auditorias('produtos', p.id))[0], 'CRIACAO');
    },
    60_000,
  );

  it(
    'TC-ADM-05 Pedido cuja Reserva cruza o Estoque Mínimo também avisa os Administradores (lacuna corrigida na ES1)',
    async () => {
      const sub = await amb.subcategoriaDoTeste('Adm05r');
      const q = await amb.criarProdutoAdmin(sub, 'adm05-reserva', { estoqueMinimo: 5, precoCentavos: 20_000 });
      await amb.ativarComImagem(q.id);
      await amb.movimentarPeloPainel(q.id, { tipo: 'ENTRADA', quantidade: 6, motivo: 'Recebimento inicial' }).expect(201);
      expect(await amb.eventosEstoqueMinimo(q.id)).toBe(0);

      // A Reserva da criação do Pedido leva o Estoque de 6 para 5 (cruza o Mínimo).
      const cliente = await amb.clienteCompra('adm05r');
      const pedidoId = await amb.pedidoPelaRota(cliente, [{ produtoId: q.id, quantidade: 1 }]);
      const reservas = (await amb.banco.query(
        "SELECT quantidade, estoque_resultante FROM movimentacoes_estoque WHERE produto_id = $1 AND pedido_id = $2 AND tipo = 'RESERVA'",
        [q.id, pedidoId],
      )) as Array<{ quantidade: number; estoque_resultante: number }>;
      expect(reservas).toEqual([{ quantidade: -1, estoque_resultante: 5 }]);
      expect(await amb.estoque(q.id)).toBe(5);

      expect(await amb.eventosEstoqueMinimo(q.id)).toBe(1);
      await amb.publicarEventosEstoque(q.id, 1);
      expect(await amb.notificacoesEstoqueMinimo(q.id, amb.administrador.id)).toBe(1);
      expect(await amb.maiorRepeticaoEstoqueMinimo(q.id)).toBe(1);
      expect(await amb.saldos([q.id])).toEqual([{ id: q.id, estoque: 5, soma: 5 }]);
      // Criação, imagem, ativação e ENTRADA de Q pelo painel, todas auditadas.
      expect((await amb.auditorias('produtos', q.id)).map((l) => l.acao)).toEqual(['CRIACAO', 'ATIVACAO']);
      await amb.conferirAuditoriaDoPreparo(q.id);
    },
    60_000,
  );
});
