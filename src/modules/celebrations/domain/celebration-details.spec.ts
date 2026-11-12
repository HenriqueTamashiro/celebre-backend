import { CelebrationDate } from './celebration-date';
import { createCelebrationDetails } from './celebration-details';
import { CelebrationType } from './celebration-type';

const MARCH_15 = CelebrationDate.of(15, 3);

describe('createCelebrationDetails', () => {
  it('aniversário exige o nome da pessoa', () => {
    expect(() =>
      createCelebrationDetails({
        type: CelebrationType.BIRTHDAY,
        personName: '  ',
        date: MARCH_15,
      }),
    ).toThrow('aniversariante');
  });

  it('tempo de empresa exige o ano de admissão', () => {
    expect(() =>
      createCelebrationDetails({
        type: CelebrationType.WORK_ANNIVERSARY,
        personName: 'João',
        date: MARCH_15,
      }),
    ).toThrow('ano de admissão');
  });

  it('data especial exige título', () => {
    expect(() =>
      createCelebrationDetails({
        type: CelebrationType.CUSTOM,
        title: '',
        date: MARCH_15,
      }),
    ).toThrow('título');
  });

  it('transforma textos vazios em null e apara espaços', () => {
    const details = createCelebrationDetails({
      type: CelebrationType.BIRTHDAY,
      title: '',
      personName: '  Maria Silva ',
      personAadObjectId: ' ',
      date: MARCH_15,
      message: '',
    });

    expect(details).toMatchObject({
      personName: 'Maria Silva',
      title: null,
      personAadObjectId: null,
      message: null,
    });
  });

  describe('frase principal (headline)', () => {
    const birthday = (headline?: string | null) =>
      createCelebrationDetails({
        type: CelebrationType.BIRTHDAY,
        personName: 'Maria',
        date: MARCH_15,
        headline,
      });

    it('ausente continua ausente: ao editar, mantém a frase salva', () => {
      expect(birthday().headline).toBeUndefined();
    });

    it('texto vazio vira null: volta ao automático', () => {
      expect(birthday('   ').headline).toBeNull();
    });

    it('recusa < e > e frases longas demais', () => {
      expect(() => birthday('Oi <at>Maria</at>')).toThrow('< e >');
      expect(() => birthday('a'.repeat(301))).toThrow('300');
    });
  });

  it('rejeita tipo desconhecido (ex.: vindo de um card forjado)', () => {
    expect(() =>
      createCelebrationDetails({ type: 'FESTA' as CelebrationType, date: MARCH_15 }),
    ).toThrow('tipo');
  });
});
