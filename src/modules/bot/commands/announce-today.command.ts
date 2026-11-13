import { Injectable } from '@nestjs/common';
import type { TurnContext } from 'botbuilder';
import {
  DailyCelebrationAnnouncer,
  type AnnouncementSummary,
} from '../../announcements/daily-celebration-announcer.service';
import type { CommandInput } from '../turn/command-input';
import { organizationIdOf } from '../turn/turn-organization';
import type { CommandHandler } from './command-handler';

/**
 * "anunciar hoje" — roda o anúncio do dia na hora, sem esperar o cron. Útil para testar.
 * Não duplica parabéns: o anunciador ignora o que já foi publicado hoje.
 */
@Injectable()
export class AnnounceTodayCommand implements CommandHandler {
  readonly requiresAdmin = true;

  constructor(private readonly announcer: DailyCelebrationAnnouncer) {}

  canHandle(input: CommandInput): boolean {
    return input.is('anunciar hoje', 'anunciar');
  }

  async handle(context: TurnContext): Promise<void> {
    await context.sendActivity(
      describe(
        await this.announcer.announceToday(organizationIdOf(context), { force: true }),
      ),
    );
  }
}

function describe(summary: AnnouncementSummary): string {
  if (summary.channels === 0) {
    return 'Nenhum canal configurado. Num canal, escreva `@Celebre configurar canal`.';
  }
  if (summary.celebrations === 0) return 'Nada programado para hoje. 😴';
  return `📣 Anúncios de hoje: **${summary.sent}** enviado(s), ${summary.skipped} já publicado(s), ${summary.failed} com erro.`;
}
