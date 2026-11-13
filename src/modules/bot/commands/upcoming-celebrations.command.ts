import { Injectable } from '@nestjs/common';
import type { TurnContext } from 'botbuilder';
import { BusinessCalendar } from '../../../shared/time/business-calendar.service';
import { addDays } from '../../../shared/time/plain-date';
import { CelebrationAgenda } from '../../celebrations/celebration-agenda.service';
import { UpcomingCelebrationsCard } from '../cards/upcoming-celebrations.card';
import type { CommandInput } from '../turn/command-input';
import { organizationIdOf } from '../turn/turn-organization';
import type { CommandHandler } from './command-handler';

const DEFAULT_DAYS = 30;
const MAX_DAYS = 120;

/** `(\d{1,3})` captura o nº de dias; `(?: ...)?` torna o trecho opcional. */
const PATTERN = /^(?:proximas|proximos|agenda)(?: (\d{1,3}))?$/;

/** "próximas" ou "próximas 7" — o número opcional é a quantidade de dias. */
@Injectable()
export class UpcomingCelebrationsCommand implements CommandHandler {
  constructor(
    private readonly agenda: CelebrationAgenda,
    private readonly card: UpcomingCelebrationsCard,
    private readonly calendar: BusinessCalendar,
  ) {}

  canHandle(input: CommandInput): boolean {
    return PATTERN.test(input.normalized);
  }

  async handle(context: TurnContext, input: CommandInput): Promise<void> {
    const requested = PATTERN.exec(input.normalized)?.[1];
    const days = requested ? Math.min(Number(requested), MAX_DAYS) : DEFAULT_DAYS;
    const today = this.calendar.today();
    const upcoming = await this.agenda.occurrences(
      organizationIdOf(context),
      today,
      addDays(today, days),
    );
    await context.sendActivity({
      attachments: [this.card.create(upcoming, today, days)],
    });
  }
}
