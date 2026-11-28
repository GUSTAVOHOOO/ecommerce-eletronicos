import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { components } from '@loja/contrato';
import { z } from 'zod';
import type { ApiEnv } from '../../config/env.js';
import { ProblemaException } from '../../common/errors/problema.exception.js';

type ConsultaCepSaida = components['schemas']['ConsultaCepSaida'];

const UFS_BRASIL = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
  'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
  'SP', 'SE', 'TO',
] as const;

const viaCepRespostaSchema = z.object({
  cep: z.string().regex(/^\d{5}-?\d{3}$/),
  logradouro: z.string(),
  bairro: z.string(),
  localidade: z.string(),
  uf: z.enum(UFS_BRASIL),
  erro: z.union([z.boolean(), z.string()]).optional(),
});

const cepNaoEncontradoSchema = z.object({
  erro: z.union([z.literal(true), z.literal('true')]),
});

@Injectable()
export class ViaCepService {
  constructor(@Inject(ConfigService) private readonly configService: ConfigService<ApiEnv, true>) {}

  async consultar(cep: string): Promise<ConsultaCepSaida> {
    if (!/^\d{8}$/.test(cep)) {
      throw new ProblemaException({
        status: HttpStatus.BAD_REQUEST,
        codigo: 'VALIDACAO_ENTRADA',
        title: 'Dados de entrada inválidos',
        detail: 'O CEP deve conter exatamente 8 dígitos numéricos.',
        erros: [{ campo: 'cep', ponteiro: '/cep', mensagem: 'Informe exatamente 8 dígitos numéricos.' }],
      });
    }

    const baseUrl = this.configService.get('VIACEP_BASE_URL', { infer: true }).replace(/\/+$/, '');
    const timeoutMs = Math.min(
      this.configService.get('VIACEP_TIMEOUT_MS', { infer: true }),
      3000,
    );
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const resposta = await fetch(`${baseUrl}/${cep}/json/`, { signal: controller.signal });
      if (!resposta.ok) {
        controller.abort();
        throw this.servicoIndisponivel();
      }

      const dados: unknown = await resposta.json();
      if (cepNaoEncontradoSchema.safeParse(dados).success) {
        throw this.cepNaoEncontrado();
      }

      const validacao = viaCepRespostaSchema.safeParse(dados);
      if (!validacao.success || validacao.data.cep.replace('-', '') !== cep) {
        throw this.servicoIndisponivel();
      }

      const endereco = validacao.data;
      return {
        cep,
        logradouro: endereco.logradouro,
        bairro: endereco.bairro,
        cidade: endereco.localidade,
        uf: endereco.uf,
        regiaoFreteDigito: cep.charAt(0),
      };
    } catch (erro) {
      if (erro instanceof ProblemaException) {
        throw erro;
      }
      throw this.servicoIndisponivel();
    } finally {
      clearTimeout(timer);
    }
  }

  private cepNaoEncontrado(): ProblemaException {
    return new ProblemaException({
      status: HttpStatus.NOT_FOUND,
      codigo: 'RECURSO_NAO_ENCONTRADO',
      title: 'CEP não encontrado',
      detail: 'O ViaCEP não encontrou um endereço para o CEP informado. Você pode preencher o endereço manualmente.',
    });
  }

  private servicoIndisponivel(): ProblemaException {
    return new ProblemaException({
      status: HttpStatus.SERVICE_UNAVAILABLE,
      codigo: 'SERVICO_CEP_INDISPONIVEL',
      title: 'Serviço de CEP indisponível',
      detail: 'Não foi possível consultar o ViaCEP. Você pode preencher o endereço manualmente.',
    });
  }
}
