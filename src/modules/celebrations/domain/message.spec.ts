import {
  fillPlaceholders,
  greetingRequestOf,
  previewText,
  withPersonMarkers,
  type MessageSource,
} from './message';

describe('mensagem de uma ocorrência', () => {
  const source = (overrides: Partial<MessageSource> = {}): MessageSource => ({
    baseText: '🎂 Feliz aniversário, {Nome}! Bora {Hobby}, {PrimeiroNome}?',
    useAi: true,
    aiInstructions: 'Cite o hobby: {Hobby}.',
    aiPrompt: null,
    mentions: [],
    imageFile: null,
    values: {
      Nome: 'Beatriz Monteiro',
      PrimeiroNome: 'Beatriz',
      Hobby: 'fotografia',
      Anos: '',
    },
    person: { name: 'Beatriz Monteiro', aadObjectId: 'aad-bia' },
    occasion: 'aniversário de uma pessoa do time',
    requiredText: null,
    style: { length: 'SHORT', tones: ['bem-humorado'] },
    ...overrides,
  });

  it('preenche os marcadores conhecidos e deixa os desconhecidos à vista', () => {
    expect(fillPlaceholders('{Nome} gosta de {Hobby} e {Xyz}', source().values)).toBe(
      'Beatriz Monteiro gosta de fotografia e {Xyz}',
    );
  });

  it('a prévia do painel usa o nome de verdade', () => {
    expect(previewText(source().baseText, source())).toBe(
      '🎂 Feliz aniversário, Beatriz Monteiro! Bora fotografia, Beatriz?',
    );
  });

  it('o nome nunca vai para a IA: vira {pessoa} e {primeiro_nome}', () => {
    const request = greetingRequestOf(source());

    expect(request).toEqual({
      occasion: 'aniversário de uma pessoa do time',
      mentionsPerson: true,
      instructions: 'Cite o hobby: fotografia.',
      example: '🎂 Feliz aniversário, {pessoa}! Bora fotografia, {primeiro_nome}?',
      // O estilo é o da celebração, não o da empresa.
      style: { length: 'SHORT', tones: ['bem-humorado'] },
    });
    expect(JSON.stringify(request)).not.toContain('Beatriz');
  });

  it('sem IA na celebração, não há pedido à IA', () => {
    expect(greetingRequestOf(source({ useAi: false }))).toBeNull();
  });

  it('anúncio (sem pessoa) não tem marcadores de pessoa', () => {
    const notice = source({
      person: null,
      values: { Título: 'Dia da Consciência Negra' },
    });
    expect(withPersonMarkers('Hoje é {Título}', notice)).toBe(
      'Hoje é Dia da Consciência Negra',
    );
    expect(greetingRequestOf(notice)?.mentionsPerson).toBe(false);
  });
});
