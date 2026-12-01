import { CelebrationRule, type CelebrationTemplate, type Employee } from '@prisma/client';

/** Duas empresas para os testes de isolamento: a "Solo" (padrão) e a "Acme". */
export const ORG_SOLO = '00000000-0000-4000-8000-000000000001';
export const ORG_ACME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

/** Monta um funcionário para testes, sobrescrevendo só o que interessa. */
export function anEmployee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    organizationId: ORG_SOLO,
    name: 'Beatriz Monteiro',
    email: null,
    aadObjectId: null,
    jobTitle: null,
    birthDate: '1993-11-17',
    hireDate: '2021-05-10',
    customFields: {},
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides,
  };
}

/** Monta uma celebração (modelo) para testes: por padrão, o "Aniversário". */
export function aTemplate(
  overrides: Partial<CelebrationTemplate> = {},
): CelebrationTemplate {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    organizationId: ORG_SOLO,
    preset: 'BIRTHDAY',
    emoji: '🎂',
    name: 'Aniversário',
    active: true,
    rule: CelebrationRule.ANNUAL,
    dateField: 'birthDate',
    minYears: 0,
    milestones: [],
    offsetDays: 0,
    channelId: null,
    time: '09:00',
    useAi: false,
    aiInstructions: null,
    aiPrompt: null,
    mentions: [],
    imageFile: null,
    aiLength: 'LONG',
    aiTones: [],
    baseText: 'Hoje é aniversário de {Nome}!',
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides,
  };
}
