const ORIGEM_LOCAL = 'https://retorno-interno.invalid';
const MAX_CAMADAS_CODIFICADAS = 8;

function temControle(valor: string): boolean {
  return /[\u0000-\u001f\u007f-\u009f]/.test(valor);
}

function decodificarCamadas(valor: string): string | undefined {
  let atual = valor;
  for (let camada = 0; camada < MAX_CAMADAS_CODIFICADAS; camada += 1) {
    if (camada > 0 && !/%[\da-f]{2}/i.test(atual)) return atual;
    let decodificado: string;
    try {
      decodificado = decodeURIComponent(atual);
    } catch {
      return undefined;
    }
    if (decodificado === atual) return atual;
    atual = decodificado;
  }
  return atual.includes('%') ? undefined : atual;
}

function eCaminhoInterno(valor: string): boolean {
  if (
    !valor.startsWith('/') ||
    valor.startsWith('//') ||
    valor.includes('\\') ||
    temControle(valor)
  ) {
    return false;
  }

  const decodificado = decodificarCamadas(valor);
  if (
    decodificado === undefined ||
    !decodificado.startsWith('/') ||
    decodificado.startsWith('//') ||
    decodificado.includes('\\') ||
    temControle(decodificado)
  ) {
    return false;
  }

  const caminhoOriginal = valor.split(/[?#]/, 1)[0] ?? '';
  const caminhoDecodificado = decodificarCamadas(caminhoOriginal);
  if (
    caminhoDecodificado === undefined ||
    caminhoDecodificado.includes('?') ||
    caminhoDecodificado.includes('#') ||
    (caminhoDecodificado.match(/\//g)?.length ?? 0) !==
      (caminhoOriginal.match(/\//g)?.length ?? 0) ||
    caminhoDecodificado.split('/').some((segmento) => segmento === '.' || segmento === '..')
  ) {
    return false;
  }

  try {
    const originalUrl = new URL(valor, ORIGEM_LOCAL);
    const normalizado = new URL(decodificado, ORIGEM_LOCAL);
    return originalUrl.origin === ORIGEM_LOCAL && normalizado.origin === ORIGEM_LOCAL;
  } catch {
    return false;
  }
}

/**
 * Devolve somente um caminho interno utilizável como retorno de navegação.
 * A query interna é mantida; URLs externas, caminhos ambíguos ou codificação inválida
 * retornam o fallback (por padrão `/`).
 */
export function retornoSeguro(valor: string | undefined | null, fallback = '/'): string {
  if (typeof valor === 'string' && eCaminhoInterno(valor)) return valor;
  return eCaminhoInterno(fallback) ? fallback : '/';
}
