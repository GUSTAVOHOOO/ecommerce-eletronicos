// Teste de carga do gate final (D-69, RNF-DES-02 e RNF-DES-03). Como rodar: README.md.
import { check, fail, sleep } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { Counter } from 'k6/metrics';

const API = `${__ENV.BASE_URL}/v1`;
const CUPOM = __ENV.CUPOM_CODIGO || 'FIXO50';
const CLIENTES = Number(__ENV.CARGA_CLIENTES || 40);
const TERMOS = ['eletrônico', 'ELETRÔNICO', 'portátil', 'sem fio', 'áudio', 'notebook', 'notbook'];

const erros5xx = new Counter('respostas_5xx');
const pedidosCriados = new Counter('pedidos_criados');

const leitura = (nome) => `http_req_duration{name:${nome}}`;

export const options = {
  // 20 usuários virtuais no total (D-69).
  scenarios: {
    leitura: { executor: 'constant-vus', exec: 'lerCatalogo', vus: 15, duration: '2m' },
    pedido: { executor: 'constant-vus', exec: 'criarPedido', vus: 5, duration: '2m' },
  },
  thresholds: {
    [leitura('listagem')]: ['p(95)<300'],
    [leitura('busca')]: ['p(95)<300'],
    [leitura('detalhe')]: ['p(95)<300'],
    [leitura('criar_pedido')]: ['p(95)<800'],
    respostas_5xx: ['count==0'],
    pedidos_criados: ['count>0'],
    checks: ['rate>0.99'],
  },
};

const sortear = (itens) => itens[Math.floor(Math.random() * itens.length)];

function uuidV4() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const n = Math.floor(Math.random() * 16);
    return (c === 'x' ? n : (n & 3) | 8).toString(16);
  });
}

// Imita o BFF: segredo compartilhado e um IP de origem por usuário virtual.
function chamar(metodo, caminho, nome, { corpo, token, cabecalhos } = {}) {
  const vu = exec.vu.idInTest || 0;
  const resposta = http.request(metodo, `${API}${caminho}`, corpo ? JSON.stringify(corpo) : null, {
    headers: {
      'content-type': 'application/json',
      'x-bff-proxy-secret': __ENV.BFF_PROXY_SHARED_SECRET,
      'x-forwarded-for': `10.20.${Math.floor(vu / 250)}.${(vu % 250) + 1}`,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...cabecalhos,
    },
    tags: { name: nome },
  });
  if (resposta.status >= 500) erros5xx.add(1);
  return resposta;
}

function esperar(resposta, status, nome) {
  return check(resposta, { [`${nome} responde ${status}`]: (r) => r.status === status });
}

export function setup() {
  for (const nome of ['BASE_URL', 'BFF_PROXY_SHARED_SECRET', 'CARGA_CLIENTE_SENHA']) {
    if (!__ENV[nome]) fail(`Variável ausente: ${nome}`);
  }
  const categorias = chamar('GET', '/categorias', 'preparo');
  const produtos = chamar('GET', '/produtos?emEstoque=true&ordenacao=NOVIDADES&size=50', 'preparo');
  if (categorias.status !== 200 || produtos.status !== 200) fail('API indisponível no preparo.');
  const dados = {
    categorias: categorias.json('itens').flatMap((c) => c.subcategorias.map((s) => s.id)),
    produtos: produtos.json('itens').map((p) => ({ id: p.id, slug: p.slug })),
  };
  if (dados.produtos.length < 3) fail('Rode o seed de carga antes do teste.');
  return dados;
}

export function lerCatalogo(dados) {
  const pagina = 1 + Math.floor(Math.random() * 5);
  const lista = chamar('GET', `/produtos?categoriaId=${sortear(dados.categorias)}&page=${pagina}`, 'listagem');
  esperar(lista, 200, 'listagem');
  const busca = chamar('GET', `/produtos?busca=${encodeURIComponent(sortear(TERMOS))}`, 'busca');
  esperar(busca, 200, 'busca');
  const itens = lista.status === 200 && lista.json('itens').length ? lista.json('itens') : dados.produtos;
  esperar(chamar('GET', `/produtos/${sortear(itens).slug}`, 'detalhe'), 200, 'detalhe');
  // Três leituras por segundo, abaixo do limite de 300 por minuto por origem.
  sleep(1);
}

// Estado do usuário virtual: um login e um Cliente de carga por VU.
let cliente;

function entrar() {
  const n = ((exec.vu.idInTest - 1) % CLIENTES) + 1;
  const email = `carga-cliente-${String(n).padStart(3, '0')}@carga.loja-eletronicos.test`;
  const login = chamar('POST', '/auth/login', 'login', {
    corpo: { email, senha: __ENV.CARGA_CLIENTE_SENHA },
  });
  if (!esperar(login, 200, 'login')) return undefined;
  const token = login.json('accessToken');
  const enderecos = chamar('GET', '/conta/enderecos', 'enderecos', { token });
  if (!esperar(enderecos, 200, 'enderecos')) return undefined;
  // Sobras de uma rodada interrompida estourariam o limite de unidades por Produto.
  const carrinho = chamar('GET', '/carrinho', 'carrinho', { token });
  if (!esperar(carrinho, 200, 'carrinho')) return undefined;
  for (const item of carrinho.json('itens')) {
    chamar('DELETE', `/carrinho/itens/${item.produtoId}`, 'remover_item', { token });
  }
  return { token, enderecoEntregaId: enderecos.json('itens.0.id') };
}

function cancelar(pedidoId, token) {
  const resposta = chamar('POST', `/pedidos/${pedidoId}/cancelamento`, 'cancelar_pedido', { token });
  esperar(resposta, 200, 'cancelamento');
}

export function criarPedido(dados) {
  cliente = cliente || entrar();
  if (!cliente) return sleep(5);
  const { token, enderecoEntregaId } = cliente;
  // RNF-DES-03: três itens distintos e Cupom; o deslocamento por VU reduz a disputa de Estoque.
  const inicio = (exec.vu.idInTest * 3 + exec.vu.iterationInScenario * 3) % dados.produtos.length;
  const escolhidos = [0, 1, 2].map((i) => dados.produtos[(inicio + i) % dados.produtos.length]);
  for (const produto of escolhidos) {
    const corpo = { produtoId: produto.id, quantidade: 1 };
    esperar(chamar('POST', '/carrinho/itens', 'adicionar_item', { token, corpo }), 200, 'carrinho');
  }
  const entrada = { enderecoEntregaId, formaPagamento: 'PIX', parcelas: 1, cupomCodigo: CUPOM };
  const revisao = chamar('POST', '/pedidos/revisao', 'revisao', { token, corpo: entrada });
  if (esperar(revisao, 200, 'revisao')) {
    const pedido = chamar('POST', '/pedidos', 'criar_pedido', {
      token,
      corpo: { ...entrada, revisaoHash: revisao.json('revisaoHash') },
      cabecalhos: { 'idempotency-key': uuidV4() },
    });
    if (esperar(pedido, 201, 'criar pedido')) {
      pedidosCriados.add(1);
      // Evita o limite de três Pedidos aguardando pagamento (RN-PED-04).
      cancelar(pedido.json('id'), token);
    } else {
      cliente = undefined; // Os itens ficaram no Carrinho: o novo login o limpa.
    }
  } else if (revisao.status === 409 && revisao.json('codigo') === 'LIMITE_PEDIDOS_PENDENTES') {
    for (const pendente of revisao.json('pedidosPendentes')) cancelar(pendente.id, token);
  } else {
    cliente = undefined; // Refaz o login e limpa o Carrinho.
  }
  // Seis requisições a cada 2 s ou mais: abaixo do limite de 300 por minuto por usuário.
  sleep(2);
}
