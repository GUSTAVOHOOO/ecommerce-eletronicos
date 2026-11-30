import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { requisitarApi, requisitarBinarioApi, type CaminhoContrato } from '@/lib/api';
import { ApiError, ehApiError } from '@/lib/api-error';

const env = vi.hoisted(() => ({
  API_BASE_URL: 'http://api.test/v1',
  BFF_PROXY_SHARED_SECRET: 'segredo-proxy-bff-super-confidencial-123456',
  BFF_TRUST_INGRESS_CLIENT_IP: false,
}));

vi.mock('@/lib/env', () => ({ obterEnv: () => env }));

const opcoes = {
  metodo: 'get' as const,
  caminho: '/produtos' as CaminhoContrato,
  cache: 'force-cache' as const,
};

const fetchMock = vi.fn();

beforeEach(() => {
  env.API_BASE_URL = 'http://api.test/v1';
  env.BFF_TRUST_INGRESS_CLIENT_IP = false;
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('transporte da API — respostas de sucesso', () => {
  it('retorna payload tipado e metadados em 200 OK', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ itens: [{ id: 'p-1', nome: 'Teclado Mecânico' }], total: 1 }), {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'x-correlation-id': 'corr-resposta-200',
        },
      }),
    );

    const resultado = await requisitarApi({
      metodo: 'get',
      caminho: '/produtos',
      cache: 'no-store',
    });

    expect(resultado).toEqual({
      dados: { itens: [{ id: 'p-1', nome: 'Teclado Mecânico' }], total: 1 },
      status: 200,
      correlationId: 'corr-resposta-200',
    });
    const [, init] = fetchMock.mock.calls[0]!;
    expect(init.method).toBe('GET');
    expect(init.cache).toBe('no-store');
    expect(init.body).toBeUndefined();
    expect(init.headers.has('content-type')).toBe(false);
    expect(init.headers.get('accept')).toBe('application/json');
  });

  it('envia corpo JSON serializado e trata 201 Created', async () => {
    const enderecoEntrada = {
      apelido: 'Casa',
      destinatario: 'Ana Silva',
      cep: '01310100',
      logradouro: 'Av. Paulista',
      numero: '1000',
      complemento: null,
      bairro: 'Bela Vista',
      cidade: 'São Paulo',
      uf: 'SP' as const,
      padrao: true,
    };
    const enderecoCriado = {
      id: '11111111-1111-4111-8111-111111111111',
      ...enderecoEntrada,
      regiaoFreteDigito: '0',
    };

    fetchMock.mockResolvedValue(
      new Response(JSON.stringify(enderecoCriado), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const resultado = await requisitarApi({
      metodo: 'post',
      caminho: '/conta/enderecos',
      corpo: enderecoEntrada,
      tokenAcesso: 'token-jwt-valido',
      correlationId: 'corr-201',
      cache: 'no-store',
    });

    expect(resultado).toEqual({
      dados: enderecoCriado,
      status: 201,
      correlationId: 'corr-201',
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://api.test/v1/conta/enderecos');
    expect(init.method).toBe('POST');
    expect(init.headers.get('content-type')).toBe('application/json');
    expect(init.body).toBe(JSON.stringify(enderecoEntrada));
  });

  it('preserva o JSON contratual em 202', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ mensagem: 'Solicitação recebida.' }), { status: 202 }),
    );
    const resultado = await requisitarApi({
      metodo: 'post',
      caminho: '/auth/recuperacao-senha',
      corpo: { email: 'ana@example.test' },
      cache: 'no-store',
    });
    expect(resultado.dados.mensagem).toBe('Solicitação recebida.');
    expect(resultado.status).toBe(202);
  });

  it('mantém cache explícito, URL interna e correlationId em 204', async () => {
    fetchMock.mockResolvedValue(
      new Response(null, { status: 204, headers: { 'x-correlation-id': 'retorno' } }),
    );
    const resultado = await requisitarApi({
      ...opcoes,
      consulta: { q: 'a b' },
      correlationId: 'origem',
    });
    expect(resultado).toEqual({ dados: undefined, status: 204, correlationId: 'retorno' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://api.test/v1/produtos?q=a+b');
    expect(init.cache).toBe('force-cache');
    expect(init.headers.get('x-correlation-id')).toBe('origem');
    expect(init.redirect).toBe('error');
  });

  it('trata 204 No Content em DELETE com parâmetro de caminho sem ler corpo', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    const resultado = await requisitarApi({
      metodo: 'delete',
      caminho: '/conta/enderecos/{enderecoId}',
      parametrosCaminho: { enderecoId: 'end/123?x=1' },
      tokenAcesso: 'jwt-delete',
      correlationId: 'corr-delete',
      cache: 'no-store',
    });

    expect(resultado).toEqual({
      dados: undefined,
      status: 204,
      correlationId: 'corr-delete',
    });
    expect(fetchMock.mock.calls[0]![0]).toBe('http://api.test/v1/conta/enderecos/end%2F123%3Fx%3D1');
  });
});

describe('transporte da API — URL, cache e propagação de cabeçalhos', () => {
  it('normaliza barras finais da API_BASE_URL e omite parâmetros de consulta undefined', async () => {
    env.API_BASE_URL = 'http://api.test/v1///';
    fetchMock.mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));

    await requisitarApi({
      metodo: 'get',
      caminho: '/produtos',
      consulta: { busca: undefined, pagina: 2, emPromocao: true },
      next: { revalidate: 60, tags: ['catalogo'] },
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://api.test/v1/produtos?pagina=2&emPromocao=true');
    expect(init.cache).toBeUndefined();
    expect(init.next).toEqual({ revalidate: 60, tags: ['catalogo'] });
  });

  it('não anexa interrogação quando todos os parâmetros de consulta são undefined', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));

    await requisitarApi({
      metodo: 'get',
      caminho: '/produtos',
      consulta: { busca: undefined },
      cache: 'force-cache',
      next: { tags: ['produtos'] },
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://api.test/v1/produtos');
    expect(init.cache).toBe('force-cache');
    expect(init.next).toEqual({ tags: ['produtos'] });
  });

  it('propaga Authorization, X-Correlation-Id, Idempotency-Key e X-Carrinho-Id', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: 'ped-1' }), { status: 201 }));

    const resultado = await requisitarApi({
      metodo: 'post',
      caminho: '/carrinho/itens',
      corpo: { produtoId: '11111111-1111-4111-8111-111111111111', quantidade: 2 },
      tokenAcesso: 'jwt-acesso-cliente',
      idempotencyKey: '22222222-2222-4222-8222-222222222222',
      carrinhoId: '33333333-3333-4333-8333-333333333333',
      headersExtras: { 'X-Origem-Bff': 'vitrine' },
      cache: 'no-store',
    });

    const [, init] = fetchMock.mock.calls[0]!;
    const headers: Headers = init.headers;
    expect(headers.get('authorization')).toBe('Bearer jwt-acesso-cliente');
    expect(headers.get('idempotency-key')).toBe('22222222-2222-4222-8222-222222222222');
    expect(headers.get('x-carrinho-id')).toBe('33333333-3333-4333-8333-333333333333');
    expect(headers.get('x-origem-bff')).toBe('vitrine');

    const correlationEnviado = headers.get('x-correlation-id');
    expect(correlationEnviado).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(resultado.correlationId).toBe(correlationEnviado);
  });

  it('só encaminha um IP válido do cabeçalho dedicado com opt-in', async () => {
    fetchMock.mockImplementation(async () => new Response('{}'));
    const entrada = new Headers({
      'x-forwarded-for': '9.9.9.9',
      'x-ingress-client-ip': '2001:db8::1',
    });
    await requisitarApi({ ...opcoes, cabecalhosEntrada: entrada });
    expect(fetchMock.mock.calls[0]![1].headers.has('x-bff-proxy-secret')).toBe(false);
    env.BFF_TRUST_INGRESS_CLIENT_IP = true;
    await requisitarApi({ ...opcoes, cabecalhosEntrada: entrada });
    const headers = fetchMock.mock.calls[1]![1].headers;
    expect(headers.get('x-forwarded-for')).toBe('2001:db8::1');
    expect(headers.get('x-bff-proxy-secret')).toBe(env.BFF_PROXY_SHARED_SECRET);
    for (const ip of ['1.1.1.1, 2.2.2.2', 'invalid', '1.1.1.1:80']) {
      await requisitarApi({
        ...opcoes,
        cabecalhosEntrada: new Headers({ 'x-ingress-client-ip': ip }),
      });
      expect(fetchMock.mock.lastCall![1].headers.has('x-bff-proxy-secret')).toBe(false);
    }
  });

  it.each([
    'Authorization',
    'aUtHoRiZaTiOn',
    'Proxy-Authorization',
    'X-Forwarded-For',
    'X-Forwarded-Port',
    'X-BFF-Proxy-Secret',
    'X-Correlation-Id',
    'Idempotency-Key',
    'X-Carrinho-Id',
    'Cookie',
    'X-Ingress-Client-IP',
    'X-Api-Key',
  ])('rejeita cabeçalho protegido %s', async (nome) => {
    await expect(
      requisitarApi({ ...opcoes, headersExtras: { [nome]: 'forjado' } }),
    ).rejects.toThrow('protegido');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejeita duplicatas com caixa diferente', async () => {
    await expect(
      requisitarApi({ ...opcoes, headersExtras: { Authorization: 'um', authorization: 'dois' } }),
    ).rejects.toThrow('protegido');
  });

  it('rejeita caminhos externos ou que escapam da base e parâmetros inválidos', async () => {
    for (const caminho of [
      '//evil.test/x',
      '/../outra',
      '/./outra',
      '/%2e%2e/other',
      '/x?y',
      '/x#y',
      '/x\\y',
      'sem-barra',
      '/{id}',
    ]) {
      await expect(
        requisitarApi({ ...opcoes, caminho: caminho as CaminhoContrato }),
      ).rejects.toThrow();
    }
    for (const parametro of ['.', '..']) {
      await expect(
        requisitarApi({
          ...opcoes,
          caminho: '/{id}' as CaminhoContrato,
          parametrosCaminho: { id: parametro },
        }),
      ).rejects.toThrow('Parâmetro de caminho inválido');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('transporte da API — tratamento de erros HTTP, RFC 9457 e segurança', () => {
  it.each([
    { status: 401, codigo: 'NAO_AUTENTICADO', title: 'Não autenticado', detail: 'Sessão ausente.' },
    { status: 403, codigo: 'ACESSO_NEGADO', title: 'Acesso negado', detail: 'Permissão insuficiente.' },
    { status: 404, codigo: 'NAO_ENCONTRADO', title: 'Não encontrado', detail: 'Produto inexistente.' },
    { status: 409, codigo: 'CONFLITO', title: 'Conflito', detail: 'Limite atingido.' },
    { status: 422, codigo: 'VALIDACAO_ENTRADA', title: 'Erro semântico', detail: 'Cupom inválido.' },
    { status: 429, codigo: 'LIMITE_REQUISICOES_EXCEDIDO', title: 'Muitas requisições', detail: 'Aguarde.' },
    { status: 500, codigo: 'ERRO_INTERNO', title: 'Erro interno', detail: 'Falha inesperada.' },
    { status: 503, codigo: 'SERVICO_INDISPONIVEL', title: 'Indisponível', detail: 'Tente novamente.' },
  ])('mapeia status $status ($codigo) em ApiError preservando status real', async ({
    status,
    codigo,
    title,
    detail,
  }) => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          type: 'https://api.loja.test/erros/' + codigo,
          title,
          status: 200,
          detail,
          instance: '/v1/produtos',
          codigo,
          correlationId: 'corr-problema',
        }),
        {
          status,
          headers: {
            'content-type': 'application/problem+json',
            'retry-after': '12',
          },
        },
      ),
    );

    let capturado: unknown;
    try {
      await requisitarApi(opcoes);
    } catch (erro) {
      capturado = erro;
    }

    expect(ehApiError(capturado)).toBe(true);
    expect(capturado).toMatchObject({
      status,
      codigo,
      title,
      detail,
      correlationId: 'corr-problema',
      retryAfterSegundos: 12,
      extensoes: {},
    });
  });

  it('extrai erros[] por campo e extensões em 422 e 409 RFC 9457 ignorando itens inválidos', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          type: 'https://api.loja.test/erros/validacao',
          title: 'Dados inválidos',
          status: 422,
          detail: 'Verifique os campos informados.',
          instance: '/v1/auth/cadastro',
          codigo: 'VALIDACAO_ENTRADA',
          correlationId: 'corr-422',
          erros: [
            { campo: 'email', ponteiro: '/email', mensagem: 'E-mail inválido.' },
            { campo: 'cpf', mensagem: 'CPF inválido.' },
            { campo: 123, mensagem: 'ignorar' },
            'item-invalido',
          ],
        }),
        {
          status: 422,
          headers: { 'content-type': 'application/problem+json; charset=utf-8' },
        },
      ),
    );

    await expect(requisitarApi(opcoes)).rejects.toMatchObject({
      status: 422,
      codigo: 'VALIDACAO_ENTRADA',
      erros: [
        { campo: 'email', ponteiro: '/email', mensagem: 'E-mail inválido.' },
        { campo: 'cpf', mensagem: 'CPF inválido.' },
      ],
    });

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          type: 'https://api.loja.test/erros/valores-alterados',
          title: 'Valores alterados',
          status: 409,
          detail: 'O preço de um item foi atualizado.',
          instance: '/v1/pedidos',
          codigo: 'VALORES_ALTERADOS',
          correlationId: 'corr-409',
          erros: [],
          novosValores: { subtotalCentavos: 19990 },
        }),
        {
          status: 409,
          headers: { 'content-type': 'application/problem+json' },
        },
      ),
    );

    await expect(requisitarApi(opcoes)).rejects.toMatchObject({
      status: 409,
      codigo: 'VALORES_ALTERADOS',
      extensoes: { novosValores: { subtotalCentavos: 19990 } },
    });
  });

  it('trata 429 com Retry-After numérico e ignora cabeçalhos inválidos', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          codigo: 'LIMITE_REQUISICOES_EXCEDIDO',
          title: 'Limite excedido',
          detail: 'Aguarde antes de tentar novamente.',
        }),
        {
          status: 429,
          headers: {
            'content-type': 'application/json',
            'retry-after': '45',
            'x-correlation-id': 'corr-429',
          },
        },
      ),
    );

    await expect(requisitarApi(opcoes)).rejects.toMatchObject({
      status: 429,
      codigo: 'LIMITE_REQUISICOES_EXCEDIDO',
      correlationId: 'corr-429',
      retryAfterSegundos: 45,
    });
  });

  it.each(['1.5', '1e2', '-1', 'Infinity', 'Wed, 21 Oct 2015 07:28:00 GMT'])(
    'ignora Retry-After inválido %s',
    async (retry) => {
      fetchMock.mockResolvedValue(
        new Response('', {
          status: 429,
          headers: { 'retry-after': retry, 'x-correlation-id': 'cabecalho' },
        }),
      );
      await expect(requisitarApi(opcoes)).rejects.toMatchObject({
        status: 429,
        correlationId: 'cabecalho',
        retryAfterSegundos: undefined,
      });
    },
  );

  it('retorna ApiError genérico quando resposta de erro não é JSON ou traz JSON malformado', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('<html>Bad Gateway</html>', {
        status: 502,
        statusText: 'Bad Gateway',
        headers: { 'content-type': 'text/html', 'x-correlation-id': 'corr-502' },
      }),
    );

    await expect(requisitarApi(opcoes)).rejects.toMatchObject({
      status: 502,
      codigo: 'ERRO_INTERNO',
      title: 'Bad Gateway',
      detail: 'Não foi possível concluir a operação.',
      correlationId: 'corr-502',
    });

    fetchMock.mockResolvedValueOnce(
      new Response('{json-quebrado', {
        status: 500,
        headers: { 'content-type': 'application/problem+json' },
      }),
    );

    await expect(requisitarApi({ ...opcoes, correlationId: 'corr-quebrado' })).rejects.toMatchObject({
      status: 500,
      codigo: 'ERRO_INTERNO',
      correlationId: 'corr-quebrado',
    });
  });

  it('propaga erro de rede sem mascarar falha de transporte', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    await expect(requisitarApi(opcoes)).rejects.toThrow('fetch failed');
  });

  it('nunca vaza tokenAcesso nem segredo de proxy em mensagens de erro', async () => {
    const tokenSecreto = 'eyJhbGciOiJIUzI1NiJ9.token-super-secreto.assinatura';
    env.BFF_TRUST_INGRESS_CLIENT_IP = true;
    const cabecalhosEntrada = new Headers({ 'x-ingress-client-ip': '203.0.113.10' });

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          codigo: 'NAO_AUTENTICADO',
          title: 'Não autenticado',
          detail: 'Credenciais expiradas.',
        }),
        { status: 401, headers: { 'content-type': 'application/problem+json' } },
      ),
    );
    fetchMock.mockResolvedValueOnce(
      new Response('Erro interno', { status: 500, headers: { 'content-type': 'text/plain' } }),
    );
    fetchMock.mockRejectedValueOnce(new TypeError('connect ECONNREFUSED 127.0.0.1:3001'));

    for (const tentativa of [
      requisitarApi({
        ...opcoes,
        tokenAcesso: tokenSecreto,
        cabecalhosEntrada,
      }),
      requisitarApi({
        ...opcoes,
        tokenAcesso: tokenSecreto,
        cabecalhosEntrada,
      }),
      requisitarApi({
        ...opcoes,
        tokenAcesso: tokenSecreto,
        cabecalhosEntrada,
      }),
      requisitarApi({
        ...opcoes,
        headersExtras: { Authorization: `Bearer ${tokenSecreto}` },
      }),
    ]) {
      let erroCapturado: unknown;
      try {
        await tentativa;
      } catch (erro) {
        erroCapturado = erro;
      }
      expect(erroCapturado).toBeInstanceOf(Error);
      const mensagem = (erroCapturado as Error).message;
      const serializado =
        erroCapturado instanceof ApiError ? JSON.stringify(erroCapturado) : mensagem;
      expect(mensagem).not.toContain(tokenSecreto);
      expect(serializado).not.toContain(tokenSecreto);
      expect(mensagem).not.toContain(env.BFF_PROXY_SHARED_SECRET);
      expect(serializado).not.toContain(env.BFF_PROXY_SHARED_SECRET);
    }
  });
});

describe('transporte da API — limites de payload, cancelamento e timeout', () => {
  it('rejeita resposta JSON com Content-Length acima de 1 MiB antes de ler o stream', async () => {
    const cancel = vi.fn().mockResolvedValue(undefined);
    const respostaGrande = {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-length': String(1024 * 1024 + 1) }),
      body: { cancel },
    } as unknown as Response;
    fetchMock.mockResolvedValueOnce(respostaGrande);

    await expect(requisitarApi(opcoes)).rejects.toThrow('1 MiB');
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('rejeita payload de erro acima de 1 MiB com RangeError', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('"' + 'x'.repeat(1024 * 1024) + '"', {
        status: 500,
        headers: { 'content-type': 'application/problem+json' },
      }),
    );

    await expect(requisitarApi(opcoes)).rejects.toBeInstanceOf(RangeError);
  });

  it('rejeita resposta 200 sem corpo ou com JSON inválido', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }));
    await expect(requisitarApi(opcoes)).rejects.toBeInstanceOf(SyntaxError);

    fetchMock.mockResolvedValueOnce(new Response('{invalido', { status: 200 }));
    await expect(requisitarApi(opcoes)).rejects.toBeInstanceOf(SyntaxError);
  });

  it('limita o JSON em stream e mantém o cancelamento do caller', async () => {
    fetchMock.mockResolvedValueOnce(new Response('"' + 'x'.repeat(1024 * 1024) + '"'));
    await expect(requisitarApi(opcoes)).rejects.toThrow('1 MiB');
    const controller = new AbortController();
    fetchMock.mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(init.signal.reason));
        }),
    );
    const pendente = requisitarApi({ ...opcoes, signal: controller.signal });
    controller.abort(new Error('cancelada'));
    await expect(pendente).rejects.toThrow('cancelada');
  });

  it('aborta automaticamente após o timeout', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(init.signal.reason));
        }),
    );
    const pendente = requisitarApi(opcoes);
    const verificacao = expect(pendente).rejects.toMatchObject({ name: 'TimeoutError' });
    await vi.advanceTimersByTimeAsync(15_000);
    await verificacao;
  });

  it('preserva stream em requisitarBinarioApi e converte erro HTTP em ApiError', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(new Uint8Array([82, 73, 70, 70]), {
        status: 200,
        headers: { 'content-type': 'image/webp', 'x-correlation-id': 'corr-bin' },
      }),
    );
    const ok = await requisitarBinarioApi({
      metodo: 'get',
      caminho: '/imagens/{arquivo}' as CaminhoContrato,
      parametrosCaminho: { arquivo: 'foto.webp' },
      cache: 'force-cache',
      accept: 'image/webp',
    });
    expect(ok.status).toBe(200);
    expect(ok.correlationId).toBe('corr-bin');
    expect(fetchMock.mock.calls[0]![1].headers.get('accept')).toBe('image/webp');
    expect(new Uint8Array(await ok.resposta.arrayBuffer())).toEqual(new Uint8Array([82, 73, 70, 70]));

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(['nao-objeto']), {
        status: 404,
        headers: { 'content-type': 'application/problem+json', 'retry-after': '0' },
      }),
    );
    await expect(requisitarBinarioApi({ ...opcoes, accept: 'image/webp' })).rejects.toMatchObject({
      status: 404,
      codigo: 'ERRO_INTERNO',
      retryAfterSegundos: 0,
    });
  });
});
