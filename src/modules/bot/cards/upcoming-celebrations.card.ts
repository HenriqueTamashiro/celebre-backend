import { Injectable } from '@nestjs/common';
import type { Attachment } from 'botbuilder';
import { daysBetween, type PlainDate } from '../../../shared/time/plain-date';
import { CelebrationDate } from '../../celebrations/domain/celebration-date';
import { yearsLabel } from '../../celebrations/domain/message';
import type { Occurrence } from '../../celebrations/domain/occurrence';
import {
  card,
  column,
  columns,
  subtle,
  text,
  title,
  type CardElement,
} from './adaptive-cards';

/** Um card do Teams fica pesado com muitas linhas. */
export const MAX_CARD_ROWS = 30;

/** "O que vem por aí". Linha de exemplo: 17/11 | 🎂 Beatriz Monteiro · Aniversário · 09:00 | amanhã */
@Injectable()
export class UpcomingCelebrationsCard {
  create(upcoming: Occurrence[], today: PlainDate, days: number): Attachment {
    const body: CardElement[] = [
      title('🗓️ Próximas datas'),
      subtle(`Próximos ${days} dias`),
    ];
    if (upcoming.length === 0) {
      body.push(text('Nada programado nesse período. 😴', { spacing: 'Medium' }));
    }
    body.push(...upcoming.slice(0, MAX_CARD_ROWS).map((item) => row(item, today)));
    if (upcoming.length > MAX_CARD_ROWS) {
      body.push(
        subtle(
          `… e mais ${upcoming.length - MAX_CARD_ROWS}. Veja tudo na Agenda do painel.`,
        ),
      );
    }
    return card(body);
  }
}

function row(item: Occurrence, today: PlainDate): CardElement {
  const who = item.employee?.name ?? item.title;
  const detail = [
    item.kind === 'celebration' ? item.title : 'Anúncio',
    item.years ? yearsLabel(item.years) : null,
    item.time,
  ]
    .filter(Boolean)
    .join(' · ');
  const day = CelebrationDate.fromPlainDate(item.date, false).toDayMonthText();
  return columns(
    column('auto', text(`**${day}**`)),
    column('stretch', text(`${item.emoji} ${who}`), subtle(detail)),
    column('auto', text(relativeDay(daysBetween(today, item.date)))),
  );
}

/** 0 → "hoje", 1 → "amanhã", 5 → "em 5 dias" */
export function relativeDay(days: number): string {
  if (days === 0) return 'hoje';
  return days === 1 ? 'amanhã' : `em ${days} dias`;
}
