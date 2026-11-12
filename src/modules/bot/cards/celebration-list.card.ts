import { Injectable } from '@nestjs/common';
import type { Attachment } from 'botbuilder';
import type { PlainDate } from '../../../shared/time/plain-date';
import {
  dateOf,
  displayNameOf,
  type Celebration,
} from '../../celebrations/domain/celebration';
import { CELEBRATION_TYPE_INFO } from '../../celebrations/domain/celebration-type';
import {
  actionSet,
  card,
  column,
  columns,
  submit,
  subtle,
  text,
  title,
  type CardElement,
} from './adaptive-cards';
import { CardAction, CELEBRATION_ID_FIELD } from './card-actions';
import { detailOf } from './celebration-labels';

/** Um card do Teams tem limite de ~28 KB; 40 linhas fica com folga. */
export const MAX_CARD_ROWS = 40;

/** Todas as datas, na ordem do calendário. Administradores veem "Remover" em cada linha. */
@Injectable()
export class CelebrationListCard {
  create(
    celebrations: Celebration[],
    today: PlainDate,
    showAdminActions: boolean,
  ): Attachment {
    const body: CardElement[] = [
      title(`📋 Datas cadastradas (${celebrations.length})`),
      ...celebrations
        .slice(0, MAX_CARD_ROWS)
        .map((celebration) => this.row(celebration, today, showAdminActions)),
    ];
    if (celebrations.length > MAX_CARD_ROWS) {
      body.push(
        subtle(`…e mais ${celebrations.length - MAX_CARD_ROWS}. Veja todas no painel.`),
      );
    }
    return card(body);
  }

  private row(
    celebration: Celebration,
    today: PlainDate,
    showAdminActions: boolean,
  ): CardElement {
    const cells = [
      column('auto', text(`**${dateOf(celebration).toDayMonthText()}**`)),
      column(
        'stretch',
        text(
          `${CELEBRATION_TYPE_INFO[celebration.type].emoji} ${displayNameOf(celebration)}`,
        ),
        subtle(detailOf(celebration, today)),
      ),
    ];
    if (showAdminActions) {
      cells.push(
        column(
          'auto',
          actionSet(
            submit('🗑️ Remover', {
              action: CardAction.DELETE_CELEBRATION,
              [CELEBRATION_ID_FIELD]: celebration.id,
            }),
          ),
        ),
      );
    }
    return columns(...cells);
  }
}
