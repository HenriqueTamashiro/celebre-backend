import { randomUUID } from 'node:crypto';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InvalidInputError } from '../../shared/errors/domain-errors';

/** O Teams mostra PNG, JPEG e GIF. */
const IMAGE_TYPES = [
  { ext: 'jpg', mime: 'image/jpeg', magic: [0xff, 0xd8, 0xff] },
  { ext: 'png', mime: 'image/png', magic: [0x89, 0x50, 0x4e, 0x47] },
  { ext: 'gif', mime: 'image/gif', magic: [0x47, 0x49, 0x46, 0x38] },
] as const;

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** "<organizationId>/<uuid>.jpg": o único formato aceito (nada de "../" nem nomes livres). */
const IMAGE_FILE = new RegExp(`^(${UUID})/(${UUID})\\.(jpg|png|gif)$`);

/**
 * Imagens dos posts, guardadas no disco da VM:
 *
 *   CELEBRE_UPLOADS_DIR/3f2a…(organização)/9c1d…(aleatório).jpg
 *
 * O Teams baixa a imagem pelo link público (CELEBRE_PUBLIC_URL + /uploads/…): por isso
 * o nome é aleatório (impossível de adivinhar) e o conteúdo é conferido pelos bytes,
 * não pela extensão que o navegador informou.
 */
@Injectable()
export class ImageStorage {
  private readonly logger = new Logger(ImageStorage.name);
  private readonly root: string;
  private readonly publicUrl: string | null;

  constructor(config: ConfigService) {
    this.root = resolve(config.get<string>('CELEBRE_UPLOADS_DIR') || 'uploads');
    this.publicUrl = config.get<string>('CELEBRE_PUBLIC_URL')?.replace(/\/$/, '') || null;
  }

  /** Salva e devolve o nome guardado na celebração: "<organização>/<uuid>.png". */
  async save(organizationId: string, bytes: Buffer): Promise<string> {
    if (bytes.length > MAX_IMAGE_BYTES) {
      throw new InvalidInputError('A imagem pode ter no máximo 3 MB.');
    }
    const type = IMAGE_TYPES.find(({ magic }) =>
      magic.every((byte, index) => bytes[index] === byte),
    );
    if (!type) throw new InvalidInputError('Envie uma imagem PNG, JPEG ou GIF.');

    const file = `${organizationId}/${randomUUID()}.${type.ext}`;
    await mkdir(join(this.root, organizationId), { recursive: true });
    await writeFile(join(this.root, file), bytes);
    return file;
  }

  /**
   * O nome veio do cliente (formulário da celebração): só vale se for uma imagem DESTA
   * organização que existe de verdade. null/vazio: sem imagem.
   */
  async requireOwn(
    organizationId: string,
    file: string | null | undefined,
  ): Promise<string | null> {
    if (!file) return null;
    const match = IMAGE_FILE.exec(file);
    if (!match || match[1] !== organizationId || !(await this.exists(file))) {
      throw new InvalidInputError('Imagem não encontrada. Envie a imagem de novo.');
    }
    return file;
  }

  /** Caminho no disco para servir o arquivo; null se o nome não tiver o formato certo. */
  pathOf(file: string): { path: string; mime: string } | null {
    const match = IMAGE_FILE.exec(file);
    if (!match) return null;
    const type = IMAGE_TYPES.find(({ ext }) => ext === match[3])!;
    return { path: join(this.root, file), mime: type.mime };
  }

  /** Link que o Teams usa para baixar a imagem. null: CELEBRE_PUBLIC_URL não configurada. */
  publicUrlOf(file: string): string | null {
    if (!this.publicUrl) {
      this.logger.warn('CELEBRE_PUBLIC_URL não configurada: o post sai sem a imagem.');
      return null;
    }
    return `${this.publicUrl}/uploads/${file}`;
  }

  private async exists(file: string): Promise<boolean> {
    try {
      return (await stat(join(this.root, file))).isFile();
    } catch {
      return false;
    }
  }
}
