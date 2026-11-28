import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { config as carregarDotenv } from 'dotenv';
import { createHash, randomUUID } from 'node:crypto';
import { link, mkdir, open, realpath, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { DataSource, type QueryRunner } from 'typeorm';
import type { components } from '@loja/contrato';
import { validarEnvSeed, type ApiEnv, type SeedEnv } from '../config/env.js';
import { SenhaService } from '../modules/auth/senha.service.js';
import { criarOpcoesTypeOrmMigracoes } from './typeorm-options.js';
import {
  categoriasSeed,
  produtosSeed,
  promocoesSeed,
  cuponsSeed,
  regioesFreteSeed,
} from './seed-dados.js';

type Papel = components['schemas']['PapelUsuario'];
type Usuario = {
  nome: string;
  email: string;
  senha: string;
  papel: Papel;
  cpf?: string;
  telefone?: string;
};
type LinhaId = { id: string };

// O nome é derivado do UUID do produto criado pelo seed e não depende do slug editável.
function nomeImagem(produtoId: string): string {
  const hex = createHash('sha256')
    .update(`seed-m1-imagem:${produtoId}`)
    .digest('hex')
    .slice(0, 32)
    .split('');
  hex[12] = '4';
  hex[16] = '8';
  const s = hex.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}.webp`;
}

async function publicarImagem(raiz: string, arquivo: string, bytes: Buffer): Promise<boolean> {
  const temporario = join(raiz, `.${randomUUID()}.tmp`);
  const destino = join(raiz, arquivo);
  const handle = await open(temporario, 'wx', 0o600);
  try {
    try {
      await handle.writeFile(bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await link(temporario, destino);
    return true;
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw erro;
  } finally {
    await unlink(temporario).catch(() => undefined);
  }
}

async function criarUsuario(
  q: QueryRunner,
  senhas: SenhaService,
  usuario: Usuario,
  autor: string | null,
): Promise<{ id: string; criado: boolean }> {
  const existentes: { id: string; papel: string }[] = await q.query(
    'SELECT id, papel FROM usuarios WHERE email = $1',
    [usuario.email],
  );
  const existente = existentes[0];
  if (existente) {
    if (existente.papel !== usuario.papel) throw new Error('Conta existente com papel incompatível.');
    return { id: existente.id, criado: false };
  }
  const hash = await senhas.gerarHash(usuario.senha, usuario.papel);
  const linhas: LinhaId[] = await q.query(
    `INSERT INTO usuarios
    (nome, email, senha_hash, papel, cpf, telefone, email_verificado_em, troca_senha_obrigatoria, criado_por_id)
    VALUES ($1,$2,$3,$4::papel_usuario,$5,$6,CASE WHEN $4::papel_usuario = 'CLIENTE' THEN now() ELSE NULL END,$7,$8) RETURNING id`,
    [
      usuario.nome,
      usuario.email,
      hash,
      usuario.papel,
      usuario.cpf ?? null,
      usuario.telefone ?? null,
      usuario.papel === 'ADMINISTRADOR',
      autor,
    ],
  );
  return { id: linhas[0]!.id, criado: true };
}

async function inserirEnderecos(
  q: QueryRunner,
  clienteId: string,
  itens: readonly (readonly [string, string, string, string, string, string, string, string, boolean])[],
): Promise<void> {
  for (const [apelido, destinatario, cep, logradouro, numero, bairro, cidade, uf, padrao] of itens) {
    await q.query(
      `INSERT INTO enderecos_entrega
      (cliente_id, apelido, destinatario, cep, logradouro, numero, bairro, cidade, uf, padrao)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [clienteId, apelido, destinatario, cep, logradouro, numero, bairro, cidade, uf, padrao],
    );
  }
}

async function executarCarga(q: QueryRunner, env: SeedEnv, novosArquivos: string[]): Promise<void> {
  await q.query("SELECT pg_advisory_xact_lock(hashtext('ecommerce:seed:padrao:m1'))");
  const senhas = new SenhaService(new ConfigService<ApiEnv, true>(env));
  const admin = await criarUsuario(
    q,
    senhas,
    {
      nome: 'Administrador Inicial',
      email: env.SEED_ADMIN_EMAIL,
      senha: env.SEED_ADMIN_TEMP_PASSWORD,
      papel: 'ADMINISTRADOR',
    },
    null,
  );
  if (env.NODE_ENV === 'production') return;
  await mkdir(env.STORAGE_DIR, { recursive: true });
  const raiz = await realpath(env.STORAGE_DIR);
  await inserirContasDeExemplo(q, senhas, admin.id);
  await inserirFrete(q);
  await inserirCatalogo(q, admin.id, raiz, novosArquivos);
  await inserirCupons(q, admin.id);
}

async function inserirContasDeExemplo(q: QueryRunner, senhas: SenhaService, adminId: string): Promise<void> {
  await criarUsuario(
    q,
    senhas,
    {
      nome: 'Carlos Operador',
      email: 'operador@loja-eletronicos.local',
      senha: 'OperadorDev2026!',
      papel: 'OPERADOR_LOGISTICO',
    },
    adminId,
  );
  const ana = await criarUsuario(
    q,
    senhas,
    {
      nome: 'Ana Oliveira',
      email: 'cliente.a@loja-eletronicos.local',
      senha: 'ClienteADev2026!',
      papel: 'CLIENTE',
      cpf: '52998224725',
      telefone: '11987654321',
    },
    null,
  );
  const bruno = await criarUsuario(
    q,
    senhas,
    {
      nome: 'Bruno Santos',
      email: 'cliente.b@loja-eletronicos.local',
      senha: 'ClienteBDev2026!',
      papel: 'CLIENTE',
      cpf: '39053344705',
      telefone: '41991234567',
    },
    null,
  );
  if (ana.criado)
    await inserirEnderecos(q, ana.id, [
      [
        'Casa',
        'Ana Oliveira',
        '01310100',
        'Av. Paulista',
        '1000',
        'Bela Vista',
        'São Paulo',
        'SP',
        true,
      ],
      [
        'Trabalho',
        'Ana Oliveira',
        '20040020',
        'Rua da Assembleia',
        '50',
        'Centro',
        'Rio de Janeiro',
        'RJ',
        false,
      ],
    ]);
  if (bruno.criado)
    await inserirEnderecos(q, bruno.id, [
      [
        'Residência',
        'Bruno Santos',
        '80010000',
        'Rua XV de Novembro',
        '200',
        'Centro',
        'Curitiba',
        'PR',
        true,
      ],
    ]);
}

async function inserirFrete(q: QueryRunner): Promise<void> {
  await q.query('INSERT INTO configuracoes_loja DEFAULT VALUES ON CONFLICT DO NOTHING');
  const limites = [0, 500, 2000, 5000, null];
  for (const regiao of regioesFreteSeed) {
    await q.query(
      'INSERT INTO regioes_frete (digito_cep, prazo_entrega_dias_uteis) VALUES ($1,$2) ON CONFLICT DO NOTHING',
      [regiao.digito, regiao.prazoDias],
    );
    const linhas: LinhaId[] = await q.query(
      'SELECT id FROM regioes_frete WHERE digito_cep = $1 FOR UPDATE',
      [regiao.digito],
    );
    const id = linhas[0]!.id;
    const faixas: LinhaId[] = await q.query(
      'SELECT id FROM faixas_frete WHERE regiao_frete_id = $1 LIMIT 1',
      [id],
    );
    if (faixas.length) continue;
    for (const [i, valor] of regiao.valoresCentavos.entries())
      await q.query(
        'INSERT INTO faixas_frete (regiao_frete_id, peso_min_gramas, peso_max_gramas, valor_centavos) VALUES ($1,$2,$3,$4)',
        [id, limites[i], limites[i + 1], valor],
      );
  }
}

async function inserirCatalogo(
  q: QueryRunner,
  adminId: string,
  raiz: string,
  novosArquivos: string[],
): Promise<void> {
  const subcategorias = new Map<string, string>();
  for (const [i, categoria] of categoriasSeed.entries()) {
    await q.query(
      'INSERT INTO categorias (nome, slug, nivel, ordem) VALUES ($1,$2,1,$3) ON CONFLICT DO NOTHING',
      [categoria.nome, categoria.slug, i + 1],
    );
    const pais: LinhaId[] = await q.query(
      'SELECT id FROM categorias WHERE categoria_pai_id IS NULL AND slug = $1',
      [categoria.slug],
    );
    if (!pais[0]) throw new Error('Categoria do seed conflitante.');
    for (const [j, sub] of categoria.subcategorias.entries()) {
      await q.query(
        'INSERT INTO categorias (nome, slug, nivel, nivel_pai, categoria_pai_id, ordem) VALUES ($1,$2,2,1,$3,$4) ON CONFLICT DO NOTHING',
        [sub.nome, sub.slug, pais[0].id, j + 1],
      );
      const linhas: LinhaId[] = await q.query(
        'SELECT id FROM categorias WHERE categoria_pai_id = $1 AND slug = $2',
        [pais[0].id, sub.slug],
      );
      if (!linhas[0]) throw new Error('Subcategoria do seed conflitante.');
      subcategorias.set(sub.slug, linhas[0].id);
    }
  }
  const bytes = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#dbeafe' } })
    .webp()
    .toBuffer();
  const inseridos = new Map<string, string>();
  for (const produto of produtosSeed) {
    const categoria = subcategorias.get(produto.subcategoria);
    if (!categoria) throw new Error('Subcategoria de produto ausente.');
    const id = randomUUID();
    const linhas: LinhaId[] = await q.query(
      `INSERT INTO produtos (id, categoria_id, nome, slug, marca, descricao, preco_centavos, peso_gramas, estoque, estoque_minimo, ativo, garantia_contratual_meses)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (slug) DO NOTHING RETURNING id`,
      [
        id,
        categoria,
        produto.nome,
        produto.slug,
        produto.marca,
        produto.descricao,
        produto.precoCentavos,
        produto.pesoGramas,
        produto.estoque,
        produto.estoqueMinimo,
        produto.ativo,
        'garantiaMeses' in produto ? produto.garantiaMeses : null,
      ],
    );
    if (!linhas.length) {
      // Somente imagens identificáveis como criadas pelo seed podem ser recuperadas.
      const imagens: { produto_id: string; arquivo: string }[] = await q.query(
        'SELECT p.id AS produto_id, i.arquivo FROM produtos p JOIN imagens_produto i ON i.produto_id = p.id WHERE p.slug = $1',
        [produto.slug],
      );
      for (const imagem of imagens)
        if (imagem.arquivo === nomeImagem(imagem.produto_id))
          await publicarImagem(raiz, imagem.arquivo, bytes);
      continue;
    }
    inseridos.set(produto.slug, id);
    for (const [i, esp] of produto.especificacoes.entries())
      await q.query(
        'INSERT INTO especificacoes_produto (produto_id, nome, valor, ordem) VALUES ($1,$2,$3,$4)',
        [id, esp.nome, esp.valor, i + 1],
      );
    if (produto.estoque > 0)
      await q.query(
        "INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, estoque_resultante, motivo, autor_id) VALUES ($1,'ENTRADA',$2,$2,'Estoque inicial do seed',$3)",
        [id, produto.estoque, adminId],
      );
    if (produto.ativo) {
      const arquivo = nomeImagem(id);
      if (!(await publicarImagem(raiz, arquivo, bytes))) throw new Error('Arquivo de imagem já existe.');
      novosArquivos.push(join(raiz, arquivo));
      await q.query(
        'INSERT INTO imagens_produto (produto_id, arquivo, ordem, principal, largura_px, altura_px) VALUES ($1,$2,1,true,640,480)',
        [id, arquivo],
      );
    }
  }
  for (const promocao of promocoesSeed) {
    const id = inseridos.get(promocao.produtoSlug);
    if (id)
      await q.query(
        "INSERT INTO promocoes (produto_id, preco_promocional_centavos, inicio_em, fim_em, criado_por_id) VALUES ($1,$2,now() + $3 * interval '1 day',now() + $4 * interval '1 day',$5)",
        [id, promocao.precoCentavos, promocao.inicioDias, promocao.fimDias, adminId],
      );
  }
}

async function inserirCupons(q: QueryRunner, adminId: string): Promise<void> {
  for (const cupom of cuponsSeed)
    await q.query(
      `INSERT INTO cupons (codigo, tipo, valor_centavos, percentual, teto_desconto_centavos, valor_minimo_pedido_centavos, limite_usos, um_uso_por_cliente, acumula_com_promocao, valido_de, valido_ate, ativo, criado_por_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,now() + $10 * interval '1 day',now() + $11 * interval '1 day',$12,$13) ON CONFLICT (codigo) DO NOTHING`,
      [
        cupom.codigo,
        cupom.tipo,
        cupom.valorCentavos,
        cupom.percentual,
        cupom.descontoMaximoCentavos,
        cupom.valorMinimoCentavos,
        cupom.limiteUsos,
        cupom.umUsoPorCliente,
        cupom.acumulaPromocao,
        cupom.inicioDias,
        cupom.fimDias,
        cupom.ativo,
        adminId,
      ],
    );
}

async function executarSeed(): Promise<void> {
  carregarDotenv({ path: resolve(process.cwd(), '.env'), quiet: true });
  const env = validarEnvSeed(process.env);
  const fonte = new DataSource({
    ...criarOpcoesTypeOrmMigracoes(env.DATABASE_URL_MIGRATIONS),
    logging: false,
  });
  try {
    await fonte.initialize();
    await fonte.transaction(async (manager) => {
      const novosArquivos: string[] = [];
      try {
        await executarCarga(manager.queryRunner!, env, novosArquivos);
      } catch (erro) {
        // Se o COMMIT perder a conexão, preserve os arquivos que podem ter sido referenciados.
        for (const arquivo of novosArquivos) await unlink(arquivo).catch(() => undefined);
        throw erro;
      }
    });
    console.log(JSON.stringify({ nivel: 'info', evento: 'SEED_CONCLUIDO', servico: 'api-seed' }));
  } finally {
    if (fonte.isInitialized) await fonte.destroy();
  }
}

executarSeed().catch(() => {
  // Erros do driver podem conter SQL, parâmetros ou credenciais; nunca propagá-los ao log.
  console.error(JSON.stringify({ nivel: 'fatal', evento: 'SEED_FALHOU', servico: 'api-seed' }));
  process.exitCode = 1;
});
