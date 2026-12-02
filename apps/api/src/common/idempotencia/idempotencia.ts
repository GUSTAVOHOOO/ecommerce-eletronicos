import { createHash, timingSafeEqual } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { ProblemaException } from '../errors/problema.exception.js';

export type OperacaoIdempotente = 'CRIAR_PEDIDO' | 'CRIAR_PAGAMENTO';
export interface RespostaIdempotente<T> {
  status: number;
  corpo: T;
  recursoId: string | null;
}
export interface ResultadoIdempotente<T> extends RespostaIdempotente<T> {
  replay: boolean;
}
export interface EntradaIdempotente<TDto> {
  usuarioId: string;
  chave: string;
  operacao: OperacaoIdempotente;
  /** Identificador efetivo da rota, por exemplo o pedidoId ao criar pagamento. */
  recursoEfetivo: string | null;
  /** DTO já validado e normalizado pela aplicação. */
  dto: TDto;
}

/** Chave do advisory lock de ($1 usuarioId, $2 chave). Quem a segura por sessão bloqueia a mesma chave em outras conexões. */
export const TRAVA_IDEMPOTENCIA = "hashtextextended(($1::uuid)::text || ':' || ($2::uuid)::text, 0)";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Valida um único valor de cabeçalho e devolve o UUID em minúsculas. */
export function validarIdempotencyKey(valor: unknown): string {
  if (typeof valor !== 'string' || !UUID_V4.test(valor)) {
    throw new ProblemaException({
      status: 400,
      codigo: 'IDEMPOTENCY_KEY_AUSENTE',
      title: 'Idempotency-Key inválida',
      detail: 'Informe o cabeçalho Idempotency-Key como um UUID v4 válido.',
    });
  }
  return valor.toLowerCase();
}

function canonicalizar(valor: unknown): string {
  const json = JSON.stringify(valor);
  if (json === undefined) throw new TypeError('O DTO deve ser serializável como JSON.');
  const ordenar = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(ordenar);
    if (v !== null && typeof v === 'object') {
      return Object.fromEntries(
        Object.entries(v)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([k, item]) => [k, ordenar(item)]),
      );
    }
    return v;
  };
  return JSON.stringify(ordenar(JSON.parse(json) as unknown));
}

/** Usa exclusivamente o EntityManager da transação READ COMMITTED do chamador.
 * O chamador deve permitir rollback de toda a transação em caso de erro. */
export async function executarIdempotente<TDto, TCorpo>(
  manager: EntityManager,
  entrada: EntradaIdempotente<TDto>,
  executar: (manager: EntityManager) => Promise<RespostaIdempotente<TCorpo>>,
): Promise<ResultadoIdempotente<TCorpo>> {
  const chave = validarIdempotencyKey(entrada.chave);
  if (!UUID.test(entrada.usuarioId)) throw new TypeError('usuarioId deve ser um UUID.');
  const usuarioId = entrada.usuarioId.toLowerCase();
  if (!manager.queryRunner?.isTransactionActive) throw new Error('É necessária uma transação ativa.');
  const isolamento = (await manager.query('SHOW transaction_isolation')) as Array<{
    transaction_isolation: string;
  }>;
  if (isolamento[0]?.transaction_isolation.toLowerCase() !== 'read committed') {
    throw new Error('A transação deve usar READ COMMITTED.');
  }
  const trava = (await manager.query(
    `SELECT pg_try_advisory_xact_lock(${TRAVA_IDEMPOTENCIA}) AS adquirida`,
    [usuarioId, chave],
  )) as Array<{ adquirida: boolean }>;
  if (trava[0]?.adquirida !== true) {
    throw new ProblemaException({
      status: 409,
      codigo: 'IDEMPOTENCIA_EM_ANDAMENTO',
      title: 'Requisição em andamento',
      detail:
        'Outra requisição com a mesma Idempotency-Key ainda está sendo processada. Tente novamente em instantes.',
    });
  }
  const recursoEfetivo =
    entrada.recursoEfetivo !== null && UUID.test(entrada.recursoEfetivo)
      ? entrada.recursoEfetivo.toLowerCase()
      : entrada.recursoEfetivo;
  const hash = createHash('sha256')
    .update(canonicalizar({ operacao: entrada.operacao, recursoEfetivo, dto: entrada.dto }))
    .digest();
  await manager.query(
    'DELETE FROM idempotency_keys WHERE usuario_id = $1::uuid AND chave = $2::uuid AND expira_em <= now()',
    [usuarioId, chave],
  );
  const registros = (await manager.query(
    'SELECT corpo_hash, resposta_status, resposta_corpo, recurso_id FROM idempotency_keys WHERE usuario_id = $1::uuid AND chave = $2::uuid',
    [usuarioId, chave],
  )) as Array<{
    corpo_hash: Buffer;
    resposta_status: number | string;
    resposta_corpo: TCorpo;
    recurso_id: string | null;
  }>;
  const registro = registros[0];
  if (registro) {
    const salvo = Buffer.from(registro.corpo_hash);
    if (salvo.length !== hash.length || !timingSafeEqual(salvo, hash)) {
      throw new ProblemaException({
        status: 422,
        codigo: 'IDEMPOTENCIA_CORPO_DIFERENTE',
        title: 'Chave de idempotência reutilizada com outro corpo',
        detail: 'A Idempotency-Key informada já foi usada em outra requisição com dados diferentes.',
      });
    }
    return {
      status: Number(registro.resposta_status),
      corpo: registro.resposta_corpo,
      recursoId: registro.recurso_id,
      replay: true,
    };
  }
  const resposta = await executar(manager);
  const corpoJson = JSON.stringify(resposta.corpo);
  if (corpoJson === undefined)
    throw new TypeError('O corpo da resposta deve ser serializável como JSON.');
  await manager.query(
    `INSERT INTO idempotency_keys (usuario_id, chave, operacao, corpo_hash, resposta_status, resposta_corpo, recurso_id, expira_em)
     VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::jsonb, $7::uuid, now() + interval '24 hours')`,
    [usuarioId, chave, entrada.operacao, hash, resposta.status, corpoJson, resposta.recursoId],
  );
  return { ...resposta, corpo: JSON.parse(corpoJson) as TCorpo, replay: false };
}
