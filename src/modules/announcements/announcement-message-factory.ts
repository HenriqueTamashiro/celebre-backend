import type { Activity } from 'botbuilder';
import type { PlainDate } from '../../shared/time/plain-date';
import type { Celebration } from '../celebrations/domain/celebration';

/**
 * Monta a mensagem de parabéns de uma celebração.
 *
 * O agendador depende desta INTERFACE; a implementação (o Adaptive Card) mora em
 * bot/cards. Trocar o visual do card não exige mexer no agendador (Inversão de Dependência).
 */
export interface AnnouncementMessageFactory {
  /** @returns null quando não há o que anunciar (ex.: admissão com ano no futuro) */
  create(
    celebration: Celebration,
    celebratedOn: PlainDate,
  ): Promise<Partial<Activity> | null>;
}

export const ANNOUNCEMENT_MESSAGE_FACTORY = Symbol('ANNOUNCEMENT_MESSAGE_FACTORY');
