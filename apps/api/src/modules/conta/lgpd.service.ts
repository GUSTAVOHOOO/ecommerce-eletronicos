import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import * as argon2 from 'argon2';
import { DataSource, type EntityManager } from 'typeorm';
import type { SessaoAutenticada } from '../../common/auth/acesso.js';
import { registrarAuditoria } from '../../common/auditoria/registrar-auditoria.js';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import {
  credencialBloqueada,
  limparTentativasCredencial,
  registrarFalhaCredencial,
  travarTentativasCredencial,
} from '../auth/tentativas-credencial.js';
import { mapearUsuarioConta } from '../auth/usuario-conta.js';
import { SELECIONAR as SELECT_AVALIACAO, saida as mapearAvaliacao, type LinhaAvaliacao } from '../avaliacoes/avaliacoes.service.js';
import { SELECT_ITEM, mapear as mapearDesejo, type Linha as LinhaDesejo } from '../lista-desejos/lista-desejos.service.js';
import { SELECT_RESUMO, mapearResumo, numeroBanco, type Resumo } from '../pedidos/consulta-pedidos.service.js';
import { erro, travarUsuarioDaSessao, type Falha, type Usuario } from './conta.service.js';
import { colunas as COLUNAS_ENDERECO } from './enderecos.service.js';

type S = components['schemas'];
type Exportacao = S['ExportacaoDadosSaida'];
type Pendente = S['ProblemaPedidosNaoFinalizados']['pedidosPendentes'][number];
type Confirmacao = { falha: Falha } | { usuario: Usuario };

/** RN-LEG-08 / UC-CON-09 2a: Status que impedem a exclusão. */
const NAO_FINALIZADOS = "('AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO')";
/**
 * Modelo de dados §4.4, mais `revisoes_pedido` (posterior ao §4.4; decisão 7 do plano M4).
 * `tentativas_login` sai primeiro porque é achada pelo e-mail, que o UPDATE final anula.
 * Nenhuma FK impede estes DELETE: só `itens_carrinho` aponta para uma delas, com CASCADE.
 */
const APAGAR = [
  'DELETE FROM tentativas_login WHERE email = (SELECT email FROM usuarios WHERE id = $1)',
  'DELETE FROM enderecos_entrega WHERE cliente_id = $1',
  'DELETE FROM carrinhos WHERE cliente_id = $1',
  'DELETE FROM itens_lista_desejos WHERE cliente_id = $1',
  'DELETE FROM notificacoes WHERE usuario_id = $1',
  'DELETE FROM exportacoes_dados WHERE cliente_id = $1',
  'DELETE FROM idempotency_keys WHERE usuario_id = $1',
  'DELETE FROM tokens_verificacao_email WHERE usuario_id = $1',
  'DELETE FROM tokens_recuperacao_senha WHERE usuario_id = $1',
  'DELETE FROM revisoes_pedido WHERE cliente_id = $1',
];

/**
 * LGPD do Cliente (UC-CON-08, UC-CON-09; RN-LEG-04..08, RNF-SEG-18). As duas operações reconfirmam a
 * senha com o mesmo bloqueio do login e, como ele, travam `tentativas_login` antes de `usuarios`.
 */
@Injectable()
export class LgpdService {
  constructor(@Inject(DataSource) private readonly banco: DataSource) {}

  async exportar(sessao: SessaoAutenticada, senhaAtual: string): Promise<Exportacao> {
    const r = await this.banco.transaction(async (m): Promise<{ falha: Falha } | { saida: Exportacao }> => {
      const c = await this.confirmar(m, sessao, senhaAtual, 'LOGIN_BLOQUEADO');
      if ('falha' in c) return c;
      const id = c.usuario.id;
      // RN-LEG-07: a janela de 24 h é conferida no banco (decisão 7 do plano M4).
      const [anterior] = (await m.query(
        `SELECT id, conteudo, criado_em FROM exportacoes_dados WHERE cliente_id = $1 AND criado_em > now() - interval '24 hours'`,
        [id],
      )) as { id: string; conteudo: Exportacao['dados']; criado_em: Date }[];
      if (anterior)
        return { saida: { id: anterior.id, criadoEm: iso(anterior.criado_em), reutilizada: true, dados: anterior.conteudo } };
      const dados = await this.montar(m, c.usuario);
      const json = JSON.stringify(dados);
      // D-66: só a mais recente fica.
      const [nova] = (await m.query(
        `INSERT INTO exportacoes_dados (cliente_id, conteudo, tamanho_bytes) VALUES ($1, $2::jsonb, $3)
         ON CONFLICT (cliente_id) DO UPDATE SET id = EXCLUDED.id, conteudo = EXCLUDED.conteudo,
           tamanho_bytes = EXCLUDED.tamanho_bytes, criado_em = EXCLUDED.criado_em
         RETURNING id, criado_em`,
        [id, json, Buffer.byteLength(json, 'utf8')],
      )) as { id: string; criado_em: Date }[];
      return { saida: { id: nova!.id, criadoEm: iso(nova!.criado_em), reutilizada: false, dados } };
    });
    if ('falha' in r) throw erro(r.falha);
    return r.saida;
  }

  async excluir(sessao: SessaoAutenticada, senhaAtual: string): Promise<void> {
    const r = await this.banco.transaction(
      async (m): Promise<{ falha: Falha } | { pendentes: Pendente[] } | { ok: true }> => {
        // O contrato não declara 429 na exclusão: conta bloqueada responde como senha errada (§4.5).
        const c = await this.confirmar(m, sessao, senhaAtual, 'CREDENCIAIS_INVALIDAS');
        if ('falha' in c) return c;
        const id = c.usuario.id;
        // A linha do Cliente já está travada: a criação de Pedido trava a mesma (RN-PED-04).
        const pendentes = (await m.query(
          `SELECT id, numero, status FROM pedidos WHERE cliente_id = $1 AND status IN ${NAO_FINALIZADOS} ORDER BY criado_em, id`,
          [id],
        )) as (Omit<Pendente, 'numero'> & { numero: string })[];
        if (pendentes.length > 0)
          return { pendentes: pendentes.map((p) => ({ id: p.id, numero: numeroBanco(p.numero), status: p.status })) };
        for (const sql of APAGAR) await m.query(sql, [id]);
        await m.query(
          `UPDATE tokens_renovacao SET revogado_em = now(), motivo_revogacao = 'EXCLUSAO_CONTA' WHERE usuario_id = $1 AND revogado_em IS NULL`,
          [id],
        );
        const [anonimizado] = (await m.query(
          `WITH anonimizado AS (UPDATE usuarios
              SET nome = 'Cliente', email = NULL, cpf = NULL, telefone = NULL, senha_hash = NULL,
                  consentimento_marketing = false, consentimento_marketing_em = now(),
                  ativo = false, desativado_em = now(), anonimizado_em = now()
            WHERE id = $1 AND papel = 'CLIENTE'
            RETURNING anonimizado_em) SELECT anonimizado_em FROM anonimizado`,
          [id],
        )) as { anonimizado_em: Date }[];
        if (!anonimizado) throw new Error('Cliente não anonimizado.');
        // P4 (plano M4): DESATIVACAO sem dado pessoal; o autor é o Cliente da sessão.
        await registrarAuditoria(m, {
          entidade: 'usuarios',
          entidadeId: id,
          acao: 'DESATIVACAO',
          antes: { ativo: true, anonimizadoEm: null },
          depois: { ativo: false, anonimizadoEm: iso(anonimizado.anonimizado_em) },
        });
        return { ok: true };
      },
    );
    if ('falha' in r) throw erro(r.falha);
    if ('pendentes' in r)
      throw new ProblemaException({
        status: 409,
        codigo: 'PEDIDOS_NAO_FINALIZADOS',
        title: 'Pedidos não finalizados',
        detail: 'A conta só pode ser excluída quando todos os Pedidos estiverem Entregues ou Cancelados.',
        extensoes: { pedidosPendentes: r.pendentes },
      });
  }

  /**
   * UC-CON-08 2a / UC-CON-09 2b. A falha volta como valor para o COMMIT guardar a tentativa. Com o
   * login bloqueado, responde `seBloqueado` sem conferir a senha nem contar nova falha.
   */
  private async confirmar(
    m: EntityManager,
    sessao: SessaoAutenticada,
    senha: string,
    seBloqueado: 'LOGIN_BLOQUEADO' | 'CREDENCIAIS_INVALIDAS',
  ): Promise<Confirmacao> {
    const [inicial] = (await m.query('SELECT email FROM usuarios WHERE id = $1', [sessao.usuarioId])) as {
      email: string | null;
    }[];
    if (!inicial?.email) return { falha: 'SESSAO_REVOGADA' };
    const email = inicial.email.normalize('NFC').toLowerCase();
    const tentativas = await travarTentativasCredencial(m, email);
    const u = await travarUsuarioDaSessao(m, sessao);
    if (!u || u.papel !== 'CLIENTE' || u.email.normalize('NFC').toLowerCase() !== email)
      return { falha: 'SESSAO_REVOGADA' };
    if (credencialBloqueada(tentativas)) return { falha: seBloqueado };
    if (!(await argon2.verify(u.senha_hash, senha.normalize('NFC')).catch(() => false))) {
      await registrarFalhaCredencial(m, email, tentativas);
      return { falha: 'CREDENCIAIS_INVALIDAS' };
    }
    await limparTentativasCredencial(m, email);
    return { usuario: u };
  }

  /** UC-CON-08 passo 3, com os mapeadores das rotas do Cliente; nenhum deles leva senha, hash ou token. */
  private async montar(m: EntityManager, u: Usuario): Promise<Exportacao['dados']> {
    const ler = async <T>(sql: string) => (await m.query(sql, [u.id])) as T[];
    const enderecos = await ler<S['EnderecoEntregaSaida']>(
      `SELECT ${COLUNAS_ENDERECO} FROM enderecos_entrega WHERE cliente_id = $1 ORDER BY criado_em DESC, id DESC`,
    );
    const pedidos = await ler<Resumo>(`${SELECT_RESUMO} WHERE p.cliente_id = $1 ORDER BY p.criado_em DESC, p.id DESC`);
    const avaliacoes = await ler<LinhaAvaliacao>(
      `${SELECT_AVALIACAO} WHERE a.cliente_id = $1 ORDER BY a.criado_em DESC, a.id DESC`,
    );
    const desejos = await ler<LinhaDesejo>(`${SELECT_ITEM} WHERE i.cliente_id = $1 ORDER BY i.criado_em DESC, i.id DESC`);
    return {
      conta: mapearUsuarioConta(u),
      enderecos,
      pedidos: pedidos.map(mapearResumo),
      avaliacoes: avaliacoes.map(mapearAvaliacao),
      listaDesejos: desejos.map(mapearDesejo),
    };
  }
}

const iso = (d: Date | string) => new Date(d).toISOString();
