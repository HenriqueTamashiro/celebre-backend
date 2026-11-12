import type { Celebration } from '@prisma/client';
import { CelebrationType } from '../modules/celebrations/domain/celebration-type';

/** Monta um registro de celebração para testes, sobrescrevendo só o que interessa. */
export function aCelebration(overrides: Partial<Celebration> = {}): Celebration {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    type: CelebrationType.BIRTHDAY,
    title: null,
    personName: 'Maria',
    personAadObjectId: null,
    day: 15,
    month: 3,
    year: null,
    message: null,
    headline: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides,
  };
}
