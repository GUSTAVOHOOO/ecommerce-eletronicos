import type { DataSource } from 'typeorm';

/**
 * Dados pessoais do Usuário que a exclusão de conta apaga (modelo de dados §4.4, mais `revisoes_pedido`).
 * `tentativas_login` sai primeiro porque é achada pelo e-mail, que a anonimização anula.
 */
const APAGAR = [
  'DELETE FROM tentativas_login WHERE email IN (SELECT email FROM usuarios WHERE id = ANY($1::uuid[]))',
  'DELETE FROM enderecos_entrega WHERE cliente_id = ANY($1::uuid[])',
  'DELETE FROM carrinhos WHERE cliente_id = ANY($1::uuid[])',
  'DELETE FROM itens_lista_desejos WHERE cliente_id = ANY($1::uuid[])',
  'DELETE FROM notificacoes WHERE usuario_id = ANY($1::uuid[])',
  'DELETE FROM exportacoes_dados WHERE cliente_id = ANY($1::uuid[])',
  'DELETE FROM idempotency_keys WHERE usuario_id = ANY($1::uuid[])',
  'DELETE FROM tokens_verificacao_email WHERE usuario_id = ANY($1::uuid[])',
  'DELETE FROM tokens_recuperacao_senha WHERE usuario_id = ANY($1::uuid[])',
  'DELETE FROM revisoes_pedido WHERE cliente_id = ANY($1::uuid[])',
];

/**
 * Limpeza de Usuários criados pelo teste. Quem é autor de linha em `auditoria` não pode ser apagado:
 * a trilha é imutável (nem o owner apaga) e `fk_auditoria_autor` é RESTRICT. Esse Usuário perde os
 * dados pessoais e fica inativo:
 * - Cliente: anonimizado com as mesmas colunas da exclusão de conta (`ck_usuarios_anonimizado`);
 * - interno: só desativado, porque `ck_usuarios_interno` não aceita interno anonimizado.
 * Os demais são apagados normalmente. A lista APAGAR vale para todos. As sessões (`tokens_renovacao`) e o que mais referencia o
 * Usuário continuam por conta do spec, antes desta chamada.
 */
export async function removerUsuariosDeTeste(banco: DataSource, ids: Array<string | undefined>): Promise<void> {
  const todos = ids.filter((id): id is string => !!id);
  if (todos.length === 0) return;
  const autores = (
    (await banco.query('SELECT DISTINCT autor_id AS id FROM auditoria WHERE autor_id = ANY($1::uuid[])', [todos])) as {
      id: string;
    }[]
  ).map((l) => l.id);
  // Dados pessoais e o que o relay deixou (Notificações a todo Administrador ativo) saem de TODOS:
  // `fk_notificacoes_usuario` e outras são RESTRICT e barrariam o DELETE de quem não é autor.
  for (const sql of APAGAR) await banco.query(sql, [todos]);
  if (autores.length > 0) {
    await banco.query(
      `UPDATE usuarios
          SET nome = 'Cliente', email = NULL, cpf = NULL, telefone = NULL, senha_hash = NULL,
              consentimento_marketing = false, consentimento_marketing_em = now(),
              ativo = false, desativado_em = COALESCE(desativado_em, now()),
              anonimizado_em = COALESCE(anonimizado_em, now())
        WHERE id = ANY($1::uuid[]) AND papel = 'CLIENTE'`,
      [autores],
    );
    await banco.query(
      `UPDATE usuarios SET ativo = false, desativado_em = COALESCE(desativado_em, now())
        WHERE id = ANY($1::uuid[]) AND papel <> 'CLIENTE'`,
      [autores],
    );
  }
  const resto = todos.filter((id) => !autores.includes(id));
  if (resto.length > 0) await banco.query('DELETE FROM usuarios WHERE id = ANY($1::uuid[])', [resto]);
}
