#!/usr/bin/env node
/**
 * ConfigChange fail-closed guard para o modo autonomo (.claude/settings.agente.json).
 *
 * Impede que sessoes autonomas recarreguem ou alterem configuracoes do projeto,
 * configuracoes locais ou skills em tempo de execucao (project_settings,
 * local_settings, skills). Apenas atualizacoes de politica gerenciada
 * (policy_settings) sao permitidas.
 *
 * Exit 0 = permitido; Exit 2 = bloqueado (stderr entregue ao modelo).
 */
import fs from 'node:fs';

function block(reason) {
  process.stderr.write(`[block-config-tampering] BLOQUEADO: ${reason}\n`);
  process.exit(2);
}

function main() {
  let raw = '';
  try {
    raw = fs.readFileSync(0, 'utf8');
  } catch (err) {
    block(`Falha ao ler stdin do hook ConfigChange: ${err.message}`);
  }

  if (!raw || !raw.trim()) {
    block('Stdin vazio recebido pelo hook ConfigChange (fail-closed).');
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch (err) {
    block(`JSON invalido recebido pelo hook ConfigChange: ${err.message}`);
  }

  if (!payload || typeof payload !== 'object') {
    block('Payload ConfigChange deve ser um objeto JSON.');
  }

  const source = typeof payload.source === 'string' ? payload.source.trim() : '';
  const filePath =
    typeof payload.file_path === 'string' ? payload.file_path : '';

  if (source === 'policy_settings') {
    process.exit(0);
  }

  const detail = [
    source ? `source="${source}"` : 'source ausente',
    filePath ? `file="${filePath}"` : '',
  ]
    .filter(Boolean)
    .join(', ');

  block(
    `Alteracao de configuracao/skills nao permitida no modo autonomo (${detail}).`,
  );
}

try {
  main();
} catch (err) {
  block(`Erro inesperado no hook ConfigChange: ${err?.message ?? String(err)}`);
}
