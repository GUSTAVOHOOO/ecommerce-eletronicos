import { describe, expect, it } from '@jest/globals';
import type { QueryRunner } from 'typeorm';
import { cpfValido } from '../modules/auth/cpf.js';
import { nomeImagemValido } from '../modules/catalogo/armazenamento-imagens.service.js';
import {
  cpfCliente,
  emailCliente,
  emLotes,
  gerarProdutos,
  inserirLote,
  interpretarArgumentos,
  mulberry32,
  nomeImagemCarga,
} from './seed-carga-gerador.js';

const SEMENTE = 20261127;

describe('seed de carga: gerador determinístico', () => {
  it('mulberry32 repete a sequência para a mesma semente', () => {
    const a = mulberry32(SEMENTE);
    const b = mulberry32(SEMENTE);
    const sequencia = Array.from({ length: 100 }, a);
    expect(Array.from({ length: 100 }, b)).toEqual(sequencia);
    expect(sequencia.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(Array.from({ length: 100 }, mulberry32(1))).not.toEqual(sequencia);
  });

  it('repete os Produtos e mantém o prefixo ao mudar a quantidade', () => {
    const produtos = gerarProdutos(SEMENTE, 1000);
    expect(gerarProdutos(SEMENTE, 1000)).toEqual(produtos);
    expect(gerarProdutos(SEMENTE, 100)).toEqual(produtos.slice(0, 100));
    expect(gerarProdutos(1, 100)).not.toEqual(produtos.slice(0, 100));
  });

  it('respeita faixas, Especificações, slugs e termos do guia 4.6', () => {
    const produtos = gerarProdutos(SEMENTE, 10_000);
    expect(new Set(produtos.map((p) => p.slug)).size).toBe(10_000);
    for (const p of produtos) {
      expect(p.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(p.precoCentavos).toBeGreaterThanOrEqual(4990);
      expect(p.precoCentavos).toBeLessThanOrEqual(1_299_900);
      expect(p.pesoGramas).toBeGreaterThanOrEqual(100);
      expect(p.pesoGramas).toBeLessThanOrEqual(8000);
      expect(p.estoque).toBeGreaterThanOrEqual(0);
      expect(p.estoque).toBeLessThanOrEqual(200);
      expect(p.especificacoes.length).toBeGreaterThanOrEqual(3);
      expect(p.especificacoes.length).toBeLessThanOrEqual(5);
      expect(new Set(p.especificacoes.map((e) => e.nome)).size).toBe(p.especificacoes.length);
    }
    const comEstoque = produtos.filter((p) => p.estoque > 0).length / produtos.length;
    expect(comEstoque).toBeGreaterThan(0.93);
    expect(comEstoque).toBeLessThan(0.97);
    const texto = produtos.map((p) => `${p.nome} ${p.descricao}`.toLowerCase()).join('\n');
    for (const termo of ['eletrônico', 'portátil', 'sem fio', 'notebook', 'áudio'])
      expect(texto).toContain(termo);
    expect(new Set(produtos.map((p) => p.subcategoria)).size).toBe(9);
  });

  it('divide em lotes de 500', () => {
    expect(emLotes(gerarProdutos(SEMENTE, 1201)).map((l) => l.length)).toEqual([500, 500, 201]);
  });

  it('gera identidades de Cliente e nomes de imagem determinísticos e válidos', () => {
    expect(emailCliente(1)).toBe('carga-cliente-001@carga.loja-eletronicos.test');
    const cpfs = Array.from({ length: 100 }, (_, i) => cpfCliente(i + 1));
    expect(cpfs.every(cpfValido)).toBe(true);
    expect(new Set(cpfs).size).toBe(100);
    expect(nomeImagemValido(nomeImagemCarga('a'))).toBe(true);
    expect(nomeImagemCarga('a')).toBe(nomeImagemCarga('a'));
    expect(nomeImagemCarga('a')).not.toBe(nomeImagemCarga('b'));
  });
});

describe('seed de carga: argumentos', () => {
  const senha = 'senha-de-teste';

  it('aceita o separador repassado pelo pnpm e aplica os padrões', () => {
    expect(interpretarArgumentos(['--', '--seed=7', '--quantidade=10'], { CARGA_CLIENTE_SENHA: senha })).toEqual({
      semente: 7,
      quantidade: 10,
      clientes: 40,
      senha,
    });
    expect(interpretarArgumentos(['--senha-clientes', senha], {})).toMatchObject({
      semente: SEMENTE,
      quantidade: 10_000,
    });
  });

  it('recusa senha ausente ou curta e número inválido', () => {
    expect(() => interpretarArgumentos([], {})).toThrow();
    expect(() => interpretarArgumentos(['--senha-clientes=curta'], {})).toThrow();
    expect(() => interpretarArgumentos(['--quantidade=0'], { CARGA_CLIENTE_SENHA: senha })).toThrow();
    expect(() => interpretarArgumentos(['--seed=abc'], { CARGA_CLIENTE_SENHA: senha })).toThrow();
  });
});

describe('seed de carga: gravação do lote', () => {
  const lote = gerarProdutos(SEMENTE, 20);
  const categorias = new Map(lote.map((p) => [p.subcategoria, `id-${p.subcategoria}`]));
  const contexto = { categorias, adminId: 'admin', largura: 640, altura: 480 };

  function falso(inseridos: { id: string; slug: string }[]) {
    const chamadas: { sql: string; parametros: unknown[][] }[] = [];
    const q = {
      query: (sql: string, parametros: unknown[][]): Promise<unknown> => {
        chamadas.push({ sql, parametros });
        return Promise.resolve(sql.includes('INTO produtos') ? inseridos : []);
      },
    } as unknown as QueryRunner;
    return { q, chamadas };
  }

  it('não grava dependentes de Produtos que já existem', async () => {
    const { q, chamadas } = falso([]);
    expect(await inserirLote(q, lote, contexto)).toBe(0);
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]!.sql).toContain('ON CONFLICT (slug) DO NOTHING');
  });

  it('grava Especificações, ENTRADA só com Estoque e uma imagem por Produto novo', async () => {
    const semEstoque = { ...lote[1]!, estoque: 0 };
    const novos = [lote[0]!, semEstoque];
    const { q, chamadas } = falso(novos.map((p, i) => ({ id: `p${i}`, slug: p.slug })));
    expect(await inserirLote(q, [lote[0]!, semEstoque, lote[2]!], contexto)).toBe(2);
    const de = (tabela: string) => chamadas.find((c) => c.sql.includes(`INTO ${tabela}`))!;
    expect(de('especificacoes_produto').parametros[0]).toHaveLength(
      lote[0]!.especificacoes.length + semEstoque.especificacoes.length,
    );
    expect(de('movimentacoes_estoque').parametros.slice(0, 2)).toEqual([['p0'], [lote[0]!.estoque]]);
    expect(de('movimentacoes_estoque').sql).toContain("'Carga de desempenho'");
    expect(de('imagens_produto').parametros[1]).toEqual(novos.map((p) => nomeImagemCarga(p.slug)));
  });
});
