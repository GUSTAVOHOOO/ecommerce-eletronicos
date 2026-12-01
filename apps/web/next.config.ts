import type { NextConfig } from 'next';

const ehProducao = process.env.NODE_ENV === 'production';

// [PROD-02] Cabeçalhos globais de segurança HTTP; CSP imposta com nonce fica em proxy.ts (PROD-03).
const cabecalhosSeguranca = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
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
  // As ações de autenticação recebem senhas como argumentos.
  logging: { serverFunctions: false },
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
      { source: '/recuperar-senha', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] },
    ];
  },
};

export default nextConfig;
