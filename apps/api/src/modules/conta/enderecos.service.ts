import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, type EntityManager } from 'typeorm';
import type { SessaoAutenticada } from '../../common/auth/acesso.js';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { erro, travarUsuarioDaSessao } from './conta.service.js';

type CriarEndereco = Omit<components['schemas']['CriarEnderecoEntregaEntrada'], 'padrao'> & {
  padrao?: boolean;
};
type AtualizarEndereco = components['schemas']['AtualizarEnderecoEntregaEntrada'];
type Endereco = components['schemas']['EnderecoEntregaSaida'];

/** Colunas de `EnderecoEntregaSaida`; reusadas pela exportação LGPD. */
export const colunas = `id, apelido, destinatario, cep, logradouro, numero, complemento,
  bairro, cidade, uf, padrao, left(cep::text, 1) AS "regiaoFreteDigito"`;

const naoEncontrado = () =>
  new ProblemaException({
    status: 404,
    codigo: 'RECURSO_NAO_ENCONTRADO',
    title: 'Recurso não encontrado',
    detail: 'Endereço de Entrega não encontrado.',
  });

@Injectable()
export class EnderecosService {
  constructor(@Inject(DataSource) private readonly banco: DataSource) {}

  async listar(clienteId: string): Promise<{ itens: Endereco[] }> {
    const itens: Endereco[] = await this.banco.query(
      `SELECT ${colunas} FROM enderecos_entrega WHERE cliente_id = $1 ORDER BY criado_em DESC, id DESC`,
      [clienteId],
    );
    return { itens };
  }

  async criar(sessao: SessaoAutenticada, entrada: CriarEndereco): Promise<Endereco> {
    return this.banco.transaction(async (m) => {
      const usuario = await travarUsuarioDaSessao(m, sessao);
      if (!usuario) throw erro('SESSAO_REVOGADA');
      const clienteId = usuario.id;
      const [contagem] = (await m.query(
        'SELECT count(*)::int AS total FROM enderecos_entrega WHERE cliente_id = $1',
        [clienteId],
      )) as { total: number }[];
      const total = contagem!.total;
      if (total >= 5) {
        throw new ProblemaException({
          status: 409,
          codigo: 'LIMITE_ENDERECOS_ATINGIDO',
          title: 'Limite de endereços atingido',
          detail: 'Você pode cadastrar até 5 endereços.',
        });
      }
      const padrao = total === 0 || entrada.padrao === true;
      if (padrao) await this.limparPadrao(m, clienteId);
      const [endereco] = (await m.query(
        `INSERT INTO enderecos_entrega (cliente_id, apelido, destinatario, cep, logradouro, numero, complemento, bairro, cidade, uf, padrao)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING ${colunas}`,
        [
          clienteId,
          entrada.apelido,
          entrada.destinatario,
          entrada.cep,
          entrada.logradouro,
          entrada.numero,
          entrada.complemento ?? null,
          entrada.bairro,
          entrada.cidade,
          entrada.uf,
          padrao,
        ],
      )) as Endereco[];
      return endereco!;
    });
  }

  async atualizar(sessao: SessaoAutenticada, id: string, entrada: AtualizarEndereco): Promise<Endereco> {
    return this.banco.transaction(async (m) => {
      const usuario = await travarUsuarioDaSessao(m, sessao);
      if (!usuario) throw erro('SESSAO_REVOGADA');
      const clienteId = usuario.id;
      const [atual] = (await m.query(
        `SELECT ${colunas} FROM enderecos_entrega WHERE cliente_id = $1 AND id = $2`,
        [clienteId, id],
      )) as Endereco[];
      if (!atual) throw naoEncontrado();
      if (entrada.padrao === true && !atual.padrao) await this.limparPadrao(m, clienteId);
      if (entrada.padrao === false && atual.padrao) {
        const [outro] = (await m.query(
          'SELECT id FROM enderecos_entrega WHERE cliente_id = $1 AND id <> $2 ORDER BY criado_em DESC, id DESC LIMIT 1',
          [clienteId, id],
        )) as { id: string }[];
        if (outro) {
          await this.limparPadrao(m, clienteId);
          await m.query('UPDATE enderecos_entrega SET padrao = true WHERE cliente_id = $1 AND id = $2', [
            clienteId,
            outro.id,
          ]);
        } else {
          entrada = { ...entrada, padrao: true };
        }
      }
      const valor = { ...atual, ...entrada };
      await m.query(
        `UPDATE enderecos_entrega SET apelido=$3, destinatario=$4, cep=$5, logradouro=$6, numero=$7, complemento=$8, bairro=$9, cidade=$10, uf=$11, padrao=$12 WHERE cliente_id=$1 AND id=$2`,
        [
          clienteId,
          id,
          valor.apelido,
          valor.destinatario,
          valor.cep,
          valor.logradouro,
          valor.numero,
          valor.complemento,
          valor.bairro,
          valor.cidade,
          valor.uf,
          valor.padrao,
        ],
      );
      const [resultado] = (await m.query(
        `SELECT ${colunas} FROM enderecos_entrega WHERE cliente_id = $1 AND id = $2`,
        [clienteId, id],
      )) as Endereco[];
      return resultado!;
    });
  }

  async excluir(sessao: SessaoAutenticada, id: string): Promise<void> {
    await this.banco.transaction(async (m) => {
      const usuario = await travarUsuarioDaSessao(m, sessao);
      if (!usuario) throw erro('SESSAO_REVOGADA');
      const clienteId = usuario.id;
      const [atual] = (await m.query(
        'SELECT padrao FROM enderecos_entrega WHERE cliente_id = $1 AND id = $2',
        [clienteId, id],
      )) as { padrao: boolean }[];
      if (!atual) throw naoEncontrado();
      await m.query('DELETE FROM enderecos_entrega WHERE cliente_id = $1 AND id = $2', [clienteId, id]);
      if (atual.padrao) {
        await m.query(
          `UPDATE enderecos_entrega SET padrao = true WHERE cliente_id = $1 AND id =
          (SELECT id FROM enderecos_entrega WHERE cliente_id = $1 ORDER BY criado_em DESC, id DESC LIMIT 1)`,
          [clienteId],
        );
      }
    });
  }

  private async limparPadrao(m: EntityManager, clienteId: string): Promise<void> {
    await m.query(
      'UPDATE enderecos_entrega SET padrao = false WHERE cliente_id = $1 AND padrao = true',
      [clienteId],
    );
  }
}
