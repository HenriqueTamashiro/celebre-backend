import { CelebrationRule } from '@prisma/client';
import { addDays, compareDates, type PlainDate } from '../../../shared/time/plain-date';
import type { CelebrationDate } from './celebration-date';

export { CelebrationRule };

/** A parte de um modelo de celebração que decide QUANDO ele acontece. */
export interface RuleSpec {
  rule: CelebrationRule;
  /** ANNUAL: só a partir de N anos (0 = desde o primeiro). */
  minYears: number;
  /** ANNUAL: só nesses anos (ex.: [5, 10, 15]). Vazio: todo ano. */
  milestones: number[];
  /** AFTER_DAYS: dias depois da data (0 = no próprio dia). */
  offsetDays: number;
}

/** Um dia em que o modelo acontece para uma pessoa. `years`: anos completos naquele dia. */
export interface RuleHit {
  date: PlainDate;
  years: number | null;
}

/**
 * Em quais dias, entre `from` e `to` (inclusive), o modelo acontece para esta data.
 *
 * ANNUAL — "Anos de empresa", a partir de 1 ano, admissão em 10/02/2020:
 *   em 2026 → [{ 2026-02-10, years: 6 }]; com marcos [5, 10] → nada em 2026, sim em 2030.
 *   Sem ano na data (aniversário "15/03"): acontece todo ano, mas só se não houver
 *   exigência de anos (minYears > 0 ou marcos precisam do ano).
 *
 * AFTER_DAYS — "Fim da experiência", 90 dias depois da admissão em 2026-08-03:
 *   → [{ 2026-11-01 }], uma vez só. Precisa do ano da data.
 */
export function occurrencesBetween(
  spec: RuleSpec,
  date: CelebrationDate,
  from: PlainDate,
  to: PlainDate,
): RuleHit[] {
  if (spec.rule === CelebrationRule.AFTER_DAYS) {
    const start = date.toPlainDate();
    if (!start) return [];
    const day = addDays(start, spec.offsetDays);
    return isBetween(day, from, to) ? [{ date: day, years: null }] : [];
  }

  const hits: RuleHit[] = [];
  for (let year = from.year; year <= to.year; year++) {
    const day = date.inYear(year);
    if (!isBetween(day, from, to)) continue;

    const years = date.yearsCompletedOn(day);
    if (years !== null && years < 0) continue; // a data ainda não aconteceu
    if (spec.minYears > 0 && (years === null || years < spec.minYears)) continue;
    if (
      spec.milestones.length > 0 &&
      (years === null || !spec.milestones.includes(years))
    ) {
      continue;
    }
    hits.push({ date: day, years });
  }
  return hits;
}

function isBetween(day: PlainDate, from: PlainDate, to: PlainDate): boolean {
  return compareDates(day, from) >= 0 && compareDates(day, to) <= 0;
}
