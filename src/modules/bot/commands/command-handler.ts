import type { TurnContext } from 'botbuilder';
import type { CommandInput } from '../turn/command-input';

/**
 * Um comando de texto do bot (ex.: "listar"). Para criar um novo comando basta uma
 * nova classe que implemente esta interface e entre na lista COMMAND_HANDLERS do
 * BotModule — o CommandRouter não muda (princípio Aberto/Fechado).
 */
export interface CommandHandler {
  canHandle(input: CommandInput): boolean;
  handle(context: TurnContext, input: CommandInput): Promise<void>;
  /** Comandos que alteram dados marcam `true`. Quem confere é o CommandRouter. */
  readonly requiresAdmin?: boolean;
}

export const COMMAND_HANDLERS = Symbol('COMMAND_HANDLERS');
