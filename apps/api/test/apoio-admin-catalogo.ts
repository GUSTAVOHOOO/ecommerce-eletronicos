/**
 * Apoio dos e2e do painel de catálogo (aceite do Marco 4, X4): Categorias, Produtos, imagens e Estoque
 * (TC-ADM-01 a TC-ADM-05). Não é um spec: o jest-e2e só executa arquivos `*.e2e-spec.ts`.
 *
 * Estende o ambiente de Pedidos com um Administrador autenticado que faz todas as mutações pelas rotas
 * reais do painel, para que cada uma deixe a sua linha em `auditoria` com ele como autor.
 *
 * Banco compartilhado com as outras suítes: nomes únicos por execução (`sufixo`), Categorias com
 * `ordem` alta (vão para o fim do menu público) e nada de afirmar agregado global.
 *
 * Limpeza: os Produtos que o teste ativou voltam a desativados (o catálogo público é global); o
 * Administrador é autor de auditoria, então `removerUsuariosDeTeste` só o desativa. Clientes ficam,
 * como nas outras suítes de Pedido (Pedidos os prendem por FK RESTRICT).
 */
import { expect } from '@jest/globals';
import { crc32 } from 'node:zlib';
import sharp from 'sharp';
import type { Response, Test } from 'supertest';
import { RelayOutboxJob } from '../src/modules/notificacoes/relay-outbox.job.js';
import { AmbientePedidos, type ClienteCompra } from './apoio-pedidos.js';
import type { ClienteTeste } from './apoio-pagamentos.js';
import { removerUsuariosDeTeste } from './apoio-usuarios.js';

/** RN-CAT-06: 5 MB. */
export const LIMITE_UPLOAD_BYTES = 5 * 1024 * 1024;
export const NOME_UUID_WEBP = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;
/** Ordem alta: as Categorias do teste vão para o fim do menu público, que é global. */
export const ORDEM_BASE = 9000;

export interface LinhaAuditoria {
  acao: string;
  autor_id: string | null;
  antes: Record<string, unknown> | null;
  depois: Record<string, unknown> | null;
}

export interface ProdutoCriado {
  id: string;
  slug: string;
  nome: string;
}

/** Tag 0x8825 (ponteiro do IFD de GPS), tipo LONG, em little-endian como o sharp grava. */
const PONTEIRO_GPS = Buffer.from([0x25, 0x88, 0x04, 0x00]);

/** JPEG real gerado pelo sharp com EXIF de autoria e coordenadas GPS (Fortaleza). */
export async function jpegComExifGps(cor = 200): Promise<Buffer> {
  return sharp({ create: { width: 64, height: 48, channels: 3, background: { r: cor, g: 40, b: 40 } } })
    .jpeg()
    .withExif({
      IFD0: { Artist: 'Fotografo e2e', Copyright: 'Teste X4' },
      IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '3/1 43/1 2/1', GPSLongitudeRef: 'W', GPSLongitude: '38/1 31/1 0/1' },
    })
    .toBuffer();
}

/** O EXIF do arquivo traz o IFD de GPS (o JPEG de entrada do TC-ADM-03 precisa ter). */
export async function temGps(arquivo: Buffer): Promise<boolean> {
  const { exif } = await sharp(arquivo).metadata();
  return !!exif && exif.includes(PONTEIRO_GPS) && exif.includes(Buffer.from('Fotografo e2e'));
}

export async function metadados(arquivo: Buffer) {
  return sharp(arquivo).metadata();
}

/**
 * PNG válido com exatamente `tamanho` bytes: um PNG pequeno do sharp mais um bloco `tEXt` de
 * enchimento (com CRC correto) antes do IEND.
 */
export async function pngComTamanho(tamanho: number): Promise<Buffer> {
  const base = await sharp({ create: { width: 32, height: 32, channels: 3, background: { r: 0, g: 90, b: 200 } } })
    .png()
    .toBuffer();
  const iend = base.subarray(base.length - 12);
  const dados = tamanho - base.length - 12;
  if (dados < 8) throw new Error('Tamanho pequeno demais para o PNG de enchimento.');
  const tipoEDados = Buffer.concat([Buffer.from('tEXt', 'latin1'), Buffer.from('Comment\0', 'latin1'), Buffer.alloc(dados - 8, 0x78)]);
  const comprimento = Buffer.alloc(4);
  comprimento.writeUInt32BE(dados);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(tipoEDados));
  const png = Buffer.concat([base.subarray(0, base.length - 12), comprimento, tipoEDados, crc, iend]);
  if (png.length !== tamanho) throw new Error(`PNG com ${png.length} bytes, esperado ${tamanho}.`);
  return png;
}

/** SVG de verdade, com nome e Content-Type de JPEG (RNF-SEG-20: o tipo vem do conteúdo). */
export const SVG_DISFARCADO = Buffer.from(
  '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>',
);

/** Corpo binário cru da resposta (o supertest não guarda image/webp em `body` sem isso). */
export const binario: Parameters<Test['parse']>[0] = (resposta, pronto) => {
  const partes: Buffer[] = [];
  resposta.on('data', (parte: Buffer) => partes.push(parte));
  resposta.on('end', () => pronto(null, Buffer.concat(partes)));
};

export class AmbienteAdminCatalogo extends AmbientePedidos {
  administrador!: ClienteTeste;
  private readonly ativados = new Set<string>();

  override async iniciar(): Promise<void> {
    await super.iniciar();
    this.administrador = await this.criarUsuarioInternoAutenticado('ADMINISTRADOR', `x4-${this.sufixo}`);
  }

  override async encerrar(): Promise<void> {
    try {
      if (this.banco?.isInitialized) {
        if (this.ativados.size > 0) {
          await this.banco.query('UPDATE produtos SET ativo = false WHERE id = ANY($1::uuid[])', [[...this.ativados]]);
        }
        // Autor de auditoria e de Movimentações: fica inativo, não é apagado (nada de Administrador ativo sobrando).
        await removerUsuariosDeTeste(this.banco, [this.administrador?.id]);
      }
    } finally {
      await super.encerrar();
    }
  }

  /** Requisição do painel com o token do Administrador do teste (ou do usuário dado). */
  painel(metodo: 'get' | 'post' | 'patch' | 'delete', caminho: string, auth = this.administrador.auth) {
    return this.http()[metodo](`/v1/admin${caminho}`).set('Authorization', auth);
  }

  criarCategoria(nome: string, opcoes: { paiId?: string; ordem?: number } = {}) {
    return this.painel('post', '/categorias').send({
      nome,
      ...(opcoes.paiId ? { categoriaPaiId: opcoes.paiId } : {}),
      ...(opcoes.ordem !== undefined ? { ordem: opcoes.ordem } : {}),
    });
  }

  /** Categoria raiz e Subcategoria do teste, pelo painel. Devolve o id da Subcategoria. */
  async subcategoriaDoTeste(rotulo: string): Promise<string> {
    const raiz = await this.criarCategoria(`${rotulo} ${this.sufixo}`, { ordem: ORDEM_BASE }).expect(201);
    const sub = await this.criarCategoria(`Sub ${rotulo}`, { paiId: raiz.body.id as string }).expect(201);
    return sub.body.id as string;
  }

  /** Produto pelo painel (nasce desativado, com Estoque 0). */
  async criarProdutoAdmin(
    subcategoriaId: string,
    rotulo: string,
    opcoes: { precoCentavos?: number; estoqueMinimo?: number } = {},
  ): Promise<ProdutoCriado> {
    const nome = `Produto ${rotulo} ${this.sufixo}`;
    const resposta = await this.painel('post', '/produtos')
      .send({
        nome,
        marca: 'Marca X4',
        descricao: 'Produto do aceite do painel',
        precoCentavos: opcoes.precoCentavos ?? 10000,
        categoriaId: subcategoriaId,
        pesoGramas: 300,
        ...(opcoes.estoqueMinimo !== undefined ? { estoqueMinimo: opcoes.estoqueMinimo } : {}),
      })
      .expect(201);
    return { id: resposta.body.id as string, slug: resposta.body.slug as string, nome };
  }

  /** POST multipart de uma imagem (uma por requisição: `files: 1` no FileInterceptor). */
  enviarImagem(produtoId: string, arquivo: Buffer, nome = 'foto.jpg', tipo = 'image/jpeg', auth = this.administrador.auth) {
    return this.painel('post', `/produtos/${produtoId}/imagens`, auth).attach('arquivo', arquivo, {
      filename: nome,
      contentType: tipo,
    });
  }

  ativar(produtoId: string) {
    return this.painel('post', `/produtos/${produtoId}/ativacao`);
  }

  /** Envia 1 JPEG e ativa o Produto (registrado para voltar a desativado no fim). */
  async ativarComImagem(produtoId: string): Promise<void> {
    await this.enviarImagem(produtoId, await jpegComExifGps()).expect(201);
    await this.ativar(produtoId).expect(200);
    this.ativados.add(produtoId);
  }

  movimentarPeloPainel(produtoId: string, corpo: Record<string, unknown>) {
    return this.painel('post', `/produtos/${produtoId}/movimentacoes-estoque`).send(corpo);
  }

  /** Linhas de `auditoria` da entidade, da mais antiga à mais nova (o id é uuidv7). */
  async auditorias(entidade: string, entidadeId: string): Promise<LinhaAuditoria[]> {
    return (await this.banco.query(
      'SELECT acao, autor_id, antes, depois FROM auditoria WHERE entidade = $1 AND entidade_id = $2 ORDER BY criado_em, id',
      [entidade, entidadeId],
    )) as LinhaAuditoria[];
  }

  /**
   * Auditoria do preparo do Produto pelo painel: a criação (e a ativação, se houve) em `produtos`, e uma
   * CRIACAO por imagem e por Movimentação manual (Reservas e Devoluções não são do painel), todas do
   * Administrador do teste.
   */
  async conferirAuditoriaDoPreparo(produtoId: string): Promise<void> {
    const doProduto = await this.auditorias('produtos', produtoId);
    expect(doProduto[0]?.acao).toBe('CRIACAO');
    for (const linha of doProduto) expect(linha.autor_id).toBe(this.administrador.id);
    const imagens = (await this.banco.query('SELECT id FROM imagens_produto WHERE produto_id = $1', [produtoId])) as Array<{
      id: string;
    }>;
    const manuais = (await this.banco.query(
      "SELECT id FROM movimentacoes_estoque WHERE produto_id = $1 AND tipo IN ('ENTRADA', 'AJUSTE')",
      [produtoId],
    )) as Array<{ id: string }>;
    const conferir = [
      ...imagens.map(({ id }) => ['imagens_produto', id] as const),
      ...manuais.map(({ id }) => ['movimentacoes_estoque', id] as const),
    ];
    for (const [entidade, id] of conferir) {
      const linhas = await this.auditorias(entidade, id);
      expect(linhas.map((l) => [l.acao, l.autor_id])).toEqual([['CRIACAO', this.administrador.id]]);
    }
  }

  /** Pedido real (POST /v1/pedidos) com os itens dados: Carrinho por SQL e revisão no serviço. */
  async pedidoPelaRota(cliente: ClienteCompra, itens: Array<{ produtoId: string; quantidade: number }>): Promise<string> {
    await this.encherCarrinho(cliente.id, itens);
    const entrada = { enderecoEntregaId: cliente.enderecoId, formaPagamento: 'PIX' as const };
    const revisaoHash = await this.revisaoHash(cliente.id, entrada);
    const criacao = await this.criarPedidoHttp(cliente.auth, { ...entrada, revisaoHash }).expect(201);
    return criacao.body.id as string;
  }

  /**
   * Os jobs estão desligados nos e2e: roda lotes do relay até todo evento ESTOQUE_MINIMO_ATINGIDO do
   * Produto estar publicado e haver ao menos `minimo` deles. O relay drena por `sequencia`, 50 por lote: os
   * eventos não publicados das outras suítes vêm antes, por isso o limite é maior que o padrão.
   */
  async publicarEventosEstoque(produtoId: string, minimo: number): Promise<void> {
    const relay = this.app.get(RelayOutboxJob);
    await this.aguardar(async () => {
      await relay.processarLote();
      const [linha] = (await this.banco.query(
        `SELECT count(*) FILTER (WHERE publicado_em IS NOT NULL)::int AS publicados,
                count(*) FILTER (WHERE publicado_em IS NULL)::int AS pendentes
           FROM outbox_eventos WHERE tipo = 'ESTOQUE_MINIMO_ATINGIDO' AND agregado_id = $1`,
        [produtoId],
      )) as Array<{ publicados: number; pendentes: number }>;
      return linha!.publicados >= minimo && linha!.pendentes === 0;
    }, `eventos de Estoque Mínimo do Produto ${produtoId}`, 45_000);
  }

  async eventosEstoqueMinimo(produtoId: string): Promise<number> {
    return this.contar(
      "SELECT count(*) AS n FROM outbox_eventos WHERE tipo = 'ESTOQUE_MINIMO_ATINGIDO' AND agregado_id = $1",
      [produtoId],
    );
  }

  /** Notificações ESTOQUE_MINIMO daquele Produto para um Usuário (o relay manda uma a cada Administrador ativo). */
  async notificacoesEstoqueMinimo(produtoId: string, usuarioId: string): Promise<number> {
    return this.contar(
      "SELECT count(*) AS n FROM notificacoes WHERE tipo = 'ESTOQUE_MINIMO' AND produto_id = $1 AND usuario_id = $2",
      [produtoId, usuarioId],
    );
  }

  /** Maior número de Notificações ESTOQUE_MINIMO do Produto para um mesmo Usuário (1 = ninguém recebeu repetida). */
  async maiorRepeticaoEstoqueMinimo(produtoId: string): Promise<number> {
    return this.contar(
      `SELECT COALESCE(max(n), 0) AS n FROM (
         SELECT count(*) AS n FROM notificacoes WHERE tipo = 'ESTOQUE_MINIMO' AND produto_id = $1 GROUP BY usuario_id
       ) AS por_usuario`,
      [produtoId],
    );
  }
}

/** Campos apontados num 400 de validação (Problem Details `erros[].campo`). */
export function camposComErro(resposta: Response): string[] {
  return ((resposta.body.erros ?? []) as Array<{ campo: string }>).map((e) => e.campo).sort();
}
