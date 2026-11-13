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

  /**
   * Formato guardado no banco: "1990-03-15", ou "--03-15" sem ano (padrão ISO 8601).
   * Vazio ou inválido → null.
   */
  static fromStorage(value: string | null | undefined): CelebrationDate | null {
    const match = /^(\d{4}|-)-(\d{2})-(\d{2})$/.exec(value?.trim() ?? '');
    if (!match) return null;
    const year = match[1] === '-' ? null : Number(match[1]);
    return CelebrationDate.tryOf(Number(match[3]), Number(match[2]), year);
  }

  /** Como se digita: "15/03/1990" ou "15/03". Vazio ou inválido → null. */
  static fromText(value: string | null | undefined): CelebrationDate | null {
    const match = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(value?.trim() ?? '');
    if (!match) return null;
    return CelebrationDate.tryOf(
      Number(match[1]),
      Number(match[2]),
      match[3] ? Number(match[3]) : null,
    );
  }

  private static tryOf(day: number, month: number, year: number | null) {
    return isValid(day, month, year) ? new CelebrationDate(day, month, year) : null;
  }

  /** "1990-03-15" ou "--03-15". */
  toStorage(): string {
    const year = this.year === null ? '-' : String(this.year).padStart(4, '0');
    return `${year}-${pad(this.month)}-${pad(this.day)}`;
  }

  /** "15/03/1990" ou "15/03". */
  toText(): string {
    return this.year === null
      ? this.toDayMonthText()
      : `${this.toDayMonthText()}/${this.year}`;
  }

  /** A data completa; null quando o ano não é conhecido. */
  toPlainDate(): PlainDate | null {
    return this.year === null
      ? null
      : { year: this.year, month: this.month, day: this.day };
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
