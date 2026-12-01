import {
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Response } from 'express';
import { InvalidInputError } from '../../shared/errors/domain-errors';
import { AdminOnly } from '../auth/decorators/admin-only.decorator';
import { CurrentOrganizationId } from '../auth/decorators/current-organization-id.decorator';
import { ImageStorage, MAX_IMAGE_BYTES } from './image-storage.service';

/**
 * Imagens dos posts.
 *
 *   POST /uploads/images   (admin; multipart, campo "file") → { "imageFile": "<org>/<uuid>.png" }
 *   GET  /uploads/:org/:file  (PÚBLICO: o Teams baixa a imagem por aqui, sem token)
 */
@Controller('uploads')
export class UploadsController {
  constructor(private readonly images: ImageStorage) {}

  /**
   * Sem `dest`, o multer guarda o arquivo na memória (no máximo 3 MB + 1 byte) e ele só
   * vai para o disco depois de conferido. `limits.fileSize` corta o envio maior que isso.
   */
  @Post('images')
  @AdminOnly()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_IMAGE_BYTES + 1, files: 1 },
    }),
  )
  async upload(
    @CurrentOrganizationId() organizationId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) throw new InvalidInputError('Escolha uma imagem.');
    return { imageFile: await this.images.save(organizationId, file.buffer) };
  }

  /** `:org` e `:file` são os dois pedaços de "<org>/<uuid>.png" (a "/" separa os segmentos). */
  @Get(':org/:file')
  serve(
    @Param('org', ParseUUIDPipe) org: string,
    @Param('file') file: string,
    @Res() response: Response,
  ): void {
    const image = this.images.pathOf(`${org}/${file}`);
    if (!image) throw new NotFoundException();
    response.setHeader('Content-Type', image.mime);
    // O conteúdo de um nome nunca muda (nome novo a cada envio): pode ficar em cache.
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.sendFile(image.path, (error) => {
      if (error && !response.headersSent) response.status(404).end();
    });
  }
}
