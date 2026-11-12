import { Inject, Injectable } from '@nestjs/common';
import type { TurnContext } from 'botbuilder';
import { BotAdminPolicy } from '../security/bot-admin-policy.service';
import type { SubmitData } from '../turn/submit-data';
import { CARD_ACTION_HANDLERS, type CardActionHandler } from './card-action-handler';

/**
 * Indexa os handlers pelo nome da ação e despacha o clique.
 * Ex.: { "action": "deleteCelebration", ... } → DeleteCelebrationAction.
 */
@Injectable()
export class CardActionRouter {
  private readonly handlersByAction: Map<string, CardActionHandler>;

  constructor(
    @Inject(CARD_ACTION_HANDLERS) handlers: CardActionHandler[],
    private readonly adminPolicy: BotAdminPolicy,
  ) {
    this.handlersByAction = new Map(handlers.map((handler) => [handler.action, handler]));
    if (this.handlersByAction.size !== handlers.length) {
      throw new Error('Duas classes de CardActionHandler declaram a mesma ação.');
    }
  }

  async dispatch(context: TurnContext, data: SubmitData): Promise<void> {
    const handler = this.handlersByAction.get(data.action);
    if (!handler) {
      await context.sendActivity(
        'Ação desconhecida. Este card pode ser de uma versão antiga do Celebre.',
      );
      return;
    }
    if (await this.adminPolicy.authorize(context, handler.requiresAdmin)) {
      await handler.handle(context, data);
    }
  }
}
