import { ORG_SOLO } from '../../test-support/fixtures';
import type { AiRuntimeConfig, AiSettingsService } from './ai-settings.service';
import { AiGreetingWriter } from './ai-greeting-writer.service';

const create = jest.fn();

jest.mock('@anthropic-ai/sdk', () => ({
  __esModule: true,
  default: jest.fn(() => ({ messages: { create } })),
}));

describe('AiGreetingWriter', () => {
  const request = { occasion: 'aniversário de uma pessoa do time', mentionsPerson: true };
  const reply = (text: string, stop_reason = 'end_turn') => ({
    stop_reason,
    content: [{ type: 'text', text }],
  });

  let runtime: jest.Mock;
  let recordSuccess: jest.Mock;
  let recordFailure: jest.Mock;

  function writerWith(overrides: Partial<AiRuntimeConfig> = {}) {
    const config: AiRuntimeConfig = {
      enabled: true,
      provider: 'anthropic',
      model: 'claude-haiku-5-5',
      length: 'SHORT',
      instructions: null,
      tones: ['caloroso'],
      apiKey: 'chave',
      endpoint: null,
      organizationName: 'Solo',
      ...overrides,
    };
    runtime = jest.fn().mockResolvedValue(config);
    return new AiGreetingWriter({
      runtime,
      recordSuccess,
      recordFailure,
    } as unknown as AiSettingsService);
  }

  beforeEach(() => {
    create.mockReset();
    recordSuccess = jest.fn();
    recordFailure = jest.fn();
  });

  it('sem chave não chama a IA', async () => {
    await expect(
      writerWith({ apiKey: null }).write(ORG_SOLO, request),
    ).resolves.toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('desligada no painel não chama a IA', async () => {
    await expect(
      writerWith({ enabled: false }).write(ORG_SOLO, request),
    ).resolves.toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('devolve a frase válida, usa o modelo do painel e registra o sucesso', async () => {
    create.mockResolvedValue(reply('Parabéns, {pessoa}! 🎉'));

    await expect(
      writerWith({ model: 'claude-sonnet-5-5' }).write(ORG_SOLO, request),
    ).resolves.toBe('Parabéns, {pessoa}! 🎉');
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'claude-sonnet-5-5' }),
    );
    expect(runtime).toHaveBeenCalledWith(ORG_SOLO);
    expect(recordSuccess).toHaveBeenCalledWith(ORG_SOLO);
  });

  it('as orientações do admin entram no prompt de sistema, depois das regras', async () => {
    create.mockResolvedValue(reply('Parabéns, {pessoa}!'));

    await writerWith({ instructions: 'Cite o espírito de equipe.' }).write(
      ORG_SOLO,
      request,
    );

    const [[{ system }]] = create.mock.calls as [[{ system: string }]];
    expect(system).toContain('<preferencias>Cite o espírito de equipe.</preferencias>');
    expect(system.indexOf('Responda só com a mensagem')).toBeLessThan(
      system.indexOf('<preferencias>'),
    );
  });

  it('as regras citam a empresa pelo nome', async () => {
    create.mockResolvedValue(reply('Parabéns, {pessoa}!'));

    await writerWith().write(ORG_SOLO, request);

    const [[{ system }]] = create.mock.calls as [[{ system: string }]];
    expect(system).toContain('canal do Microsoft Teams da empresa Solo');
  });

  it.each([
    ['fora das regras', () => create.mockResolvedValue(reply('Parabéns!'))],
    ['com recusa', () => create.mockResolvedValue(reply('', 'refusal'))],
    [
      'cortada',
      () => create.mockResolvedValue(reply('Parabéns, {pessoa}', 'max_tokens')),
    ],
    ['com erro de rede', () => create.mockRejectedValue(new Error('fora do ar'))],
  ])('resposta %s vira null e o motivo fica registrado', async (_label, arrange) => {
    arrange();

    await expect(writerWith().write(ORG_SOLO, request)).resolves.toBeNull();
    expect(recordFailure).toHaveBeenCalledWith(ORG_SOLO, expect.any(String));
  });

  it('sem crédito, o motivo registrado explica o que fazer', async () => {
    create.mockRejectedValue(
      Object.assign(new Error('400 Your credit balance is too low'), { status: 400 }),
    );

    await writerWith().write(ORG_SOLO, request);

    expect(recordFailure).toHaveBeenCalledWith(
      ORG_SOLO,
      expect.stringContaining('sem créditos'),
    );
    expect(create).toHaveBeenCalledTimes(1); // erro de API não é repetido
  });

  it('frase fora das regras: tenta de novo e usa a segunda', async () => {
    create
      .mockResolvedValueOnce(reply('{pessoa} e {pessoa}!'))
      .mockResolvedValueOnce(reply('Parabéns, {pessoa}!'));

    await expect(writerWith().write(ORG_SOLO, request)).resolves.toBe(
      'Parabéns, {pessoa}!',
    );
    expect(create).toHaveBeenCalledTimes(2);
    expect(recordFailure).not.toHaveBeenCalled();
  });

  it('o motivo registrado diz qual regra falhou', async () => {
    create.mockResolvedValue(reply('{pessoa} e {pessoa}!'));

    await writerWith().write(ORG_SOLO, request);

    expect(recordFailure).toHaveBeenCalledWith(
      ORG_SOLO,
      'A mensagem da IA usou {pessoa} 2 vez(es), e não 1.',
    );
  });

  it('o teste do painel troca {pessoa} pelo nome de exemplo', async () => {
    create.mockResolvedValue(reply('Feliz aniversário, {pessoa}! 🎂'));

    await expect(writerWith({ enabled: false }).test(ORG_SOLO)).resolves.toEqual({
      ok: true,
      model: 'claude-haiku-5-5',
      text: 'Feliz aniversário, Maria Silva! 🎂',
    });
  });

  it('o teste sem chave explica o motivo', async () => {
    await expect(writerWith({ apiKey: null }).test(ORG_SOLO)).resolves.toMatchObject({
      ok: false,
    });
  });

  describe('provedor compatível com a OpenAI', () => {
    let fetchMock: jest.SpyInstance;
    const completion = (content: string, finish_reason = 'stop') =>
      new Response(
        JSON.stringify({ choices: [{ message: { content }, finish_reason }] }),
        {
          status: 200,
        },
      );

    beforeEach(() => {
      fetchMock = jest.spyOn(global, 'fetch');
    });
    afterEach(() => fetchMock.mockRestore());

    it('chama o endereço do provedor com a chave dele e não usa o SDK da Anthropic', async () => {
      fetchMock.mockImplementation(() =>
        Promise.resolve(completion('Parabéns, {pessoa}! 🎉')),
      );

      await expect(
        writerWith({
          provider: 'gemini',
          model: 'gemini-flash-latest',
          apiKey: 'AIza-x',
        }).write(ORG_SOLO, request),
      ).resolves.toBe('Parabéns, {pessoa}! 🎉');

      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe(
        'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      );
      expect(init.headers).toMatchObject({ authorization: 'Bearer AIza-x' });
      expect(JSON.parse(init.body as string)).toMatchObject({
        model: 'gemini-flash-latest',
        messages: [{ role: 'system' }, { role: 'user' }],
      });
      expect(create).not.toHaveBeenCalled();
    });

    it('na OpenAI usa max_completion_tokens (aceito pelos modelos de raciocínio)', async () => {
      fetchMock.mockImplementation(() =>
        Promise.resolve(completion('Parabéns, {pessoa}!')),
      );

      await writerWith({ provider: 'openai', model: 'gpt-5-mini' }).write(
        ORG_SOLO,
        request,
      );

      const body = JSON.parse(
        (fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string,
      ) as Record<string, unknown>;
      expect(body).toMatchObject({
        max_completion_tokens: 4000,
        reasoning_effort: 'low',
      });
      expect(body).not.toHaveProperty('max_tokens');
    });

    it('no Azure chama o endpoint do recurso com o cabeçalho api-key', async () => {
      fetchMock.mockImplementation(() =>
        Promise.resolve(completion('Parabéns, {pessoa}!')),
      );

      await writerWith({
        provider: 'azure',
        model: 'minha-implantacao',
        apiKey: 'azure-chave',
        endpoint: 'https://meu-recurso.openai.azure.com',
      }).write(ORG_SOLO, request);

      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://meu-recurso.openai.azure.com/openai/v1/chat/completions');
      expect(init.headers).toMatchObject({ 'api-key': 'azure-chave' });
      expect(init.headers).not.toHaveProperty('authorization');
      const body = JSON.parse(init.body as string) as Record<string, unknown>;
      expect(body).toMatchObject({
        model: 'minha-implantacao',
        max_completion_tokens: 4000,
      });
      expect(body).not.toHaveProperty('reasoning_effort');
    });

    it('no Azure, 404 lista as implantações que existem no recurso', async () => {
      fetchMock.mockImplementation((url: string) =>
        Promise.resolve(
          url.includes('/openai/deployments?')
            ? new Response(
                JSON.stringify({ data: [{ id: 'Solo-gpt-4', model: 'gpt-4.1' }] }),
                { status: 200 },
              )
            : new Response(JSON.stringify({ error: { code: 'DeploymentNotFound' } }), {
                status: 404,
              }),
        ),
      );

      await writerWith({
        provider: 'azure',
        model: 'gpt-5-mini',
        endpoint: 'https://meu-recurso.openai.azure.com',
      }).write(ORG_SOLO, request);

      expect(recordFailure).toHaveBeenCalledWith(
        ORG_SOLO,
        'A implantação "gpt-5-mini" não existe no Azure. Implantações disponíveis neste recurso: Solo-gpt-4 (gpt-4.1). Ajuste o campo Implantação.',
      );
    });

    it('no Azure, se não der para listar, ainda explica o 404', async () => {
      fetchMock.mockImplementation(() =>
        Promise.resolve(new Response('{}', { status: 404 })),
      );

      await writerWith({
        provider: 'azure',
        model: 'gpt-5-mini',
        endpoint: 'https://meu-recurso.openai.azure.com',
      }).write(ORG_SOLO, request);

      expect(recordFailure).toHaveBeenCalledWith(
        ORG_SOLO,
        expect.stringContaining('Confira o nome no portal do Azure'),
      );
    });

    it('resposta cortada (finish_reason=length) não é usada', async () => {
      fetchMock.mockImplementation(() =>
        Promise.resolve(completion('Parabéns, {pessoa}', 'length')),
      );

      await expect(
        writerWith({ provider: 'deepseek', model: 'deepseek-chat' }).write(
          ORG_SOLO,
          request,
        ),
      ).resolves.toBeNull();
      expect(recordFailure).toHaveBeenCalledWith(
        ORG_SOLO,
        expect.stringContaining('stop_reason=length'),
      );
    });

    it.each([
      [
        401,
        { error: { message: 'Incorrect API key provided' } },
        'API key da OpenAI (GPT) inválida',
      ],
      [
        429,
        {
          error: {
            message: 'You exceeded your current quota',
            code: 'insufficient_quota',
          },
        },
        'A conta da OpenAI (GPT) está sem créditos',
      ],
      [
        404,
        { error: { message: 'The model does not exist' } },
        'Modelo não disponível na OpenAI',
      ],
    ])(
      'erro HTTP %i vira uma frase com o nome do provedor',
      async (status, body, expected) => {
        fetchMock.mockImplementation(() =>
          Promise.resolve(new Response(JSON.stringify(body), { status })),
        );

        await writerWith({ provider: 'openai', model: 'gpt-5-mini' }).write(
          ORG_SOLO,
          request,
        );

        expect(recordFailure).toHaveBeenCalledWith(
          ORG_SOLO,
          expect.stringContaining(expected),
        );
        expect(fetchMock).toHaveBeenCalledTimes(1); // erro de API não é repetido
      },
    );
  });
});
