import type { Activity } from 'botbuilder';
import type { Occurrence } from '../celebrations/domain/occurrence';

/**
 * Monta a mensagem de uma ocorrência (celebração de um funcionário ou anúncio).
 *
 * O agendador depende desta INTERFACE; a implementação (o Adaptive Card) mora em
 * bot/cards. Trocar o visual do card não exige mexer no agendador (Inversão de Dependência).
 */
export interface AnnouncementMessageFactory {
  create(occurrence: Occurrence): Promise<AnnouncementMessage>;
}

/** O que é enviado ao Teams e o mesmo texto legível, guardado no post para a Agenda. */
export interface AnnouncementMessage {
  activity: Partial<Activity>;
  /** Ex.: "Parabéns, @Beatriz Monteiro! 🎂" */
  text: string;
}

export const ANNOUNCEMENT_MESSAGE_FACTORY = Symbol('ANNOUNCEMENT_MESSAGE_FACTORY');
