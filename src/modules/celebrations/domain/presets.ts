import { CelebrationRule } from '@prisma/client';
import { BIRTH_DATE, HIRE_DATE } from '../../employees/domain/employee-fields';

/**
 * Celebrações que toda empresa ganha ("PADRÃO" no painel). O admin pode editar e pausar,
 * mas não excluir. São criadas pelo CelebrationTemplatesService.ensureDefaults().
 */
export const PRESETS = [
  {
    preset: 'BIRTHDAY',
    emoji: '🎂',
    name: 'Aniversário',
    rule: CelebrationRule.ANNUAL,
    dateField: BIRTH_DATE,
    minYears: 0,
    offsetDays: 0,
    active: true,
    baseText: '🎂 Hoje é aniversário de {Nome}! Deixe seus parabéns aqui na conversa. 🎉',
  },
  {
    preset: 'WORK_ANNIVERSARY',
    emoji: '🏅',
    name: 'Anos de empresa',
    rule: CelebrationRule.ANNUAL,
    dateField: HIRE_DATE,
    minYears: 1,
    offsetDays: 0,
    active: true,
    baseText:
      '🏆 Hoje {Nome} completa {Anos} de empresa! Obrigado por fazer parte do time. 👏',
  },
  {
    preset: 'WELCOME',
    emoji: '👋',
    name: 'Boas-vindas',
    rule: CelebrationRule.AFTER_DAYS,
    dateField: HIRE_DATE,
    minYears: 0,
    offsetDays: 0,
    active: true,
    baseText: '👋 Hoje é o primeiro dia de {Nome} com a gente! Deem as boas-vindas. 🎈',
  },
  {
    preset: 'PROBATION_END',
    emoji: '🚀',
    name: 'Fim da experiência (90 dias)',
    rule: CelebrationRule.AFTER_DAYS,
    dateField: HIRE_DATE,
    minYears: 0,
    offsetDays: 90,
    active: false,
    baseText: '🚀 {Nome} completou 90 dias de casa! Parabéns pela jornada até aqui.',
  },
] as const;

/** Como a IA entende cada celebração padrão. As personalizadas usam o nome dado pelo admin. */
export const PRESET_OCCASIONS: Record<string, string> = {
  BIRTHDAY: 'aniversário de uma pessoa do time',
  WORK_ANNIVERSARY: 'uma pessoa do time completa {Anos} de empresa',
  WELCOME: 'primeiro dia de uma pessoa na empresa',
  PROBATION_END:
    'uma pessoa do time completa 90 dias de empresa (fim do período de experiência)',
};
