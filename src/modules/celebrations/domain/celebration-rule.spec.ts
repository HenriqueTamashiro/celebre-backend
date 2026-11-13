import { CelebrationDate } from './celebration-date';
import { CelebrationRule, occurrencesBetween, type RuleSpec } from './celebration-rule';

describe('occurrencesBetween', () => {
  const annual = (overrides: Partial<RuleSpec> = {}): RuleSpec => ({
    rule: CelebrationRule.ANNUAL,
    minYears: 0,
    milestones: [],
    offsetDays: 0,
    ...overrides,
  });
  const after = (offsetDays: number): RuleSpec => ({
    rule: CelebrationRule.AFTER_DAYS,
    minYears: 0,
    milestones: [],
    offsetDays,
  });
  const nov = {
    from: { year: 2026, month: 11, day: 1 },
    to: { year: 2026, month: 11, day: 30 },
  };
  const between = (spec: RuleSpec, date: CelebrationDate, range = nov) =>
    occurrencesBetween(spec, date, range.from, range.to);

  it('todo ano na data, com os anos completos', () => {
    expect(between(annual(), CelebrationDate.of(17, 11, 1993))).toEqual([
      { date: { year: 2026, month: 11, day: 17 }, years: 33 },
    ]);
  });

  it('sem ano (aniversário "17/11"): acontece, mas sem contar anos', () => {
    expect(between(annual(), CelebrationDate.of(17, 11))).toEqual([
      { date: { year: 2026, month: 11, day: 17 }, years: null },
    ]);
  });

  it('"a partir de 1 ano" pula o ano da admissão e exige o ano', () => {
    expect(between(annual({ minYears: 1 }), CelebrationDate.of(11, 11, 2026))).toEqual(
      [],
    );
    expect(
      between(annual({ minYears: 1 }), CelebrationDate.of(11, 11, 2016)),
    ).toHaveLength(1);
    expect(between(annual({ minYears: 1 }), CelebrationDate.of(11, 11))).toEqual([]);
  });

  it('"só marcos" acontece apenas nos anos escolhidos', () => {
    const spec = annual({ milestones: [5, 10, 15] });
    expect(between(spec, CelebrationDate.of(11, 11, 2016))).toHaveLength(1); // 10 anos
    expect(between(spec, CelebrationDate.of(11, 11, 2017))).toEqual([]); // 9 anos
  });

  it('data no futuro (admissão em dezembro de 2026) ainda não acontece', () => {
    const range = {
      from: { year: 2026, month: 1, day: 1 },
      to: { year: 2026, month: 12, day: 31 },
    };
    expect(between(annual(), CelebrationDate.of(20, 12, 2027), range)).toEqual([]);
  });

  it('período que atravessa o ano acha as duas ocorrências', () => {
    const range = {
      from: { year: 2026, month: 1, day: 1 },
      to: { year: 2027, month: 12, day: 31 },
    };
    expect(
      between(annual(), CelebrationDate.of(15, 3), range).map((hit) => hit.date.year),
    ).toEqual([2026, 2027]);
  });

  it('N dias depois: uma vez só, e só com o ano', () => {
    // Admissão em 03/08/2026 + 90 dias = 01/11/2026 (fim da experiência)
    expect(between(after(90), CelebrationDate.of(3, 8, 2026))).toEqual([
      { date: { year: 2026, month: 11, day: 1 }, years: null },
    ]);
    expect(between(after(90), CelebrationDate.of(3, 8, 2025))).toEqual([]);
    expect(between(after(0), CelebrationDate.of(3, 11))).toEqual([]);
  });
});
