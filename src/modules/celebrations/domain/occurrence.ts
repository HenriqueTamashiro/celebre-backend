import type { CelebrationTemplate, Employee, Notice } from '@prisma/client';
import type { PlainDate } from '../../../shared/time/plain-date';
import type { MessageSource } from './message';

export type { CelebrationTemplate, Notice };

/**
 * Uma publicação prevista: "Aniversário da Beatriz, 17/11 às 09:00, no canal Geral".
 * É o que a Agenda mostra e o que o agendador publica.
 */
export interface Occurrence {
  /** Identifica o que é publicado: "t:<modelo>:<funcionário>" ou "n:<anúncio>". */
  key: string;
  organizationId: string;
  date: PlainDate;
  /** "09:00" */
  time: string;
  kind: 'celebration' | 'notice';
  emoji: string;
  /** Nome da celebração ou título do anúncio. Ex.: "Aniversário" */
  title: string;
  /** Texto curto do calendário. Ex.: "Beatriz" ou "Dia da Consciência Negra" */
  label: string;
  /** Anos completos no dia (tempo de casa, datas com ano). null: não se aplica. */
  years: number | null;
  /** null: todos os canais configurados. */
  channelId: string | null;
  template: CelebrationTemplate | null;
  employee: Employee | null;
  notice: Notice | null;
  message: MessageSource;
  /**
   * Mensagem editada à mão para este dia (tabela occurrence_message), com {pessoa} e
   * {marcado1}. null: a mensagem sai da IA ou do texto-base, como sempre.
   */
  customText: string | null;
  /**
   * Só anúncios: a mensagem da IA fixada no anúncio (notice.ai_text), com {marcado1}.
   * Sai sem chamar a IA. null: a IA escreve na hora (ou sai o texto-base).
   */
  fixedText: string | null;
}

export function templateKey(templateId: string, employeeId: string): string {
  return `t:${templateId}:${employeeId}`;
}

export function noticeKey(noticeId: string): string {
  return `n:${noticeId}`;
}
