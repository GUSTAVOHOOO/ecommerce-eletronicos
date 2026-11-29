import type { NextConfig } from 'next';

const ehProducao = process.env.NODE_ENV === 'production';

// [PROD-03] CSP em modo report-only no Marco 0; imposição com nonce ocorre no Marco 4.
const politicaCspRelatorio = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${ehProducao ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const cabecalhosSeguranca = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Content-Security-Policy-Report-Only', value: politicaCspRelatorio },
  ...(ehProducao
    ? [
        {
          key: 'Strict-Transport-Security',
          value: 'max-age=63072000; includeSubDomains',
        },
      ]
    : []),
];

// [DEC-10] [PROD-02] Cache explícito por requisição e cabeçalhos de segurança HTTP globais.
const nextConfig: NextConfig = {
  agentRules: false,
  // As ações recebem senhas e os links enviados por e-mail contêm tokens.
  logging: {
    serverFunctions: false,
    incomingRequests: { ignore: [/^\/(?:verificar-email|recuperar-senha)(?:[/?]|$)/] },
  },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: cabecalhosSeguranca,
      },
      {
        source: '/:jornada(verificar-email|recuperar-senha)',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
    ];
  },
};

export default nextConfig;
