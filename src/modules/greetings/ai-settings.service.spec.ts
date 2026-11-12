import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../../prisma/prisma.service';
import { InvalidInputError } from '../../shared/errors/domain-errors';
import { DEFAULT_TONES } from './ai-models';
import { AiSettingsService } from './ai-settings.service';
import { SecretBox } from './secret-box';

describe('AiSettingsService', () => {
  const ENCRYPTION_KEY = 'x'.repeat(48);
  const configWith = (env: Record<string, string | undefined>) =>
    ({ get: (name: string) => env[name] }) as unknown as ConfigService;

  let row: Record<string, unknown> | null;
  let upsert: jest.Mock;

  function serviceWith(env: Record<string, string | undefined> = {}) {
    const config = configWith({ CREDENTIALS_ENCRYPTION_KEY: ENCRYPTION_KEY, ...env });
    return new AiSettingsService(
      {
        aiSettings: { findUnique: jest.fn(() => Promise.resolve(row)), upsert },
      } as unknown as PrismaService,
      new SecretBox(config),
      config,
    );
  }

  /** Simula o banco: o upsert grava o `update` na linha que o findUnique devolve. */
  beforeEach(() => {
    row = null;
    upsert = jest.fn(({ update }: { update: Record<string, unknown> }) => {
      row = { tones: [], ...row, ...update };
      return Promise.resolve(row);
    });
  });

  it('sem nada salvo: IA ligada, Haiku, tons padrão e a chave do .env', async () => {
    const view = await serviceWith({ ANTHROPIC_API_KEY: 'sk-ant-env-0000001234' }).view();

    expect(view).toMatchObject({
      enabled: true,
      model: 'claude-haiku-5-5',
      tones: DEFAULT_TONES,
      key: { source: 'env', hint: 'sk-a••••1234' },
    });
  });

  it('a chave do painel é cifrada no banco, tem prioridade e nunca volta para o painel', async () => {
    const service = serviceWith({ ANTHROPIC_API_KEY: 'sk-ant-env-0000001234' });

    const view = await service.update({ apiKey: 'sk-ant-painel-00005678' });

    expect(JSON.stringify(row)).not.toContain('sk-ant-painel-00005678');
    expect(JSON.stringify(view)).not.toContain('sk-ant-painel-00005678');
    expect(view.key).toMatchObject({ source: 'panel', hint: 'sk-a••••5678' });
    await expect(service.runtime()).resolves.toMatchObject({
      apiKey: 'sk-ant-painel-00005678',
    });
  });

  it('remover a chave do painel volta para a do .env', async () => {
    const service = serviceWith({ ANTHROPIC_API_KEY: 'sk-ant-env-0000001234' });
    await service.update({ apiKey: 'sk-ant-painel-00005678' });

    const view = await service.update({ removeApiKey: true });

    expect(view.key.source).toBe('env');
  });

  it('sem CREDENTIALS_ENCRYPTION_KEY, recusa salvar a chave', async () => {
    const service = serviceWith({ CREDENTIALS_ENCRYPTION_KEY: undefined });

    await expect(
      service.update({ apiKey: 'sk-ant-painel-00005678' }),
    ).rejects.toBeInstanceOf(InvalidInputError);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('se a chave de cifra mudar, avisa e usa a do .env', async () => {
    await serviceWith().update({ apiKey: 'sk-ant-painel-00005678' });

    const other = serviceWith({
      CREDENTIALS_ENCRYPTION_KEY: 'y'.repeat(48),
      ANTHROPIC_API_KEY: 'sk-ant-env-0000001234',
    });

    const view = await other.view();
    expect(view.key.source).toBe('env');
    expect(view.key.problem).toContain('Salve a chave de novo');
  });

  it('salva orientações e tons sem espaços nem repetidos', async () => {
    const view = await serviceWith().update({
      instructions: '  Cite o espírito de equipe.  ',
      tones: [' formal ', 'formal', 'animado'],
    });

    expect(view.instructions).toBe('Cite o espírito de equipe.');
    expect(view.tones).toEqual(['formal', 'animado']);
  });

  it('desligar não mexe na chave', async () => {
    const service = serviceWith();
    await service.update({ apiKey: 'sk-ant-painel-00005678' });

    const view = await service.update({ enabled: false });

    expect(view).toMatchObject({ enabled: false, key: { source: 'panel' } });
  });
});
