import {
  Body,
  type CallHandler,
  Controller,
  Delete,
  type ExecutionContext,
  HttpCode,
  Inject,
  Injectable,
  type NestInterceptor,
  Param,
  Patch,
  PayloadTooLargeException,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { catchError, type Observable, throwError } from 'rxjs';
import { z } from 'zod';
import { Papeis } from '../../../common/auth/acesso.js';
import { validarEntrada } from '../../auth/validar-entrada.js';
import { arquivoMuitoGrande, ImagensAdminService } from './imagens-admin.service.js';

/** RN-CAT-06: até 5 MB, um arquivo (`arquivo`) e um campo de texto (`principal`) por requisição. */
export const LIMITES_UPLOAD = { fileSize: 5 * 1024 * 1024, files: 1, fields: 1, parts: 2, fieldSize: 64 };

/** Só o que é lido do arquivo do multer (memória, sem `storage`); dispensa `@types/multer`. */
type ArquivoRecebido = { buffer: Buffer };

/** O 413 do multer ("File too large") vira Problem Details `ARQUIVO_MUITO_GRANDE`. Vem antes do FileInterceptor. */
@Injectable()
export class ErroUploadInterceptor implements NestInterceptor {
  intercept(_contexto: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next
      .handle()
      .pipe(catchError((erro: unknown) => throwError(() => (erro instanceof PayloadTooLargeException ? arquivoMuitoGrande() : erro))));
  }
}

const envioSchema = z.strictObject({ principal: z.enum(['true', 'false']).transform((v) => v === 'true').optional() });

const reordenarSchema = z.strictObject({
  imagens: z
    .array(
      z.strictObject({
        imagemId: z.uuid().transform((v) => v.toLowerCase()),
        ordem: z.number().int().min(1).max(8),
        principal: z.boolean(),
      }),
    )
    .min(1)
    .max(8)
    .refine((l) => new Set(l.map((i) => i.imagemId)).size === l.length, 'Há imagens repetidas.')
    // Sem exigir 1..n: a remoção não renumera, então a galeria pode ter buracos (ex.: 1 e 3).
    .refine((l) => new Set(l.map((i) => i.ordem)).size === l.length, 'Há ordens repetidas.')
    .refine((l) => l.filter((i) => i.principal).length === 1, 'Marque exatamente uma imagem principal.'),
});

/** UC-ADM-02 passos 4 e 5: galeria do Produto no painel. */
@Controller('admin/produtos/:produtoId/imagens')
@Papeis('ADMINISTRADOR')
export class ImagensAdminController {
  constructor(@Inject(ImagensAdminService) private readonly service: ImagensAdminService) {}

  @Post()
  @UseInterceptors(ErroUploadInterceptor, FileInterceptor('arquivo', { limits: LIMITES_UPLOAD }))
  enviar(@Param('produtoId') id: string, @UploadedFile() arquivo: ArquivoRecebido | undefined, @Body() corpo: unknown) {
    // O corpo do multipart não tem protótipo; o texto chega como 'true'/'false'.
    const { principal } = validarEntrada(envioSchema, { ...(corpo ?? {}) });
    return this.service.enviar(id, arquivo?.buffer, principal ?? false);
  }

  @Patch()
  reordenar(@Param('produtoId') id: string, @Body() corpo: unknown) {
    return this.service.reordenar(id, validarEntrada(reordenarSchema, corpo).imagens);
  }

  @Delete(':imagemId')
  @HttpCode(204)
  remover(@Param('produtoId') id: string, @Param('imagemId') imagemId: string) {
    return this.service.remover(id, imagemId);
  }
}
