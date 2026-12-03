// Servidor HTTP stub determinístico e stateful para as 23 operações do Marco 1.
// Uso:
//   node e2e/mocks/stub-api.mjs            -> sobe apenas o stub em 127.0.0.1:4011
//   node e2e/mocks/stub-api.mjs --prism    -> sobe stub (4011) + prism proxy --errors (4010)
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  CEPS_CONHECIDOS,
  CONFIGURACAO_LOJA_INICIAL,
  REGIOES_FRETE_INICIAIS,
  SENHAS_VAZADAS_PADRAO,
  WEBP_MINIMO_BUFFER,
  criarEstadoInicialMarco1,
} from './fixtures-marco1.mjs';
import { aplicarCenarioCarrinho, obterEstadoEstoque, tratarRotaCarrinho } from './stub-carrinho.mjs';
import { aplicarCenarioPedidos, tratarRotaPedidos } from './stub-pedidos.mjs';
import { aplicarCenarioPagamentos, tratarRotaPagamentos } from './stub-pagamentos.mjs';
const dirMocks = path.dirname(fileURLToPath(import.meta.url));
const MODULOS_CENARIO = [aplicarCenarioCarrinho, aplicarCenarioPedidos, aplicarCenarioPagamentos];
const MODULOS_ROTAS = [tratarRotaCarrinho, tratarRotaPagamentos, tratarRotaPedidos];
const cenariosM3 = [];
const rotasM3 = [];
for (const arquivo of fs.readdirSync(dirMocks).filter((f) => /^stub-m[34]-.*\.mjs$/.test(f)).sort((a, b) => (a.startsWith('stub-m4-') === b.startsWith('stub-m4-') ? a.localeCompare(b) : a.startsWith('stub-m4-') ? -1 : 1))) {
  const mod = await import(pathToFileURL(path.join(dirMocks, arquivo)).href);
  if (typeof mod.tratarRota === 'function') rotasM3.push(mod.tratarRota);
  if (typeof mod.aplicarCenario === 'function') cenariosM3.push(mod.aplicarCenario);
}
MODULOS_ROTAS.unshift(...rotasM3);
MODULOS_CENARIO.unshift(...cenariosM3);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CEP_REGEX = /^[0-9]{8}$/;
const TELEFONE_REGEX = /^[0-9]{10,11}$/;
const SLUG_REGEX = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const IMAGEM_REGEX = /^[0-9a-fA-F-]{36}\.webp$/;
const UFS_VALIDAS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA',
  'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN',
  'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]);
const ORDENACOES_VALIDAS = new Set([
  'RELEVANCIA',
  'MENOR_PRECO',
  'MAIOR_PRECO',
  'MAIS_BEM_AVALIADOS',
  'NOVIDADES',
]);
const SENHAS_VAZADAS = new Set(SENHAS_VAZADAS_PADRAO);

const ACCESS_TTL_MS = 15 * 60 * 1000;
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const TOLERANCIA_RENOVACAO_MS = 10 * 1000;
const BLOQUEIO_LOGIN_MS = 15 * 60 * 1000;
const COOLDOWN_REENVIO_EMAIL_MS = 60 * 1000;
const JANELA_RECUPERACAO_MS = 15 * 60 * 1000;
const LIMITE_CORPO_BYTES = 1024 * 1024;

function proximoUuidDeterministico(estado) {
  const n = estado.sequencia++;
  const hex = n.toString(16).padStart(12, '0');
  return `90000000-0000-4000-8000-${hex}`;
}

function normalizarTexto(texto) {
  return String(texto)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function distanciaLevenshtein(a, b) {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + custo);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }
  return prev[b.length];
}

function correspondeBusca(produto, termoRaw) {
  const termo = normalizarTexto(termoRaw).trim();
  if (!termo) return true;

  const alvo = normalizarTexto(
    `${produto.nome} ${produto.marca} ${produto.descricao} ${produto.categoriaNome} ${produto.subcategoriaNome}`,
  );
  if (alvo.includes(termo)) return true;

  const palavrasAlvo = alvo.split(/[^a-z0-9]+/).filter((p) => p.length >= 3);
  const palavrasTermo = termo.split(/[^a-z0-9]+/).filter(Boolean);

  return palavrasTermo.every((pt) => {
    if (alvo.includes(pt)) return true;
    if (pt.length < 4) return false;
    const limite = pt.length >= 7 ? 2 : 1;
    return palavrasAlvo.some((pa) => distanciaLevenshtein(pt, pa) <= limite);
  });
}

function cpfValido(cpf) {
  if (typeof cpf !== 'string' || !/^[0-9]{11}$/.test(cpf)) return false;
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  const digitos = cpf.split('').map(Number);
  let soma1 = 0;
  for (let i = 0; i < 9; i += 1) soma1 += digitos[i] * (10 - i);
  const resto1 = (soma1 * 10) % 11;
  if ((resto1 === 10 ? 0 : resto1) !== digitos[9]) return false;

  let soma2 = 0;
  for (let i = 0; i < 10; i += 1) soma2 += digitos[i] * (11 - i);
  const resto2 = (soma2 * 10) % 11;
  return (resto2 === 10 ? 0 : resto2) === digitos[10];
}

function arredondarHalfEven(numerador, denominador) {
  const quociente = Math.floor(numerador / denominador);
  const resto = numerador % denominador;
  const dobroResto = resto * 2;
  if (dobroResto < denominador) return quociente;
  if (dobroResto > denominador) return quociente + 1;
  return quociente % 2 === 0 ? quociente : quociente + 1;
}

function criarJwtAcesso(usuario, sessaoId, agoraMs) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'at+jwt' })).toString('base64url');
  const iat = Math.floor(agoraMs / 1000);
  const exp = Math.floor((agoraMs + ACCESS_TTL_MS) / 1000);
  const payload = Buffer.from(
    JSON.stringify({
      iss: 'loja-eletronicos-stub',
      aud: 'loja-eletronicos-web',
      sub: usuario.id,
      papel: usuario.papel,
      sessao_id: sessaoId,
      iat,
      exp,
    }),
  ).toString('base64url');
  const assinatura = Buffer.from(`stub-sig-${sessaoId}-${iat}`).toString('base64url');
  return `${header}.${payload}.${assinatura}`;
}

function serializarUsuario(usuario) {
  return {
    id: usuario.id,
    papel: usuario.papel,
    nome: usuario.nome,
    email: usuario.email,
    cpf: usuario.cpf,
    telefone: usuario.telefone,
    emailVerificado: usuario.emailVerificado,
    emailVerificadoEm: usuario.emailVerificadoEm,
    consentimentoMarketing: usuario.consentimentoMarketing,
    trocaSenhaObrigatoria: usuario.trocaSenhaObrigatoria,
    criadoEm: usuario.criadoEm,
  };
}

function serializarEndereco(endereco) {
  return {
    id: endereco.id,
    apelido: endereco.apelido,
    destinatario: endereco.destinatario,
    cep: endereco.cep,
    logradouro: endereco.logradouro,
    numero: endereco.numero,
    complemento: endereco.complemento,
    bairro: endereco.bairro,
    cidade: endereco.cidade,
    uf: endereco.uf,
    padrao: endereco.padrao,
    regiaoFreteDigito: endereco.regiaoFreteDigito,
  };
}

function obterPromocaoVigente(produto, agoraMs) {
  if (!produto.promocao) return null;
  const inicio = Date.parse(produto.promocao.inicioEm);
  const fim = Date.parse(produto.promocao.fimEm);
  if (agoraMs >= inicio && agoraMs <= fim) {
    return {
      id: produto.promocao.id,
      precoPromocionalCentavos: produto.promocao.precoPromocionalCentavos,
      inicioEm: produto.promocao.inicioEm,
      fimEm: produto.promocao.fimEm,
    };
  }
  return null;
}

function calcularParcelamento(precoCentavos) {
  const parcelaMinima = CONFIGURACAO_LOJA_INICIAL.parcelaMinimaCentavos;
  const opcoes = [];
  for (let parcelas = 1; parcelas <= 12; parcelas += 1) {
    const valorParcela = Math.floor(precoCentavos / parcelas);
    if (parcelas > 1 && valorParcela < parcelaMinima) break;
    const valorPrimeira = precoCentavos - valorParcela * (parcelas - 1);
    opcoes.push({
      parcelas,
      valorParcelaCentavos: valorParcela,
      valorPrimeiraParcelaCentavos: valorPrimeira,
      totalCentavos: precoCentavos,
    });
  }
  return opcoes;
}

function calcularResumoAvaliacoes(estado, produtoId) {
  const visiveis = estado.avaliacoes.filter((a) => a.produtoId === produtoId && !a.oculta);
  const totalAvaliacoes = visiveis.length;
  if (totalAvaliacoes === 0) {
    return { notaMedia: null, totalAvaliacoes: 0 };
  }
  const soma = visiveis.reduce((acc, a) => acc + a.nota, 0);
  const notaMedia = Math.round((soma / totalAvaliacoes) * 10) / 10;
  return { notaMedia, totalAvaliacoes };
}

function serializarProdutoResumo(estado, produto, agoraMs) {
  const promocaoVigente = obterPromocaoVigente(produto, agoraMs);
  const precoAtualCentavos = promocaoVigente
    ? promocaoVigente.precoPromocionalCentavos
    : produto.precoOriginalCentavos;
  const opcoesParcelamento = calcularParcelamento(precoAtualCentavos);
  const { notaMedia, totalAvaliacoes } = calcularResumoAvaliacoes(estado, produto.id);
  const imagemPrincipal = produto.imagens.find((img) => img.principal) ?? produto.imagens[0] ?? null;

  return {
    id: produto.id,
    nome: produto.nome,
    slug: produto.slug,
    marca: produto.marca,
    categoriaId: produto.categoriaId,
    categoriaNome: produto.categoriaNome,
    subcategoriaId: produto.subcategoriaId,
    subcategoriaNome: produto.subcategoriaNome,
    precoOriginalCentavos: produto.precoOriginalCentavos,
    precoAtualCentavos,
    emPromocao: promocaoVigente !== null,
    emEstoque: produto.estoqueDisponivel > 0,
    notaMedia,
    totalAvaliacoes,
    imagemPrincipalUrl: imagemPrincipal ? imagemPrincipal.url : null,
    maxParcelasSemJuros: opcoesParcelamento[opcoesParcelamento.length - 1]?.parcelas ?? 1,
  };
}

function serializarProdutoDetalhe(estado, produto, agoraMs) {
  const promocaoVigente = obterPromocaoVigente(produto, agoraMs);
  const precoAtualCentavos = promocaoVigente
    ? promocaoVigente.precoPromocionalCentavos
    : produto.precoOriginalCentavos;
  const opcoesParcelamento = calcularParcelamento(precoAtualCentavos);
  const { notaMedia, totalAvaliacoes } = calcularResumoAvaliacoes(estado, produto.id);

  return {
    id: produto.id,
    nome: produto.nome,
    slug: produto.slug,
    marca: produto.marca,
    descricao: produto.descricao,
    categoriaId: produto.categoriaId,
    categoriaNome: produto.categoriaNome,
    subcategoriaId: produto.subcategoriaId,
    subcategoriaNome: produto.subcategoriaNome,
    precoOriginalCentavos: produto.precoOriginalCentavos,
    precoAtualCentavos,
    promocaoVigente,
    opcoesParcelamento,
    pesoGramas: produto.pesoGramas,
    emEstoque: produto.estoqueDisponivel > 0,
    estoqueDisponivel: produto.estoqueDisponivel,
    maxUnidadesPorPedido: CONFIGURACAO_LOJA_INICIAL.maxUnidadesPorPedido,
    garantiaLegalDias: 90,
    garantiaContratualMeses: produto.garantiaContratualMeses,
    notaMedia,
    totalAvaliacoes,
    imagens: produto.imagens.map((img) => ({ ...img })),
    especificacoes: produto.especificacoes.map((esp) => ({ ...esp })),
  };
}

function emitirSessao(estado, usuario, sessaoIdExistente = null) {
  const agoraMs = Date.now();
  const sessaoId = sessaoIdExistente ?? proximoUuidDeterministico(estado);
  const accessToken = criarJwtAcesso(usuario, sessaoId, agoraMs);
  const refreshToken = `rt_${sessaoId.replace(/-/g, '')}_${String(estado.sequencia++).padStart(6, '0')}`;
  const accessTokenExpiraEm = new Date(agoraMs + ACCESS_TTL_MS).toISOString();
  const refreshTokenExpiraEm = new Date(agoraMs + REFRESH_TTL_MS).toISOString();

  estado.sessoes.set(sessaoId, {
    id: sessaoId,
    usuarioId: usuario.id,
    revogada: false,
  });

  estado.accessTokens.set(accessToken, {
    sessaoId,
    usuarioId: usuario.id,
    expiraEmMs: agoraMs + ACCESS_TTL_MS,
  });

  const saida = {
    usuario: serializarUsuario(usuario),
    accessToken,
    accessTokenExpiraEm,
    refreshToken,
    refreshTokenExpiraEm,
  };

  estado.refreshTokens.set(refreshToken, {
    sessaoId,
    usuarioId: usuario.id,
    expiraEmMs: agoraMs + REFRESH_TTL_MS,
    rotacionadoEmMs: null,
    substituto: null,
  });

  return saida;
}

function revogarSessoesUsuario(estado, usuarioId, manterSessaoId = null) {
  for (const sessao of estado.sessoes.values()) {
    if (sessao.usuarioId === usuarioId && sessao.id !== manterSessaoId) {
      sessao.revogada = true;
    }
  }
}

function resolverCorrelationId(req) {
  const header = req.headers['x-correlation-id'];
  const valor = Array.isArray(header) ? header[0] : header;
  if (typeof valor === 'string' && UUID_REGEX.test(valor)) {
    return valor;
  }
  return randomUUID();
}

function normalizarCaminho(pathname) {
  if (pathname === '/v1') return '/';
  if (pathname.startsWith('/v1/')) return pathname.slice(3);
  return pathname;
}

const TTL_409_MS = 30_000, ROTAS_POST_PEDIDOS_P43 = new Set(['/pedidos', '/v1/pedidos', '/pedidos/revisao', '/v1/pedidos/revisao']), RE_OCORRENCIA_RESOLUCAO_P43 = /^(\/v1)?\/admin\/ocorrencias\/[^/]+\/resolucao$/;
const ehRotaPostP43 = (pathname) => ROTAS_POST_PEDIDOS_P43.has(pathname) || RE_OCORRENCIA_RESOLUCAO_P43.test(pathname);
const registrar409 = (mapa, corrId, status, headers, corpoSerializado) => {
  if (!mapa || status !== 409) return;
  const agora = Date.now();
  for (const [k, v] of mapa) if (v.expiraEm <= agora) mapa.delete(k);
  mapa.set(corrId, { status: 409, headers, corpoSerializado, expiraEm: agora + TTL_409_MS });
};
const consumir409 = (mapa, corrId) => {
  const e = mapa && corrId ? mapa.get(corrId) : null;
  if (!e) return null;
  mapa.delete(corrId);
  return e.expiraEm > Date.now() ? e : null;
};

function escreverJson(res, status, corpo, correlationId, headersExtras = {}, aoEnviar = null) {
  const payload = JSON.stringify(corpo);
  const headers = { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload), 'X-Correlation-Id': correlationId, ...headersExtras };
  aoEnviar?.(status, headers, payload);
  res.writeHead(status, headers);
  res.end(payload);
}

const enviarJson = (res, status, corpo, correlationId, headersExtras = {}) => escreverJson(res, status, corpo, correlationId, headersExtras);

function enviarSemConteudo(res, correlationId) {
  res.writeHead(204, {
    'X-Correlation-Id': correlationId,
  });
  res.end();
}

function enviarProblema(res, { status, codigo, title, detail, instance, correlationId, erros = [], headersExtras = {}, aoEnviar = null }) {
  const slugErro = codigo.toLowerCase().replace(/_/g, '-');
  const problema = {
    type: `https://loja-eletronicos.local/erros/${slugErro}`,
    title,
    status,
    detail,
    instance,
    correlationId,
    codigo,
    erros,
  };
  escreverJson(res, status, problema, correlationId, { 'Content-Type': 'application/problem+json', ...headersExtras }, aoEnviar);
}

function lerCorpoJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;

    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > LIMITE_CORPO_BYTES) {
        reject(new RangeError('Corpo da requisição excede 1 MiB.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (chunks.length === 0) {
        resolve(null);
        return;
      }
      const texto = Buffer.concat(chunks).toString('utf8').trim();
      if (!texto) {
        resolve(null);
        return;
      }
      try {
        resolve(JSON.parse(texto));
      } catch {
        reject(new SyntaxError('JSON inválido no corpo da requisição.'));
      }
    });

    req.on('error', reject);
  });
}

function camposExtrasInvalidos(objeto, permitidos) {
  if (!objeto || typeof objeto !== 'object' || Array.isArray(objeto)) return ['<raiz>'];
  return Object.keys(objeto).filter((chave) => !permitidos.has(chave));
}

function autenticarRequisicao(req, res, estado, instance, correlationId, opcoes = {}) {
  const { papeisPermitidos = null, permitirTrocaObrigatoria = false } = opcoes;
  const auth = req.headers.authorization;
  if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) {
    enviarProblema(res, {
      status: 401,
      codigo: 'NAO_AUTENTICADO',
      title: 'Não autenticado',
      detail: 'Token Bearer ausente ou malformado.',
      instance,
      correlationId,
    });
    return null;
  }

  const token = auth.slice('Bearer '.length).trim();
  const registro = estado.accessTokens.get(token);
  const agoraMs = Date.now();
  if (!registro || agoraMs >= registro.expiraEmMs) {
    enviarProblema(res, {
      status: 401,
      codigo: 'NAO_AUTENTICADO',
      title: 'Não autenticado',
      detail: 'Token de acesso inválido ou expirado.',
      instance,
      correlationId,
    });
    return null;
  }

  const sessao = estado.sessoes.get(registro.sessaoId);
  if (!sessao || sessao.revogada) {
    enviarProblema(res, {
      status: 401,
      codigo: 'SESSAO_REVOGADA',
      title: 'Sessão revogada',
      detail: 'Esta sessão foi encerrada e não é mais válida.',
      instance,
      correlationId,
    });
    return null;
  }

  const usuario = estado.usuarios.find((u) => u.id === registro.usuarioId && u.ativo);
  if (!usuario) {
    enviarProblema(res, {
      status: 401,
      codigo: 'NAO_AUTENTICADO',
      title: 'Não autenticado',
      detail: 'Usuário da sessão não está disponível.',
      instance,
      correlationId,
    });
    return null;
  }

  if (usuario.trocaSenhaObrigatoria && !permitirTrocaObrigatoria) {
    enviarProblema(res, {
      status: 403,
      codigo: 'TROCA_SENHA_OBRIGATORIA',
      title: 'Troca de senha obrigatória',
      detail: 'Altere sua senha temporária antes de acessar este recurso.',
      instance,
      correlationId,
    });
    return null;
  }

  if (papeisPermitidos && !papeisPermitidos.includes(usuario.papel)) {
    enviarProblema(res, {
      status: 403,
      codigo: 'ACESSO_NEGADO',
      title: 'Acesso negado',
      detail: 'Seu papel não possui permissão para esta operação.',
      instance,
      correlationId,
    });
    return null;
  }

  return { usuario, sessao, token };
}

function validarNovaSenha(senhaRaw, papel) {
  if (typeof senhaRaw !== 'string') {
    return { status: 400, codigo: 'VALIDACAO_ENTRADA', mensagem: 'Senha obrigatória.' };
  }
  const senha = senhaRaw.normalize('NFC');
  const minimo = papel === 'CLIENTE' ? 8 : 12;
  if (senha.length < minimo || senha.length > 64) {
    return {
      status: 422,
      codigo: 'VALIDACAO_ENTRADA',
      mensagem: `A senha deve ter entre ${minimo} e 64 caracteres.`,
    };
  }
  if (SENHAS_VAZADAS.has(senha.toLowerCase())) {
    return {
      status: 422,
      codigo: 'SENHA_VAZADA',
      mensagem: 'Esta senha consta em listas de senhas vazadas. Escolha outra senha.',
    };
  }
  return null;
}

const PADROES_CENARIO_HTTP = Object.freeze({
  401: {
    codigo: 'NAO_AUTENTICADO',
    title: 'Não autenticado',
    detail: 'Sessão ausente ou expirada no cenário injetado.',
  },
  403: {
    codigo: 'ACESSO_NEGADO',
    title: 'Acesso negado',
    detail: 'Operação negada pelo cenário injetado.',
  },
  404: {
    codigo: 'RECURSO_NAO_ENCONTRADO',
    title: 'Recurso não encontrado',
    detail: 'Recurso inexistente no cenário injetado.',
  },
  429: {
    codigo: 'LIMITE_REQUISICOES_EXCEDIDO',
    title: 'Limite de requisições excedido',
    detail: 'Muitas solicitações no cenário injetado.',
    retryAfterSegundos: 30,
  },
  500: {
    codigo: 'ERRO_INTERNO',
    title: 'Erro interno',
    detail: 'Falha interna simulada no stub.',
  },
  503: {
    codigo: 'ERRO_INTERNO',
    title: 'Serviço indisponível',
    detail: 'API temporariamente indisponível no cenário injetado.',
  },
});

function inicializarEstadoStub() {
  const estado = criarEstadoInicialMarco1();
  estado.cenariosErro = [];
  return estado;
}

function normalizarFiltroRota(rotaBruta) {
  if (rotaBruta === undefined || rotaBruta === null || rotaBruta === '' || rotaBruta === '*') {
    return '*';
  }
  const texto = String(rotaBruta).trim();
  if (!texto || texto === '*') return '*';
  return normalizarCaminho(texto.startsWith('/') ? texto : `/${texto}`);
}

function validarECriarCenarioErro(corpo, estado) {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) {
    return { erro: 'Informe um objeto JSON para configurar o cenário de erro.' };
  }

  const modoBruto = typeof corpo.modo === 'string' ? corpo.modo.trim().toLowerCase() : null;
  const statusBruto = corpo.status;
  const fecharConexao =
    Boolean(corpo.fecharConexao) || modoBruto === 'queda_conexao' || modoBruto === 'queda-conexao';

  let status;
  if (fecharConexao || modoBruto === 'indisponivel' || statusBruto === 'indisponivel') {
    status = 503;
  } else if (typeof statusBruto === 'number' && Number.isInteger(statusBruto) && statusBruto >= 400 && statusBruto <= 599) {
    status = statusBruto;
  } else {
    return {
      erro: 'Informe status HTTP entre 400 e 599, modo "indisponivel"/"queda_conexao" ou fecharConexao: true.',
    };
  }

  let restantes = null;
  if (corpo.vezes !== undefined && corpo.vezes !== null) {
    if (typeof corpo.vezes !== 'number' || !Number.isInteger(corpo.vezes) || corpo.vezes < 1) {
      return { erro: 'Campo "vezes" deve ser um inteiro positivo (>= 1) ou null.' };
    }
    restantes = corpo.vezes;
  }

  const rota = normalizarFiltroRota(corpo.rota ?? corpo.caminho);
  const metodo = typeof corpo.metodo === 'string' && corpo.metodo.trim()
    ? corpo.metodo.trim().toUpperCase()
    : '*';

  const padrao = PADROES_CENARIO_HTTP[status] ?? {
    codigo: 'ERRO_INTERNO',
    title: `Erro HTTP ${status}`,
    detail: `Falha HTTP ${status} simulada no stub.`,
  };

  let retryAfterSegundos;
  if (
    typeof corpo.retryAfterSegundos === 'number' &&
    Number.isFinite(corpo.retryAfterSegundos) &&
    corpo.retryAfterSegundos >= 0
  ) {
    retryAfterSegundos = Math.floor(corpo.retryAfterSegundos);
  } else if (status === 429) {
    retryAfterSegundos = padrao.retryAfterSegundos;
  }

  const cenario = {
    id: `cen-${estado.sequencia++}`,
    metodo,
    rota,
    modo: fecharConexao ? 'queda_conexao' : modoBruto === 'indisponivel' || statusBruto === 'indisponivel' ? 'indisponivel' : 'http',
    fecharConexao,
    status,
    codigo: typeof corpo.codigo === 'string' && corpo.codigo.trim() ? corpo.codigo.trim() : padrao.codigo,
    title: typeof corpo.title === 'string' && corpo.title.trim() ? corpo.title.trim() : padrao.title,
    detail: typeof corpo.detail === 'string' && corpo.detail.trim() ? corpo.detail.trim() : padrao.detail,
    erros: Array.isArray(corpo.erros) ? corpo.erros : [],
    retryAfterSegundos,
    restantes,
  };

  return { cenario, substituir: corpo.substituir !== false };
}

function encontrarCenarioCorrespondente(cenarios, metodo, caminho) {
  let melhorIndice = -1;
  let melhorPeso = -1;

  for (let i = cenarios.length - 1; i >= 0; i -= 1) {
    const c = cenarios[i];
    const combinaMetodo = c.metodo === '*' || c.metodo === metodo;
    const combinaRota = c.rota === '*' || c.rota === caminho;
    if (!combinaMetodo || !combinaRota) continue;

    const peso = (c.rota !== '*' ? 2 : 0) + (c.metodo !== '*' ? 1 : 0);
    if (peso > melhorPeso) {
      melhorPeso = peso;
      melhorIndice = i;
    }
  }

  return melhorIndice;
}

function aplicarCenarioErro(req, res, estado, metodo, caminho, instance, correlationId, aoEnviar = null) {
  const indice = encontrarCenarioCorrespondente(estado.cenariosErro, metodo, caminho);
  if (indice === -1) return false;

  const cenario = estado.cenariosErro[indice];
  if (cenario.restantes !== null) {
    cenario.restantes -= 1;
    if (cenario.restantes <= 0) {
      estado.cenariosErro.splice(indice, 1);
    }
  }

  if (cenario.fecharConexao) {
    if (req.socket && !req.socket.destroyed) {
      req.socket.destroy();
    } else {
      res.destroy();
    }
    return true;
  }

  const headersExtras = {};
  if (cenario.retryAfterSegundos !== undefined) {
    headersExtras['Retry-After'] = String(cenario.retryAfterSegundos);
  }

  enviarProblema(res, {
    status: cenario.status,
    codigo: cenario.codigo,
    title: cenario.title,
    detail: cenario.detail,
    instance,
    correlationId,
    erros: cenario.erros,
    headersExtras,
    aoEnviar,
  });
  return true;
}

export function criarServidorStub(opcoes = {}) {
  let estado = inicializarEstadoStub();
  const respostas409Pedidos = opcoes.respostas409Pedidos ?? new Map();

  async function tratarRequisicao(req, res) {
    const correlationId = resolverCorrelationId(req);
    const metodo = (req.method ?? 'GET').toUpperCase();
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const instance = url.pathname;
    const caminho = normalizarCaminho(url.pathname);

    // Endpoints internos de controle do stub (chamados diretamente na porta 4011)
    if (metodo === 'GET' && caminho === '/__health') {
      enviarJson(res, 200, { status: 'ok', service: 'stub-api-marco1' }, correlationId);
      return;
    }

    if (metodo === 'POST' && caminho === '/__reset') {
      estado = inicializarEstadoStub();
      enviarJson(
        res,
        200,
        { reset: true, timestamp: new Date().toISOString() },
        correlationId,
      );
      return;
    }

    if (caminho === '/__cenario') {
      if (metodo === 'GET') {
        enviarJson(res, 200, { cenarios: estado.cenariosErro }, correlationId);
        return;
      }

      if (metodo === 'DELETE') {
        estado.cenariosErro = [];
        enviarJson(res, 200, { limpo: true, totalCenarios: 0 }, correlationId);
        return;
      }

      if (metodo === 'POST') {
        let corpo = null;
        try {
          corpo = await lerCorpoJson(req);
        } catch (erro) {
          enviarProblema(res, {
            status: 400,
            codigo: 'VALIDACAO_ENTRADA',
            title: 'Cenário inválido',
            detail: erro instanceof Error ? erro.message : 'JSON inválido.',
            instance,
            correlationId,
          });
          return;
        }

        if (corpo && typeof corpo === 'object' && !Array.isArray(corpo) && (corpo.limpar === true || corpo.ativo === false)) {
          if (corpo.rota !== undefined || corpo.caminho !== undefined || corpo.metodo !== undefined) {
            const rotaAlvo = normalizarFiltroRota(corpo.rota ?? corpo.caminho);
            const metodoAlvo = typeof corpo.metodo === 'string' && corpo.metodo.trim()
              ? corpo.metodo.trim().toUpperCase()
              : null;
            estado.cenariosErro = estado.cenariosErro.filter((item) => {
              const mesmaRota = rotaAlvo === '*' || item.rota === rotaAlvo;
              const mesmoMetodo = metodoAlvo === null || item.metodo === metodoAlvo;
              return !(mesmaRota && mesmoMetodo);
            });
          } else {
            estado.cenariosErro = [];
          }
          enviarJson(
            res,
            200,
            { limpo: true, totalCenarios: estado.cenariosErro.length },
            correlationId,
          );
          return;
        }

        for (const aplicar of MODULOS_CENARIO) {
          const r = aplicar(corpo, estado);
          if (!r) continue;
          if (r.erro) enviarProblema(res, { status: r.status ?? 400, codigo: r.codigo ?? 'VALIDACAO_ENTRADA', title: 'Cenário inválido', detail: r.erro, instance, correlationId });
          else enviarJson(res, 200, r, correlationId);
          return;
        }
        const resultado = validarECriarCenarioErro(corpo, estado);
        if (resultado.erro) {
          enviarProblema(res, {
            status: 400,
            codigo: 'VALIDACAO_ENTRADA',
            title: 'Cenário de erro inválido',
            detail: resultado.erro,
            instance,
            correlationId,
          });
          return;
        }

        if (resultado.substituir) {
          estado.cenariosErro = estado.cenariosErro.filter(
            (item) => !(item.metodo === resultado.cenario.metodo && item.rota === resultado.cenario.rota),
          );
        }
        estado.cenariosErro.push(resultado.cenario);

        enviarJson(
          res,
          200,
          {
            configurado: true,
            totalCenarios: estado.cenariosErro.length,
            cenario: resultado.cenario,
          },
          correlationId,
        );
        return;
      }
    }

    if (metodo === 'POST' && caminho === '/__violar-proxima-resposta') {
      let corpo = null;
      try {
        corpo = await lerCorpoJson(req);
      } catch {
        corpo = null;
      }
      estado.violarProximaResposta = {
        status: typeof corpo?.status === 'number' ? corpo.status : 200,
        payload:
          corpo && typeof corpo === 'object' && 'payload' in corpo
            ? corpo.payload
            : { violacaoContratoIntencional: true },
      };
      enviarJson(res, 200, { armado: true }, correlationId);
      return;
    }

    // Gatilho one-shot para teste de sanidade do `prism proxy --errors`
    if (estado.violarProximaResposta) {
      const violacao = estado.violarProximaResposta;
      estado.violarProximaResposta = false;
      enviarJson(res, violacao.status, violacao.payload, correlationId);
      return;
    }

    const aoEnviar = metodo === 'POST' && ehRotaPostP43(caminho)
      ? (st, hdr, pay) => registrar409(respostas409Pedidos, correlationId, st, hdr, pay)
      : null;

    // Injeção determinística de falhas HTTP / indisponibilidade (T11)
    if (aplicarCenarioErro(req, res, estado, metodo, caminho, instance, correlationId, aoEnviar)) {
      return;
    }
    const enviarJsonRota = aoEnviar ? (r, st, cp, corrId, hx = {}) => escreverJson(r, st, cp, corrId, hx, aoEnviar) : enviarJson;
    const enviarProblemaRota = aoEnviar ? (r, op) => enviarProblema(r, { ...op, aoEnviar }) : enviarProblema;
    for (const tratar of MODULOS_ROTAS) {
      if (await tratar({ req, res, estado, metodo, caminho, url, instance, correlationId, enviarJson: enviarJsonRota, enviarProblema: enviarProblemaRota, lerCorpoJson })) return;
    }

    // =========================================================================
    // 1. AUTENTICAÇÃO (8 operações)
    // =========================================================================
    if (metodo === 'POST' && caminho === '/auth/cadastro') {
      let corpo;
      try {
        corpo = await lerCorpoJson(req);
      } catch (erro) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados inválidos',
          detail: erro.message,
          instance,
          correlationId,
        });
        return;
      }

      const permitidos = new Set([
        'nome',
        'cpf',
        'email',
        'telefone',
        'senha',
        'consentimentoMarketing',
      ]);
      const extras = camposExtrasInvalidos(corpo, permitidos);
      const erros = [];
      if (extras.length > 0) {
        erros.push({ campo: extras[0], mensagem: `Campo não permitido: ${extras[0]}.` });
      }
      if (typeof corpo?.nome !== 'string' || corpo.nome.trim().length < 2 || corpo.nome.length > 120) {
        erros.push({ campo: 'nome', mensagem: 'Informe um nome entre 2 e 120 caracteres.' });
      }
      if (!cpfValido(corpo?.cpf)) {
        erros.push({ campo: 'cpf', mensagem: 'Informe um CPF válido com 11 dígitos.' });
      }
      if (typeof corpo?.email !== 'string' || !EMAIL_REGEX.test(corpo.email) || corpo.email.length > 254) {
        erros.push({ campo: 'email', mensagem: 'Informe um e-mail válido.' });
      }
      if (typeof corpo?.telefone !== 'string' || !TELEFONE_REGEX.test(corpo.telefone)) {
        erros.push({ campo: 'telefone', mensagem: 'Informe DDD e telefone com 10 ou 11 dígitos.' });
      }
      if (typeof corpo?.senha !== 'string' || corpo.senha.length < 8 || corpo.senha.length > 64) {
        erros.push({ campo: 'senha', mensagem: 'A senha deve ter entre 8 e 64 caracteres.' });
      }
      if (
        corpo?.consentimentoMarketing !== undefined &&
        typeof corpo.consentimentoMarketing !== 'boolean'
      ) {
        erros.push({ campo: 'consentimentoMarketing', mensagem: 'Valor booleano inválido.' });
      }

      if (erros.length > 0) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados de cadastro inválidos',
          detail: 'Corrija os campos destacados e tente novamente.',
          instance,
          correlationId,
          erros,
        });
        return;
      }

      const erroSenha = validarNovaSenha(corpo.senha, 'CLIENTE');
      if (erroSenha) {
        enviarProblema(res, {
          status: erroSenha.status,
          codigo: erroSenha.codigo,
          title: 'Senha não permitida',
          detail: erroSenha.mensagem,
          instance,
          correlationId,
          erros: [{ campo: 'senha', mensagem: erroSenha.mensagem }],
        });
        return;
      }

      const emailNorm = corpo.email.trim().toLowerCase();
      const conflito = estado.usuarios.some(
        (u) => u.email.toLowerCase() === emailNorm || u.cpf === corpo.cpf,
      );
      if (conflito) {
        enviarProblema(res, {
          status: 422,
          codigo: 'CADASTRO_NAO_CONCLUIDO',
          title: 'Não foi possível concluir o cadastro',
          detail: 'Não foi possível concluir o cadastro com os dados informados.',
          instance,
          correlationId,
        });
        return;
      }

      const agoraIso = new Date().toISOString();
      const novoUsuario = {
        id: proximoUuidDeterministico(estado),
        papel: 'CLIENTE',
        nome: corpo.nome.trim(),
        email: emailNorm,
        senha: corpo.senha.normalize('NFC'),
        cpf: corpo.cpf,
        telefone: corpo.telefone,
        emailVerificado: false,
        emailVerificadoEm: null,
        consentimentoMarketing: Boolean(corpo.consentimentoMarketing),
        trocaSenhaObrigatoria: false,
        ativo: true,
        criadoEm: agoraIso,
      };
      estado.usuarios.push(novoUsuario);

      const tokenVerificacao = `tv_${novoUsuario.id.replace(/-/g, '')}_${String(estado.sequencia++).padStart(4, '0')}`;
      estado.tokensVerificacao.set(tokenVerificacao, {
        usuarioId: novoUsuario.id,
        expiraEmMs: Date.now() + 24 * 60 * 60 * 1000,
        usado: false,
      });

      const sessao = emitirSessao(estado, novoUsuario);
      enviarJson(res, 201, sessao, correlationId);
      return;
    }

    if (metodo === 'POST' && caminho === '/auth/login') {
      let corpo;
      try {
        corpo = await lerCorpoJson(req);
      } catch (erro) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados inválidos',
          detail: erro.message,
          instance,
          correlationId,
        });
        return;
      }

      const extras = camposExtrasInvalidos(corpo, new Set(['email', 'senha']));
      if (
        extras.length > 0 ||
        typeof corpo?.email !== 'string' ||
        !EMAIL_REGEX.test(corpo.email) ||
        typeof corpo?.senha !== 'string' ||
        corpo.senha.length < 1 ||
        corpo.senha.length > 64
      ) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados de login inválidos',
          detail: 'Informe e-mail e senha válidos.',
          instance,
          correlationId,
        });
        return;
      }

      const emailNorm = corpo.email.trim().toLowerCase();
      const agoraMs = Date.now();
      const registroTentativas = estado.tentativasLogin.get(emailNorm) ?? {
        falhas: [],
        bloqueadoAteMs: 0,
      };

      if (registroTentativas.bloqueadoAteMs > agoraMs) {
        const retryAfter = Math.max(1, Math.ceil((registroTentativas.bloqueadoAteMs - agoraMs) / 1000));
        enviarProblema(res, {
          status: 429,
          codigo: 'LOGIN_BLOQUEADO',
          title: 'Login temporariamente bloqueado',
          detail: 'Muitas tentativas inválidas. Aguarde antes de tentar novamente.',
          instance,
          correlationId,
          headersExtras: { 'Retry-After': String(retryAfter) },
        });
        return;
      }

      const usuario = estado.usuarios.find(
        (u) => u.email.toLowerCase() === emailNorm && u.ativo,
      );
      if (!usuario || usuario.senha !== corpo.senha.normalize('NFC')) {
        const janelaInicio = agoraMs - BLOQUEIO_LOGIN_MS;
        const recentes = registroTentativas.falhas.filter((ts) => ts >= janelaInicio);
        recentes.push(agoraMs);
        const bloqueadoAteMs = recentes.length >= 5 ? agoraMs + BLOQUEIO_LOGIN_MS : 0;
        estado.tentativasLogin.set(emailNorm, { falhas: recentes, bloqueadoAteMs });

        enviarProblema(res, {
          status: 401,
          codigo: 'CREDENCIAIS_INVALIDAS',
          title: 'Credenciais inválidas',
          detail: 'E-mail ou senha incorretos.',
          instance,
          correlationId,
        });
        return;
      }

      estado.tentativasLogin.delete(emailNorm);
      const sessao = emitirSessao(estado, usuario);
      enviarJson(res, 200, sessao, correlationId);
      return;
    }

    if (metodo === 'POST' && caminho === '/auth/renovacao') {
      let corpo;
      try {
        corpo = await lerCorpoJson(req);
      } catch (erro) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados inválidos',
          detail: erro.message,
          instance,
          correlationId,
        });
        return;
      }

      const extras = camposExtrasInvalidos(corpo, new Set(['refreshToken']));
      if (
        extras.length > 0 ||
        typeof corpo?.refreshToken !== 'string' ||
        corpo.refreshToken.length < 16 ||
        corpo.refreshToken.length > 256
      ) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Token de renovação malformado',
          detail: 'Informe um token de renovação válido.',
          instance,
          correlationId,
        });
        return;
      }

      const registro = estado.refreshTokens.get(corpo.refreshToken);
      const agoraMs = Date.now();
      if (!registro || agoraMs >= registro.expiraEmMs) {
        enviarProblema(res, {
          status: 401,
          codigo: 'TOKEN_RENOVACAO_INVALIDO',
          title: 'Token de renovação inválido',
          detail: 'Token de renovação inválido ou expirado.',
          instance,
          correlationId,
        });
        return;
      }

      const sessao = estado.sessoes.get(registro.sessaoId);
      if (!sessao || sessao.revogada) {
        enviarProblema(res, {
          status: 401,
          codigo: 'SESSAO_REVOGADA',
          title: 'Sessão revogada',
          detail: 'A sessão associada a este token foi revogada.',
          instance,
          correlationId,
        });
        return;
      }

      if (registro.rotacionadoEmMs !== null) {
        if (agoraMs - registro.rotacionadoEmMs <= TOLERANCIA_RENOVACAO_MS && registro.substituto) {
          enviarJson(res, 200, registro.substituto, correlationId);
          return;
        }
        sessao.revogada = true;
        enviarProblema(res, {
          status: 401,
          codigo: 'SESSAO_REVOGADA',
          title: 'Reuso de token detectado',
          detail: 'Token de renovação já utilizado fora da janela de tolerância. Sessão revogada.',
          instance,
          correlationId,
        });
        return;
      }

      const usuario = estado.usuarios.find((u) => u.id === registro.usuarioId && u.ativo);
      if (!usuario) {
        sessao.revogada = true;
        enviarProblema(res, {
          status: 401,
          codigo: 'SESSAO_REVOGADA',
          title: 'Sessão inválida',
          detail: 'Usuário indisponível.',
          instance,
          correlationId,
        });
        return;
      }

      const novaSessao = emitirSessao(estado, usuario, sessao.id);
      registro.rotacionadoEmMs = agoraMs;
      registro.substituto = novaSessao;
      enviarJson(res, 200, novaSessao, correlationId);
      return;
    }

    if (metodo === 'POST' && caminho === '/auth/logout') {
      const contexto = autenticarRequisicao(req, res, estado, instance, correlationId, {
        papeisPermitidos: ['CLIENTE', 'ADMINISTRADOR', 'OPERADOR_LOGISTICO'],
        permitirTrocaObrigatoria: true,
      });
      if (!contexto) return;

      let corpo;
      try {
        corpo = await lerCorpoJson(req);
      } catch (erro) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados inválidos',
          detail: erro.message,
          instance,
          correlationId,
        });
        return;
      }

      const extras = camposExtrasInvalidos(corpo, new Set(['refreshToken']));
      if (
        extras.length > 0 ||
        typeof corpo?.refreshToken !== 'string' ||
        corpo.refreshToken.length < 16 ||
        corpo.refreshToken.length > 256
      ) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Token de renovação inválido',
          detail: 'Informe o refreshToken da sessão para encerramento.',
          instance,
          correlationId,
        });
        return;
      }

      contexto.sessao.revogada = true;
      const regRefresh = estado.refreshTokens.get(corpo.refreshToken);
      if (regRefresh && regRefresh.usuarioId === contexto.usuario.id) {
        const sessaoRefresh = estado.sessoes.get(regRefresh.sessaoId);
        if (sessaoRefresh) sessaoRefresh.revogada = true;
      }

      enviarSemConteudo(res, correlationId);
      return;
    }

    if (metodo === 'POST' && caminho === '/auth/verificacao-email') {
      let corpo;
      try {
        corpo = await lerCorpoJson(req);
      } catch (erro) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados inválidos',
          detail: erro.message,
          instance,
          correlationId,
        });
        return;
      }

      const extras = camposExtrasInvalidos(corpo, new Set(['token']));
      if (
        extras.length > 0 ||
        typeof corpo?.token !== 'string' ||
        corpo.token.length < 16 ||
        corpo.token.length > 256
      ) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Token inválido',
          detail: 'Informe um token de verificação válido.',
          instance,
          correlationId,
        });
        return;
      }

      const registro = estado.tokensVerificacao.get(corpo.token);
      if (!registro || registro.usado || Date.now() >= registro.expiraEmMs) {
        enviarProblema(res, {
          status: 410,
          codigo: 'TOKEN_EXPIRADO_OU_USADO',
          title: 'Link expirado ou já utilizado',
          detail: 'O link de verificação de e-mail expirou ou já foi utilizado.',
          instance,
          correlationId,
        });
        return;
      }

      const usuario = estado.usuarios.find((u) => u.id === registro.usuarioId && u.ativo);
      if (!usuario) {
        enviarProblema(res, {
          status: 410,
          codigo: 'TOKEN_EXPIRADO_OU_USADO',
          title: 'Link inválido',
          detail: 'Não foi possível validar o token informado.',
          instance,
          correlationId,
        });
        return;
      }

      registro.usado = true;
      if (!usuario.emailVerificado) {
        usuario.emailVerificado = true;
        usuario.emailVerificadoEm = new Date().toISOString();
      }
      enviarJson(res, 200, { mensagem: 'E-mail verificado com sucesso.' }, correlationId);
      return;
    }

    if (metodo === 'POST' && caminho === '/auth/verificacao-email/reenvio') {
      const contexto = autenticarRequisicao(req, res, estado, instance, correlationId, {
        papeisPermitidos: ['CLIENTE'],
      });
      if (!contexto) return;

      if (contexto.usuario.emailVerificado) {
        enviarProblema(res, {
          status: 409,
          codigo: 'EMAIL_JA_VERIFICADO',
          title: 'E-mail já verificado',
          detail: 'O e-mail desta conta já foi verificado.',
          instance,
          correlationId,
        });
        return;
      }

      const agoraMs = Date.now();
      const ultimoReenvio = estado.reenviosVerificacao.get(contexto.usuario.id) ?? 0;
      if (agoraMs - ultimoReenvio < COOLDOWN_REENVIO_EMAIL_MS) {
        const retryAfter = Math.max(
          1,
          Math.ceil((COOLDOWN_REENVIO_EMAIL_MS - (agoraMs - ultimoReenvio)) / 1000),
        );
        enviarProblema(res, {
          status: 429,
          codigo: 'LIMITE_REQUISICOES_EXCEDIDO',
          title: 'Aguarde para reenviar',
          detail: 'Você pode solicitar um novo link de verificação a cada 60 segundos.',
          instance,
          correlationId,
          headersExtras: { 'Retry-After': String(retryAfter) },
        });
        return;
      }

      for (const reg of estado.tokensVerificacao.values()) {
        if (reg.usuarioId === contexto.usuario.id) reg.usado = true;
      }
      const novoToken = `tv_${contexto.usuario.id.replace(/-/g, '')}_${String(estado.sequencia++).padStart(4, '0')}`;
      estado.tokensVerificacao.set(novoToken, {
        usuarioId: contexto.usuario.id,
        expiraEmMs: agoraMs + 24 * 60 * 60 * 1000,
        usado: false,
      });
      estado.reenviosVerificacao.set(contexto.usuario.id, agoraMs);

      enviarJson(
        res,
        202,
        { mensagem: 'Novo e-mail de verificação enfileirado para envio.' },
        correlationId,
      );
      return;
    }

    if (metodo === 'POST' && caminho === '/auth/recuperacao-senha') {
      let corpo;
      try {
        corpo = await lerCorpoJson(req);
      } catch (erro) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados inválidos',
          detail: erro.message,
          instance,
          correlationId,
        });
        return;
      }

      const extras = camposExtrasInvalidos(corpo, new Set(['email']));
      if (
        extras.length > 0 ||
        typeof corpo?.email !== 'string' ||
        !EMAIL_REGEX.test(corpo.email) ||
        corpo.email.length > 254
      ) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'E-mail inválido',
          detail: 'Informe um e-mail válido para recuperação de senha.',
          instance,
          correlationId,
        });
        return;
      }

      const emailNorm = corpo.email.trim().toLowerCase();
      const agoraMs = Date.now();
      const recentes = (estado.solicitacoesRecuperacao.get(emailNorm) ?? []).filter(
        (ts) => ts >= agoraMs - JANELA_RECUPERACAO_MS,
      );
      if (recentes.length >= 3) {
        enviarProblema(res, {
          status: 429,
          codigo: 'LIMITE_REQUISICOES_EXCEDIDO',
          title: 'Limite de solicitações excedido',
          detail: 'Aguarde antes de solicitar um novo link de recuperação.',
          instance,
          correlationId,
          headersExtras: { 'Retry-After': '900' },
        });
        return;
      }
      recentes.push(agoraMs);
      estado.solicitacoesRecuperacao.set(emailNorm, recentes);

      const usuario = estado.usuarios.find(
        (u) => u.email.toLowerCase() === emailNorm && u.ativo,
      );
      if (usuario) {
        const token = `tr_${usuario.id.replace(/-/g, '')}_${String(estado.sequencia++).padStart(4, '0')}`;
        estado.tokensRecuperacao.set(token, {
          usuarioId: usuario.id,
          expiraEmMs: agoraMs + 30 * 60 * 1000,
          usado: false,
        });
      }

      enviarJson(
        res,
        202,
        {
          mensagem:
            'Se houver uma conta ativa para este e-mail, enviaremos as instruções de recuperação.',
        },
        correlationId,
      );
      return;
    }

    if (metodo === 'POST' && caminho === '/auth/recuperacao-senha/confirmacao') {
      let corpo;
      try {
        corpo = await lerCorpoJson(req);
      } catch (erro) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados inválidos',
          detail: erro.message,
          instance,
          correlationId,
        });
        return;
      }

      const extras = camposExtrasInvalidos(corpo, new Set(['token', 'novaSenha']));
      if (
        extras.length > 0 ||
        typeof corpo?.token !== 'string' ||
        corpo.token.length < 16 ||
        corpo.token.length > 256 ||
        typeof corpo?.novaSenha !== 'string' ||
        corpo.novaSenha.length < 8 ||
        corpo.novaSenha.length > 64
      ) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados inválidos',
          detail: 'Informe um token válido e uma nova senha entre 8 e 64 caracteres.',
          instance,
          correlationId,
        });
        return;
      }

      const registro = estado.tokensRecuperacao.get(corpo.token);
      if (!registro || registro.usado || Date.now() >= registro.expiraEmMs) {
        enviarProblema(res, {
          status: 410,
          codigo: 'TOKEN_EXPIRADO_OU_USADO',
          title: 'Link expirado ou já utilizado',
          detail: 'Este link de recuperação expirou ou já foi utilizado.',
          instance,
          correlationId,
        });
        return;
      }

      const usuario = estado.usuarios.find((u) => u.id === registro.usuarioId && u.ativo);
      if (!usuario) {
        enviarProblema(res, {
          status: 410,
          codigo: 'TOKEN_EXPIRADO_OU_USADO',
          title: 'Link inválido',
          detail: 'Não foi possível concluir a recuperação.',
          instance,
          correlationId,
        });
        return;
      }

      const erroSenha = validarNovaSenha(corpo.novaSenha, usuario.papel);
      if (erroSenha) {
        enviarProblema(res, {
          status: 422,
          codigo: erroSenha.codigo,
          title: 'Nova senha inválida',
          detail: erroSenha.mensagem,
          instance,
          correlationId,
          erros: [{ campo: 'novaSenha', mensagem: erroSenha.mensagem }],
        });
        return;
      }

      usuario.senha = corpo.novaSenha.normalize('NFC');
      usuario.trocaSenhaObrigatoria = false;
      for (const reg of estado.tokensRecuperacao.values()) {
        if (reg.usuarioId === usuario.id) reg.usado = true;
      }
      revogarSessoesUsuario(estado, usuario.id);

      enviarSemConteudo(res, correlationId);
      return;
    }

    // =========================================================================
    // 2. CONTA E ENDEREÇOS DE ENTREGA (7 operações)
    // =========================================================================
    if (metodo === 'GET' && caminho === '/conta') {
      const contexto = autenticarRequisicao(req, res, estado, instance, correlationId, {
        papeisPermitidos: ['CLIENTE', 'ADMINISTRADOR', 'OPERADOR_LOGISTICO'],
        permitirTrocaObrigatoria: true,
      });
      if (!contexto) return;

      enviarJson(res, 200, serializarUsuario(contexto.usuario), correlationId);
      return;
    }

    if (metodo === 'PATCH' && caminho === '/conta') {
      const contexto = autenticarRequisicao(req, res, estado, instance, correlationId, {
        papeisPermitidos: ['CLIENTE', 'ADMINISTRADOR', 'OPERADOR_LOGISTICO'],
      });
      if (!contexto) return;

      let corpo;
      try {
        corpo = await lerCorpoJson(req);
      } catch (erro) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados inválidos',
          detail: erro.message,
          instance,
          correlationId,
        });
        return;
      }

      const permitidos = new Set(['nome', 'telefone', 'consentimentoMarketing']);
      const extras = camposExtrasInvalidos(corpo, permitidos);
      const chaves = corpo && typeof corpo === 'object' ? Object.keys(corpo) : [];
      const erros = [];

      if (extras.length > 0) {
        erros.push({ campo: extras[0], mensagem: `Campo não alterável ou desconhecido: ${extras[0]}.` });
      }
      if (chaves.length === 0) {
        erros.push({ campo: 'corpo', mensagem: 'Informe ao menos um campo para atualização.' });
      }
      if (
        corpo?.nome !== undefined &&
        (typeof corpo.nome !== 'string' || corpo.nome.trim().length < 2 || corpo.nome.length > 120)
      ) {
        erros.push({ campo: 'nome', mensagem: 'Nome deve ter entre 2 e 120 caracteres.' });
      }
      if (
        corpo?.telefone !== undefined &&
        (typeof corpo.telefone !== 'string' || !TELEFONE_REGEX.test(corpo.telefone))
      ) {
        erros.push({ campo: 'telefone', mensagem: 'Telefone deve ter 10 ou 11 dígitos.' });
      }
      if (
        corpo?.consentimentoMarketing !== undefined &&
        typeof corpo.consentimentoMarketing !== 'boolean'
      ) {
        erros.push({ campo: 'consentimentoMarketing', mensagem: 'Valor booleano inválido.' });
      }

      if (erros.length > 0) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados cadastrais inválidos',
          detail: 'Corrija os campos informados.',
          instance,
          correlationId,
          erros,
        });
        return;
      }

      if (corpo.nome !== undefined) contexto.usuario.nome = corpo.nome.trim();
      if (corpo.telefone !== undefined) contexto.usuario.telefone = corpo.telefone;
      if (corpo.consentimentoMarketing !== undefined) {
        contexto.usuario.consentimentoMarketing = corpo.consentimentoMarketing;
      }

      enviarJson(res, 200, serializarUsuario(contexto.usuario), correlationId);
      return;
    }

    if (metodo === 'PUT' && caminho === '/conta/senha') {
      const contexto = autenticarRequisicao(req, res, estado, instance, correlationId, {
        papeisPermitidos: ['CLIENTE', 'ADMINISTRADOR', 'OPERADOR_LOGISTICO'],
        permitirTrocaObrigatoria: true,
      });
      if (!contexto) return;

      let corpo;
      try {
        corpo = await lerCorpoJson(req);
      } catch (erro) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados inválidos',
          detail: erro.message,
          instance,
          correlationId,
        });
        return;
      }

      const extras = camposExtrasInvalidos(corpo, new Set(['senhaAtual', 'novaSenha']));
      if (
        extras.length > 0 ||
        typeof corpo?.novaSenha !== 'string' ||
        corpo.novaSenha.length < 8 ||
        corpo.novaSenha.length > 64
      ) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados de alteração de senha inválidos',
          detail: 'Informe uma nova senha válida.',
          instance,
          correlationId,
        });
        return;
      }

      if (!contexto.usuario.trocaSenhaObrigatoria) {
        if (typeof corpo.senhaAtual !== 'string' || corpo.senhaAtual.length === 0) {
          enviarProblema(res, {
            status: 400,
            codigo: 'VALIDACAO_ENTRADA',
            title: 'Senha atual obrigatória',
            detail: 'Informe a senha atual para concluir a alteração.',
            instance,
            correlationId,
            erros: [{ campo: 'senhaAtual', mensagem: 'Informe a senha atual.' }],
          });
          return;
        }
        if (contexto.usuario.senha !== corpo.senhaAtual.normalize('NFC')) {
          enviarProblema(res, {
            status: 401,
            codigo: 'CREDENCIAIS_INVALIDAS',
            title: 'Senha atual incorreta',
            detail: 'A senha atual informada não confere.',
            instance,
            correlationId,
            erros: [{ campo: 'senhaAtual', mensagem: 'Senha atual incorreta.' }],
          });
          return;
        }
      }

      const erroSenha = validarNovaSenha(corpo.novaSenha, contexto.usuario.papel);
      if (erroSenha) {
        enviarProblema(res, {
          status: 422,
          codigo: erroSenha.codigo,
          title: 'Nova senha inválida',
          detail: erroSenha.mensagem,
          instance,
          correlationId,
          erros: [{ campo: 'novaSenha', mensagem: erroSenha.mensagem }],
        });
        return;
      }

      contexto.usuario.senha = corpo.novaSenha.normalize('NFC');
      contexto.usuario.trocaSenhaObrigatoria = false;
      revogarSessoesUsuario(estado, contexto.usuario.id, contexto.sessao.id);

      enviarSemConteudo(res, correlationId);
      return;
    }

    if (metodo === 'GET' && caminho === '/conta/enderecos') {
      const contexto = autenticarRequisicao(req, res, estado, instance, correlationId, {
        papeisPermitidos: ['CLIENTE'],
      });
      if (!contexto) return;

      const itens = estado.enderecos
        .filter((e) => e.usuarioId === contexto.usuario.id)
        .map(serializarEndereco);
      enviarJson(res, 200, { itens }, correlationId);
      return;
    }

    if (metodo === 'POST' && caminho === '/conta/enderecos') {
      const contexto = autenticarRequisicao(req, res, estado, instance, correlationId, {
        papeisPermitidos: ['CLIENTE'],
      });
      if (!contexto) return;

      let corpo;
      try {
        corpo = await lerCorpoJson(req);
      } catch (erro) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados inválidos',
          detail: erro.message,
          instance,
          correlationId,
        });
        return;
      }

      const permitidos = new Set([
        'apelido',
        'destinatario',
        'cep',
        'logradouro',
        'numero',
        'complemento',
        'bairro',
        'cidade',
        'uf',
        'padrao',
      ]);
      const extras = camposExtrasInvalidos(corpo, permitidos);
      const erros = [];

      if (extras.length > 0) {
        erros.push({ campo: extras[0], mensagem: `Campo não permitido: ${extras[0]}.` });
      }
      if (typeof corpo?.apelido !== 'string' || corpo.apelido.trim().length < 1 || corpo.apelido.length > 40) {
        erros.push({ campo: 'apelido', mensagem: 'Informe um apelido de 1 a 40 caracteres.' });
      }
      if (
        typeof corpo?.destinatario !== 'string' ||
        corpo.destinatario.trim().length < 2 ||
        corpo.destinatario.length > 120
      ) {
        erros.push({ campo: 'destinatario', mensagem: 'Informe o destinatário (2 a 120 caracteres).' });
      }
      if (typeof corpo?.cep !== 'string' || !CEP_REGEX.test(corpo.cep)) {
        erros.push({ campo: 'cep', mensagem: 'CEP deve conter exatamente 8 dígitos.' });
      }
      if (
        typeof corpo?.logradouro !== 'string' ||
        corpo.logradouro.trim().length < 1 ||
        corpo.logradouro.length > 200
      ) {
        erros.push({ campo: 'logradouro', mensagem: 'Informe o logradouro.' });
      }
      if (typeof corpo?.numero !== 'string' || corpo.numero.trim().length < 1 || corpo.numero.length > 20) {
        erros.push({ campo: 'numero', mensagem: 'Informe o número.' });
      }
      if (
        corpo?.complemento !== undefined &&
        corpo.complemento !== null &&
        (typeof corpo.complemento !== 'string' || corpo.complemento.length > 100)
      ) {
        erros.push({ campo: 'complemento', mensagem: 'Complemento deve ter até 100 caracteres.' });
      }
      if (typeof corpo?.bairro !== 'string' || corpo.bairro.trim().length < 1 || corpo.bairro.length > 100) {
        erros.push({ campo: 'bairro', mensagem: 'Informe o bairro.' });
      }
      if (typeof corpo?.cidade !== 'string' || corpo.cidade.trim().length < 1 || corpo.cidade.length > 100) {
        erros.push({ campo: 'cidade', mensagem: 'Informe a cidade.' });
      }
      if (typeof corpo?.uf !== 'string' || !UFS_VALIDAS.has(corpo.uf)) {
        erros.push({ campo: 'uf', mensagem: 'Informe uma UF brasileira válida.' });
      }
      if (corpo?.padrao !== undefined && typeof corpo.padrao !== 'boolean') {
        erros.push({ campo: 'padrao', mensagem: 'Campo padrao deve ser booleano.' });
      }

      if (erros.length > 0) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Endereço inválido',
          detail: 'Corrija os campos do endereço e tente novamente.',
          instance,
          correlationId,
          erros,
        });
        return;
      }

      const enderecosUsuario = estado.enderecos.filter((e) => e.usuarioId === contexto.usuario.id);
      if (enderecosUsuario.length >= 5) {
        enviarProblema(res, {
          status: 409,
          codigo: 'LIMITE_ENDERECOS_ATINGIDO',
          title: 'Limite de endereços atingido',
          detail: 'Cada Cliente pode cadastrar no máximo 5 Endereços de Entrega.',
          instance,
          correlationId,
        });
        return;
      }

      const ehPadrao = enderecosUsuario.length === 0 ? true : Boolean(corpo.padrao);
      if (ehPadrao) {
        for (const end of enderecosUsuario) end.padrao = false;
      }

      const novoEndereco = {
        id: proximoUuidDeterministico(estado),
        usuarioId: contexto.usuario.id,
        apelido: corpo.apelido.trim(),
        destinatario: corpo.destinatario.trim(),
        cep: corpo.cep,
        logradouro: corpo.logradouro.trim(),
        numero: corpo.numero.trim(),
        complemento: corpo.complemento ?? null,
        bairro: corpo.bairro.trim(),
        cidade: corpo.cidade.trim(),
        uf: corpo.uf,
        padrao: ehPadrao,
        regiaoFreteDigito: corpo.cep[0],
        criadoEmMs: Date.now() + estado.sequencia,
      };
      estado.enderecos.push(novoEndereco);

      enviarJson(res, 201, serializarEndereco(novoEndereco), correlationId);
      return;
    }

    const matchEndereco = caminho.match(/^\/conta\/enderecos\/([^/]+)$/);
    if (matchEndereco && (metodo === 'PATCH' || metodo === 'DELETE')) {
      const contexto = autenticarRequisicao(req, res, estado, instance, correlationId, {
        papeisPermitidos: ['CLIENTE'],
      });
      if (!contexto) return;

      const enderecoId = decodeURIComponent(matchEndereco[1]);
      if (!UUID_REGEX.test(enderecoId)) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Identificador inválido',
          detail: 'O identificador do endereço deve ser um UUID válido.',
          instance,
          correlationId,
        });
        return;
      }

      const idx = estado.enderecos.findIndex(
        (e) => e.id === enderecoId && e.usuarioId === contexto.usuario.id,
      );
      if (idx === -1) {
        enviarProblema(res, {
          status: 404,
          codigo: 'RECURSO_NAO_ENCONTRADO',
          title: 'Endereço não encontrado',
          detail: 'Endereço de Entrega não encontrado.',
          instance,
          correlationId,
        });
        return;
      }

      if (metodo === 'DELETE') {
        const [removido] = estado.enderecos.splice(idx, 1);
        if (removido.padrao) {
          const restantes = estado.enderecos
            .filter((e) => e.usuarioId === contexto.usuario.id)
            .sort((a, b) => b.criadoEmMs - a.criadoEmMs);
          if (restantes[0]) restantes[0].padrao = true;
        }
        enviarSemConteudo(res, correlationId);
        return;
      }

      let corpo;
      try {
        corpo = await lerCorpoJson(req);
      } catch (erro) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados inválidos',
          detail: erro.message,
          instance,
          correlationId,
        });
        return;
      }

      const permitidos = new Set([
        'apelido',
        'destinatario',
        'cep',
        'logradouro',
        'numero',
        'complemento',
        'bairro',
        'cidade',
        'uf',
        'padrao',
      ]);
      const extras = camposExtrasInvalidos(corpo, permitidos);
      const chaves = corpo && typeof corpo === 'object' ? Object.keys(corpo) : [];
      const erros = [];

      if (extras.length > 0) {
        erros.push({ campo: extras[0], mensagem: `Campo não permitido: ${extras[0]}.` });
      }
      if (chaves.length === 0) {
        erros.push({ campo: 'corpo', mensagem: 'Informe ao menos um campo para atualizar.' });
      }
      if (corpo?.cep !== undefined && (typeof corpo.cep !== 'string' || !CEP_REGEX.test(corpo.cep))) {
        erros.push({ campo: 'cep', mensagem: 'CEP deve conter exatamente 8 dígitos.' });
      }
      if (corpo?.uf !== undefined && (typeof corpo.uf !== 'string' || !UFS_VALIDAS.has(corpo.uf))) {
        erros.push({ campo: 'uf', mensagem: 'UF inválida.' });
      }
      if (corpo?.padrao !== undefined && typeof corpo.padrao !== 'boolean') {
        erros.push({ campo: 'padrao', mensagem: 'Campo padrao deve ser booleano.' });
      }

      if (erros.length > 0) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados de endereço inválidos',
          detail: 'Corrija os campos informados.',
          instance,
          correlationId,
          erros,
        });
        return;
      }

      const alvo = estado.enderecos[idx];
      if (corpo.apelido !== undefined) alvo.apelido = String(corpo.apelido).trim();
      if (corpo.destinatario !== undefined) alvo.destinatario = String(corpo.destinatario).trim();
      if (corpo.cep !== undefined) {
        alvo.cep = corpo.cep;
        alvo.regiaoFreteDigito = corpo.cep[0];
      }
      if (corpo.logradouro !== undefined) alvo.logradouro = String(corpo.logradouro).trim();
      if (corpo.numero !== undefined) alvo.numero = String(corpo.numero).trim();
      if (corpo.complemento !== undefined) alvo.complemento = corpo.complemento;
      if (corpo.bairro !== undefined) alvo.bairro = String(corpo.bairro).trim();
      if (corpo.cidade !== undefined) alvo.cidade = String(corpo.cidade).trim();
      if (corpo.uf !== undefined) alvo.uf = corpo.uf;
      if (corpo.padrao === true) {
        for (const end of estado.enderecos) {
          if (end.usuarioId === contexto.usuario.id) end.padrao = end.id === alvo.id;
        }
      } else if (corpo.padrao === false) {
        alvo.padrao = false;
      }

      enviarJson(res, 200, serializarEndereco(alvo), correlationId);
      return;
    }

    // =========================================================================
    // 3. CATÁLOGO PÚBLICO, IMAGENS, FRETE E CEP (8 operações)
    // =========================================================================
    if (metodo === 'GET' && caminho === '/categorias') {
      const itens = [...estado.categorias]
        .sort((a, b) => a.ordem - b.ordem || a.id.localeCompare(b.id))
        .map((cat) => ({
          ...cat,
          subcategorias: [...cat.subcategorias].sort(
            (a, b) => a.ordem - b.ordem || a.id.localeCompare(b.id),
          ),
        }));
      enviarJson(res, 200, { itens }, correlationId);
      return;
    }

    if (metodo === 'GET' && caminho === '/produtos') {
      const busca = url.searchParams.get('busca') ?? '';
      const categoriaId = url.searchParams.get('categoriaId');
      const marca = url.searchParams.get('marca');
      const precoMinRaw = url.searchParams.get('precoMinCentavos');
      const precoMaxRaw = url.searchParams.get('precoMaxCentavos');
      const notaMinRaw = url.searchParams.get('notaMinima');
      const emEstoqueRaw = url.searchParams.get('emEstoque');
      const ordenacao = url.searchParams.get('ordenacao') ?? 'RELEVANCIA';
      const pageRaw = url.searchParams.get('page');
      const sizeRaw = url.searchParams.get('size');

      const erros = [];
      if (busca.length > 200) {
        erros.push({ campo: 'busca', mensagem: 'Termo de busca excede 200 caracteres.' });
      }
      if (categoriaId && !UUID_REGEX.test(categoriaId)) {
        erros.push({ campo: 'categoriaId', mensagem: 'categoriaId deve ser um UUID válido.' });
      }
      if (!ORDENACOES_VALIDAS.has(ordenacao)) {
        erros.push({ campo: 'ordenacao', mensagem: 'Critério de ordenação inválido.' });
      }

      const page = pageRaw === null ? 1 : Number(pageRaw);
      const size = sizeRaw === null ? 20 : Number(sizeRaw);
      if (!Number.isInteger(page) || page < 1) {
        erros.push({ campo: 'page', mensagem: 'page deve ser inteiro maior ou igual a 1.' });
      }
      if (!Number.isInteger(size) || size < 1 || size > 50) {
        erros.push({ campo: 'size', mensagem: 'size deve ser inteiro entre 1 e 50.' });
      }

      const precoMin = precoMinRaw === null ? null : Number(precoMinRaw);
      const precoMax = precoMaxRaw === null ? null : Number(precoMaxRaw);
      const notaMin = notaMinRaw === null ? null : Number(notaMinRaw);

      if (precoMin !== null && (!Number.isInteger(precoMin) || precoMin < 0)) {
        erros.push({ campo: 'precoMinCentavos', mensagem: 'Preço mínimo inválido.' });
      }
      if (precoMax !== null && (!Number.isInteger(precoMax) || precoMax < 0)) {
        erros.push({ campo: 'precoMaxCentavos', mensagem: 'Preço máximo inválido.' });
      }
      if (notaMin !== null && (!Number.isFinite(notaMin) || notaMin < 1 || notaMin > 5)) {
        erros.push({ campo: 'notaMinima', mensagem: 'Nota mínima deve estar entre 1 e 5.' });
      }

      if (erros.length > 0) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Parâmetros de busca inválidos',
          detail: 'Verifique os filtros enviados na consulta.',
          instance,
          correlationId,
          erros,
        });
        return;
      }

      const agoraMs = Date.now();
      const filtrados = estado.produtos
        .filter((p) => p.ativo)
        .map((p) => ({ raw: p, resumo: serializarProdutoResumo(estado, p, agoraMs) }))
        .filter(({ raw, resumo }) => {
          if (busca && !correspondeBusca(raw, busca)) return false;
          if (categoriaId && raw.categoriaId !== categoriaId && raw.subcategoriaId !== categoriaId) {
            return false;
          }
          if (marca && raw.marca.toLowerCase() !== marca.toLowerCase()) return false;
          if (precoMin !== null && resumo.precoAtualCentavos < precoMin) return false;
          if (precoMax !== null && resumo.precoAtualCentavos > precoMax) return false;
          if (notaMin !== null && (resumo.notaMedia === null || resumo.notaMedia < notaMin)) {
            return false;
          }
          if (emEstoqueRaw === 'true' && !resumo.emEstoque) return false;
          return true;
        });

      filtrados.sort((a, b) => {
        switch (ordenacao) {
          case 'MENOR_PRECO':
            return (
              a.resumo.precoAtualCentavos - b.resumo.precoAtualCentavos ||
              a.raw.id.localeCompare(b.raw.id)
            );
          case 'MAIOR_PRECO':
            return (
              b.resumo.precoAtualCentavos - a.resumo.precoAtualCentavos ||
              a.raw.id.localeCompare(b.raw.id)
            );
          case 'MAIS_BEM_AVALIADOS':
            return (
              (b.resumo.notaMedia ?? 0) - (a.resumo.notaMedia ?? 0) ||
              b.resumo.totalAvaliacoes - a.resumo.totalAvaliacoes ||
              a.raw.id.localeCompare(b.raw.id)
            );
          case 'NOVIDADES':
            return (
              Date.parse(b.raw.criadoEm) - Date.parse(a.raw.criadoEm) ||
              a.raw.id.localeCompare(b.raw.id)
            );
          default:
            return a.raw.id.localeCompare(b.raw.id);
        }
      });

      const total = filtrados.length;
      const inicio = (page - 1) * size;
      const itens = filtrados.slice(inicio, inicio + size).map((item) => item.resumo);
      const sugestoes =
        total === 0 && busca.trim().length > 0 ? ['Notebook', 'Monitor', 'Fone Bluetooth'] : [];

      enviarJson(res, 200, { itens, page, size, total, sugestoes }, correlationId);
      return;
    }

    if (metodo === 'GET' && caminho === '/produtos/comparacao') {
      const todosIds = url.searchParams
        .getAll('ids')
        .flatMap((valor) => valor.split(','))
        .map((id) => id.trim())
        .filter(Boolean);

      if (todosIds.length < 2 || todosIds.length > 4 || todosIds.some((id) => !UUID_REGEX.test(id))) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Lista de produtos inválida',
          detail: 'Informe entre 2 e 4 identificadores UUID de Produtos para comparação.',
          instance,
          correlationId,
          erros: [{ campo: 'ids', mensagem: 'Informe de 2 a 4 UUIDs válidos.' }],
        });
        return;
      }

      const agoraMs = Date.now();
      const ativos = [];
      const indisponiveis = [];

      for (const id of todosIds) {
        const produto = estado.produtos.find((p) => p.id === id);
        if (!produto || !produto.ativo) {
          indisponiveis.push(id);
        } else {
          ativos.push(produto);
        }
      }

      const categoriasDistintas = new Set(ativos.map((p) => p.categoriaId));
      if (categoriasDistintas.size > 1) {
        enviarProblema(res, {
          status: 422,
          codigo: 'CATEGORIAS_DIFERENTES',
          title: 'Categorias diferentes',
          detail: 'Todos os Produtos comparados devem pertencer à mesma Categoria.',
          instance,
          correlationId,
        });
        return;
      }

      const referencia =
        ativos[0] ?? estado.produtos.find((p) => p.id === todosIds[0]) ?? estado.produtos[0];

      enviarJson(
        res,
        200,
        {
          categoriaId: referencia.categoriaId,
          categoriaNome: referencia.categoriaNome,
          produtos: ativos.map((p) => serializarProdutoDetalhe(estado, p, agoraMs)),
          indisponiveis,
        },
        correlationId,
      );
      return;
    }

    const matchAvaliacoes = caminho.match(/^\/produtos\/([^/]+)\/avaliacoes$/);
    if (metodo === 'GET' && matchAvaliacoes) {
      const produtoId = decodeURIComponent(matchAvaliacoes[1]);
      const pageRaw = url.searchParams.get('page');
      const sizeRaw = url.searchParams.get('size');
      const page = pageRaw === null ? 1 : Number(pageRaw);
      const size = sizeRaw === null ? 20 : Number(sizeRaw);

      if (
        !UUID_REGEX.test(produtoId) ||
        !Number.isInteger(page) ||
        page < 1 ||
        !Number.isInteger(size) ||
        size < 1 ||
        size > 50
      ) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Parâmetros inválidos',
          detail: 'Verifique produtoId, page e size informados.',
          instance,
          correlationId,
        });
        return;
      }

      const produto = estado.produtos.find((p) => p.id === produtoId && p.ativo);
      if (!produto) {
        enviarProblema(res, {
          status: 404,
          codigo: 'RECURSO_NAO_ENCONTRADO',
          title: 'Produto não encontrado',
          detail: 'Produto não encontrado ou indisponível.',
          instance,
          correlationId,
        });
        return;
      }

      const visiveis = estado.avaliacoes
        .filter((a) => a.produtoId === produtoId && !a.oculta)
        .sort((a, b) => Date.parse(b.criadoEm) - Date.parse(a.criadoEm));

      const inicio = (page - 1) * size;
      const itens = visiveis.slice(inicio, inicio + size).map((a) => ({
        id: a.id,
        autorNome: a.autorNome,
        nota: a.nota,
        comentario: a.comentario,
        criadoEm: a.criadoEm,
        atualizadoEm: a.atualizadoEm,
      }));

      enviarJson(
        res,
        200,
        { itens, page, size, total: visiveis.length },
        correlationId,
      );
      return;
    }

    const matchProdutoSlug = caminho.match(/^\/produtos\/([^/]+)$/);
    if (metodo === 'GET' && matchProdutoSlug) {
      const slug = decodeURIComponent(matchProdutoSlug[1]);
      if (!SLUG_REGEX.test(slug) || slug.length > 220) {
        enviarProblema(res, {
          status: 404,
          codigo: 'PRODUTO_INDISPONIVEL',
          title: 'Produto indisponível',
          detail: 'Produto não encontrado ou desativado.',
          instance,
          correlationId,
        });
        return;
      }

      const produto = estado.produtos.find((p) => p.slug === slug && p.ativo);
      if (!produto) {
        enviarProblema(res, {
          status: 404,
          codigo: 'PRODUTO_INDISPONIVEL',
          title: 'Produto indisponível',
          detail: 'Produto não encontrado ou desativado.',
          instance,
          correlationId,
        });
        return;
      }

      enviarJson(res, 200, serializarProdutoDetalhe(estado, produto, Date.now()), correlationId);
      return;
    }

    const matchImagem = caminho.match(/^\/imagens\/([^/]+)$/);
    if (metodo === 'GET' && matchImagem) {
      const arquivo = decodeURIComponent(matchImagem[1]);
      if (!IMAGEM_REGEX.test(arquivo) || !estado.imagensDisponiveis.has(arquivo)) {
        enviarProblema(res, {
          status: 404,
          codigo: 'RECURSO_NAO_ENCONTRADO',
          title: 'Imagem não encontrada',
          detail: 'O arquivo de imagem solicitado não existe.',
          instance,
          correlationId,
        });
        return;
      }

      res.writeHead(200, {
        'Content-Type': 'image/webp',
        'Content-Length': WEBP_MINIMO_BUFFER.length,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Correlation-Id': correlationId,
      });
      res.end(WEBP_MINIMO_BUFFER);
      return;
    }

    if (metodo === 'POST' && caminho === '/frete/calcular') {
      let corpo;
      try {
        corpo = await lerCorpoJson(req);
      } catch (erro) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados inválidos',
          detail: erro.message,
          instance,
          correlationId,
        });
        return;
      }

      const extras = camposExtrasInvalidos(corpo, new Set(['cep', 'itens', 'cupomCodigo']));
      const erros = [];
      if (extras.length > 0) {
        erros.push({ campo: extras[0], mensagem: `Campo não permitido: ${extras[0]}.` });
      }
      if (typeof corpo?.cep !== 'string' || !CEP_REGEX.test(corpo.cep)) {
        erros.push({ campo: 'cep', mensagem: 'CEP deve conter exatamente 8 dígitos.' });
      }
      if (!Array.isArray(corpo?.itens) || corpo.itens.length < 1 || corpo.itens.length > 50) {
        erros.push({ campo: 'itens', mensagem: 'Informe entre 1 e 50 itens para cálculo.' });
      } else {
        corpo.itens.forEach((item, idx) => {
          const itemExtras = camposExtrasInvalidos(item, new Set(['produtoId', 'quantidade']));
          if (itemExtras.length > 0) {
            erros.push({ campo: `itens.${idx}`, mensagem: `Campo não permitido: ${itemExtras[0]}.` });
          }
          if (typeof item?.produtoId !== 'string' || !UUID_REGEX.test(item.produtoId)) {
            erros.push({ campo: `itens.${idx}.produtoId`, mensagem: 'produtoId inválido.' });
          }
          if (!Number.isInteger(item?.quantidade) || item.quantidade < 1 || item.quantidade > 50) {
            erros.push({ campo: `itens.${idx}.quantidade`, mensagem: 'Quantidade deve estar entre 1 e 50.' });
          }
        });
      }

      if (erros.length > 0) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'Dados para cálculo de frete inválidos',
          detail: 'Corrija o CEP e os itens informados.',
          instance,
          correlationId,
          erros,
        });
        return;
      }

      const agoraMs = Date.now();
      let subtotalCentavos = 0;
      let subtotalSemPromocaoCentavos = 0;
      let pesoTotalGramas = 0;

      for (const item of corpo.itens) {
        const produto = estado.produtos.find((p) => p.id === item.produtoId && p.ativo);
        if (!produto) {
          enviarProblema(res, {
            status: 404,
            codigo: 'RECURSO_NAO_ENCONTRADO',
            title: 'Produto não encontrado',
            detail: `Produto ${item.produtoId} não encontrado ou desativado.`,
            instance,
            correlationId,
          });
          return;
        }
        const promocaoVigente = obterPromocaoVigente(produto, agoraMs);
        const precoVigente = promocaoVigente
          ? promocaoVigente.precoPromocionalCentavos
          : produto.precoOriginalCentavos;
        const linhaTotal = precoVigente * item.quantidade;
        subtotalCentavos += linhaTotal;
        if (!promocaoVigente) {
          subtotalSemPromocaoCentavos += linhaTotal;
        }
        pesoTotalGramas += produto.pesoGramas * item.quantidade;
      }

      let descontoCentavos = 0;
      if (corpo.cupomCodigo !== undefined) {
        const codigoNorm = String(corpo.cupomCodigo).trim().toUpperCase();
        const cupom = estado.cupons.find((c) => c.codigo === codigoNorm);
        const validoTempo =
          cupom &&
          cupom.ativo &&
          agoraMs >= Date.parse(cupom.inicioEm) &&
          agoraMs <= Date.parse(cupom.fimEm);

        if (!validoTempo) {
          enviarProblema(res, {
            status: 422,
            codigo: 'CUPOM_INVALIDO',
            title: 'Cupom inválido',
            detail: 'O cupom informado não existe, está inativo ou expirou.',
            instance,
            correlationId,
          });
          return;
        }

        if (cupom.valorMinimoCentavos !== null && subtotalCentavos < cupom.valorMinimoCentavos) {
          enviarProblema(res, {
            status: 422,
            codigo: 'CUPOM_INVALIDO',
            title: 'Valor mínimo não atingido',
            detail: 'O subtotal não atinge o valor mínimo exigido pelo cupom.',
            instance,
            correlationId,
          });
          return;
        }

        const baseElegivel = cupom.acumulavelComPromocao
          ? subtotalCentavos
          : subtotalSemPromocaoCentavos;

        if (baseElegivel <= 0) {
          enviarProblema(res, {
            status: 422,
            codigo: 'CUPOM_INVALIDO',
            title: 'Cupom não aplicável',
            detail: 'Este cupom não acumula com itens em promoção.',
            instance,
            correlationId,
          });
          return;
        }

        if (cupom.tipo === 'VALOR_FIXO') {
          descontoCentavos = Math.min(cupom.valorCentavos, baseElegivel);
        } else {
          let calculado = arredondarHalfEven(baseElegivel * cupom.percentual, 100);
          if (cupom.tetoDescontoCentavos !== null) {
            calculado = Math.min(calculado, cupom.tetoDescontoCentavos);
          }
          descontoCentavos = Math.min(calculado, baseElegivel);
        }
      }

      const subtotalComDesconto = Math.max(0, subtotalCentavos - descontoCentavos);
      const regiaoFreteDigito = corpo.cep[0];
      const regiao = REGIOES_FRETE_INICIAIS[regiaoFreteDigito];
      const faixa =
        regiao.faixas.find(
          (f) =>
            pesoTotalGramas >= f.pesoMinGramas &&
            (f.pesoMaxGramas === null || pesoTotalGramas < f.pesoMaxGramas),
        ) ?? regiao.faixas[regiao.faixas.length - 1];

      const limiteFreteGratis = CONFIGURACAO_LOJA_INICIAL.freteGratisAcimaDeCentavos;
      const freteGratis = subtotalComDesconto > limiteFreteGratis;
      const valorCentavos = freteGratis ? 0 : faixa.valorCentavos;
      const faltaParaFreteGratisCentavos = freteGratis
        ? 0
        : limiteFreteGratis + 1 - subtotalComDesconto;

      enviarJson(
        res,
        200,
        {
          cep: corpo.cep,
          regiaoFreteDigito,
          pesoTotalGramas,
          valorCentavos,
          freteGratis,
          prazoEntregaDiasUteis: regiao.prazoEntregaDiasUteis,
          faltaParaFreteGratisCentavos,
        },
        correlationId,
      );
      return;
    }

    const matchCep = caminho.match(/^\/cep\/([^/]+)$/);
    if (metodo === 'GET' && matchCep) {
      const cep = decodeURIComponent(matchCep[1]);
      if (!CEP_REGEX.test(cep)) {
        enviarProblema(res, {
          status: 400,
          codigo: 'VALIDACAO_ENTRADA',
          title: 'CEP inválido',
          detail: 'Informe um CEP com exatamente 8 dígitos numéricos.',
          instance,
          correlationId,
          erros: [{ campo: 'cep', mensagem: 'CEP deve conter 8 dígitos.' }],
        });
        return;
      }

      if (cep === '88888888') {
        enviarProblema(res, {
          status: 503,
          codigo: 'SERVICO_CEP_INDISPONIVEL',
          title: 'Serviço de CEP indisponível',
          detail: 'Não foi possível consultar o CEP agora. Preencha o endereço manualmente.',
          instance,
          correlationId,
        });
        return;
      }

      const dadosCep = CEPS_CONHECIDOS[cep];
      if (!dadosCep) {
        enviarProblema(res, {
          status: 404,
          codigo: 'RECURSO_NAO_ENCONTRADO',
          title: 'CEP não encontrado',
          detail: 'CEP não encontrado na base. Preencha o endereço manualmente.',
          instance,
          correlationId,
        });
        return;
      }

      enviarJson(res, 200, dadosCep, correlationId);
      return;
    }

    enviarProblema(res, {
      status: 404,
      codigo: 'RECURSO_NAO_ENCONTRADO',
      title: 'Rota não encontrada no stub',
      detail: `Operação ${metodo} ${instance} não implementada no stub do Marco 1.`,
      instance,
      correlationId,
    });
  }

  const servidor = http.createServer((req, res) => {
    void tratarRequisicao(req, res).catch((erro) => {
      const correlationId = resolverCorrelationId(req);
      if (!res.headersSent) {
        enviarProblema(res, {
          status: 500,
          codigo: 'ERRO_INTERNO',
          title: 'Erro interno no stub',
          detail: erro instanceof Error ? erro.message : 'Erro inesperado.',
          instance: req.url ?? '/',
          correlationId,
        });
      }
    });
  });

  return {
    servidor,
    obterEstado: () => estado,
    obterEstadoEstoque: () => obterEstadoEstoque(estado),
    resetarEstado() {
      estado = inicializarEstadoStub();
    },
    iniciar(port = opcoes.port ?? 4011, host = opcoes.host ?? '127.0.0.1') {
      return new Promise((resolve, reject) => {
        servidor.once('error', reject);
        servidor.listen(port, host, () => {
          servidor.off('error', reject);
          resolve(servidor.address());
        });
      });
    },
    encerrar() {
      return new Promise((resolve, reject) => {
        servidor.close((erro) => (erro ? reject(erro) : resolve()));
      });
    },
  };
}

function iniciarPrismProxy({ upstreamUrl, prismHost, prismPort }) {
  const raizRepo = path.resolve(import.meta.dirname, '..', '..', '..', '..');
  const openapiPath = path.join(raizRepo, 'packages', 'contrato', 'openapi.yaml');
  const prismEntrypoint = path.join(
    raizRepo,
    'packages',
    'contrato',
    'node_modules',
    '@stoplight',
    'prism-cli',
    'dist',
    'index.js',
  );

  const prismArgs = [
    'proxy',
    openapiPath,
    upstreamUrl,
    '-h',
    prismHost,
    '-p',
    String(prismPort),
    '--errors',
  ];

  if (fs.existsSync(prismEntrypoint)) {
    return spawn(process.execPath, [prismEntrypoint, ...prismArgs], {
      cwd: raizRepo,
      stdio: 'inherit',
    });
  }

  return spawn('pnpm', ['--filter', '@loja/contrato', 'exec', 'prism', ...prismArgs], {
    cwd: raizRepo,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
}

function obterPortaLivre(host) {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.once('error', reject);
    srv.listen(0, host, () => {
      const addr = srv.address();
      const porta = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((erro) => (erro ? reject(erro) : resolve(porta)));
    });
  });
}

const RE_UPLOAD_IMAGEM_PRODUTO = /^(?:\/v1)?\/admin\/produtos\/[^/]+\/imagens$/;

function criarProxyPrismComBypassSse({ prismHost, obterPortaPrism, stubHost, stubPort, respostas409Pedidos }) {
  return http.createServer((req, res) => {
    const metodo = (req.method ?? 'GET').toUpperCase();
    const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    const ehSse = metodo === 'GET' && (pathname === '/notificacoes/stream' || pathname === '/v1/notificacoes/stream');
    // TODO(DEF-08): encaminhar POST multipart de imagens de produto direto ao stub porque o Prism proxy corrompe bytes > 0x7F (PNG/JPEG) no corpo multipart; remover quando o Prism preservar payloads binários.
    const ehUploadImagemMultipart = metodo === 'POST' && RE_UPLOAD_IMAGEM_PRODUTO.test(pathname);
    const bypassPrism = ehSse || ehUploadImagemMultipart;
    const ehPostPedidosP43 = metodo === 'POST' && ehRotaPostP43(pathname);
    const hostAlvo = bypassPrism ? stubHost : prismHost;
    const portAlvo = bypassPrism ? stubPort : obterPortaPrism();
    if (!portAlvo) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 503, title: 'Service Unavailable', detail: 'Prism ainda inicializando.' }));
      return;
    }
    const headers = { ...req.headers, host: `${hostAlvo}:${portAlvo}` };
    const hdrCorr = req.headers['x-correlation-id'], valCorr = Array.isArray(hdrCorr) ? hdrCorr[0] : hdrCorr;
    const correlationIdReq = ehPostPedidosP43 ? (typeof valCorr === 'string' && UUID_REGEX.test(valCorr) ? valCorr : !valCorr ? (headers['x-correlation-id'] = randomUUID()) : null) : null;
    const upReq = http.request(
      { hostname: hostAlvo, port: portAlvo, method: req.method, path: req.url, headers },
      (upRes) => {
        if (ehPostPedidosP43 && upRes.statusCode === 500) {
          const chunks = [];
          upRes.on('data', (c) => chunks.push(c));
          upRes.on('error', () => { if (!res.writableEnded) res.destroy(); });
          upRes.on('end', () => {
            const corpoPrism = Buffer.concat(chunks), corrResp = Array.isArray(upRes.headers['x-correlation-id']) ? upRes.headers['x-correlation-id'][0] : upRes.headers['x-correlation-id'];
            // TODO(P-43): remover quando openapi.yaml trocar oneOf por anyOf em 409
            const r409 = corpoPrism.toString('utf8').includes('must match exactly one schema in oneOf') ? (consumir409(respostas409Pedidos, corrResp) ?? consumir409(respostas409Pedidos, correlationIdReq)) : null;
            if (r409) { res.writeHead(r409.status, r409.headers); res.end(r409.corpoSerializado); return; }
            consumir409(respostas409Pedidos, corrResp ?? correlationIdReq);
            res.writeHead(upRes.statusCode ?? 500, upRes.headers); res.end(corpoPrism);
          });
          return;
        }
        if (ehPostPedidosP43 && correlationIdReq) respostas409Pedidos?.delete(correlationIdReq);
        res.writeHead(upRes.statusCode ?? 502, upRes.headers);
        if (ehSse) res.flushHeaders?.();
        upRes.on('error', () => {
          if (!res.writableEnded) res.destroy();
        });
        upRes.pipe(res);
      },
    );
    upReq.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 502, title: 'Bad Gateway', detail: 'Upstream indisponível.' }));
      } else if (!res.writableEnded) {
        res.destroy();
      }
    });
    if (ehSse) {
      const abortar = () => {
        if (!upReq.destroyed) upReq.destroy();
      };
      req.on('close', abortar);
      res.on('close', abortar);
      upReq.end();
      return;
    }
    res.on('close', () => {
      if (!res.writableEnded && !upReq.destroyed) upReq.destroy();
    });
    req.pipe(upReq);
  });
}

const ehExecucaoDireta =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (ehExecucaoDireta) {
  const stubHost = process.env.STUB_API_HOST || '127.0.0.1';
  const stubPort = Number(process.env.STUB_API_PORT || '4011');
  const comPrism = process.argv.includes('--prism') || process.env.STUB_WITH_PRISM === '1';
  const prismHost = process.env.PRISM_HOST || '127.0.0.1';
  const prismPort = Number(process.env.PRISM_PORT || '4010');

  const respostas409Pedidos = new Map();
  const instancia = criarServidorStub({ host: stubHost, port: stubPort, respostas409Pedidos });
  await instancia.iniciar(stubPort, stubHost);
  const upstreamUrl = `http://${stubHost}:${stubPort}`;
  console.log(`[stub-api] Marco 1 stateful ativo em ${upstreamUrl} (reset: POST ${upstreamUrl}/__reset)`);

  let processoPrism = null;
  let proxyFrontal = null;
  let encerrando = false;
  const fecharServidores = () => {
    const fecharProxy = proxyFrontal
      ? new Promise((resolve) => {
          proxyFrontal.close(() => resolve());
          proxyFrontal.closeAllConnections?.();
        })
      : Promise.resolve();
    instancia.servidor.closeAllConnections?.();
    return Promise.allSettled([fecharProxy, instancia.encerrar()]);
  };

  if (comPrism) {
    let portaPrismInterna = 0;
    proxyFrontal = criarProxyPrismComBypassSse({
      prismHost,
      obterPortaPrism: () => portaPrismInterna,
      stubHost,
      stubPort,
      respostas409Pedidos,
    });
    await new Promise((resolve, reject) => {
      proxyFrontal.once('error', reject);
      proxyFrontal.listen(prismPort, prismHost, () => {
        proxyFrontal.off('error', reject);
        resolve();
      });
    });
    portaPrismInterna = await obterPortaLivre(prismHost);
    console.log(
      `[stub-api] Proxy público http://${prismHost}:${prismPort} (REST -> Prism --errors :${portaPrismInterna}, SSE -> ${upstreamUrl})`,
    );
    processoPrism = iniciarPrismProxy({ upstreamUrl, prismHost, prismPort: portaPrismInterna });
    processoPrism.on('exit', (codigo) => {
      if (encerrando) return;
      encerrando = true;
      void fecharServidores().finally(() => {
        process.exit(codigo ?? 0);
      });
    });
  }

  const encerrarTudo = () => {
    if (encerrando) return;
    encerrando = true;
    if (processoPrism && !processoPrism.killed) {
      processoPrism.kill('SIGTERM');
    }
    void fecharServidores().finally(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', encerrarTudo);
  process.on('SIGTERM', encerrarTudo);
}
