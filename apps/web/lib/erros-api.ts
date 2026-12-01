import { ApiError, type CodigoErroApi } from '@/lib/api-error';

export const MENSAGEM_ERRO_GERAL = 'Não foi possível concluir a operação. Tente novamente.';

export type ContextoErro = {
  /** Use `login` para manter CREDENCIAIS_INVALIDAS como mensagem genérica. */
  contexto?: 'login' | 'senha' | 'novaSenha' | 'geral';
};

export type AcaoErro =
  | { tipo: 'redirecionar'; destino: string }
  | { tipo: 'recarregar' }
  | { tipo: 'aguardar'; segundos?: number };

export interface ResultadoDeErro {
  ok: false;
  erro?: string;
  errors?: Record<string, string[]>;
  /** A UI pode executar/exibir esta orientação; nenhuma jornada é iniciada aqui. */
  acao?: AcaoErro;
}

interface DefinicaoErro {
  mensagem: string;
  campo?: string;
  acao?: AcaoErro;
  usarDetail?: boolean;
}

/** Catálogo completo de CodigoErro do contrato OpenAPI, com mensagens seguras para a UI. */
export const ERROS_API = {
  VALIDACAO_ENTRADA: { mensagem: MENSAGEM_ERRO_GERAL },
  IDEMPOTENCY_KEY_AUSENTE: { mensagem: MENSAGEM_ERRO_GERAL },
  NAO_AUTENTICADO: {
    mensagem: 'Sua sessão expirou. Entre novamente para continuar.',
    acao: { tipo: 'redirecionar', destino: '/sessao-expirada' },
  },
  CREDENCIAIS_INVALIDAS: {
    mensagem: 'E-mail ou senha incorretos.',
    campo: 'senhaAtual',
  },
  TOKEN_RENOVACAO_INVALIDO: {
    mensagem: 'Sua sessão expirou. Entre novamente para continuar.',
    acao: { tipo: 'redirecionar', destino: '/login?expirou=1' },
  },
  SESSAO_REVOGADA: {
    mensagem: 'Sua sessão expirou. Entre novamente para continuar.',
    acao: { tipo: 'redirecionar', destino: '/sessao-expirada' },
  },
  ACESSO_NEGADO: {
    mensagem: 'Você não tem permissão para acessar este conteúdo.',
    acao: { tipo: 'redirecionar', destino: '/acesso-negado' },
  },
  EMAIL_NAO_VERIFICADO: {
    mensagem: 'Confirme seu e-mail para continuar.',
    acao: { tipo: 'redirecionar', destino: '/verificar-email?pendente=1' },
  },
  TROCA_SENHA_OBRIGATORIA: {
    mensagem: 'Troque sua senha para continuar.',
    acao: { tipo: 'redirecionar', destino: '/trocar-senha-obrigatoria' },
  },
  RECURSO_NAO_ENCONTRADO: {
    mensagem: 'Este registro não está mais disponível.',
    acao: { tipo: 'recarregar' },
  },
  TOKEN_EXPIRADO_OU_USADO: { mensagem: 'Este link expirou ou já foi utilizado.' },
  ARQUIVO_MUITO_GRANDE: { mensagem: 'O arquivo excede o tamanho máximo de 5 MB.' },
  LIMITE_REQUISICOES_EXCEDIDO: {
    mensagem: 'Muitas solicitações. Aguarde antes de tentar novamente.',
    acao: { tipo: 'aguardar' },
  },
  LOGIN_BLOQUEADO: {
    mensagem: 'Muitas tentativas. Aguarde 15 minutos antes de tentar novamente.',
    acao: { tipo: 'aguardar', segundos: 900 },
  },
  LIMITE_CONEXOES_SSE: {
    mensagem: 'Limite de abas conectadas em tempo real atingido. Feche outra aba e reconecte.',
    acao: { tipo: 'aguardar' },
  },
  ERRO_INTERNO: { mensagem: MENSAGEM_ERRO_GERAL },
  SERVICO_CEP_INDISPONIVEL: {
    mensagem: 'Não foi possível consultar o CEP agora. Preencha o endereço manualmente.',
  },
  GATEWAY_PAGAMENTO_INDISPONIVEL: {
    mensagem: 'Não foi possível confirmar o pagamento agora. Tente novamente.',
  },
  SENHA_VAZADA: {
    mensagem: 'Não foi possível usar esta senha.',
    usarDetail: true,
  },
  CADASTRO_NAO_CONCLUIDO: {
    mensagem: 'Não foi possível concluir o cadastro com os dados informados.',
  },
  EMAIL_JA_VERIFICADO: { mensagem: 'Seu e-mail já está verificado.' },
  EMAIL_JA_CADASTRADO: {
    mensagem: 'Este e-mail já está em uso por outro usuário.',
    campo: 'email',
  },
  AUTO_DESATIVACAO_PROIBIDA: { mensagem: 'Você não pode desativar a própria conta.' },
  ULTIMO_ADMINISTRADOR_ATIVO: {
    mensagem: 'Não é possível desativar ou alterar o papel do último administrador ativo.',
  },
  LIMITE_ENDERECOS_ATINGIDO: {
    mensagem: 'Você atingiu o limite de endereços. Exclua um para adicionar outro.',
  },
  PEDIDOS_NAO_FINALIZADOS: {
    mensagem: 'Finalize ou cancele seus pedidos antes de excluir a conta.',
  },
  PRODUTO_INDISPONIVEL: {
    mensagem: 'Este produto está indisponível. Atualize o carrinho antes de continuar.',
    acao: { tipo: 'recarregar' },
  },
  CATEGORIAS_DIFERENTES: { mensagem: 'Só é possível comparar produtos da mesma categoria.' },
  CATEGORIA_DUPLICADA: {
    mensagem: 'Já existe uma categoria ou subcategoria com este nome neste nível.',
    campo: 'nome',
  },
  CATEGORIA_NAO_VAZIA: { mensagem: 'Remova os itens vinculados antes de excluir esta categoria.' },
  HIERARQUIA_CATEGORIA_INVALIDA: {
    mensagem: 'A hierarquia da categoria é inválida.',
    campo: 'categoriaPaiId',
  },
  PRODUTO_SEM_IMAGEM: { mensagem: 'Envie pelo menos uma imagem antes de ativar este produto.' },
  LIMITE_IMAGENS_ATINGIDO: { mensagem: 'Limite de 8 imagens por produto atingido.' },
  ULTIMA_IMAGEM_PRODUTO_ATIVO: {
    mensagem: 'Desative o produto antes de remover a última imagem.',
  },
  ARQUIVO_IMAGEM_INVALIDO: {
    mensagem: 'Formato inválido. Envie uma imagem JPEG, PNG ou WebP válida.',
  },
  PROMOCAO_SOBREPOSTA: { mensagem: 'O período desta promoção coincide com outra promoção.' },
  PRECO_PROMOCIONAL_INVALIDO: {
    mensagem: 'O preço promocional ou seu período é inválido.',
    campo: 'precoPromocionalCentavos',
  },
  PROMOCAO_NAO_VIGENTE: { mensagem: 'Esta promoção não está vigente. Atualize os dados.' },
  PROMOCAO_JA_INICIADA: { mensagem: 'Promoções iniciadas não podem ser excluídas. Encerre-a.' },
  CUPOM_DUPLICADO: { mensagem: 'Já existe um cupom com este código.', campo: 'codigo' },
  CUPOM_JA_UTILIZADO: {
    mensagem: 'As regras do cupom não podem ser alteradas após o primeiro uso.',
  },
  CUPOM_INVALIDO: {
    mensagem: 'Este cupom não pode ser aplicado.',
    campo: 'cupomCodigo',
    usarDetail: true,
  },
  FAIXAS_FRETE_INVALIDAS: {
    mensagem: 'Revise as faixas de peso e corrija os intervalos inválidos.',
  },
  CARRINHO_VAZIO: {
    mensagem: 'Não há itens ativos no carrinho para finalizar.',
    acao: { tipo: 'redirecionar', destino: '/carrinho' },
  },
  LIMITE_QUANTIDADE_PRODUTO: {
    mensagem: 'A quantidade excede o limite permitido para este produto.',
    campo: 'quantidade',
  },
  ITEM_JA_NA_LISTA_DESEJOS: { mensagem: 'Este produto já está na sua lista de desejos.' },
  LIMITE_LISTA_DESEJOS_ATINGIDO: {
    mensagem: 'Sua lista atingiu o limite de 100 produtos. Remova um item para salvar outro.',
  },
  ESTOQUE_INSUFICIENTE: {
    mensagem: 'A quantidade disponível mudou. Atualize o carrinho antes de continuar.',
    acao: { tipo: 'recarregar' },
  },
  VALORES_ALTERADOS: {
    mensagem: 'Os valores do pedido mudaram. Revise e confirme novamente.',
    acao: { tipo: 'recarregar' },
  },
  LIMITE_PEDIDOS_PENDENTES: {
    mensagem:
      'Você atingiu o limite de pedidos pendentes. Revise seus pedidos antes de continuar.',
  },
  IDEMPOTENCIA_EM_ANDAMENTO: {
    mensagem: 'Sua solicitação ainda está sendo processada. Consulte o estado atualizado.',
    acao: { tipo: 'recarregar' },
  },
  IDEMPOTENCIA_CORPO_DIFERENTE: {
    mensagem: 'Os dados da solicitação mudaram. Revise e confirme novamente.',
    acao: { tipo: 'recarregar' },
  },
  TRANSICAO_INVALIDA: {
    mensagem: 'O estado deste pedido mudou. Atualize os dados antes de continuar.',
    acao: { tipo: 'recarregar' },
  },
  PRAZO_PAGAMENTO_EXPIRADO: { mensagem: 'O prazo de pagamento expirou.' },
  PAGAMENTO_PENDENTE_EXISTENTE: {
    mensagem: 'Já existe um pagamento pendente para este pedido.',
    acao: { tipo: 'recarregar' },
  },
  FORMA_PAGAMENTO_NAO_PERMITIDA: {
    mensagem: 'Não é possível alterar a forma de pagamento deste pedido.',
  },
  PARCELAMENTO_INVALIDO: {
    mensagem: 'A opção de parcelamento não está disponível.',
    campo: 'parcelas',
    usarDetail: true,
  },
  PEDIDO_COM_OCORRENCIA_ABERTA: {
    mensagem: 'Esta operação está bloqueada enquanto houver uma ocorrência aberta.',
    acao: { tipo: 'recarregar' },
  },
  OCORRENCIA_JA_ABERTA: {
    mensagem: 'Já existe uma ocorrência aberta para este pedido.',
    acao: { tipo: 'recarregar' },
  },
  OCORRENCIA_JA_RESOLVIDA: {
    mensagem: 'Esta ocorrência já foi resolvida.',
    acao: { tipo: 'recarregar' },
  },
  AVALIACAO_NAO_PERMITIDA: {
    mensagem: 'Você só pode avaliar produtos de pedidos já entregues.',
  },
  AVALIACAO_JA_EXISTE: {
    mensagem: 'Você já avaliou este produto.',
    acao: { tipo: 'recarregar' },
  },
  WEBHOOK_ASSINATURA_INVALIDA: { mensagem: MENSAGEM_ERRO_GERAL },
  WEBHOOK_TIMESTAMP_EXPIRADO: { mensagem: MENSAGEM_ERRO_GERAL },
} satisfies Record<CodigoErroApi, DefinicaoErro>;

function detalheSeguro(erro: ApiError): string | undefined {
  const detail = erro.detail.trim();
  if (
    !detail ||
    /(?:TypeError:|Error:|Exception| at [\w./\\]+:\d+|\b(?:SELECT|INSERT|UPDATE|DELETE)\b)/i.test(
      detail,
    )
  ) {
    return undefined;
  }
  return detail;
}

function mensagemComRetry(erro: ApiError, mensagem: string): string {
  const segundos = erro.retryAfterSegundos;
  return typeof segundos === 'number' && Number.isFinite(segundos) && segundos >= 0
    ? `${mensagem} Aguarde ${segundos} ${segundos === 1 ? 'segundo' : 'segundos'}.`
    : mensagem;
}

/** Converte falhas da API em texto e metadados de UI sem expor mensagens técnicas. */
export function resultadoDeErro(erro: unknown, contexto: ContextoErro = {}): ResultadoDeErro {
  if (!(erro instanceof ApiError)) return { ok: false, erro: MENSAGEM_ERRO_GERAL };

  const codigo = erro.codigo as CodigoErroApi;
  const definicao: DefinicaoErro | undefined = Object.hasOwn(ERROS_API, codigo)
    ? ERROS_API[codigo]
    : undefined;
  const permite503Cep = erro.status === 503 && codigo === 'SERVICO_CEP_INDISPONIVEL';
  if (!definicao || erro.status === 0 || (erro.status >= 500 && !permite503Cep)) {
    return { ok: false, erro: MENSAGEM_ERRO_GERAL };
  }

  if (codigo === 'CREDENCIAIS_INVALIDAS' && contexto.contexto === 'login') {
    return { ok: false, erro: 'E-mail ou senha incorretos.' };
  }

  if (codigo === 'SENHA_VAZADA') {
    const campo = contexto.contexto === 'novaSenha' ? 'novaSenha' : 'senha';
    const detail = detalheSeguro(erro);
    return {
      ok: false,
      errors: { [campo]: [detail ?? definicao.mensagem] },
    };
  }

  if (codigo === 'VALIDACAO_ENTRADA' && erro.erros.length > 0) {
    const errors: Record<string, string[]> = {};
    for (const item of erro.erros) {
      if (item.campo && item.mensagem) (errors[item.campo] ??= []).push(item.mensagem);
    }
    if (Object.keys(errors).length > 0) return { ok: false, errors };
  }

  const detail = definicao.usarDetail ? detalheSeguro(erro) : undefined;
  const mensagem = mensagemComRetry(erro, detail ?? definicao.mensagem);
  const resultado: ResultadoDeErro = definicao.campo
    ? { ok: false, errors: { [definicao.campo]: [mensagem] } }
    : { ok: false, erro: mensagem };

  if (codigo === 'CREDENCIAIS_INVALIDAS' && contexto.contexto !== 'login') {
    resultado.errors = { senhaAtual: ['Senha atual incorreta.'] };
    delete resultado.erro;
  }
  if (definicao.acao) {
    resultado.acao =
      definicao.acao.tipo === 'aguardar'
        ? { ...definicao.acao, segundos: erro.retryAfterSegundos ?? definicao.acao.segundos }
        : definicao.acao;
  }
  return resultado;
}
