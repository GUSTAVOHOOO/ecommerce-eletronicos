import { Controller, Get, Inject, NotFoundException, Param, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { DataSource } from 'typeorm';
import { Publico } from '../../common/auth/acesso.js';
import { ArmazenamentoImagens, nomeImagemValido } from './armazenamento-imagens.service.js';

@Publico()
@Controller('imagens')
export class ImagensController {
  constructor(
    @Inject(DataSource) private readonly dataSource: DataSource,
    @Inject(ArmazenamentoImagens) private readonly armazenamento: ArmazenamentoImagens,
  ) {}

  @Get(':arquivo')
  async obter(
    @Param('arquivo') arquivo: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    if (!nomeImagemValido(arquivo)) throw new NotFoundException();
    const imagens = (await this.dataSource.query(
      `SELECT 1 FROM imagens_produto AS imagem
       INNER JOIN produtos AS produto ON produto.id = imagem.produto_id
       WHERE imagem.arquivo = $1 AND produto.ativo = true LIMIT 1`,
      [arquivo],
    )) as unknown[];
    if (imagens.length === 0) throw new NotFoundException();
    const conteudo = await this.armazenamento.ler(arquivo);
    response.setHeader('Content-Type', 'image/webp');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return new StreamableFile(conteudo);
  }
}
