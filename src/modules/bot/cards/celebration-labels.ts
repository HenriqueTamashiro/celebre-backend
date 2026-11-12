import type { PlainDate } from '../../../shared/time/plain-date';
import {
  dateOf,
  displayNameOf,
  type Celebration,
} from '../../celebrations/domain/celebration';
import {
  CELEBRATION_TYPE_INFO,
  CelebrationType,
} from '../../celebrations/domain/celebration-type';

/** Textos curtos reutilizados por vários cards e respostas do bot. */

/** "🎂 Maria Silva — 15/03" */
export function summaryOf(celebration: Celebration): string {
  return `${CELEBRATION_TYPE_INFO[celebration.type].emoji} ${displayNameOf(celebration)} — ${dateOf(celebration).toDayMonthText()}`;
}

/** 0 → "hoje", 1 → "amanhã", 5 → "em 5 dias" */
export function relativeDay(days: number): string {
  if (days === 0) return 'hoje';
  return days === 1 ? 'amanhã' : `em ${days} dias`;
}

/** 1 → "1 ano", 6 → "6 anos" */
export function yearsLabel(years: number): string {
  return years === 1 ? '1 ano' : `${years} anos`;
}

/** Detalhe das listas: "6 anos de casa" para tempo de empresa. A idade NUNCA é mostrada. */
export function detailOf(celebration: Celebration, on: PlainDate): string {
  const years = dateOf(celebration).yearsCompletedOn(on);
  switch (celebration.type) {
    case CelebrationType.WORK_ANNIVERSARY:
      return years !== null && years > 0
        ? `${yearsLabel(years)} de casa`
        : 'Tempo de empresa';
    case CelebrationType.CUSTOM:
      return years !== null && years > 0 ? yearsLabel(years) : 'Data especial';
    default:
      return 'Aniversário';
  }
}
