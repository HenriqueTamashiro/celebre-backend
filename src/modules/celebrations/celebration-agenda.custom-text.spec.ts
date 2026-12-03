import type { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import type { ImageStorage } from '../uploads/image-storage.service';
import { CelebrationAgenda } from './celebration-agenda.service';
import { CelebrationTemplatesService } from './celebration-templates.service';

/**
 * Mensagem editada para um dia, contra um Postgres de verdade (a chave composta e a
 * coluna DATE). Sem TEST_DATABASE_URL, fica de fora.
 *   TEST_DATABASE_URL=postgresql://…/celebre_test npx jest celebration-agenda.custom-text
 */
const url = process.env['TEST_DATABASE_URL'];
const describeDb = url ? describe : describe.skip;

describeDb('mensagem editada na Agenda (banco real)', () => {
  const env: Record<string, string> = {
    DATABASE_URL: url ?? '',
    CELEBRE_TIME_ZONE: 'America/Sao_Paulo',
  };
  const config = {
    get: (key: string) => env[key],
    getOrThrow: (key: string) => env[key],
  } as unknown as ConfigService;
  const prisma = new PrismaService(config);
  const agenda = new CelebrationAgenda(
    prisma,
    new CelebrationTemplatesService(prisma, {} as ImageStorage),
  );
  let org: string;

  beforeEach(async () => {
    const organization = await prisma.organization.create({
      data: { name: `Teste agenda ${Date.now()}` },
    });
    org = organization.id;
    await prisma.employee.create({
      data: { organizationId: org, name: 'Victor Almeida', birthDate: '1990-12-08' },
    });
  });

  afterEach(() => prisma.organization.delete({ where: { id: org } }));
  afterAll(() => prisma.$disconnect());

  const dec = (day: number) => ({ year: 2026, month: 12, day });
  const birthdayOn = async (day: number) =>
    (await agenda.occurrences(org, dec(day), dec(day))).find(
      (item) => item.title === 'Aniversário',
    );

  it('salva, troca e remove a mensagem só daquele dia', async () => {
    const occurrence = (await birthdayOn(8))!;
    expect(occurrence.customText).toBeNull();

    await agenda.saveCustomText(occurrence, 'Parabéns, {pessoa}!');
    await agenda.saveCustomText(occurrence, 'Parabéns de novo, {pessoa}!');
    expect((await birthdayOn(8))!.customText).toBe('Parabéns de novo, {pessoa}!');

    // A mesma celebração em outro ano não herda o texto.
    const nextYear = await agenda.occurrences(
      org,
      { year: 2027, month: 12, day: 8 },
      { year: 2027, month: 12, day: 8 },
    );
    expect(nextYear.find((item) => item.title === 'Aniversário')?.customText).toBeNull();

    await agenda.removeCustomText(occurrence);
    expect((await birthdayOn(8))!.customText).toBeNull();
  });
});
