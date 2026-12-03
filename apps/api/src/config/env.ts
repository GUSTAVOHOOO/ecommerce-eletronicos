import { tamanhoSenhaValido } from '../modules/auth/senha-validacao.js';
import { z } from 'zod';

const postgresUrl = z
  .string()
  .min(1, { error: 'URL do PostgreSQL é obrigatória' })
  .refine(
    (valor) => {
      if (!valor.startsWith('postgresql://') && !valor.startsWith('postgres://')) {
        return false;
      }
      try {
        const parsed = new URL(valor);
        return Boolean(parsed.hostname) && Boolean(parsed.username);
      } catch {
        return false;
      }
    },
    {
      error:
        'Deve ser uma URL PostgreSQL válida com usuário (postgresql://usuario:senha@host:5432/banco)',
    },
  );

function extrairUsuarioPostgres(url: string): string | null {
  try {
    return new URL(url).username || null;
  } catch {
    return null;
  }
}

const apiEnvBaseSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug']).default('info'),

  DATABASE_URL_MIGRATIONS: postgresUrl,
  DATABASE_URL_API: postgresUrl,

  JWT_SECRET: z.string().min(32, { error: 'JWT_SECRET exige no mínimo 32 bytes (256 bits)' }),
  JWT_ISSUER: z.string().min(1).default('loja-eletronicos-api'),
  JWT_AUDIENCE: z.string().min(1).default('loja-eletronicos-bff'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  REFRESH_CONCURRENCY_WINDOW_SECONDS: z.coerce.number().int().positive().default(10),

  GATEWAY_PROVIDER: z.enum(['simulador']).default('simulador'),
  WEBHOOK_HMAC_SECRET: z
    .string()
    .min(32, { error: 'WEBHOOK_HMAC_SECRET exige no mínimo 32 bytes (256 bits)' }),
  WEBHOOK_TOLERANCE_SECONDS: z.coerce.number().int().min(1).max(600).default(300),
  /** Destino dos webhooks de Estorno do simulador; padrão: a própria API em 127.0.0.1:PORT. */
  GATEWAY_SIMULADO_WEBHOOK_URL: z
    .url({ error: 'GATEWAY_SIMULADO_WEBHOOK_URL deve ser uma URL válida' })
    .optional(),
  /** Com false o simulador aceita Estornos, mas não emite o webhook de conclusão (e2e). */
  GATEWAY_SIMULADO_EMITIR_WEBHOOKS: z
    .enum(['true', 'false'])
    .default('true')
    .transform((valor) => valor === 'true'),

  /** Liga os jobs periódicos (relay do outbox, expiração do Prazo de Pagamento). Os e2e desligam e chamam o lote direto. */
  JOBS_HABILITADOS: z
    .enum(['true', 'false'])
    .default('true')
    .transform((valor) => valor === 'true'),

  BFF_PROXY_SHARED_SECRET: z
    .string()
    .min(32, { error: 'BFF_PROXY_SHARED_SECRET exige no mínimo 32 bytes (256 bits)' }),
  APP_BASE_URL: z.url({ error: 'APP_BASE_URL deve ser uma URL válida' }),

  SMTP_HOST: z.string().min(1, { error: 'SMTP_HOST é obrigatório' }),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535),
  SMTP_FROM: z.string().min(1, { error: 'SMTP_FROM é obrigatório' }),

  STORAGE_DIR: z.string().min(1, { error: 'STORAGE_DIR é obrigatório' }),

  SENHAS_VAZADAS_BASE_URL: z
    .url({ error: 'SENHAS_VAZADAS_BASE_URL deve ser uma URL HTTP(S) válida' })
    .refine(
      (valor) => {
        try {
          const url = new URL(valor);
          return (
            ['http:', 'https:'].includes(url.protocol) &&
            !url.username &&
            !url.password &&
            !url.search &&
            !url.hash
          );
        } catch {
          return false;
        }
      },
      { error: 'SENHAS_VAZADAS_BASE_URL deve ser uma URL HTTP(S) válida' },
    )
    .transform((valor) => new URL(valor).href.replace(/\/+$/, ''))
    .default('https://api.pwnedpasswords.com'),

  VIACEP_BASE_URL: z.url({ error: 'VIACEP_BASE_URL deve ser uma URL válida' }),
  VIACEP_TIMEOUT_MS: z.coerce.number().int().min(500).max(10000).default(3000),

  SEED_ADMIN_EMAIL: z.email({ error: 'SEED_ADMIN_EMAIL deve ser um e-mail válido' }).optional(),
  SEED_ADMIN_TEMP_PASSWORD: z
    .string()
    .refine((senha) => tamanhoSenhaValido(senha, 12), {
      error: 'SEED_ADMIN_TEMP_PASSWORD exige entre 12 e 64 caracteres',
    })
    .optional(),
});

function validarRestricoesAmbiente(
  dados: Pick<
    z.infer<typeof apiEnvBaseSchema>,
    'DATABASE_URL_MIGRATIONS' | 'DATABASE_URL_API' | 'NODE_ENV' | 'SENHAS_VAZADAS_BASE_URL'
  >,
  ctx: z.RefinementCtx,
): void {
  if (dados.NODE_ENV === 'production' && !dados.SENHAS_VAZADAS_BASE_URL.startsWith('https://')) {
    ctx.addIssue({
      code: 'custom',
      path: ['SENHAS_VAZADAS_BASE_URL'],
      message: 'SENHAS_VAZADAS_BASE_URL deve usar HTTPS em produção.',
    });
  }
  const usuarioMigracoes = extrairUsuarioPostgres(dados.DATABASE_URL_MIGRATIONS);
  const usuarioApi = extrairUsuarioPostgres(dados.DATABASE_URL_API);
  if (usuarioMigracoes && usuarioApi && usuarioMigracoes === usuarioApi) {
    ctx.addIssue({
      code: 'custom',
      path: ['DATABASE_URL_API'],
      message: 'DATABASE_URL_API e DATABASE_URL_MIGRATIONS devem usar papéis distintos (D-70).',
    });
  }
}

export const apiEnvSchema = apiEnvBaseSchema.superRefine(validarRestricoesAmbiente);

export const seedEnvSchema = apiEnvBaseSchema
  .extend({
    SEED_ADMIN_EMAIL: z.email({
      error: 'SEED_ADMIN_EMAIL é obrigatório no seed e deve ser um e-mail válido',
    }),
    SEED_ADMIN_TEMP_PASSWORD: z
      .string()
      .refine((senha) => tamanhoSenhaValido(senha, 12), {
        error: 'SEED_ADMIN_TEMP_PASSWORD exige entre 12 e 64 caracteres (RN-CON-03)',
      }),
  })
  .superRefine(validarRestricoesAmbiente);

export type ApiEnv = z.infer<typeof apiEnvSchema>;
export type SeedEnv = z.infer<typeof seedEnvSchema>;

export interface ErroVariavelAmbiente {
  variavel: string;
  motivo: string;
}

export class EnvInvalidoError extends Error {
  readonly variaveis: ErroVariavelAmbiente[];

  constructor(variaveis: ErroVariavelAmbiente[]) {
    const nomes = variaveis.map((item) => item.variavel).join(', ');
    super(`Variáveis de ambiente inválidas ou ausentes: ${nomes}`);
    this.name = 'EnvInvalidoError';
    this.variaveis = variaveis;
  }
}

function extrairErrosZod(issues: z.core.$ZodIssue[]): ErroVariavelAmbiente[] {
  return issues.map((issue) => ({
    variavel: issue.path.length > 0 ? issue.path.map(String).join('.') : 'ENV',
    motivo: issue.message,
  }));
}

export function parseEnvApi(raw: Record<string, unknown>): ApiEnv {
  const resultado = apiEnvSchema.safeParse(raw);
  if (!resultado.success) {
    throw new EnvInvalidoError(extrairErrosZod(resultado.error.issues));
  }
  return resultado.data;
}

export function parseEnvSeed(raw: Record<string, unknown>): SeedEnv {
  const resultado = seedEnvSchema.safeParse(raw);
  if (!resultado.success) {
    throw new EnvInvalidoError(extrairErrosZod(resultado.error.issues));
  }
  return resultado.data;
}

/**
 * Valida todas as variáveis de ambiente na subida da API (PROD-01, RNF-FLX-02).
 * Se alguma estiver ausente ou malformada, registra log JSON estruturado listando
 * os nomes das variáveis (jamais os valores) e encerra o processo com código 1.
 */
export function validarEnvApi(raw: Record<string, unknown>): ApiEnv {
  try {
    return parseEnvApi(raw);
  } catch (erro) {
    if (erro instanceof EnvInvalidoError) {
      console.error(
        JSON.stringify({
          nivel: 'fatal',
          evento: 'ENV_INVALIDO',
          app: 'api',
          variaveis: erro.variaveis,
        }),
      );
      process.exit(1);
    }
    throw erro;
  }
}

export function validarEnvSeed(raw: Record<string, unknown>): SeedEnv {
  try {
    return parseEnvSeed(raw);
  } catch (erro) {
    if (erro instanceof EnvInvalidoError) {
      console.error(
        JSON.stringify({
          nivel: 'fatal',
          evento: 'ENV_INVALIDO',
          app: 'api-seed',
          variaveis: erro.variaveis,
        }),
      );
      process.exit(1);
    }
    throw erro;
  }
}
