import { Injectable } from '@nestjs/common';
import type { TurnContext } from 'botbuilder';
import { BusinessCalendar } from '../../../shared/time/business-calendar.service';
import { CelebrationsService } from '../../celebrations/celebrations.service';
import { CelebrationListCard } from '../cards/celebration-list.card';
import { BotAdminPolicy } from '../security/bot-admin-policy.service';
import type { CommandInput } from '../turn/command-input';
import { organizationIdOf } from '../turn/turn-organization';
import type { CommandHandler } from './command-handler';

/** "listar" — todas as datas; administradores recebem também os botões de remover. */
@Injectable()
export class ListCelebrationsCommand implements CommandHandler {
  constructor(
    private readonly celebrations: CelebrationsService,
    private readonly listCard: CelebrationListCard,
    private readonly adminPolicy: BotAdminPolicy,
    private readonly calendar: BusinessCalendar,
  ) {}

  canHandle(input: CommandInput): boolean {
    return input.is('listar', 'lista', 'datas');
  }

  async handle(context: TurnContext): Promise<void> {
    const all = await this.celebrations.listAll(organizationIdOf(context));
    if (all.length === 0) {
      await context.sendActivity(
        'Ainda não há datas cadastradas. Um administrador pode usar `cadastrar`.',
      );
      return;
    }
    const card = this.listCard.create(
      all,
      this.calendar.today(),
      this.adminPolicy.isAdmin(context),
    );
    await context.sendActivity({ attachments: [card] });
  }
}
