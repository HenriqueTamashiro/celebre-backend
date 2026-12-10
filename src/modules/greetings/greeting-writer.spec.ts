import {
  FIRST_NAME_PLACEHOLDER,
  isUsableGreeting,
  normalizeGreeting,
  PERSON_PLACEHOLDER,
  greetingProblem,
  restorePersonMarker,
} from './greeting-writer';

describe('isUsableGreeting', () => {
  const birthday = { occasion: 'aniversário', mentionsPerson: true };

  it('aceita uma frase com o marcador uma vez', () => {
    expect(isUsableGreeting(`Parabéns, ${PERSON_PLACEHOLDER}! 🎉`, birthday)).toBe(true);
  });

  it.each([
    ['vazia', ''],
    ['sem o marcador', 'Parabéns! 🎉'],
    ['com o marcador duas vezes', `${PERSON_PLACEHOLDER} e ${PERSON_PLACEHOLDER}`],
    ['com menção inventada', `${PERSON_PLACEHOLDER} @todos`],
    ['com HTML', `<at>x</at> ${PERSON_PLACEHOLDER}`],
    ['com link', `${PERSON_PLACEHOLDER} https://exemplo.com`],
    ['longa demais', `${PERSON_PLACEHOLDER} ${'a'.repeat(280)}`],
  ])('recusa frase %s', (_label, text) => {
    expect(isUsableGreeting(text, birthday)).toBe(false);
  });

  it('data sem pessoa não pode ter o marcador', () => {
    const custom = { occasion: 'Fundação', mentionsPerson: false };

    expect(isUsableGreeting('Viva a nossa história! 🎉', custom)).toBe(true);
    expect(isUsableGreeting(`Viva, ${PERSON_PLACEHOLDER}!`, custom)).toBe(false);
  });

  it('exige o fato informado', () => {
    const work = { occasion: 'empresa', mentionsPerson: true, requiredText: '6 anos' };

    expect(isUsableGreeting(`${PERSON_PLACEHOLDER} completa 6 anos!`, work)).toBe(true);
    expect(isUsableGreeting(`${PERSON_PLACEHOLDER} completa 7 anos!`, work)).toBe(false);
  });

  describe('mensagem longa', () => {
    const long = [
      '🎉 Hoje é dia de celebrar!',
      `Nosso time está em festa pelo aniversário de ${PERSON_PLACEHOLDER}.`,
      'Que o novo ciclo traga conquistas, boas ideias e muita alegria.',
      `Parabéns, ${FIRST_NAME_PLACEHOLDER}!`,
      '🥳 Vamos celebrar juntos!',
    ].join('\n');

    it('aceita várias linhas no tamanho longo', () => {
      expect(isUsableGreeting(long, birthday, 'LONG')).toBe(true);
    });

    it('recusa várias linhas no tamanho curto', () => {
      expect(isUsableGreeting(long, birthday, 'SHORT')).toBe(false);
    });

    it.each([
      ['linhas demais', `${PERSON_PLACEHOLDER}\n${Array(8).fill('Viva!').join('\n')}`],
      ['markdown', `**Parabéns**, ${PERSON_PLACEHOLDER}!`],
      ['outro alfabeto', `${PERSON_PLACEHOLDER}, você соблюдает tudo!`],
      [
        'marcador grudado',
        `${PERSON_PLACEHOLDER}! Bom tê-${FIRST_NAME_PLACEHOLDER} aqui.`,
      ],
      [
        'primeiro nome 3 vezes',
        `${PERSON_PLACEHOLDER} ${FIRST_NAME_PLACEHOLDER.repeat(3)}`,
      ],
    ])('recusa %s', (_label, text) => {
      expect(isUsableGreeting(text, birthday, 'LONG')).toBe(false);
    });

    it('data sem pessoa não pode ter {primeiro_nome}', () => {
      const custom = { occasion: 'Fundação', mentionsPerson: false };
      expect(isUsableGreeting(`Viva, ${FIRST_NAME_PLACEHOLDER}!`, custom, 'LONG')).toBe(
        false,
      );
    });
  });

  it('normaliza espaços e linhas vazias', () => {
    expect(normalizeGreeting('  Oi!  \n\n  Tudo bem? ')).toBe('Oi!\nTudo bem?');
  });
});

describe('restorePersonMarker: a IA escreveu o nome em vez de {pessoa}', () => {
  const request = {
    occasion: 'aniversário de uma pessoa do time',
    mentionsPerson: true,
    person: { firstName: 'Marcelo' },
  };

  it('o primeiro nome por extenso vira {pessoa}, e os seguintes {primeiro_nome}', () => {
    expect(restorePersonMarker('Parabéns, Marcelo! Bora, Marcelo!', request)).toBe(
      'Parabéns, {pessoa}! Bora, {primeiro_nome}!',
    );
  });

  it('só {primeiro_nome}: o primeiro vira {pessoa}', () => {
    expect(restorePersonMarker('Feliz dia, {primeiro_nome}! 🎉', request)).toBe(
      'Feliz dia, {pessoa}! 🎉',
    );
  });

  it('com {pessoa} já certo, o nome por extenso vira {primeiro_nome}', () => {
    expect(restorePersonMarker('Hoje é de {pessoa}! Valeu, Marcelo!', request)).toBe(
      'Hoje é de {pessoa}! Valeu, {primeiro_nome}!',
    );
  });

  it('não troca parte de outra palavra', () => {
    expect(restorePersonMarker('{pessoa} e Marcelinho', request)).toBe(
      '{pessoa} e Marcelinho',
    );
  });

  it('data sem pessoa: não mexe no texto', () => {
    expect(
      restorePersonMarker('Feliz dia, Marcelo!', { ...request, mentionsPerson: false }),
    ).toBe('Feliz dia, Marcelo!');
  });
});

describe('greetingProblem: época e anos inventados', () => {
  const december = {
    occasion: 'aniversário de uma pessoa do time',
    mentionsPerson: true,
    date: '10 de dezembro (no Brasil: primavera; época de Natal e fim de ano)',
    person: { firstName: 'Marcelo', tenure: '3 anos' },
  };

  it('recusa inverno em dezembro', () => {
    expect(
      greetingProblem('Parabéns, {pessoa}! Nesse inverno geladinho 🎉', december),
    ).toMatch(/citou "inverno", que não combina/);
  });

  it('aceita a época que a data informa', () => {
    expect(
      greetingProblem('Parabéns, {pessoa}! Bom Natal e boa primavera!', december),
    ).toBeNull();
  });

  it('sem data, recusa qualquer estação', () => {
    expect(
      greetingProblem('Parabéns, {pessoa}! Feliz verão!', {
        ...december,
        date: undefined,
      }),
    ).toMatch(/sem saber a data/);
  });

  it('recusa idade inventada, aceita o tempo de casa recebido', () => {
    expect(greetingProblem('Parabéns, {pessoa}, pelos 39 anos!', december)).toMatch(
      /inventou um número de anos \("39 anos"\)/,
    );
    expect(
      greetingProblem('Parabéns, {pessoa}! Já são 3 anos com a gente!', december),
    ).toBeNull();
  });
});
