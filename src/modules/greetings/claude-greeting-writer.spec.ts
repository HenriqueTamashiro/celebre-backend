import { ORG_SOLO } from '../../test-support/fixtures';
import type { AiRuntimeConfig, AiSettingsService } from './ai-settings.service';
import { ClaudeGreetingWriter } from './claude-greeting-writer.service';

const create = jest.fn();

jest.mock('@anthropic-ai/sdk', () => ({
  __esModule: true,
  default: jest.fn(() => ({ messages: { create } })),
}));

describe('ClaudeGreetingWriter', () => {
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
      model: 'claude-haiku-5-5',
      length: 'SHORT',
      instructions: null,
      tones: ['caloroso'],
      apiKey: 'chave',
      ...overrides,
    };
    runtime = jest.fn().mockResolvedValue(config);
    return new ClaudeGreetingWriter({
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
});
