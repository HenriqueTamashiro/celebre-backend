import type { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { EmployeeBackups, MAX_BACKUPS } from './employee-backups.service';

/**
 * Roda contra um Postgres de verdade (com as migrations aplicadas), porque o que importa
 * aqui é a transação e os @@unique. Sem TEST_DATABASE_URL, fica de fora.
 *   TEST_DATABASE_URL=postgresql://…/celebre_test npx jest employee-backups
 */
const url = process.env['TEST_DATABASE_URL'];
const describeDb = url ? describe : describe.skip;

describeDb('backups da tabela de funcionários (banco real)', () => {
  const env: Record<string, string> = {
    DATABASE_URL: url ?? '',
    CELEBRE_TIME_ZONE: 'America/Sao_Paulo',
  };
  const config = {
    get: (key: string) => env[key],
    getOrThrow: (key: string) => env[key],
  } as unknown as ConfigService;
  const prisma = new PrismaService(config);
  const backups = new EmployeeBackups(prisma, config);
  let org: string;

  beforeEach(async () => {
    const organization = await prisma.organization.create({
      data: { name: `Teste backup ${Date.now()}` },
    });
    org = organization.id;
  });

  afterEach(() => prisma.organization.delete({ where: { id: org } }));
  afterAll(() => prisma.$disconnect());

  it('restaura: quem entrou sai, quem saiu volta com o mesmo id, editado volta ao valor antigo', async () => {
    const hobby = await prisma.employeeField.create({
      data: { organizationId: org, name: 'Hobby', type: 'TEXT' },
    });
    const ana = await prisma.employee.create({
      data: {
        organizationId: org,
        name: 'Ana',
        aadObjectId: 'oid-a',
        customFields: { [hobby.id]: 'vôlei' },
      },
    });
    const bruno = await prisma.employee.create({
      data: {
        organizationId: org,
        name: 'Bruno',
        aadObjectId: 'oid-b',
        hireDate: '2020-02-10',
      },
    });
    await prisma.directorySyncExclusion.create({
      data: { organizationId: org, aadObjectId: 'oid-z' },
    });

    const backup = await backups.create(org, 'Antes do teste');
    expect(backup.employeeCount).toBe(2);

    // Depois do backup: Bruno é apagado, Ana fica com o Object ID dele, Carla entra com o
    // da Ana, a coluna Hobby muda de nome, surge outra "Hobby" e a lista de apagados muda.
    await prisma.employee.delete({ where: { id: bruno.id } });
    await prisma.employee.update({
      where: { id: ana.id },
      data: { aadObjectId: 'oid-b', name: 'Ana Paula' },
    });
    await prisma.employee.create({
      data: { organizationId: org, name: 'Carla', aadObjectId: 'oid-a' },
    });
    await prisma.employeeField.update({
      where: { id: hobby.id },
      data: { name: 'Passatempo' },
    });
    await prisma.employeeField.create({
      data: { organizationId: org, name: 'Hobby', type: 'DATE' },
    });
    await prisma.directorySyncExclusion.deleteMany({ where: { organizationId: org } });
    await prisma.directorySyncExclusion.create({
      data: { organizationId: org, aadObjectId: 'oid-b' },
    });

    const safety = await backups.restore(org, backup.id);
    expect(safety.reason).toMatch(/^Antes de restaurar o backup de \d{2}\/\d{2}\/\d{4}/);
    expect(safety.employeeCount).toBe(2);

    const employees = await prisma.employee.findMany({
      where: { organizationId: org },
      orderBy: { name: 'asc' },
    });
    expect(employees.map((e) => [e.id, e.name, e.aadObjectId, e.hireDate])).toEqual([
      [ana.id, 'Ana', 'oid-a', null],
      [bruno.id, 'Bruno', 'oid-b', '2020-02-10'],
    ]);
    expect(employees[0].customFields).toEqual({ [hobby.id]: 'vôlei' });
    const fields = await prisma.employeeField.findMany({
      where: { organizationId: org },
    });
    expect(fields.map((f) => [f.id, f.name])).toEqual([[hobby.id, 'Hobby']]);
    const exclusions = await prisma.directorySyncExclusion.findMany({
      where: { organizationId: org },
    });
    expect(exclusions.map((e) => e.aadObjectId)).toEqual(['oid-z']);

    // E dá para desfazer a restauração.
    await backups.restore(org, safety.id);
    const undone = await prisma.employee.findMany({
      where: { organizationId: org },
      orderBy: { name: 'asc' },
    });
    expect(undone.map((e) => e.name)).toEqual(['Ana Paula', 'Carla']);
  });

  it('não restaura se uma celebração usa uma coluna criada depois do backup', async () => {
    const backup = await backups.create(org, 'vazio');
    const promo = await prisma.employeeField.create({
      data: { organizationId: org, name: 'Promoção', type: 'DATE' },
    });
    await prisma.celebrationTemplate.create({
      data: {
        organizationId: org,
        emoji: '🎉',
        name: 'Promoções',
        rule: 'ANNUAL',
        dateField: promo.id,
        time: '09:00',
        baseText: 'Parabéns {Nome}!',
      },
    });

    await expect(backups.restore(org, backup.id)).rejects.toThrow('Promoções');
    expect(await prisma.employeeField.count({ where: { organizationId: org } })).toBe(1);
  });

  it(`guarda só os ${MAX_BACKUPS} mais recentes`, async () => {
    for (let i = 0; i < MAX_BACKUPS + 2; i++) await backups.create(org, `n${i}`);
    const list = await backups.list(org);
    expect(list).toHaveLength(MAX_BACKUPS);
    expect(list[0].reason).toBe(`n${MAX_BACKUPS + 1}`);
  });

  it('backup de outra empresa: não encontrado', async () => {
    const backup = await backups.create(org, 'meu');
    await expect(
      backups.restore('00000000-0000-4000-8000-0000000000ff', backup.id),
    ).rejects.toThrow('não encontrado');
  });
});
