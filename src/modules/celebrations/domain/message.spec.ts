import {
  customTextForDisplay,
  customTextToMarkers,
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

  it('a IA recebe o texto-base sem formatação (ela não pode escrever markdown)', () => {
    const request = greetingRequestOf(
      source({ baseText: '**Parabéns**, {Nome}! _Bora_:\n- bolo\n1. café' }),
    );

    expect(request?.example).toBe('Parabéns, {pessoa}! Bora:\nbolo\ncafé');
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

describe('mensagem editada para um dia (Agenda)', () => {
  const source: MessageSource = {
    baseText: '',
    useAi: true,
    aiInstructions: null,
    aiPrompt: null,
    values: {},
    person: { name: 'Ana Maria', aadObjectId: 'aad-ana' },
    occasion: 'aniversário',
    requiredText: null,
    style: { length: 'SHORT', tones: [] },
    mentions: [
      { aadObjectId: 'aad-ana-souza', name: 'Ana Maria Souza' },
      { aadObjectId: 'aad-diego', name: 'Diego Manarelli' },
    ],
    imageFile: null,
  };

  it('nomes (com ou sem @) voltam a ser marcadores; o mais longo primeiro', () => {
    expect(
      customTextToMarkers(
        '  Parabéns, @Ana Maria! A @Ana Maria Souza e Diego Manarelli trouxeram bolo.  ',
        source,
      ),
    ).toBe('Parabéns, {pessoa}! A {marcado1} e {marcado2} trouxeram bolo.');
  });

  it('aceita {@Nome} (formato do texto-base) na mensagem editada', () => {
    expect(customTextToMarkers('Valeu, {@Diego Manarelli}!', source)).toBe(
      'Valeu, {marcado2}!',
    );
  });

  it('tira <at> digitado à mão: só o código cria menções', () => {
    expect(customTextToMarkers('Oi <at>Fulano</at>!', source)).toBe('Oi Fulano!');
  });

  it('o painel mostra os marcadores como @nomes (ida e volta dá o mesmo texto)', () => {
    const shown = customTextForDisplay('Parabéns, {pessoa}! Valeu, {marcado2}.', source);
    expect(shown).toBe('Parabéns, @Ana Maria! Valeu, @Diego Manarelli.');
    expect(customTextToMarkers(shown, source)).toBe(
      'Parabéns, {pessoa}! Valeu, {marcado2}.',
    );
  });
});
