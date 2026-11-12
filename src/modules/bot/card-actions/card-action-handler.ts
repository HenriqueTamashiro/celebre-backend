import type { TurnContext } from 'botbuilder';
import type { SubmitData } from '../turn/submit-data';

/** Reage a um botão Action.Submit cujo `data.action` é igual a `action`. */
export interface CardActionHandler {
  readonly action: string;
  handle(context: TurnContext, data: SubmitData): Promise<void>;
  readonly requiresAdmin?: boolean;
}

export const CARD_ACTION_HANDLERS = Symbol('CARD_ACTION_HANDLERS');
