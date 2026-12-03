import { BadRequestException, Inject, Injectable, Logger, PayloadTooLargeException } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, QueryFailedError, type EntityManager } from 'typeorm';
import { registrarAuditoria } from '../../../common/auditoria/registrar-auditoria.js';
import { ProblemaException, type CodigoErro } from '../../../common/errors/problema.exception.js';
import { ArmazenamentoImagens } from '../../catalogo/armazenamento-imagens.service.js';

type Imagem = components['schemas']['ImagemProdutoSaida'];
type ItemOrdem = components['schemas']['ItemOrdemImagemEntrada'];

const LIMITE_IMAGENS = 8;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const COLUNAS = `id, '/imagens/' || arquivo AS url, arquivo, ordem, principal, largura_px AS "larguraPx", altura_px AS "alturaPx"`;

/**
 * RNF-SEG-20: o tipo vem do conteúdo, nunca do nome nem do Content-Type. Conferido antes do `sharp`,
 * que decodifica SVG e outros formatos: "o sharp aceitou" não prova que é JPEG, PNG ou WebP.
 */
export function formatoPorConteudo(b: Buffer): 'jpeg' | 'png' | 'webp' | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 8 && b.subarray(0, 8).equals(PNG)) return 'png';
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

function problema(status: number, codigo: CodigoErro, detail: string): never {
  throw new ProblemaException({ status, codigo, title: detail, detail });
}
const naoEncontrado = (o = 'Produto') => problema(404, 'RECURSO_NAO_ENCONTRADO', `${o} não encontrado.`);
const imagemInvalida = () => problema(400, 'ARQUIVO_IMAGEM_INVALIDO', 'O arquivo precisa ser uma imagem JPEG, PNG ou WebP.');
export const arquivoMuitoGrande = () =>
  new ProblemaException({ status: 413, codigo: 'ARQUIVO_MUITO_GRANDE', title: 'Arquivo muito grande', detail: 'A imagem pode ter até 5 MB.' });
const LIMITE = `O Produto já tem ${LIMITE_IMAGENS} imagens. Remova uma antes.`;
const limiteAtingido = () => new ProblemaException({ status: 409, codigo: 'LIMITE_IMAGENS_ATINGIDO', title: LIMITE, detail: LIMITE });
/** O contrato não declara 400 para o id nas rotas: id malformado é recurso que não existe. */
function exigirUuid(id: string, o?: string): void {
  if (!UUID.test(id)) naoEncontrado(o);
}

/** Ordem rejeitada pelo banco (`uq_imagens_ordem`, `ck_imagens_ordem`) é o mesmo limite. */
function traduzirViolacao(erro: unknown): unknown {
  const driver = erro instanceof QueryFailedError ? (erro.driverError as { code?: string; constraint?: string }) : {};
  const ordem = ['uq_imagens_ordem', 'ck_imagens_ordem'].includes(driver.constraint ?? '');
  return ordem && ['23505', '23514'].includes(driver.code ?? '') ? limiteAtingido() : erro;
}

const resumo = (lista: Array<{ imagemId: string; ordem: number; principal: boolean }>) =>
  lista.map(({ imagemId, ordem, principal }) => ({ imagemId, ordem, principal })).sort((a, b) => a.ordem - b.ordem);

/** UC-ADM-02 passos 4 e 5 (5a, 5b); RN-CAT-05, RN-CAT-06, D-22. */
@Injectable()
export class ImagensAdminService {
  private readonly logger = new Logger(ImagensAdminService.name);

  constructor(
    @Inject(DataSource) private readonly dataSource: DataSource,
    @Inject(ArmazenamentoImagens) private readonly armazenamento: ArmazenamentoImagens,
  ) {}

  /**
   * O `sharp` roda antes da transação, para não segurar a trava do Produto. Se a transação falha,
   * o arquivo já gravado é apagado: não fica órfão no disco.
   */
  async enviar(produtoId: string, bytes: Buffer | undefined, principal: boolean): Promise<Imagem> {
    exigirUuid(produtoId);
    if (!bytes || !formatoPorConteudo(bytes)) return imagemInvalida();
    const gravada = await this.armazenamento.gravar(bytes).catch((erro: unknown) => {
      if (erro instanceof PayloadTooLargeException) throw arquivoMuitoGrande();
      if (erro instanceof BadRequestException) imagemInvalida();
      throw erro;
    });
    try {
      return await this.dataSource.transaction('READ COMMITTED', async (m) => {
        await this.travarProduto(m, produtoId);
        const atuais = (await m.query(`SELECT ${COLUNAS} FROM imagens_produto WHERE produto_id = $1 ORDER BY ordem`, [produtoId])) as Imagem[];
        if (atuais.length >= LIMITE_IMAGENS) throw limiteAtingido();
        const usadas = new Set(atuais.map((i) => i.ordem));
        const ordem = Array.from({ length: LIMITE_IMAGENS }, (_, i) => i + 1).find((o) => !usadas.has(o))!;
        const anterior = atuais.find((i) => i.principal);
        const ehPrincipal = principal || !anterior; // sem principal, a nova assume (vitrine usa a principal)
        // uq_imagens_principal é índice parcial checado por linha: desmarca antes de inserir.
        if (ehPrincipal && anterior) await m.query('UPDATE imagens_produto SET principal = false WHERE id = $1', [anterior.id]);
        const valores = [produtoId, gravada.arquivo, ordem, ehPrincipal, gravada.larguraPx, gravada.alturaPx];
        const [nova] = (await m.query(
          `INSERT INTO imagens_produto (produto_id, arquivo, ordem, principal, largura_px, altura_px)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLUNAS}`,
          valores,
        )) as Imagem[];
        await registrarAuditoria(m, {
          entidade: 'imagens_produto',
          entidadeId: nova!.id,
          acao: 'CRIACAO',
          depois: {
            produto_id: produtoId,
            arquivo: gravada.arquivo,
            ordem,
            principal: ehPrincipal,
            largura_px: gravada.larguraPx,
            altura_px: gravada.alturaPx,
            ...(ehPrincipal && anterior ? { principal_anterior_id: anterior.id } : {}),
          },
        });
        return nova!;
      });
    } catch (erro) {
      await this.armazenamento.remover(gravada.arquivo).catch(() => undefined);
      throw traduzirViolacao(erro);
    }
  }

  /** A lista é a galeria inteira do Produto; o formato (ids e ordens sem repetição, uma principal) já veio validado. */
  async reordenar(produtoId: string, itens: ItemOrdem[]): Promise<components['schemas']['ListaImagensProdutoSaida']> {
    exigirUuid(produtoId);
    return this.dataSource.transaction('READ COMMITTED', async (m) => {
      await this.travarProduto(m, produtoId);
      const listar = async () =>
        (await m.query(`SELECT ${COLUNAS} FROM imagens_produto WHERE produto_id = $1 ORDER BY ordem`, [produtoId])) as Imagem[];
      const atuais = await listar();
      const ids = new Set(atuais.map((i) => i.id));
      if (itens.length !== atuais.length || itens.some((i) => !ids.has(i.imagemId))) {
        throw new ProblemaException({
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados de entrada inválidos',
          detail: 'Informe todas as imagens do Produto, e só elas.',
          erros: [{ campo: 'imagens', ponteiro: '/imagens', mensagem: 'A lista precisa ter exatamente as imagens deste Produto.' }],
        });
      }
      const antes = resumo(atuais.map((i) => ({ ...i, imagemId: i.id })));
      const depois = resumo(itens);
      if (JSON.stringify(antes) === JSON.stringify(depois)) return { itens: atuais };
      // uq_imagens_ordem é DEFERRABLE (checado no fim do comando); uq_imagens_principal é checado por linha.
      await m.query('UPDATE imagens_produto SET principal = false WHERE produto_id = $1 AND principal', [produtoId]);
      await m.query(
        `UPDATE imagens_produto i SET ordem = v.ordem, principal = v.principal
         FROM unnest($2::uuid[], $3::smallint[], $4::boolean[]) AS v(id, ordem, principal)
         WHERE i.id = v.id AND i.produto_id = $1`,
        [produtoId, depois.map((i) => i.imagemId), depois.map((i) => i.ordem), depois.map((i) => i.principal)],
      );
      await registrarAuditoria(m, { entidade: 'produtos', entidadeId: produtoId, acao: 'ALTERACAO', antes: { imagens: antes }, depois: { imagens: depois } });
      return { itens: await listar() };
    });
  }

  /** A trava no Produto serializa com a ativação (RN-CAT-05). O arquivo sai do disco só depois do commit. */
  async remover(produtoId: string, imagemId: string): Promise<void> {
    exigirUuid(produtoId);
    exigirUuid(imagemId, 'Imagem');
    const arquivo = await this.dataSource.transaction('READ COMMITTED', async (m) => {
      const { ativo } = await this.travarProduto(m, produtoId);
      const imagens = (await m.query(`SELECT ${COLUNAS} FROM imagens_produto WHERE produto_id = $1 ORDER BY ordem`, [produtoId])) as Imagem[];
      const alvo = imagens.find((i) => i.id === imagemId.toLowerCase()) ?? naoEncontrado('Imagem');
      if (ativo && imagens.length === 1) {
        problema(409, 'ULTIMA_IMAGEM_PRODUTO_ATIVO', 'Não é possível remover a única imagem de um Produto ativo.');
      }
      await m.query('DELETE FROM imagens_produto WHERE id = $1', [alvo.id]);
      const proxima = alvo.principal ? imagens.find((i) => i.id !== alvo.id) : undefined;
      if (proxima) await m.query('UPDATE imagens_produto SET principal = true WHERE id = $1', [proxima.id]);
      await registrarAuditoria(m, {
        entidade: 'imagens_produto',
        entidadeId: alvo.id,
        acao: 'EXCLUSAO',
        antes: { produto_id: produtoId, arquivo: alvo.arquivo, ordem: alvo.ordem, principal: alvo.principal, largura_px: alvo.larguraPx, altura_px: alvo.alturaPx },
      });
      return alvo.arquivo;
    });
    // A linha já saiu (o arquivo não é mais servido); falha no disco só deixa um órfão inofensivo.
    await this.armazenamento.remover(arquivo).catch((erro: unknown) => {
      this.logger.warn(`Imagem ${arquivo} removida do banco, mas não do disco: ${String(erro)}`);
    });
  }

  private async travarProduto(m: EntityManager, id: string): Promise<{ ativo: boolean }> {
    const [produto] = (await m.query('SELECT ativo FROM produtos WHERE id = $1 FOR UPDATE', [id])) as Array<{ ativo: boolean }>;
    return produto ?? naoEncontrado();
  }
}
