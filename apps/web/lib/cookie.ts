// Compartilhado por Server Actions e proxy; não importa APIs exclusivas de Server Components.
export type TipoCookie = 'acesso' | 'renovacao' | 'carrinho';
export type OpcoesCookie = {
  httpOnly: true;
  secure: boolean;
  sameSite: 'lax';
  path: '/';
  maxAge: number;
};
export interface LeitorCookies {
  get(nome: string): { value: string } | undefined;
}
export interface EscritorCookies {
  set(nome: string, valor: string, opcoes: OpcoesCookie): unknown;
}
export interface TokensSessao {
  accessToken: string;
  refreshToken: string;
}

const duracoes: Record<TipoCookie, number> = { acesso: 900, renovacao: 604800, carrinho: 2592000 };

export function nomesCookies(): Record<TipoCookie, string> {
  const local =
    process.env.NODE_ENV !== 'production' && process.env.APP_BASE_URL?.startsWith('http://');
  const prefixo = local ? 'dev_' : '__Host-';
  return {
    acesso: `${prefixo}acesso`,
    renovacao: `${prefixo}renovacao`,
    carrinho: `${prefixo}carrinho`,
  };
}

export function opcoesCookie(tipo: TipoCookie, apagar = false): OpcoesCookie {
  const local =
    process.env.NODE_ENV !== 'production' && process.env.APP_BASE_URL?.startsWith('http://');
  return {
    httpOnly: true,
    secure: !local,
    sameSite: 'lax',
    path: '/',
    maxAge: apagar ? 0 : duracoes[tipo],
  };
}

export function lerCookie(store: LeitorCookies, tipo: TipoCookie): string | undefined {
  return store.get(nomesCookies()[tipo])?.value;
}
export function gravarCookie(store: EscritorCookies, tipo: TipoCookie, valor: string): void {
  store.set(nomesCookies()[tipo], valor, opcoesCookie(tipo));
}
export function apagarCookie(store: EscritorCookies, tipo: TipoCookie): void {
  store.set(nomesCookies()[tipo], '', opcoesCookie(tipo, true));
}
export function lerSessao(store: LeitorCookies): { accessToken?: string; refreshToken?: string } {
  return { accessToken: lerCookie(store, 'acesso'), refreshToken: lerCookie(store, 'renovacao') };
}
export function gravarSessao(store: EscritorCookies, sessao: TokensSessao): void {
  gravarCookie(store, 'acesso', sessao.accessToken);
  gravarCookie(store, 'renovacao', sessao.refreshToken);
}
export function apagarSessao(store: EscritorCookies): void {
  apagarCookie(store, 'acesso');
  apagarCookie(store, 'renovacao');
}
