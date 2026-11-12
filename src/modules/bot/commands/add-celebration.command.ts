import { Injectable } from '@nestjs/common';
import type { TurnContext } from 'botbuilder';
import { CelebrationsService } from '../../celebrations/celebrations.service';
import { summaryOf } from '../cards/celebration-labels';
import type { CommandInput } from '../turn/command-input';
import { organizationIdOf } from '../turn/turn-organization';
import { CelebrationCommandParser } from './celebration-command.parser';
import type { CommandHandler } from './command-handler';

/**
 * "cadastrar aniversário 15/03 Maria Silva" — cadastro rápido por texto.
 * Erros de formato/regra viram InvalidInputError, que o CelebreBot responde no chat.
 */
@Injectable()
export class AddCelebrationCommand implements CommandHandler {
  readonly requiresAdmin = true;

  constructor(
    private readonly parser: CelebrationCommandParser,
    private readonly celebrations: CelebrationsService,
  ) {}

  canHandle(input: CommandInput): boolean {
    return this.parser.looksLikeQuickAdd(input.normalized);
  }

  async handle(context: TurnContext, input: CommandInput): Promise<void> {
    const saved = await this.celebrations.create(
      organizationIdOf(context),
      this.parser.parse(input.original),
    );
    await context.sendActivity(`✅ Data cadastrada: ${summaryOf(saved)}`);
  }
}
