import type { EntityManager } from 'typeorm';
import { correlationIdStorage } from '../context/correlation-id.context.js';

export type AcaoAuditoria = 'CRIACAO' | 'ALTERACAO' | 'ATIVACAO' | 'DESATIVACAO' | 'EXCLUSAO';
type Valores = Record<string, unknown>;

export type EntradaAuditoria = {
  /** Autor explícito (ex.: cadastro público); quando omitido, usa o usuário do contexto da requisição. */
  autorId?: string | null;
  /** Tabela afetada (ex.: `produtos`, `regioes_frete`). */
  entidade: string;
  entidadeId: string;
  acao: AcaoAuditoria;
  antes?: Valores | null;
  depois?: Valores | null;
};

/** RNF-SEG-22: `senha*`, `*hash*`, `token` em qualquer posição, `cvv` e número de cartão. */
const SENSIVEL = /^senha|hash|token|^cvv$|^numero_?cartao$/i;

function higienizar(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(higienizar);
  if (valor === null || typeof valor !== 'object') return valor;
  const proto = Object.getPrototypeOf(valor) as unknown;
  if (proto !== Object.prototype && proto !== null) return valor;
  return Object.fromEntries(
    Object.entries(valor)
      .filter(([chave]) => !SENSIVEL.test(chave))
      .map(([chave, v]) => [chave, higienizar(v)]),
  );
}

const jsonb = (v: Valores | null | undefined) => (v == null ? null : JSON.stringify(higienizar(v)));

/**
 * RF-ADM-14: grava uma linha em `auditoria` pela conexão do chamador, dentro da transação da
 * mutação. Autor e `correlation_id` vêm do contexto da requisição; sem contexto (job), o autor é
 * nulo (Sistema). Violação do `ck_auditoria_acao` é erro de programação e falha antes do INSERT.
 */
export async function registrarAuditoria(m: EntityManager, e: EntradaAuditoria): Promise<void> {
  if (e.acao === 'CRIACAO' && e.antes != null) throw new Error('ck_auditoria_acao: CRIACAO não leva antes.');
  if (e.acao === 'EXCLUSAO' && e.depois != null) throw new Error('ck_auditoria_acao: EXCLUSAO não leva depois.');
  const contexto = correlationIdStorage.getStore();
  if (contexto) contexto.auditorias = (contexto.auditorias ?? 0) + 1;
  await m.query(
    `INSERT INTO auditoria (autor_id, entidade, entidade_id, acao, antes, depois, correlation_id)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)`,
    [
      e.autorId !== undefined ? e.autorId : (contexto?.usuarioId ?? null),
      e.entidade,
      e.entidadeId,
      e.acao,
      jsonb(e.antes),
      jsonb(e.depois),
      contexto?.correlationId ?? null,
    ],
  );
}

/** Para ALTERACAO: só as colunas que mudaram; a que existe de um lado só vale nulo do outro. */
export function diffAlteracao(antes: Valores, depois: Valores): { antes: Valores; depois: Valores } {
  const saida = { antes: {} as Valores, depois: {} as Valores };
  for (const chave of new Set([...Object.keys(antes), ...Object.keys(depois)])) {
    const a = antes[chave] ?? null;
    const d = depois[chave] ?? null;
    if (JSON.stringify(a) === JSON.stringify(d)) continue;
    saida.antes[chave] = a;
    saida.depois[chave] = d;
  }
  return saida;
}
