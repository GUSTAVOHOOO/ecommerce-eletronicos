// [PROD-01] [API-08] Validação estrita de variáveis de ambiente no servidor.
import 'server-only';
import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((valor) => valor === 'true');

function urlHttp(mensagem: string) {
  return z.url({ error: mensagem }).refine(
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
    { error: mensagem },
  );
}

export const webEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_BASE_URL: urlHttp(
      'API_BASE_URL deve ser uma URL HTTP(S) válida, sem credenciais, consulta ou fragmento.',
    ),
    APP_BASE_URL: urlHttp(
      'APP_BASE_URL deve ser uma URL HTTP(S) válida, sem credenciais, consulta ou fragmento.',
    ),
    COOKIE_SECRET: z
      .string({ error: 'COOKIE_SECRET é obrigatória' })
      .min(32, { error: 'COOKIE_SECRET deve ter pelo menos 32 caracteres (>= 256 bits)' }),
    BFF_PROXY_SHARED_SECRET: z.string({ error: 'BFF_PROXY_SHARED_SECRET é obrigatória' }).min(32, {
      error: 'BFF_PROXY_SHARED_SECRET deve ter pelo menos 32 caracteres (>= 256 bits)',
    }),
    BFF_TRUST_INGRESS_CLIENT_IP: booleanString,
    SSE_MOCK_ENABLED: booleanString,
    NEXT_PUBLIC_APP_NAME: z.string().min(1).default('Loja de Eletrônicos'),
    NEXT_PUBLIC_API_URL: z.string().optional(),
  })
  .superRefine((dados, ctx) => {
    if (dados.NEXT_PUBLIC_API_URL !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['NEXT_PUBLIC_API_URL'],
        message: 'NEXT_PUBLIC_API_URL é proibida (API-08, ADR-0002). Use API_BASE_URL.',
      });
    }

    if (dados.NODE_ENV === 'production' && dados.SSE_MOCK_ENABLED) {
      ctx.addIssue({
        code: 'custom',
        path: ['SSE_MOCK_ENABLED'],
        message: 'SSE_MOCK_ENABLED não pode ser true em produção.',
      });
    }
  });

export type WebEnv = Omit<z.infer<typeof webEnvSchema>, 'NEXT_PUBLIC_API_URL'>;

export interface VariavelAmbienteInvalida {
  variavel: string;
  motivo: string;
}

export class ErroAmbienteInvalido extends Error {
  readonly variaveis: VariavelAmbienteInvalida[];

  constructor(variaveis: VariavelAmbienteInvalida[]) {
    const nomes = variaveis.map((item) => item.variavel).join(', ');
    super(`Variáveis de ambiente inválidas ou ausentes em apps/web: ${nomes}`);
    this.name = 'ErroAmbienteInvalido';
    this.variaveis = variaveis;
  }
}

export interface OpcoesValidacaoEnv {
  encerrarProcesso?: boolean;
}

export function validarEnvWeb(
  raw: Record<string, string | undefined> = process.env,
  opcoes: OpcoesValidacaoEnv = {},
): WebEnv {
  const { encerrarProcesso = true } = opcoes;
  const resultado = webEnvSchema.safeParse(raw);

  if (!resultado.success) {
    const variaveis: VariavelAmbienteInvalida[] = resultado.error.issues.map((issue) => ({
      variavel: issue.path.join('.') || 'ENV',
      motivo: issue.message,
    }));

    console.error(
      JSON.stringify({
        nivel: 'fatal',
        evento: 'ENV_INVALIDO',
        app: 'web',
        variaveis,
      }),
    );

    if (encerrarProcesso) {
      process.exit(1);
    }

    throw new ErroAmbienteInvalido(variaveis);
  }

  const { NEXT_PUBLIC_API_URL: _proibida, ...envLimpo } = resultado.data;
  void _proibida;
  return envLimpo;
}

let envEmCache: WebEnv | null = null;

export function obterEnv(): WebEnv {
  if (!envEmCache) {
    envEmCache = validarEnvWeb(process.env);
  }
  return envEmCache;
}
