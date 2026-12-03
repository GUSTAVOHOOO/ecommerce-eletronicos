import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { config as carregarDotenv } from 'dotenv';
import { constants } from 'node:fs';
import { copyFile, readdir, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { DataSource, type QueryRunner } from 'typeorm';
import { validarEnvSeed, type ApiEnv } from '../config/env.js';
import { SenhaService } from '../modules/auth/senha.service.js';
import { nomeImagemValido } from '../modules/catalogo/armazenamento-imagens.service.js';
import * as carga from './seed-carga-gerador.js';
import { categoriasSeed } from './seed-dados.js';
import { criarOpcoesTypeOrmMigracoes } from './typeorm-options.js';

async function buscarCategorias(banco: DataSource): Promise<Map<string, string>> {
  const slugs: string[] = categoriasSeed.flatMap((c) => c.subcategorias.map((s) => s.slug));
  const linhas: { id: string; slug: string }[] = await banco.query(
    'SELECT id, slug FROM categorias WHERE nivel = 2 AND slug = ANY($1::text[])',
    [slugs],
  );
  if (linhas.length !== slugs.length) throw new carga.ErroCarga('Rode o seed padrão antes da carga.');
  return new Map(linhas.map((l) => [l.slug, l.id]));
}

async function criarClientes(q: QueryRunner, quantidade: number, hash: string): Promise<void> {
  for (let n = 1; n <= quantidade; n++) {
    const [cliente]: { id: string }[] = await q.query(
      `INSERT INTO usuarios (nome, email, senha_hash, papel, cpf, telefone, email_verificado_em)
      VALUES ($1,$2,$3,'CLIENTE',$4,'11900000000',now())
      ON CONFLICT (email) DO UPDATE SET senha_hash = EXCLUDED.senha_hash RETURNING id`,
      [`Cliente de Carga ${n}`, carga.emailCliente(n), hash, carga.cpfCliente(n)],
    );
    await q.query(
      `INSERT INTO enderecos_entrega (cliente_id, apelido, destinatario, cep, logradouro, numero, bairro, cidade, uf, padrao)
      SELECT $1::uuid, 'Casa', 'Cliente de Carga', '01310100', 'Av. Paulista', '1000', 'Bela Vista', 'São Paulo', 'SP', true
      WHERE NOT EXISTS (SELECT 1 FROM enderecos_entrega WHERE cliente_id = $1::uuid)`,
      [cliente!.id],
    );
  }
}

async function executarSeedCarga(): Promise<void> {
  carregarDotenv({ path: resolve(process.cwd(), '.env'), quiet: true });
  const env = validarEnvSeed(process.env);
  if (env.NODE_ENV === 'production') throw new carga.ErroCarga('A carga não roda em produção.');
  const args = carga.interpretarArgumentos(process.argv.slice(2), process.env);
  const raiz = await realpath(env.STORAGE_DIR);
  const base = (await readdir(raiz)).filter(nomeImagemValido).sort()[0];
  if (!base) throw new carga.ErroCarga('Sem WebP base: rode o seed padrão antes da carga.');
  const { width, height } = await sharp(join(raiz, base)).metadata();
  const fonte = new DataSource({
    ...criarOpcoesTypeOrmMigracoes(env.DATABASE_URL_MIGRATIONS),
    logging: false,
  });
  try {
    await fonte.initialize();
    const [admin]: { id: string }[] = await fonte.query(
      "SELECT id FROM usuarios WHERE email = $1 AND papel = 'ADMINISTRADOR'",
      [env.SEED_ADMIN_EMAIL],
    );
    if (!admin) throw new carga.ErroCarga('Rode o seed padrão antes da carga.');
    const categorias = await buscarCategorias(fonte);
    const senhas = new SenhaService(new ConfigService<ApiEnv, true>(env));
    const hash = await senhas.gerarHash(args.senha, 'CLIENTE');
    await fonte.transaction((m) => criarClientes(m.queryRunner!, args.clientes, hash));
    let inseridos = 0;
    for (const lote of carga.emLotes(carga.gerarProdutos(args.semente, args.quantidade))) {
      // Nomes determinísticos: copiar antes da transação também repõe arquivos perdidos.
      // Cópia, e não hard link: o NTFS limita os links por arquivo.
      for (const produto of lote)
        await copyFile(
          join(raiz, base),
          join(raiz, carga.nomeImagemCarga(produto.slug)),
          constants.COPYFILE_EXCL,
        ).catch((erro: NodeJS.ErrnoException) => {
          if (erro.code !== 'EEXIST') throw erro;
        });
      const contexto = { categorias, adminId: admin.id, largura: width, altura: height };
      inseridos += await fonte.transaction((m) => carga.inserirLote(m.queryRunner!, lote, contexto));
    }
    await fonte.query(
      'ANALYZE produtos, especificacoes_produto, imagens_produto, movimentacoes_estoque',
    );
    console.log(
      JSON.stringify({
        nivel: 'info',
        evento: 'SEED_CARGA_CONCLUIDO',
        produtosInseridos: inseridos,
        clientes: args.clientes,
      }),
    );
  } finally {
    if (fonte.isInitialized) await fonte.destroy();
  }
}

executarSeedCarga().catch((erro: unknown) => {
  // Erros do driver podem conter SQL, parâmetros ou credenciais; nunca propagá-los ao log.
  const motivo = erro instanceof carga.ErroCarga ? erro.message : undefined;
  console.error(
    JSON.stringify({ nivel: 'fatal', evento: 'SEED_CARGA_FALHOU', servico: 'api-seed', motivo }),
  );
  process.exitCode = 1;
});
