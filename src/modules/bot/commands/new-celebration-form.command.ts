import { Injectable } from '@nestjs/common';
import type { TurnContext } from 'botbuilder';
import { CelebrationFormCard } from '../cards/celebration-form.card';
import type { CommandInput } from '../turn/command-input';
import type { CommandHandler } from './command-handler';

/** "cadastrar" (sozinho) — envia o formulário. Com argumentos, quem trata é o AddCelebrationCommand. */
@Injectable()
export class NewCelebrationFormCommand implements CommandHandler {
  readonly requiresAdmin = true;

  constructor(private readonly formCard: CelebrationFormCard) {}

  canHandle(input: CommandInput): boolean {
    return input.is('cadastrar', 'nova', 'nova data', 'adicionar');
  }

  async handle(context: TurnContext): Promise<void> {
    await context.sendActivity({ attachments: [this.formCard.create()] });
  }
}
