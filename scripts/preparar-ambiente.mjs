import { constants } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function prepararAmbiente(raiz) {
  for (const app of ['api', 'web']) {
    const pasta = join(raiz, 'apps', app);
    try {
      await copyFile(join(pasta, '.env.example'), join(pasta, '.env'), constants.COPYFILE_EXCL);
    } catch (erro) {
      if (erro.code !== 'EEXIST') throw erro;
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await prepararAmbiente(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
  } catch {
    console.error('Não foi possível preparar os arquivos de ambiente.');
    process.exitCode = 1;
  }
}
