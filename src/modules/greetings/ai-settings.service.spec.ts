import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../../prisma/prisma.service';
import { InvalidInputError } from '../../shared/errors/domain-errors';
import { ORG_ACME, ORG_SOLO } from '../../test-support/fixtures';
import { DEFAULT_TONES } from './ai-models';
import { AiSettingsService } from './ai-settings.service';
import { SecretBox } from './secret-box';

describe('AiSettingsService', () => {
  const ENCRYPTION_KEY = 'x'.repeat(48);
  const configWith = (env: Record<string, string | undefined>) =>
    ({ get: (name: string) => env[name] }) as unknown as ConfigService;

  /** Banco falso: uma linha por organização (a chave primária da tabela). */
  let rows: Map<string, Record<string, unknown>>;
  /** ai_provider_key: chave primária = organização + provedor ("org|openai"). */
  let keys: Map<string, Record<string, unknown>>;
  let upsert: jest.Mock;

  type KeyWhere = {
    organizationId_provider: { organizationId: string; provider: string };
  };
  const keyId = (organizationId: string, provider: string) =>
    `${organizationId}|${provider}`;

  function serviceWith(env: Record<string, string | undefined> = {}) {
    const config = configWith({ CREDENTIALS_ENCRYPTION_KEY: ENCRYPTION_KEY, ...env });
    return new AiSettingsService(
      {
        organization: {
          findUnique: jest.fn(() => Promise.resolve({ name: 'Solo' })),
        },
        aiSettings: {
          findUnique: jest.fn(({ where }: { where: { organizationId: string } }) =>
            Promise.resolve(rows.get(where.organizationId) ?? null),
          ),
          upsert,
        },
        aiProviderKey: {
          findMany: jest.fn(({ where }: { where: { organizationId: string } }) =>
            Promise.resolve(
              [...keys.values()].filter(
                (key) => key.organizationId === where.organizationId,
              ),
            ),
          ),
          upsert: jest.fn(
            ({
              where,
              create,
              update,
            }: {
              where: KeyWhere;
              create: Record<string, unknown>;
              update: Record<string, unknown>;
            }) => {
              const { organizationId, provider } = where.organizationId_provider;
              const id = keyId(organizationId, provider);
              const current = keys.get(id);
              const row = current ? { ...current, ...update } : create;
              keys.set(id, row);
              return Promise.resolve(row);
            },
          ),
          update: jest.fn(
            ({ where, data }: { where: KeyWhere; data: Record<string, unknown> }) => {
              const { organizationId, provider } = where.organizationId_provider;
              const id = keyId(organizationId, provider);
              const row = { ...keys.get(id), ...data };
              keys.set(id, row);
              return Promise.resolve(row);
            },
          ),
          deleteMany: jest.fn(
            ({ where }: { where: { organizationId: string; provider: string } }) => {
              keys.delete(keyId(where.organizationId, where.provider));
              return Promise.resolve({ count: 1 });
            },
          ),
        },
      } as unknown as PrismaService,
      new SecretBox(config),
      config,
    );
  }

  /** Simula o banco: o upsert grava o `update` na linha da organização do `where`. */
  beforeEach(() => {
    rows = new Map();
    keys = new Map();
    upsert = jest.fn(
      ({
        where,
        update,
      }: {
        where: { organizationId: string };
        update: Record<string, unknown>;
      }) => {
        const row = { tones: [], ...rows.get(where.organizationId), ...update };
        rows.set(where.organizationId, row);
        return Promise.resolve(row);
      },
    );
  });

  it('sem nada salvo: IA ligada, Haiku, tons padrão e a chave do .env', async () => {
    const view = await serviceWith({ ANTHROPIC_API_KEY: 'sk-ant-env-0000001234' }).view(
      ORG_SOLO,
    );

    expect(view).toMatchObject({
      enabled: true,
      model: 'claude-haiku-5-5',
      tones: DEFAULT_TONES,
      key: { source: 'env', hint: 'sk-a••••1234' },
    });
  });

  it('a chave do painel é cifrada no banco, tem prioridade e nunca volta para o painel', async () => {
    const service = serviceWith({ ANTHROPIC_API_KEY: 'sk-ant-env-0000001234' });

    const view = await service.update(ORG_SOLO, { apiKey: 'sk-ant-painel-00005678' });

    expect(JSON.stringify([...rows.values(), ...keys.values()])).not.toContain(
      'sk-ant-painel-00005678',
    );
    expect(JSON.stringify(view)).not.toContain('sk-ant-painel-00005678');
    expect(view.key).toMatchObject({ source: 'panel', hint: 'sk-a••••5678' });
    await expect(service.runtime(ORG_SOLO)).resolves.toMatchObject({
      apiKey: 'sk-ant-painel-00005678',
    });
  });

  it('remover a chave do painel volta para a do .env', async () => {
    const service = serviceWith({ ANTHROPIC_API_KEY: 'sk-ant-env-0000001234' });
    await service.update(ORG_SOLO, { apiKey: 'sk-ant-painel-00005678' });

    const view = await service.update(ORG_SOLO, { removeApiKey: true });

    expect(view.key.source).toBe('env');
  });

  it('sem CREDENTIALS_ENCRYPTION_KEY, recusa salvar a chave', async () => {
    const service = serviceWith({ CREDENTIALS_ENCRYPTION_KEY: undefined });

    await expect(
      service.update(ORG_SOLO, { apiKey: 'sk-ant-painel-00005678' }),
    ).rejects.toBeInstanceOf(InvalidInputError);
    expect(upsert).not.toHaveBeenCalled();
    expect(keys.size).toBe(0);
  });

  it('se a chave de cifra mudar, avisa e usa a do .env', async () => {
    await serviceWith().update(ORG_SOLO, { apiKey: 'sk-ant-painel-00005678' });

    const other = serviceWith({
      CREDENTIALS_ENCRYPTION_KEY: 'y'.repeat(48),
      ANTHROPIC_API_KEY: 'sk-ant-env-0000001234',
    });

    const view = await other.view(ORG_SOLO);
    expect(view.key.source).toBe('env');
    expect(view.key.problem).toContain('Salve a chave de novo');
  });

  it('salva orientações e tons sem espaços nem repetidos', async () => {
    const view = await serviceWith().update(ORG_SOLO, {
      instructions: '  Cite o espírito de equipe.  ',
      tones: [' formal ', 'formal', 'animado'],
    });

    expect(view.instructions).toBe('Cite o espírito de equipe.');
    expect(view.tones).toEqual(['formal', 'animado']);
  });

  it('desligar não mexe na chave', async () => {
    const service = serviceWith();
    await service.update(ORG_SOLO, { apiKey: 'sk-ant-painel-00005678' });

    const view = await service.update(ORG_SOLO, { enabled: false });

    expect(view).toMatchObject({ enabled: false, key: { source: 'panel' } });
  });

  it('a chave e a configuração de uma empresa não valem para outra', async () => {
    await serviceWith().update(ORG_SOLO, {
      apiKey: 'sk-ant-painel-00005678',
      enabled: false,
    });

    const acme = await serviceWith().view(ORG_ACME);

    expect(acme).toMatchObject({ enabled: true, key: { source: 'none', hint: null } });
    await expect(serviceWith().runtime(ORG_ACME)).resolves.toMatchObject({
      apiKey: null,
    });
  });

  describe('vários provedores', () => {
    it('sem nada salvo, lista todos os provedores e usa a Anthropic', async () => {
      const view = await serviceWith({ OPENAI_API_KEY: 'sk-openai-env-00009999' }).view(
        ORG_SOLO,
      );

      expect(view.provider).toBe('anthropic');
      expect(view.providers.map((provider) => provider.id)).toEqual([
        'anthropic',
        'openai',
        'azure',
        'gemini',
        'deepseek',
        'mistral',
        'openrouter',
      ]);
      // Cada provedor procura a própria variável do .env.
      expect(view.providers.find((p) => p.id === 'openai')?.key).toMatchObject({
        source: 'env',
        hint: 'sk-o••••9999',
      });
      expect(view.key.source).toBe('none'); // a Anthropic (em uso) não tem chave
    });

    it('trocar de provedor usa o modelo padrão dele e a chave dele', async () => {
      const service = serviceWith();

      const view = await service.update(ORG_SOLO, {
        provider: 'openai',
        apiKey: 'sk-openai-painel-00004321',
      });

      expect(view).toMatchObject({
        provider: 'openai',
        model: 'gpt-5-mini',
        key: { source: 'panel', hint: 'sk-o••••4321' },
      });
      await expect(service.runtime(ORG_SOLO)).resolves.toMatchObject({
        provider: 'openai',
        model: 'gpt-5-mini',
        apiKey: 'sk-openai-painel-00004321',
      });
    });

    it('guarda uma chave por provedor: trocar de provedor não apaga a outra', async () => {
      const service = serviceWith();
      await service.update(ORG_SOLO, { apiKey: 'sk-ant-painel-00005678' });
      await service.update(ORG_SOLO, {
        keyProvider: 'gemini',
        apiKey: 'AIza-painel-gemini-0000abcd',
      });

      // Cadastrar a chave da Gemini não troca o provedor em uso.
      await expect(service.runtime(ORG_SOLO)).resolves.toMatchObject({
        provider: 'anthropic',
        apiKey: 'sk-ant-painel-00005678',
      });

      await service.update(ORG_SOLO, { provider: 'gemini' });
      await expect(service.runtime(ORG_SOLO)).resolves.toMatchObject({
        provider: 'gemini',
        model: 'gemini-flash-lite-latest',
        apiKey: 'AIza-painel-gemini-0000abcd',
      });

      const view = await service.update(ORG_SOLO, { provider: 'anthropic' });
      expect(view.key).toMatchObject({ source: 'panel', hint: 'sk-a••••5678' });
    });

    it('aceita um modelo digitado pelo admin', async () => {
      const view = await serviceWith().update(ORG_SOLO, {
        provider: 'openrouter',
        model: 'openai/gpt-5-mini',
      });

      expect(view).toMatchObject({ provider: 'openrouter', model: 'openai/gpt-5-mini' });
    });

    it('remover a chave de um provedor não mexe na dos outros', async () => {
      const service = serviceWith();
      await service.update(ORG_SOLO, { apiKey: 'sk-ant-painel-00005678' });
      await service.update(ORG_SOLO, {
        keyProvider: 'mistral',
        apiKey: 'mistral-painel-chave-00001111',
      });

      const view = await service.update(ORG_SOLO, {
        keyProvider: 'mistral',
        removeApiKey: true,
      });

      expect(view.providers.find((p) => p.id === 'mistral')?.key.source).toBe('none');
      expect(view.key).toMatchObject({ source: 'panel', hint: 'sk-a••••5678' });
    });

    it('trocar de provedor limpa o último erro (era do provedor anterior)', async () => {
      const service = serviceWith();
      await service.recordFailure(ORG_SOLO, 'API key inválida ou revogada.');

      const view = await service.update(ORG_SOLO, { provider: 'deepseek' });

      expect(view.lastError).toBeNull();
    });

    it('provedor desconhecido no banco volta para a Anthropic', async () => {
      rows.set(ORG_SOLO, { tones: [], provider: 'inexistente', model: 'x' });

      await expect(serviceWith().runtime(ORG_SOLO)).resolves.toMatchObject({
        provider: 'anthropic',
      });
    });
  });

  describe('Azure OpenAI', () => {
    const AZURE_KEY = 'azure-chave-do-recurso-0000abcd';

    it('salva a chave com o endpoint e guarda só a origem do endereço', async () => {
      const service = serviceWith();

      const view = await service.update(ORG_SOLO, {
        provider: 'azure',
        apiKey: AZURE_KEY,
        endpoint:
          'https://Meu-Recurso.openai.azure.com/openai/deployments/x?api-version=1',
        model: 'meu-gpt',
      });

      expect(view).toMatchObject({
        provider: 'azure',
        model: 'meu-gpt',
        key: { source: 'panel', endpoint: 'https://meu-recurso.openai.azure.com' },
      });
      await expect(service.runtime(ORG_SOLO)).resolves.toMatchObject({
        provider: 'azure',
        apiKey: AZURE_KEY,
        endpoint: 'https://meu-recurso.openai.azure.com',
      });
    });

    it('chave colada com o rótulo "api-key" é salva limpa', async () => {
      const service = serviceWith();

      await service.update(ORG_SOLO, {
        provider: 'azure',
        apiKey: `api-key${AZURE_KEY}`,
        endpoint: 'https://meu-recurso.openai.azure.com',
      });

      await expect(service.runtime(ORG_SOLO)).resolves.toMatchObject({
        apiKey: AZURE_KEY,
      });
    });

    it('chave salva antes da limpeza (com "api-key" na frente) é lida limpa', async () => {
      const service = serviceWith();
      await service.update(ORG_SOLO, {
        provider: 'azure',
        apiKey: AZURE_KEY,
        endpoint: 'https://meu-recurso.openai.azure.com',
      });
      // Simula a linha antiga: a chave cifrada COM o rótulo.
      const sealed = new SecretBox(
        configWith({ CREDENTIALS_ENCRYPTION_KEY: ENCRYPTION_KEY }),
      ).seal(`api-key${AZURE_KEY}`);
      const id = keyId(ORG_SOLO, 'azure');
      keys.set(id, {
        ...keys.get(id),
        encryptedApiKey: sealed.value,
        iv: sealed.iv,
        authTag: sealed.authTag,
      });

      await expect(service.runtime(ORG_SOLO)).resolves.toMatchObject({
        apiKey: AZURE_KEY,
      });
    });

    it('chave com espaço no meio é recusada', async () => {
      await expect(
        serviceWith().update(ORG_SOLO, { apiKey: 'sk-ant-1234567890 abcdefghij' }),
      ).rejects.toBeInstanceOf(InvalidInputError);
    });

    it('sem endpoint, recusa salvar a chave', async () => {
      await expect(
        serviceWith().update(ORG_SOLO, { provider: 'azure', apiKey: AZURE_KEY }),
      ).rejects.toBeInstanceOf(InvalidInputError);
      expect(keys.size).toBe(0);
    });

    it.each([
      'http://meu-recurso.openai.azure.com',
      'https://169.254.169.254',
      'https://exemplo.com',
      'https://openai.azure.com.atacante.com',
      'não é url',
    ])('recusa endpoint fora do Azure: %s', async (endpoint) => {
      await expect(
        serviceWith().update(ORG_SOLO, {
          provider: 'azure',
          apiKey: AZURE_KEY,
          endpoint,
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);
    });

    it('troca só o endpoint, mantendo a chave', async () => {
      const service = serviceWith();
      await service.update(ORG_SOLO, {
        provider: 'azure',
        apiKey: AZURE_KEY,
        endpoint: 'https://antigo.openai.azure.com',
      });

      await service.update(ORG_SOLO, {
        endpoint: 'https://novo.cognitiveservices.azure.com',
      });

      await expect(service.runtime(ORG_SOLO)).resolves.toMatchObject({
        apiKey: AZURE_KEY,
        endpoint: 'https://novo.cognitiveservices.azure.com',
      });
    });

    it('endpoint para um provedor que não usa endpoint é recusado', async () => {
      await expect(
        serviceWith().update(ORG_SOLO, { endpoint: 'https://x.openai.azure.com' }),
      ).rejects.toBeInstanceOf(InvalidInputError);
    });

    it('pelo .env, precisa de AZURE_OPENAI_API_KEY e AZURE_OPENAI_ENDPOINT', async () => {
      const semEndpoint = await serviceWith({ AZURE_OPENAI_API_KEY: AZURE_KEY }).view(
        ORG_SOLO,
      );
      expect(semEndpoint.providers.find((p) => p.id === 'azure')?.key).toMatchObject({
        source: 'none',
        problem: expect.stringContaining('AZURE_OPENAI_ENDPOINT') as unknown,
      });

      const service = serviceWith({
        AZURE_OPENAI_API_KEY: AZURE_KEY,
        AZURE_OPENAI_ENDPOINT: 'https://recurso-env.openai.azure.com/',
      });
      await service.update(ORG_SOLO, { provider: 'azure' });
      await expect(service.runtime(ORG_SOLO)).resolves.toMatchObject({
        apiKey: AZURE_KEY,
        endpoint: 'https://recurso-env.openai.azure.com',
      });
    });
  });
});
