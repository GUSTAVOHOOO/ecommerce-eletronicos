import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import type { QueryRunner } from 'typeorm';
import { tamanhoSenhaValido } from '../modules/auth/senha-validacao.js';
import { categoriasSeed } from './seed-dados.js';

/** Tipo de aparelho por Subcategoria do seed padrão (guia de desenvolvimento 4.6). */
const TIPOS: Record<string, string> = {
  notebooks: 'Notebook',
  monitores: 'Monitor',
  perifericos: 'Teclado',
  smartphones: 'Smartphone',
  carregadores: 'Carregador',
  'fones-de-ouvido': 'Fone de Áudio',
  'caixas-de-som': 'Caixa de Áudio',
  ssds: 'SSD',
  'hds-externos': 'HD Externo',
};
const SUBCATEGORIAS: string[] = categoriasSeed.flatMap((c) => c.subcategorias.map((s) => s.slug));
const MARCAS = ['TechLab', 'VoltCore', 'OpticPro', 'KeyForge', 'DataPulse', 'SoundGrid', 'NexaMob'];
const ADJETIVOS = ['Eletrônico', 'Portátil', 'Sem Fio', 'Compacto', 'Gamer'];
const MODELOS = ['Pro', 'Ultra', 'Slim', 'Max', 'Studio', 'Lite'];
const ESPECIFICACOES: [string, string[]][] = [
  ['Conexão', ['Bluetooth 5.3', 'USB-C', 'Sem fio 2,4 GHz']],
  ['Alimentação', ['Bateria recarregável', 'Bivolt', 'USB']],
  ['Cor', ['Preto', 'Prata', 'Azul']],
  ['Garantia do fabricante', ['6 meses', '12 meses', '24 meses']],
  ['Material', ['Alumínio', 'Plástico ABS', 'Aço']],
  ['Compatibilidade', ['Windows e Linux', 'Android e iOS', 'Universal']],
  ['Conteúdo da embalagem', ['Produto e cabo', 'Produto e manual', 'Produto e fonte']],
];

/** Falha com mensagem própria, sem dado sensível, que o script pode mostrar. */
export class ErroCarga extends Error {}

export function mulberry32(semente: number): () => number {
  let estado = semente >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = Math.imul(estado ^ (estado >>> 15), estado | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gerarProdutos(semente: number, quantidade: number) {
  const sortear = mulberry32(semente);
  const entre = (min: number, max: number) => min + Math.floor(sortear() * (max - min + 1));
  const um = <T>(itens: readonly T[]): T => itens[entre(0, itens.length - 1)]!;
  return Array.from({ length: quantidade }, (_, i) => {
    const subcategoria = um(SUBCATEGORIAS);
    const marca = um(MARCAS);
    const adjetivo = um(ADJETIVOS);
    const nome = `${TIPOS[subcategoria]} ${adjetivo} ${marca} ${um(MODELOS)} ${i + 1}`;
    const restantes = [...ESPECIFICACOES];
    return {
      subcategoria,
      marca,
      nome,
      slug: `carga-${semente}-${i + 1}`,
      descricao: `${nome}: equipamento ${adjetivo.toLowerCase()} para trabalho e lazer.`,
      precoCentavos: entre(4990, 1_299_900),
      pesoGramas: entre(100, 8000),
      estoque: sortear() < 0.95 ? entre(1, 200) : 0,
      especificacoes: Array.from({ length: entre(3, 5) }, () => {
        const [chave, valores] = restantes.splice(entre(0, restantes.length - 1), 1)[0]!;
        return { nome: chave, valor: um(valores) };
      }),
    };
  });
}
export type ProdutoCarga = ReturnType<typeof gerarProdutos>[number];

export function emLotes<T>(itens: readonly T[], tamanho = 500): T[][] {
  return Array.from({ length: Math.ceil(itens.length / tamanho) }, (_, i) =>
    itens.slice(i * tamanho, (i + 1) * tamanho),
  );
}

export const emailCliente = (n: number): string =>
  `carga-cliente-${String(n).padStart(3, '0')}@carga.loja-eletronicos.test`;

export function cpfCliente(n: number): string {
  let cpf = String(700_000_000 + n);
  while (cpf.length < 11) {
    const soma = [...cpf].reduce((total, d, i) => total + Number(d) * (cpf.length + 1 - i), 0);
    cpf += String(soma % 11 < 2 ? 0 : 11 - (soma % 11));
  }
  return cpf;
}

/** Nome no formato UUID exigido pela rota de imagens, derivado do slug. */
export function nomeImagemCarga(slug: string): string {
  const h = createHash('sha256').update(`seed-carga-imagem:${slug}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}.webp`;
}

export function interpretarArgumentos(argv: string[], env: Record<string, string | undefined>) {
  const { values } = parseArgs({
    // O pnpm repassa o separador "--" ao script.
    args: argv.filter((a) => a !== '--'),
    options: {
      seed: { type: 'string', default: '20261127' },
      quantidade: { type: 'string', default: '10000' },
      clientes: { type: 'string', default: '40' },
      'senha-clientes': { type: 'string' },
    },
  });
  const inteiro = (texto: string, min: number, max: number) => {
    const n = Number(texto);
    if (!Number.isInteger(n) || n < min || n > max) throw new ErroCarga('Argumento numérico inválido.');
    return n;
  };
  const senha = values['senha-clientes'] ?? env.CARGA_CLIENTE_SENHA;
  if (!senha || !tamanhoSenhaValido(senha, 8)) throw new ErroCarga('Informe a senha dos Clientes de carga (8 a 64 caracteres).');
  return {
    semente: inteiro(values.seed, 0, 0xffffffff),
    quantidade: inteiro(values.quantidade, 1, 100_000),
    clientes: inteiro(values.clientes, 1, 999),
    senha,
  };
}

/** Grava um lote na transação do chamador; Produtos já existentes não recebem dependentes. */
export async function inserirLote(
  q: QueryRunner,
  lote: ProdutoCarga[],
  ctx: { categorias: Map<string, string>; adminId: string; largura: number; altura: number },
): Promise<number> {
  const coluna = <T>(valor: (p: ProdutoCarga) => T) => lote.map(valor);
  const linhas: { id: string; slug: string }[] = await q.query(
    `INSERT INTO produtos (categoria_id, nome, slug, marca, descricao, preco_centavos, peso_gramas, estoque, ativo)
    SELECT t.*, true FROM unnest($1::uuid[], $2::text[], $3::text[], $4::text[], $5::text[], $6::bigint[], $7::int[], $8::int[]) AS t
    ON CONFLICT (slug) DO NOTHING RETURNING id, slug`,
    [
      coluna((p) => ctx.categorias.get(p.subcategoria)),
      coluna((p) => p.nome),
      coluna((p) => p.slug),
      coluna((p) => p.marca),
      coluna((p) => p.descricao),
      coluna((p) => p.precoCentavos),
      coluna((p) => p.pesoGramas),
      coluna((p) => p.estoque),
    ],
  );
  if (!linhas.length) return 0;
  const porSlug = new Map(lote.map((p) => [p.slug, p]));
  const novos = linhas.map(({ id, slug }) => ({ id, ...porSlug.get(slug)! }));
  const specs = novos.flatMap((p) => p.especificacoes.map((e, i) => ({ ...e, id: p.id, ordem: i + 1 })));
  await q.query(
    `INSERT INTO especificacoes_produto (produto_id, nome, valor, ordem)
    SELECT * FROM unnest($1::uuid[], $2::text[], $3::text[], $4::int[])`,
    [specs.map((e) => e.id), specs.map((e) => e.nome), specs.map((e) => e.valor), specs.map((e) => e.ordem)],
  );
  const comEstoque = novos.filter((p) => p.estoque > 0);
  await q.query(
    `INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, estoque_resultante, motivo, autor_id)
    SELECT id, 'ENTRADA', n, n, 'Carga de desempenho', $3::uuid FROM unnest($1::uuid[], $2::int[]) AS t(id, n)`,
    [comEstoque.map((p) => p.id), comEstoque.map((p) => p.estoque), ctx.adminId],
  );
  await q.query(
    `INSERT INTO imagens_produto (produto_id, arquivo, ordem, principal, largura_px, altura_px)
    SELECT id, arquivo, 1, true, $3::int, $4::int FROM unnest($1::uuid[], $2::text[]) AS t(id, arquivo)`,
    [novos.map((p) => p.id), novos.map((p) => nomeImagemCarga(p.slug)), ctx.largura, ctx.altura],
  );
  return novos.length;
}
