import {
  FIRST_NAME_PLACEHOLDER,
  isUsableGreeting,
  normalizeGreeting,
  PERSON_PLACEHOLDER,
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
