import { Injectable } from '@nestjs/common';
import type { Attachment } from 'botbuilder';
import { daysBetween, type PlainDate } from '../../../shared/time/plain-date';
import {
  dateOf,
  displayNameOf,
  type UpcomingCelebration,
} from '../../celebrations/domain/celebration';
import { CELEBRATION_TYPE_INFO } from '../../celebrations/domain/celebration-type';
import {
  card,
  column,
  columns,
  subtle,
  text,
  title,
  type CardElement,
} from './adaptive-cards';
import { MAX_CARD_ROWS } from './celebration-list.card';
import { detailOf, relativeDay } from './celebration-labels';

/** "O que vem por aí". Linha de exemplo: 15/03 | 🎂 Maria Silva · Aniversário | amanhã */
@Injectable()
export class UpcomingCelebrationsCard {
  create(upcoming: UpcomingCelebration[], today: PlainDate, days: number): Attachment {
    const body: CardElement[] = [
      title('🗓️ Próximas datas'),
      subtle(`Próximos ${days} dias`),
    ];
    if (upcoming.length === 0) {
      body.push(text('Nenhuma data nesse período. 😴', { spacing: 'Medium' }));
    }
    body.push(...upcoming.slice(0, MAX_CARD_ROWS).map((item) => this.row(item, today)));
    return card(body);
  }

  private row({ celebration, date }: UpcomingCelebration, today: PlainDate): CardElement {
    return columns(
      column('auto', text(`**${dateOf(celebration).toDayMonthText()}**`)),
      column(
        'stretch',
        text(
          `${CELEBRATION_TYPE_INFO[celebration.type].emoji} ${displayNameOf(celebration)}`,
        ),
        subtle(detailOf(celebration, date)),
      ),
      column('auto', text(relativeDay(daysBetween(today, date)))),
    );
  }
}
