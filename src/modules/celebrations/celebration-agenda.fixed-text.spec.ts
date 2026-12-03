import type { Notice } from '@prisma/client';
import { fixedTextOf } from './celebration-agenda.service';

describe('mensagem da IA fixada no anúncio', () => {
  const notice = (patch: Partial<Notice>) =>
    ({ useAi: true, aiText: 'Hoje a empresa faz 10 anos! 🎉', ...patch }) as Notice;

  it('vale enquanto a IA estiver ligada no anúncio', () => {
    expect(fixedTextOf(notice({}), null)).toBe('Hoje a empresa faz 10 anos! 🎉');
    expect(fixedTextOf(notice({ useAi: false }), null)).toBeNull();
    expect(fixedTextOf(notice({ aiText: null }), null)).toBeNull();
  });

  it('anúncio anual que conta anos: o texto de outro ano não serve', () => {
    expect(fixedTextOf(notice({}), 10)).toBe('Hoje a empresa faz 10 anos! 🎉');
    expect(fixedTextOf(notice({}), 11)).toBeNull();
  });
});
