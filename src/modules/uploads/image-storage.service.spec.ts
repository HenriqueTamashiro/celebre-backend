import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import { InvalidInputError } from '../../shared/errors/domain-errors';
import { ImageStorage, MAX_IMAGE_BYTES } from './image-storage.service';

describe('imagens dos posts', () => {
  const ORG = '11111111-1111-4111-8111-111111111111';
  const OTHER_ORG = '22222222-2222-4222-8222-222222222222';
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  let dir: string;
  let storage: ImageStorage;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'celebre-uploads-'));
    const env: Record<string, string> = {
      CELEBRE_UPLOADS_DIR: dir,
      CELEBRE_PUBLIC_URL: 'https://celebre.exemplo.com/api/',
    };
    storage = new ImageStorage({ get: (key: string) => env[key] } as ConfigService);
  });

  afterEach(() => rm(dir, { recursive: true, force: true }));

  it('salva com nome aleatório na pasta da organização e monta o link público', async () => {
    const file = await storage.save(ORG, PNG);

    expect(file).toMatch(new RegExp(`^${ORG}/[0-9a-f-]{36}\\.png$`));
    expect(await readFile(join(dir, file))).toEqual(PNG);
    expect(storage.publicUrlOf(file)).toBe(
      `https://celebre.exemplo.com/api/uploads/${file}`,
    );
    await expect(storage.requireOwn(ORG, file)).resolves.toBe(file);
  });

  it('confere o conteúdo, não o nome: um texto disfarçado de imagem é recusado', async () => {
    await expect(
      storage.save(ORG, Buffer.from('<script>alert(1)</script>')),
    ).rejects.toThrow(InvalidInputError);
  });

  it('recusa imagem maior que 3 MB', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(MAX_IMAGE_BYTES)]);
    await expect(storage.save(ORG, big)).rejects.toThrow('3 MB');
  });

  it('imagem de outra organização, inexistente ou com caminho estranho não é aceita', async () => {
    const file = await storage.save(OTHER_ORG, PNG);

    await expect(storage.requireOwn(ORG, file)).rejects.toThrow(InvalidInputError);
    await expect(
      storage.requireOwn(ORG, `${ORG}/33333333-3333-4333-8333-333333333333.png`),
    ).rejects.toThrow(InvalidInputError);
    await expect(storage.requireOwn(ORG, `${ORG}/../../etc/passwd`)).rejects.toThrow(
      InvalidInputError,
    );
    expect(storage.pathOf(`${ORG}/../x.png`)).toBeNull();
    await expect(storage.requireOwn(ORG, null)).resolves.toBeNull();
  });
});
