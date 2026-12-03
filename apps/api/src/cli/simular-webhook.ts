import { config as carregarDotenv } from 'dotenv';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { components } from '@loja/contrato';
import { assinarWebhook } from '../common/webhook/hmac-webhook.js';

type TipoEventoWebhook = components['schemas']['TipoEventoWebhook'];

const TIPOS_VALIDOS: ReadonlySet<TipoEventoWebhook> = new Set([
  'PAGAMENTO_APROVADO',
  'PAGAMENTO_RECUSADO',
  'PAGAMENTO_EXPIRADO',
  'ESTORNO_CONCLUIDO',
  'ESTORNO_FALHOU',
]);

export interface ResultadoCliSimularWebhook {
  ok: boolean;
  codigoSaida: number;
  mensagem: string;
  cabecalhos?: {
    'X-Webhook-Timestamp': string;
    'X-Webhook-Signature': string;
  };
  payload?: Record<string, unknown>;
  corpo?: string;
  url?: string;
  somenteAssinar?: boolean;
  status?: number;
  resposta?: unknown;
}

export type EnviarWebhook = (url: string, init: RequestInit) => Promise<Response>;

function lerFlag(argv: string[], nome: string): string | undefined {
  const indice = argv.indexOf(nome);
  if (indice === -1) {
    return undefined;
  }
  return argv[indice + 1];
}

export function executarCliSimularWebhook(
  argv: string[],
  env: NodeJS.ProcessEnv,
): ResultadoCliSimularWebhook {
  const nodeEnv = env.NODE_ENV ?? 'development';
  if (nodeEnv !== 'development' && nodeEnv !== 'test') {
    return {
      ok: false,
      codigoSaida: 1,
      mensagem: `Execução recusada: dev:simular-webhook só pode rodar em NODE_ENV=development ou test (atual: ${nodeEnv}).`,
    };
  }

  const secret = env.WEBHOOK_HMAC_SECRET;
  if (!secret || secret.length < 32) {
    return {
      ok: false,
      codigoSaida: 1,
      mensagem:
        'WEBHOOK_HMAC_SECRET ausente ou menor que 32 caracteres. Configure apps/api/.env antes de simular webhooks.',
    };
  }

  const tipoInformado = (lerFlag(argv, '--tipo') ?? 'PAGAMENTO_APROVADO') as TipoEventoWebhook;
  if (!TIPOS_VALIDOS.has(tipoInformado)) {
    return {
      ok: false,
      codigoSaida: 1,
      mensagem: `Tipo de evento inválido: "${tipoInformado}". Use um de: ${Array.from(TIPOS_VALIDOS).join(', ')}.`,
    };
  }

  const referenciaExterna = lerFlag(argv, '--referencia') ?? 'pay_sim_marco0_stub';
  const valorBruto = lerFlag(argv, '--valor') ?? '10000';
  const valorCentavos = Number.parseInt(valorBruto, 10);
  if (!Number.isInteger(valorCentavos) || valorCentavos <= 0) {
    return {
      ok: false,
      codigoSaida: 1,
      mensagem: 'O parâmetro --valor deve ser um inteiro positivo em centavos.',
    };
  }

  const eventoId = lerFlag(argv, '--evento-id') ?? `evt_sim_${randomUUID()}`;
  const motivo = lerFlag(argv, '--motivo');

  const payload: Record<string, unknown> = {
    provedor: 'simulador',
    eventoId,
    tipo: tipoInformado,
    referenciaExterna,
    valorCentavos,
    ocorridoEm: new Date().toISOString(),
    ...(motivo ? { motivoRecusa: motivo } : {}),
  };

  const rawBody = JSON.stringify(payload);
  const { timestamp, signature } = assinarWebhook(rawBody, secret);

  const base = (lerFlag(argv, '--url') ?? `http://localhost:${env.PORT ?? '3001'}`).replace(/\/+$/, '');
  return {
    ok: true,
    codigoSaida: 0,
    mensagem:
      'Gateway Simulado: evento assinado (HMAC-SHA256, timestamp de 10 dígitos) e enviado para POST /v1/webhooks/pagamentos.',
    corpo: rawBody,
    url: `${base}/v1/webhooks/pagamentos`,
    somenteAssinar: argv.includes('--somente-assinar'),
    cabecalhos: {
      'X-Webhook-Timestamp': timestamp,
      'X-Webhook-Signature': signature,
    },
    payload,
  };
}

export async function simularWebhook(
  argv: string[],
  env: NodeJS.ProcessEnv,
  enviar: EnviarWebhook = fetch,
): Promise<ResultadoCliSimularWebhook> {
  const montado = executarCliSimularWebhook(argv, env);
  if (!montado.ok || montado.somenteAssinar) {
    return montado;
  }
  const url = montado.url as string;
  try {
    const resposta = await enviar(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...montado.cabecalhos,
        'X-Correlation-Id': randomUUID(),
      },
      body: montado.corpo,
      signal: AbortSignal.timeout(5000),
    });
    const texto = await resposta.text();
    let corpo: unknown = texto;
    try {
      corpo = JSON.parse(texto);
    } catch {
      // corpo não-JSON: mantém o texto
    }
    return {
      ...montado,
      ok: resposta.ok,
      codigoSaida: resposta.ok ? 0 : 1,
      status: resposta.status,
      resposta: corpo,
    };
  } catch {
    return { ...montado, ok: false, codigoSaida: 1, mensagem: `API não respondeu em ${url}` };
  }
}

const executadoDiretamente =
  Boolean(process.argv[1]) && resolve(process.argv[1] as string) === fileURLToPath(import.meta.url);

if (executadoDiretamente) {
  carregarDotenv({ path: resolve(process.cwd(), '.env') });
  const resultado = await simularWebhook(process.argv.slice(2), process.env);
  const saida = JSON.stringify(
    {
      nivel: resultado.ok ? 'info' : 'error',
      evento: 'GATEWAY_SIMULADO_WEBHOOK_CLI',
      ...resultado,
    },
    null,
    2,
  );
  if (resultado.ok) {
    console.log(saida);
  } else {
    console.error(saida);
  }
  process.exit(resultado.codigoSaida);
}
