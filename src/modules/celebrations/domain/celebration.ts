import type { Celebration } from '@prisma/client';
import type { PlainDate } from '../../../shared/time/plain-date';
import { CelebrationDate } from './celebration-date';
import { CelebrationType } from './celebration-type';

/** O registro como vem do banco (tipo gerado pelo Prisma a partir do schema). */
export type { Celebration };

/** Uma celebração e o dia exato em que vai acontecer. Ex.: (aniversário da Maria, 2026-03-15). */
export interface UpcomingCelebration {
  readonly celebration: Celebration;
  readonly date: PlainDate;
}

export function dateOf(celebration: Celebration): CelebrationDate {
  return CelebrationDate.of(celebration.day, celebration.month, celebration.year);
}

/** Nome curto para listas: a pessoa (aniversários) ou o título (datas especiais). */
export function displayNameOf(celebration: Celebration): string {
  const name =
    celebration.type === CelebrationType.CUSTOM
      ? celebration.title
      : celebration.personName;
  return name ?? '—';
}
