import { daysBetween, toIsoDate, type PlainDate } from '../../../shared/time/plain-date';
import type { Celebration, UpcomingCelebration } from '../domain/celebration';
import { CELEBRATION_TYPE_INFO } from '../domain/celebration-type';

/** O que a API devolve. Escolhemos os campos: o registro do banco nunca sai "cru". */
export function toCelebrationResponse(celebration: Celebration) {
  return {
    id: celebration.id,
    type: celebration.type,
    typeLabel: CELEBRATION_TYPE_INFO[celebration.type].label,
    title: celebration.title,
    personName: celebration.personName,
    personAadObjectId: celebration.personAadObjectId,
    day: celebration.day,
    month: celebration.month,
    year: celebration.year,
    message: celebration.message,
    headline: celebration.headline,
  };
}

export type CelebrationResponse = ReturnType<typeof toCelebrationResponse>;

/**
 * Ex.: { "date": "2026-10-15", "daysUntil": 2, "announcedAt": null, "celebration": { ... } }
 *
 * `announcedAt`: quando a data de HOJE já foi publicada no Teams; null se ainda não foi
 * (ou se a data não é hoje). Vem de `announcedToday`, montado com CelebrationAgenda.announcedOn.
 */
export function toUpcomingResponse(
  item: UpcomingCelebration,
  today: PlainDate,
  announcedToday: ReadonlyMap<string, Date> = new Map(),
) {
  const daysUntil = daysBetween(today, item.date);
  return {
    date: toIsoDate(item.date),
    daysUntil,
    announcedAt:
      daysUntil === 0 ? (announcedToday.get(item.celebration.id) ?? null) : null,
    celebration: toCelebrationResponse(item.celebration),
  };
}
