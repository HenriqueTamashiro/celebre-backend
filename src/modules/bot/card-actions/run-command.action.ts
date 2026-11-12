import { Injectable } from '@nestjs/common';
import type { TurnContext } from 'botbuilder';
import { CardAction, COMMAND_FIELD } from '../cards/card-actions';
import { CommandRouter } from '../commands/command-router.service';
import { CommandInput } from '../turn/command-input';
import type { SubmitData } from '../turn/submit-data';
import type { CardActionHandler } from './card-action-handler';

/**
 * Botões que equivalem a digitar um comando ("🗓️ Próximas datas" → "proximas").
 * Repassa ao CommandRouter, que faz a MESMA checagem de admin do texto digitado —
 * um botão forjado não "pula" a permissão.
 */
@Injectable()
export class RunCommandAction implements CardActionHandler {
  readonly action = CardAction.RUN_COMMAND;

  constructor(private readonly commandRouter: CommandRouter) {}

  async handle(context: TurnContext, data: SubmitData): Promise<void> {
    await this.commandRouter.dispatch(context, CommandInput.of(data.text(COMMAND_FIELD)));
  }
}
