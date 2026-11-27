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
}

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
    ...(motivo ? { motivo } : {}),
  };

  const rawBody = JSON.stringify(payload);
  const { timestamp, signature } = assinarWebhook(rawBody, secret);

  return {
    ok: true,
    codigoSaida: 0,
    mensagem:
      'Stub do Gateway Simulado (Marco 0): assinatura HMAC-SHA256 gerada com timestamp de 10 dígitos. O envio ativo para POST /v1/webhooks/pagamentos será habilitado no Marco 2.',
    cabecalhos: {
      'X-Webhook-Timestamp': timestamp,
      'X-Webhook-Signature': signature,
    },
    payload,
  };
}

const executadoDiretamente =
  Boolean(process.argv[1]) && resolve(process.argv[1] as string) === fileURLToPath(import.meta.url);

if (executadoDiretamente) {
  carregarDotenv({ path: resolve(process.cwd(), '.env') });
  const resultado = executarCliSimularWebhook(process.argv.slice(2), process.env);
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
