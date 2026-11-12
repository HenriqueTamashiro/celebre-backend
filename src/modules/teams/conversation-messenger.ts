import type { Activity, ConversationReference } from 'botbuilder';

/**
 * Envia uma mensagem para uma conversa do Teams SEM que ninguém tenha escrito antes
 * (mensagem "proativa"), a partir do endereço salvo (ConversationReference).
 *
 * O agendador depende desta interface, não do botbuilder: nos testes basta um objeto
 * com `send()`. Em TypeScript interfaces somem na compilação, então o Nest injeta pelo
 * token abaixo — `@Inject(CONVERSATION_MESSENGER)`.
 */
export interface ConversationMessenger {
  send(
    destination: Partial<ConversationReference>,
    activity: Partial<Activity>,
  ): Promise<void>;
}

export const CONVERSATION_MESSENGER = Symbol('CONVERSATION_MESSENGER');
