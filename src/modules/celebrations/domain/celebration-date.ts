import { InvalidInputError } from '../../../shared/errors/domain-errors';
import {
  compareDates,
  daysInMonth,
  isLeapYear,
  isSameDate,
  type PlainDate,
} from '../../../shared/time/plain-date';

const MIN_YEAR = 1900;
/** Ano bissexto usado para aceitar 29/02 quando não há ano. */
const ANY_LEAP_YEAR = 2024;

/**
 * Data que se repete todo ano: dia + mês, com ano opcional.
 *
 * - `CelebrationDate.of(15, 3)` → todo 15/03 (aniversário sem ano)
 * - `CelebrationDate.of(10, 2, 2020)` → todo 10/02; em 2026 completa 6 anos
 *
 * Regra do 29/02: em anos não bissextos, a celebração acontece em 28/02.
 * O construtor é privado: só se cria por `of()`, que valida. Logo, um
 * CelebrationDate inválido nunca existe.
 */
export class CelebrationDate {
  private constructor(
    readonly day: number,
    readonly month: number,
    readonly year: number | null,
  ) {}

  static of(day: number, month: number, year: number | null = null): CelebrationDate {
    if (!isValid(day, month, year)) {
      const yearText = year === null ? '' : `/${year}`;
      throw new InvalidInputError(`Data inválida: ${pad(day)}/${pad(month)}${yearText}.`);
    }
    return new CelebrationDate(day, month, year);
  }

  static fromPlainDate(date: PlainDate, keepYear: boolean): CelebrationDate {
    return CelebrationDate.of(date.day, date.month, keepYear ? date.year : null);
  }

  /** Em que dia esta data cai no ano informado (aplica a regra do 29/02). */
  inYear(targetYear: number): PlainDate {
    const isLeapDay = this.day === 29 && this.month === 2;
    if (isLeapDay && !isLeapYear(targetYear)) {
      return { year: targetYear, month: 2, day: 28 };
    }
    return { year: targetYear, month: this.month, day: this.day };
  }

  occursOn(date: PlainDate): boolean {
    return isSameDate(this.inYear(date.year), date);
  }

  /** Próxima ocorrência a partir de `from` (inclusive: se for hoje, devolve hoje). */
  nextOccurrence(from: PlainDate): PlainDate {
    const thisYear = this.inYear(from.year);
    return compareDates(thisYear, from) < 0 ? this.inYear(from.year + 1) : thisYear;
  }

  /** Quantos anos se completam em `date`; `null` se o ano não é conhecido. */
  yearsCompletedOn(date: PlainDate): number | null {
    return this.year === null ? null : date.year - this.year;
  }

  /** "15/03" — sem o ano, que na maioria das telas não deve aparecer. */
  toDayMonthText(): string {
    return `${pad(this.day)}/${pad(this.month)}`;
  }
}

function isValid(day: number, month: number, year: number | null): boolean {
  const integers = [day, month, year ?? MIN_YEAR].every(Number.isInteger);
  if (!integers || month < 1 || month > 12 || day < 1) return false;
  if (year !== null && year < MIN_YEAR) return false;
  return day <= daysInMonth(year ?? ANY_LEAP_YEAR, month);
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}
