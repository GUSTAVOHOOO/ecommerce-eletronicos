import { describe, expect, it, jest } from '@jest/globals';
import { BadRequestException, PayloadTooLargeException, type CallHandler, type ExecutionContext } from '@nestjs/common';
import { lastValueFrom, throwError } from 'rxjs';
import { QueryFailedError, type DataSource, type EntityManager } from 'typeorm';
import { ProblemaException } from '../../../common/errors/problema.exception.js';
import type { ArmazenamentoImagens } from '../../catalogo/armazenamento-imagens.service.js';
import { ErroUploadInterceptor, LIMITES_UPLOAD, ImagensAdminController } from './imagens-admin.controller.js';
import { formatoPorConteudo, ImagensAdminService } from './imagens-admin.service.js';

const PRODUTO = '019a0e10-0000-7000-8000-000000000001';
const IMG = (n: number) => `019a0e10-0000-7000-8000-00000000010${n}`;
const NOVA = '019a0e10-0000-7000-8000-000000000199';
const ARQUIVO = '01234567-89ab-4cde-8123-0123456789ab.webp';
type Query = (sql: string, params?: unknown[]) => Promise<unknown[]>;

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x24, 0, 0, 0]), Buffer.from('WEBPVP8 ')]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>');
const GIF = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00', 'latin1');

/** Linhas de `imagens_produto` como o SELECT do serviço devolve (nomes do contrato). */
const imagem = (n: number, ordem: number, principal = false) => ({
  id: IMG(n),
  url: `/imagens/${n}.webp`,
  arquivo: `${n}.webp`,
  ordem,
  principal,
  larguraPx: 10,
  alturaPx: 20,
});

/** Cada chave é um trecho de SQL; a primeira que casar responde. */
function fixture(o: { ativo?: boolean; produto?: boolean; imagens?: unknown[]; falhaInsert?: unknown; gravar?: unknown } = {}) {
  const imagens = o.imagens ?? [];
  const query = jest.fn<Query>().mockImplementation(async (sql) => {
    if (sql.includes('FROM produtos WHERE id = $1 FOR UPDATE')) return o.produto === false ? [] : [{ ativo: o.ativo ?? false }];
    if (sql.startsWith('INSERT INTO imagens_produto')) {
      if (o.falhaInsert) throw o.falhaInsert;
      return [{ ...imagem(9, 0), id: NOVA, arquivo: ARQUIVO, url: `/imagens/${ARQUIVO}` }];
    }
    if (sql.includes('FROM imagens_produto')) return imagens;
    return [];
  });
  const m = { query } as unknown as EntityManager;
  const dataSource = { transaction: async (_i: string, fn: (m: EntityManager) => Promise<unknown>) => fn(m) } as unknown as DataSource;
  const gravar = jest.fn<ArmazenamentoImagens['gravar']>().mockImplementation(async () => {
    if (o.gravar) throw o.gravar;
    return { arquivo: ARQUIVO, tamanhoBytes: 10, larguraPx: 10, alturaPx: 20 };
  });
  const remover = jest.fn<ArmazenamentoImagens['remover']>().mockResolvedValue(undefined);
  const armazenamento = { gravar, remover } as unknown as ArmazenamentoImagens;
  const chamadas = (trecho: string) => query.mock.calls.filter(([sql]) => sql.includes(trecho));
  const auditorias = () =>
    chamadas('INSERT INTO auditoria').map(([, p]) => {
      const [, entidade, entidadeId, acao, antes, depois] = p as Array<string | null>;
      return { entidade, entidadeId, acao, antes: JSON.parse(antes ?? 'null'), depois: JSON.parse(depois ?? 'null') };
    });
  return { service: new ImagensAdminService(dataSource, armazenamento), query, gravar, remover, chamadas, auditorias };
}

async function codigoDe(promessa: Promise<unknown>) {
  const erro = (await promessa.catch((e: unknown) => e)) as ProblemaException;
  expect(erro).toBeInstanceOf(ProblemaException);
  return [erro.getStatus(), erro.codigo];
}

const violacao = (code: string, constraint: string) =>
  new QueryFailedError('INSERT', [], Object.assign(new Error('violação'), { code, constraint }));

describe('formatoPorConteudo (magic bytes, RNF-SEG-20)', () => {
  it('reconhece JPEG, PNG e WebP pelo conteúdo', () => {
    expect(formatoPorConteudo(JPEG)).toBe('jpeg');
    expect(formatoPorConteudo(PNG)).toBe('png');
    expect(formatoPorConteudo(WEBP)).toBe('webp');
  });
  it('recusa SVG, GIF, vazio, curto e RIFF que não é WebP', () => {
    expect(formatoPorConteudo(SVG)).toBeNull();
    expect(formatoPorConteudo(GIF)).toBeNull();
    expect(formatoPorConteudo(Buffer.alloc(0))).toBeNull();
    expect(formatoPorConteudo(Buffer.from([0xff, 0xd8]))).toBeNull();
    expect(formatoPorConteudo(Buffer.from('RIFF\0\0\0\0WAVEfmt ', 'latin1'))).toBeNull();
  });
});

describe('ImagensAdminService.enviar', () => {
  it('grava a 1ª imagem como principal na ordem 1 e audita CRIACAO em imagens_produto', async () => {
    const { service, gravar, chamadas, auditorias, remover } = fixture();
    const saida = await service.enviar(PRODUTO, JPEG, false);
    expect(gravar).toHaveBeenCalledWith(JPEG);
    expect(saida).toMatchObject({ id: NOVA, arquivo: ARQUIVO, url: `/imagens/${ARQUIVO}` });
    expect(chamadas('INSERT INTO imagens_produto')[0]![1]).toEqual([PRODUTO, ARQUIVO, 1, true, 10, 20]);
    expect(auditorias()).toEqual([
      {
        entidade: 'imagens_produto',
        entidadeId: NOVA,
        acao: 'CRIACAO',
        antes: null,
        depois: { produto_id: PRODUTO, arquivo: ARQUIVO, ordem: 1, principal: true, largura_px: 10, altura_px: 20 },
      },
    ]);
    expect(remover).not.toHaveBeenCalled();
  });

  it('ocupa a menor ordem livre e, com principal=true, tira a principal anterior antes do INSERT', async () => {
    const { service, query, chamadas, auditorias } = fixture({ imagens: [imagem(1, 1, true), imagem(3, 3)] });
    await service.enviar(PRODUTO, PNG, true);
    expect(chamadas('INSERT INTO imagens_produto')[0]![1]).toEqual([PRODUTO, ARQUIVO, 2, true, 10, 20]);
    const sqls = query.mock.calls.map(([sql]) => sql);
    const desmarca = sqls.findIndex((s) => s.includes('SET principal = false'));
    expect(desmarca).toBeGreaterThan(-1);
    expect(desmarca).toBeLessThan(sqls.findIndex((s) => s.startsWith('INSERT INTO imagens_produto')));
    expect(auditorias()[0]!.depois).toMatchObject({ ordem: 2, principal: true, principal_anterior_id: IMG(1) });
  });

  it('trava o Produto antes de contar; a 9ª imagem é 409 LIMITE_IMAGENS_ATINGIDO e o arquivo é apagado', async () => {
    const oito = Array.from({ length: 8 }, (_, i) => imagem(i, i + 1, i === 0));
    const { service, query, remover, chamadas } = fixture({ imagens: oito });
    expect(await codigoDe(service.enviar(PRODUTO, WEBP, false))).toEqual([409, 'LIMITE_IMAGENS_ATINGIDO']);
    const sqls = query.mock.calls.map(([sql]) => sql);
    expect(sqls.findIndex((s) => s.includes('FOR UPDATE'))).toBeLessThan(sqls.findIndex((s) => s.includes('FROM imagens_produto')));
    expect(chamadas('INSERT')).toEqual([]);
    expect(remover).toHaveBeenCalledWith(ARQUIVO);
  });

  it('ordem recusada pelo banco (uq/ck) vira o mesmo 409, com limpeza do arquivo', async () => {
    for (const erro of [violacao('23505', 'uq_imagens_ordem'), violacao('23514', 'ck_imagens_ordem')]) {
      const { service, remover } = fixture({ falhaInsert: erro });
      expect(await codigoDe(service.enviar(PRODUTO, JPEG, false))).toEqual([409, 'LIMITE_IMAGENS_ATINGIDO']);
      expect(remover).toHaveBeenCalledWith(ARQUIVO);
    }
  });

  it('qualquer falha da transação apaga o arquivo gravado e repassa o erro', async () => {
    const falha = new Error('conexão caiu');
    const { service, remover } = fixture({ falhaInsert: falha });
    await expect(service.enviar(PRODUTO, JPEG, false)).rejects.toBe(falha);
    expect(remover).toHaveBeenCalledWith(ARQUIVO);
    const semProduto = fixture({ produto: false });
    expect(await codigoDe(semProduto.service.enviar(PRODUTO, JPEG, false))).toEqual([404, 'RECURSO_NAO_ENCONTRADO']);
    expect(semProduto.remover).toHaveBeenCalledWith(ARQUIVO);
  });

  it('SVG (mesmo renomeado), GIF, vazio ou ausente: 400 ARQUIVO_IMAGEM_INVALIDO sem chamar o sharp', async () => {
    const { service, gravar, query } = fixture();
    for (const arquivo of [SVG, GIF, Buffer.alloc(0), undefined]) {
      expect(await codigoDe(service.enviar(PRODUTO, arquivo, false))).toEqual([400, 'ARQUIVO_IMAGEM_INVALIDO']);
    }
    expect(gravar).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });

  it('traduz as recusas do sharp: corrompido → 400 ARQUIVO_IMAGEM_INVALIDO, grande → 413 ARQUIVO_MUITO_GRANDE', async () => {
    const corrompido = fixture({ gravar: new BadRequestException('Arquivo de imagem inválido') });
    expect(await codigoDe(corrompido.service.enviar(PRODUTO, JPEG, false))).toEqual([400, 'ARQUIVO_IMAGEM_INVALIDO']);
    const grande = fixture({ gravar: new PayloadTooLargeException() });
    expect(await codigoDe(grande.service.enviar(PRODUTO, JPEG, false))).toEqual([413, 'ARQUIVO_MUITO_GRANDE']);
    expect(corrompido.query).not.toHaveBeenCalled();
  });

  it('id de Produto malformado é 404 sem gravar', async () => {
    const { service, gravar } = fixture();
    expect(await codigoDe(service.enviar('abc', JPEG, false))).toEqual([404, 'RECURSO_NAO_ENCONTRADO']);
    expect(gravar).not.toHaveBeenCalled();
  });
});

describe('ImagensAdminService.reordenar', () => {
  const atuais = [imagem(1, 1, true), imagem(2, 2), imagem(3, 3)];

  it('aplica a ordem completa num UPDATE só, depois de desmarcar a principal, e audita ALTERACAO em produtos', async () => {
    const { service, query, chamadas, auditorias } = fixture({ imagens: atuais });
    const saida = await service.reordenar(PRODUTO, [
      { imagemId: IMG(3), ordem: 1, principal: true },
      { imagemId: IMG(1), ordem: 2, principal: false },
      { imagemId: IMG(2), ordem: 3, principal: false },
    ]);
    expect(saida.itens).toHaveLength(3);
    const sqls = query.mock.calls.map(([sql]) => sql);
    expect(sqls.findIndex((s) => s.includes('SET principal = false'))).toBeLessThan(sqls.findIndex((s) => s.includes('unnest')));
    expect(chamadas('unnest')[0]![1]).toEqual([PRODUTO, [IMG(3), IMG(1), IMG(2)], [1, 2, 3], [true, false, false]]);
    expect(auditorias()).toEqual([
      {
        entidade: 'produtos',
        entidadeId: PRODUTO,
        acao: 'ALTERACAO',
        antes: {
          imagens: [
            { imagemId: IMG(1), ordem: 1, principal: true },
            { imagemId: IMG(2), ordem: 2, principal: false },
            { imagemId: IMG(3), ordem: 3, principal: false },
          ],
        },
        depois: {
          imagens: [
            { imagemId: IMG(3), ordem: 1, principal: true },
            { imagemId: IMG(1), ordem: 2, principal: false },
            { imagemId: IMG(2), ordem: 3, principal: false },
          ],
        },
      },
    ]);
  });

  it('ids de outro Produto ou lista incompleta: 400 sem gravar', async () => {
    for (const itens of [
      [
        { imagemId: IMG(1), ordem: 1, principal: true },
        { imagemId: IMG(2), ordem: 2, principal: false },
        { imagemId: IMG(9), ordem: 3, principal: false },
      ],
      [
        { imagemId: IMG(1), ordem: 1, principal: true },
        { imagemId: IMG(2), ordem: 2, principal: false },
      ],
    ]) {
      const { service, chamadas, auditorias } = fixture({ imagens: atuais });
      expect(await codigoDe(service.reordenar(PRODUTO, itens))).toEqual([400, 'VALIDACAO_ENTRADA']);
      expect(chamadas('UPDATE imagens_produto')).toEqual([]);
      expect(auditorias()).toEqual([]);
    }
  });

  it('sem mudança real responde a lista sem UPDATE nem auditoria', async () => {
    const { service, chamadas, auditorias } = fixture({ imagens: atuais });
    const itens = atuais.map((i) => ({ imagemId: i.id, ordem: i.ordem, principal: i.principal }));
    expect((await service.reordenar(PRODUTO, itens)).itens).toHaveLength(3);
    expect(chamadas('UPDATE imagens_produto')).toEqual([]);
    expect(auditorias()).toEqual([]);
  });

  it('Produto inexistente é 404', async () => {
    const { service } = fixture({ produto: false });
    expect(await codigoDe(service.reordenar(PRODUTO, [{ imagemId: IMG(1), ordem: 1, principal: true }]))).toEqual([
      404,
      'RECURSO_NAO_ENCONTRADO',
    ]);
  });
});

describe('ImagensAdminService.remover', () => {
  it('Produto ativo com uma única imagem: 409 ULTIMA_IMAGEM_PRODUTO_ATIVO, sem apagar', async () => {
    const { service, chamadas, remover } = fixture({ ativo: true, imagens: [imagem(1, 1, true)] });
    expect(await codigoDe(service.remover(PRODUTO, IMG(1)))).toEqual([409, 'ULTIMA_IMAGEM_PRODUTO_ATIVO']);
    expect(chamadas('DELETE')).toEqual([]);
    expect(remover).not.toHaveBeenCalled();
  });

  it('Produto desativado pode ficar sem imagem; audita EXCLUSAO e apaga o arquivo depois do commit', async () => {
    const { service, chamadas, auditorias, remover } = fixture({ imagens: [imagem(1, 1, true)] });
    await service.remover(PRODUTO, IMG(1));
    expect(chamadas('DELETE FROM imagens_produto')[0]![1]).toEqual([IMG(1)]);
    expect(auditorias()).toEqual([
      {
        entidade: 'imagens_produto',
        entidadeId: IMG(1),
        acao: 'EXCLUSAO',
        antes: { produto_id: PRODUTO, arquivo: '1.webp', ordem: 1, principal: true, largura_px: 10, altura_px: 20 },
        depois: null,
      },
    ]);
    expect(remover).toHaveBeenCalledWith('1.webp');
  });

  it('remover a principal promove a de menor ordem que sobra', async () => {
    const { service, chamadas } = fixture({ ativo: true, imagens: [imagem(1, 1, true), imagem(2, 2), imagem(3, 3)] });
    await service.remover(PRODUTO, IMG(1));
    expect(chamadas('SET principal = true')[0]![1]).toEqual([IMG(2)]);
  });

  it('imagem de outro Produto ou id malformado é 404; falha ao apagar o arquivo não desfaz o 204', async () => {
    const outro = fixture({ imagens: [imagem(2, 1, true)] });
    expect(await codigoDe(outro.service.remover(PRODUTO, IMG(1)))).toEqual([404, 'RECURSO_NAO_ENCONTRADO']);
    expect(await codigoDe(outro.service.remover(PRODUTO, 'x'))).toEqual([404, 'RECURSO_NAO_ENCONTRADO']);
    const disco = fixture({ imagens: [imagem(1, 1, true), imagem(2, 2)] });
    disco.remover.mockRejectedValue(new Error('EACCES'));
    await expect(disco.service.remover(PRODUTO, IMG(1))).resolves.toBeUndefined();
  });
});

describe('ImagensAdminController', () => {
  const service = {
    enviar: jest.fn<ImagensAdminService['enviar']>().mockResolvedValue({} as never),
    reordenar: jest.fn<ImagensAdminService['reordenar']>().mockResolvedValue({ itens: [] }),
  };
  const controller = new ImagensAdminController(service as unknown as ImagensAdminService);

  it('FileInterceptor com 5 MB e um arquivo só; 413 do multer vira Problem Details ARQUIVO_MUITO_GRANDE', async () => {
    expect(LIMITES_UPLOAD).toMatchObject({ fileSize: 5 * 1024 * 1024, files: 1 });
    const next: CallHandler = { handle: () => throwError(() => new PayloadTooLargeException('File too large')) };
    const erro = await lastValueFrom(new ErroUploadInterceptor().intercept({} as ExecutionContext, next)).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ProblemaException);
    expect([(erro as ProblemaException).getStatus(), (erro as ProblemaException).codigo]).toEqual([413, 'ARQUIVO_MUITO_GRANDE']);
  });

  it('principal vem como texto do multipart; campo extra é 400', async () => {
    const corpo = Object.assign(Object.create(null) as object, { principal: 'true' });
    await controller.enviar(PRODUTO, { buffer: JPEG }, corpo);
    expect(service.enviar).toHaveBeenCalledWith(PRODUTO, JPEG, true);
    await controller.enviar(PRODUTO, undefined, undefined);
    expect(service.enviar).toHaveBeenLastCalledWith(PRODUTO, undefined, false);
    expect(await codigoDe(Promise.resolve().then(() => controller.enviar(PRODUTO, { buffer: JPEG }, { extra: '1' })))).toEqual([
      400,
      'VALIDACAO_ENTRADA',
    ]);
  });

  it('reordenar exige ids e ordens sem repetição e exatamente uma principal; aceita buracos na ordem', async () => {
    const ok = [
      { imagemId: IMG(1), ordem: 2, principal: false },
      { imagemId: IMG(2), ordem: 1, principal: true },
    ];
    await controller.reordenar(PRODUTO, { imagens: ok });
    expect(service.reordenar).toHaveBeenCalledWith(PRODUTO, ok);
    const comBuraco = [ok[0]!, { ...ok[1]!, ordem: 3 }];
    await controller.reordenar(PRODUTO, { imagens: comBuraco });
    expect(service.reordenar).toHaveBeenLastCalledWith(PRODUTO, comBuraco);
    for (const imagens of [
      [ok[0], { ...ok[1]!, imagemId: IMG(1) }],
      [ok[0], { ...ok[1]!, ordem: 2 }],
      [ok[0], { ...ok[1]!, principal: false }],
      [{ ...ok[0]!, principal: true }, ok[1]],
    ]) {
      expect(await codigoDe(Promise.resolve().then(() => controller.reordenar(PRODUTO, { imagens })))).toEqual([400, 'VALIDACAO_ENTRADA']);
    }
    expect(await codigoDe(Promise.resolve().then(() => controller.reordenar(PRODUTO, { imagens: ok, extra: 1 })))).toEqual([
      400,
      'VALIDACAO_ENTRADA',
    ]);
  });
});
