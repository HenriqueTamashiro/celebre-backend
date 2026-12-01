import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import { DomainExceptionFilter } from '../../shared/errors/domain-exception.filter';
import { AdminGuard } from '../auth/guards/admin.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UploadsModule } from './uploads.module';

const ORG = '11111111-1111-4111-8111-111111111111';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7, 7]);

/** Faz o papel do login: o token "admin" é um admin da ORG; sem token, 403. */
const fakeAuth: CanActivate = {
  canActivate(context: ExecutionContext) {
    const request = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string>; user?: unknown }>();
    if (request.headers.authorization !== 'Bearer admin') return false;
    request.user = { org: ORG };
    return true;
  },
};

describe('POST /uploads/images e GET /uploads/:org/:file', () => {
  let app: INestApplication;
  let dir: string;
  let base: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'celebre-uploads-http-'));
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ CELEBRE_UPLOADS_DIR: dir })],
        }),
        ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 100 }] }),
        UploadsModule,
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(fakeAuth)
      .overrideGuard(AdminGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication();
    app.useGlobalFilters(new DomainExceptionFilter());
    await app.listen(0);
    base = await app.getUrl();
  });

  afterAll(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  function send(bytes: Buffer, token = 'admin') {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(bytes)]), 'festa.png');
    return fetch(`${base}/uploads/images`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });
  }

  it('o admin envia; qualquer um (o Teams) baixa pelo link, sem token', async () => {
    const upload = await send(PNG);
    expect(upload.status).toBe(201);
    const { imageFile } = (await upload.json()) as { imageFile: string };
    expect(imageFile.startsWith(`${ORG}/`)).toBe(true);

    const download = await fetch(`${base}/uploads/${imageFile}`);
    expect(download.status).toBe(200);
    expect(download.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await download.arrayBuffer())).toEqual(PNG);
  });

  it('sem login não envia', async () => {
    expect((await send(PNG, 'nada')).status).toBe(403);
  });

  it('arquivo que não é imagem: 400', async () => {
    expect((await send(Buffer.from('<html>oi</html>'))).status).toBe(400);
  });

  it('nome inexistente ou fora do formato: 404 (nada de ler outros arquivos)', async () => {
    expect(
      (await fetch(`${base}/uploads/${ORG}/33333333-3333-4333-8333-333333333333.png`))
        .status,
    ).toBe(404);
    expect((await fetch(`${base}/uploads/${ORG}/..%2F..%2Fpackage.json`)).status).toBe(
      404,
    );
  });
});
