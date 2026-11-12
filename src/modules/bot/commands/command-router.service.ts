import { Inject, Injectable } from '@nestjs/common';
import type { TurnContext } from 'botbuilder';
import { BotAdminPolicy } from '../security/bot-admin-policy.service';
import type { CommandInput } from '../turn/command-input';
import { COMMAND_HANDLERS, type CommandHandler } from './command-handler';

/**
 * Encontra o comando que reconhece o texto, confere permissão e executa.
 *
 *   "@Celebre listar"
 *     → TurnContext.removeRecipientMention() = "listar"
 *     → CommandInput.of("listar")
 *     → ListCelebrationsCommand.canHandle() = true
 *     → BotAdminPolicy.authorize()  (listar não exige admin)
 *     → ListCelebrationsCommand.handle()
 */
@Injectable()
export class CommandRouter {
  constructor(
    @Inject(COMMAND_HANDLERS) private readonly handlers: CommandHandler[],
    private readonly adminPolicy: BotAdminPolicy,
  ) {}

  async dispatch(context: TurnContext, input: CommandInput): Promise<void> {
    const handler = this.handlers.find((candidate) => candidate.canHandle(input));
    if (!handler) {
      await context.sendActivity(
        '🤔 Não entendi. Digite `ajuda` para ver o que eu sei fazer.',
      );
      return;
    }
    if (await this.adminPolicy.authorize(context, handler.requiresAdmin)) {
      await handler.handle(context, input);
    }
  }
}
