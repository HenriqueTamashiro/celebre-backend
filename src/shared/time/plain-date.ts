/**
 * Uma data de calendário SEM hora e SEM fuso: { year: 2026, month: 3, day: 15 }.
 *
 * Por que não usar `Date`? Um `Date` do JavaScript é um instante (com hora, em UTC).
 * "15/03" num fuso pode ser "14/03" em outro, e esse tipo de erro faz um aniversário
 * ser anunciado no dia errado. Para regras de calendário usamos só ano/mês/dia.
 */
export interface PlainDate {
  readonly year: number;
  readonly month: number; // 1 = janeiro
  readonly day: number;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  // Dia 0 do mês seguinte = último dia deste mês.
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isSameDate(a: PlainDate, b: PlainDate): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

export function compareDates(a: PlainDate, b: PlainDate): number {
  return toEpochDay(a) - toEpochDay(b);
}

export function daysBetween(from: PlainDate, to: PlainDate): number {
  return toEpochDay(to) - toEpochDay(from);
}

export function addDays(date: PlainDate, days: number): PlainDate {
  return fromUtcDate(new Date((toEpochDay(date) + days) * MS_PER_DAY));
}

/** "2026-03-15" */
export function toIsoDate(date: PlainDate): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.year}-${pad(date.month)}-${pad(date.day)}`;
}

/** Aceita só "AAAA-MM-DD" (formato do Input.Date do Adaptive Card). */
export function parseIsoDate(value: string): PlainDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  return date.month >= 1 &&
    date.month <= 12 &&
    date.day >= 1 &&
    date.day <= daysInMonth(date.year, date.month)
    ? date
    : null;
}

/** Para colunas @db.Date do Prisma, que recebem um Date à meia-noite UTC. */
export function toUtcMidnight(date: PlainDate): Date {
  return new Date(toEpochDay(date) * MS_PER_DAY);
}

function toEpochDay(date: PlainDate): number {
  return Date.UTC(date.year, date.month - 1, date.day) / MS_PER_DAY;
}

function fromUtcDate(date: Date): PlainDate {
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}
