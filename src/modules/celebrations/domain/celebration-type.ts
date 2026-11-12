import { CelebrationType } from '@prisma/client';

export { CelebrationType };

/** Rótulo e emoji de cada tipo, usados nos cards e na API. */
export const CELEBRATION_TYPE_INFO: Record<
  CelebrationType,
  { label: string; emoji: string }
> = {
  BIRTHDAY: { label: 'Aniversário', emoji: '🎂' },
  WORK_ANNIVERSARY: { label: 'Tempo de empresa', emoji: '🏆' },
  CUSTOM: { label: 'Data especial', emoji: '📅' },
};

/**
 * Palavra usada no comando de texto → tipo.
 * Ex.: "aniversário" → BIRTHDAY, "empresa" → WORK_ANNIVERSARY. Ignora acentos e maiúsculas.
 */
export function typeFromCommandWord(word: string): CelebrationType | null {
  const normalized = word
    .normalize('NFD')
    .replace(/\p{M}/gu, '') // \p{M} = acentos separados pelo NFD
    .toLowerCase();

  const words: Record<string, CelebrationType> = {
    aniversario: CelebrationType.BIRTHDAY,
    niver: CelebrationType.BIRTHDAY,
    empresa: CelebrationType.WORK_ANNIVERSARY,
    admissao: CelebrationType.WORK_ANNIVERSARY,
    casa: CelebrationType.WORK_ANNIVERSARY,
    data: CelebrationType.CUSTOM,
    evento: CelebrationType.CUSTOM,
    especial: CelebrationType.CUSTOM,
  };
  return words[normalized] ?? null;
}
