import { describe, expect, it } from '@jest/globals';
import type { QueryRunner } from 'typeorm';
import { PosVendaELogistica1764374405000 } from './migrations/1764374405000-PosVendaELogistica.js';

/** QueryRunner falso: só acumula o SQL emitido, sem banco. */
function criarQueryRunnerFalso(): { queryRunner: QueryRunner; sql: () => string } {
  const emitidos: string[] = [];
  const queryRunner = {
    query: (consulta: string): Promise<unknown> => {
      emitidos.push(consulta);
      return Promise.resolve([]);
    },
  } as unknown as QueryRunner;
  const normalizar = (texto: string): string =>
    texto.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')');
  return { queryRunner, sql: () => normalizar(emitidos.join('\n')) };
}

async function sqlDoUp(): Promise<string> {
  const { queryRunner, sql } = criarQueryRunnerFalso();
  await new PosVendaELogistica1764374405000().up(queryRunner);
  return sql();
}

async function sqlDoDown(): Promise<string> {
  const { queryRunner, sql } = criarQueryRunnerFalso();
  await new PosVendaELogistica1764374405000().down(queryRunner);
  return sql();
}

const TRANSICOES_RN_PED_08 = [
  'AGUARDANDO_PAGAMENTO->PAGO',
  'AGUARDANDO_PAGAMENTO->CANCELADO',
  'PAGO->EM_SEPARACAO',
  'PAGO->CANCELADO',
  'EM_SEPARACAO->CANCELADO',
  'EM_SEPARACAO->ENVIADO',
  'ENVIADO->ENTREGUE',
];

describe('Migração PosVendaELogistica (Marco 3, S1)', () => {
  it('tem o nome da classe com o carimbo de tempo, como as migrações anteriores', () => {
    expect(new PosVendaELogistica1764374405000().name).toBe('PosVendaELogistica1764374405000');
  });

  describe('up', () => {
    it('cria itens_lista_desejos com FKs e UNIQUE (cliente_id, produto_id) (RN-CAR-06)', async () => {
      const sql = await sqlDoUp();
      expect(sql).toContain('CREATE TABLE itens_lista_desejos (');
      expect(sql).toContain('CONSTRAINT pk_itens_lista_desejos PRIMARY KEY DEFAULT uuidv7()');
      expect(sql).toContain(
        'CONSTRAINT fk_itens_lista_desejos_cliente FOREIGN KEY (cliente_id) REFERENCES usuarios (id) ON DELETE RESTRICT',
      );
      expect(sql).toContain(
        'CONSTRAINT fk_itens_lista_desejos_produto FOREIGN KEY (produto_id) REFERENCES produtos (id) ON DELETE RESTRICT',
      );
      expect(sql).toContain('CONSTRAINT uq_itens_lista_desejos UNIQUE (cliente_id, produto_id)');
      expect(sql).not.toMatch(/REVOKE [A-Z, ]*DELETE ON TABLE itens_lista_desejos/);
    });

    it('cria ocorrencias com os CHECK, as FKs, os índices e o gatilho de atualizado_em', async () => {
      const sql = await sqlDoUp();
      expect(sql).toContain('CREATE TABLE ocorrencias (');
      expect(sql).toContain("status text NOT NULL DEFAULT 'ABERTA'");
      expect(sql).toContain(
        'CONSTRAINT fk_ocorrencias_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos (id) ON DELETE RESTRICT',
      );
      expect(sql).toContain(
        'CONSTRAINT fk_ocorrencias_aberta_por FOREIGN KEY (aberta_por_id) REFERENCES usuarios (id) ON DELETE RESTRICT',
      );
      expect(sql).toContain(
        'CONSTRAINT fk_ocorrencias_resolvida_por FOREIGN KEY (resolvida_por_id) REFERENCES usuarios (id) ON DELETE RESTRICT',
      );
      expect(sql).toContain(
        "CONSTRAINT ck_ocorrencias_tipo CHECK (tipo IN ('ESTOQUE_DIVERGENTE', 'AVARIA', 'ENDERECO_INVALIDO'))",
      );
      expect(sql).toContain('CONSTRAINT ck_ocorrencias_descricao CHECK (char_length(btrim(descricao)) > 0)');
      expect(sql).toContain(
        "CONSTRAINT ck_ocorrencias_resolucao CHECK ((status = 'ABERTA' AND resolucao IS NULL AND resolvida_por_id IS NULL AND resolvida_em IS NULL) OR (status = 'RESOLVIDA' AND resolucao IN ('SEPARACAO_LIBERADA', 'PEDIDO_CANCELADO') AND resolvida_por_id IS NOT NULL AND resolvida_em IS NOT NULL AND (resolucao <> 'SEPARACAO_LIBERADA' OR observacao_resolucao IS NOT NULL)))",
      );
      // Índice comum, como no modelo: o "no máximo 1 aberta" é da aplicação (seção 5).
      expect(sql).toContain("CREATE INDEX ix_ocorrencias_abertas ON ocorrencias (pedido_id) WHERE status = 'ABERTA'");
      expect(sql).toContain('CREATE INDEX ix_ocorrencias_status ON ocorrencias (status, criado_em DESC)');
      expect(sql).toContain(
        'CREATE TRIGGER tg_ocorrencias_atualizado_em BEFORE UPDATE ON ocorrencias FOR EACH ROW EXECUTE FUNCTION definir_atualizado_em()',
      );
      expect(sql).toContain('REVOKE DELETE ON TABLE ocorrencias FROM ecommerce_app');
    });

    it('troca o CHECK temporário de notificacoes pela fk_notificacoes_ocorrencia', async () => {
      const sql = await sqlDoUp();
      expect(sql).toContain('ALTER TABLE notificacoes DROP CONSTRAINT ck_notificacoes_ocorrencia_pendente');
      expect(sql).toContain(
        'ADD CONSTRAINT fk_notificacoes_ocorrencia FOREIGN KEY (ocorrencia_id) REFERENCES ocorrencias (id) ON DELETE RESTRICT',
      );
      expect(sql.indexOf('CREATE TABLE ocorrencias')).toBeLessThan(sql.indexOf('fk_notificacoes_ocorrencia'));
    });

    it('cria tg_pedidos_transicao aceitando só as 7 transições de RN-PED-08', async () => {
      const sql = await sqlDoUp();
      expect(sql).toContain('CREATE FUNCTION validar_transicao_pedido() RETURNS trigger LANGUAGE plpgsql');
      expect(sql).toContain(
        'CREATE TRIGGER tg_pedidos_transicao BEFORE UPDATE OF status ON pedidos FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION validar_transicao_pedido()',
      );
      expect(sql).toContain("USING ERRCODE = 'check_violation'");

      const corpo = /CREATE FUNCTION validar_transicao_pedido\(\)(.*?)END \$\$;/.exec(sql)?.[1] ?? '';
      const pares = [...corpo.matchAll(/\('([A-Z_]+)', '([A-Z_]+)'\)/g)].map((m) => `${m[1]}->${m[2]}`);
      expect([...pares].sort()).toEqual([...TRANSICOES_RN_PED_08].sort());
    });
  });

  describe('down', () => {
    it('desfaz tudo na ordem inversa e restaura o CHECK temporário', async () => {
      const sql = await sqlDoDown();
      const passos = [
        'DROP TRIGGER tg_pedidos_transicao ON pedidos',
        'DROP FUNCTION validar_transicao_pedido()',
        'ALTER TABLE notificacoes DROP CONSTRAINT fk_notificacoes_ocorrencia',
        'ADD CONSTRAINT ck_notificacoes_ocorrencia_pendente CHECK (ocorrencia_id IS NULL)',
        'DROP TABLE ocorrencias',
        'DROP TABLE itens_lista_desejos',
      ];
      const posicoes = passos.map((passo) => sql.indexOf(passo));
      expect(posicoes.every((p) => p >= 0)).toBe(true);
      expect([...posicoes].sort((a, b) => a - b)).toEqual(posicoes);
    });
  });
});
