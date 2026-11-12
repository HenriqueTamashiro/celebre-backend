import { InvalidInputError } from '../../../shared/errors/domain-errors';
import { CelebrationDate } from './celebration-date';

describe('CelebrationDate', () => {
  it('ocorre no mesmo dia e mês em qualquer ano', () => {
    const date = CelebrationDate.of(15, 3);

    expect(date.occursOn({ year: 2026, month: 3, day: 15 })).toBe(true);
    expect(date.occursOn({ year: 2030, month: 3, day: 15 })).toBe(true);
    expect(date.occursOn({ year: 2026, month: 3, day: 16 })).toBe(false);
  });

  it('29/02 é celebrado em 28/02 nos anos não bissextos', () => {
    const leapDay = CelebrationDate.of(29, 2);

    expect(leapDay.occursOn({ year: 2026, month: 2, day: 28 })).toBe(true);
    expect(leapDay.occursOn({ year: 2028, month: 2, day: 28 })).toBe(false);
    expect(leapDay.occursOn({ year: 2028, month: 2, day: 29 })).toBe(true);
  });

  it('próxima ocorrência é hoje quando hoje é o dia', () => {
    const today = { year: 2026, month: 10, day: 13 };

    expect(CelebrationDate.of(13, 10).nextOccurrence(today)).toEqual(today);
  });

  it('próxima ocorrência vai para o ano seguinte quando já passou', () => {
    expect(
      CelebrationDate.of(15, 3).nextOccurrence({ year: 2026, month: 10, day: 13 }),
    ).toEqual({
      year: 2027,
      month: 3,
      day: 15,
    });
  });

  it('conta os anos só quando o ano é conhecido', () => {
    const on = { year: 2026, month: 2, day: 10 };

    expect(CelebrationDate.of(10, 2, 2020).yearsCompletedOn(on)).toBe(6);
    expect(CelebrationDate.of(10, 2).yearsCompletedOn(on)).toBeNull();
  });

  it.each([
    [31, 4, null], // abril tem 30 dias
    [0, 1, null],
    [1, 13, null],
    [29, 2, 2023], // 2023 não é bissexto
    [1, 1, 1800], // antes de 1900
    [1.5, 1, null], // não inteiro
  ])('rejeita %p/%p/%p', (day, month, year) => {
    expect(() => CelebrationDate.of(day, month, year)).toThrow(InvalidInputError);
  });

  it('aceita 29/02 sem ano', () => {
    expect(CelebrationDate.of(29, 2).toDayMonthText()).toBe('29/02');
  });
});
