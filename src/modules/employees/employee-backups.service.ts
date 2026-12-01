import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InvalidInputError, NotFoundError } from '../../shared/errors/domain-errors';
import { backupDataOf, parseBackupData } from './domain/employee-backup';

/** Quantos backups cada empresa guarda; os mais antigos saem sozinhos. */
export const MAX_BACKUPS = 20;

/** O que a lista do painel mostra (sem o conteúdo, que pode ser grande). */
export interface BackupSummary {
  id: string;
  reason: string;
  employeeCount: number;
  createdAt: string;
}

/** Os motivos que o próprio sistema usa. O botão do painel usa MANUAL. */
export const BackupReason = {
  MANUAL: 'Backup feito no painel',
  SYNC: 'Antes de sincronizar com a Microsoft',
  IMPORT: 'Antes de importar a planilha',
  DELETE_EMPLOYEE: (name: string) => `Antes de apagar ${name}`,
  DELETE_FIELD: (name: string) => `Antes de apagar a coluna "${name}"`,
  RESTORE: (when: string) => `Antes de restaurar o backup de ${when}`,
} as const;

/**
 * Cópias da tabela de funcionários, para voltar atrás.
 *
 *   antes de sincronizar → create(org, "Antes de sincronizar…") → foto da tabela
 *   o admin não gostou   → restore(org, id) → a tabela volta a ser a da foto
 *
 * Restaurar também cria um backup antes ("Antes de restaurar…"): dá para desfazer.
 */
@Injectable()
export class EmployeeBackups {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async list(organizationId: string): Promise<BackupSummary[]> {
    const backups = await this.prisma.employeeBackup.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, reason: true, employeeCount: true, createdAt: true },
    });
    return backups.map((backup) => ({
      ...backup,
      createdAt: backup.createdAt.toISOString(),
    }));
  }

  async create(organizationId: string, reason: string): Promise<BackupSummary> {
    const backup = await this.prisma.$transaction((tx) =>
      this.snapshot(tx, organizationId, reason),
    );
    return { ...backup, createdAt: backup.createdAt.toISOString() };
  }

  /**
   * Volta a tabela ao que era no backup, numa transação só (tudo ou nada):
   * 1. guarda a tabela atual (para desfazer);
   * 2. apaga quem entrou depois do backup;
   * 3. recoloca as pessoas e colunas do backup com os MESMOS ids (o histórico de posts continua);
   * 4. a lista de "apagados" (que a sincronização não traz de volta) volta a ser a do backup.
   */
  async restore(organizationId: string, id: string): Promise<BackupSummary> {
    const backup = await this.prisma.employeeBackup.findFirst({
      where: { id, organizationId },
    });
    if (!backup) throw new NotFoundError('Backup não encontrado.');
    const data = parseBackupData(backup.data);
    if (!data) throw new InvalidInputError('Este backup não pode ser lido.');

    const fieldIds = data.fields.map((field) => field.id);
    const employeeIds = data.employees.map((employee) => employee.id);

    const safety = await this.prisma.$transaction(
      async (tx) => {
        // Uma celebração que usa uma coluna criada depois do backup ficaria sem data.
        const blocked = await tx.celebrationTemplate.findFirst({
          where: {
            organizationId,
            dateField: {
              in: (
                await tx.employeeField.findMany({
                  where: { organizationId, id: { notIn: fieldIds } },
                  select: { id: true },
                })
              ).map((field) => field.id),
            },
          },
          select: { name: true, dateField: true },
        });
        if (blocked) {
          throw new InvalidInputError(
            `A celebração "${blocked.name}" usa uma coluna que não existia no backup. Troque o campo de data dela antes de restaurar.`,
          );
        }

        const safety = await this.snapshot(
          tx,
          organizationId,
          BackupReason.RESTORE(this.dateTimeText(backup.createdAt)),
        );

        // 1) Quem não está no backup sai (o histórico de posts dessas pessoas sai junto).
        await tx.employee.deleteMany({
          where: { organizationId, id: { notIn: employeeIds } },
        });
        await tx.employeeField.deleteMany({
          where: { organizationId, id: { notIn: fieldIds } },
        });

        // 2) Libera os valores únicos antes de regravar: se a Ana e o Bruno trocaram de
        //    Object ID depois do backup, regravar um por um esbarraria no @@unique.
        await tx.employee.updateMany({
          where: { organizationId },
          data: { aadObjectId: null },
        });
        for (const field of data.fields) {
          await tx.employeeField.updateMany({
            where: { id: field.id, organizationId },
            data: { name: field.id },
          });
        }

        // 3) Recoloca colunas e pessoas como estavam.
        for (const field of data.fields) {
          const values = { name: field.name, type: field.type, position: field.position };
          await tx.employeeField.upsert({
            where: { id: field.id },
            update: values,
            create: {
              ...values,
              id: field.id,
              organizationId,
              createdAt: new Date(field.createdAt),
            },
          });
        }
        for (const employee of data.employees) {
          const { id: employeeId, createdAt, customFields, ...values } = employee;
          const row = {
            ...values,
            customFields: customFields as Prisma.InputJsonObject,
          };
          await tx.employee.upsert({
            where: { id: employeeId },
            update: row,
            create: {
              ...row,
              id: employeeId,
              organizationId,
              createdAt: new Date(createdAt),
            },
          });
        }

        // 4) A lista de quem foi apagado de propósito.
        await tx.directorySyncExclusion.deleteMany({ where: { organizationId } });
        await tx.directorySyncExclusion.createMany({
          data: data.exclusions.map((exclusion) => ({
            organizationId,
            aadObjectId: exclusion.aadObjectId,
            createdAt: new Date(exclusion.createdAt),
          })),
        });
        return safety;
      },
      { timeout: 60_000 },
    );
    return { ...safety, createdAt: safety.createdAt.toISOString() };
  }

  /** 2026-12-01T21:59Z → "01/12/2026, 18:59" (no fuso da empresa, CELEBRE_TIME_ZONE). */
  private dateTimeText(date: Date): string {
    return date.toLocaleString('pt-BR', {
      timeZone: this.config.getOrThrow<string>('CELEBRE_TIME_ZONE'),
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  /** Tira a "foto" da tabela e apaga os backups além dos MAX_BACKUPS mais recentes. */
  private async snapshot(
    tx: Prisma.TransactionClient,
    organizationId: string,
    reason: string,
  ) {
    const [fields, employees, exclusions] = await Promise.all([
      tx.employeeField.findMany({ where: { organizationId } }),
      tx.employee.findMany({ where: { organizationId }, orderBy: { name: 'asc' } }),
      tx.directorySyncExclusion.findMany({ where: { organizationId } }),
    ]);
    const data = backupDataOf(fields, employees, exclusions);
    const backup = await tx.employeeBackup.create({
      data: {
        organizationId,
        reason: reason.slice(0, 200),
        employeeCount: employees.length,
        data: data as unknown as Prisma.InputJsonObject,
      },
      select: { id: true, reason: true, employeeCount: true, createdAt: true },
    });

    const old = await tx.employeeBackup.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      skip: MAX_BACKUPS,
      select: { id: true },
    });
    if (old.length > 0) {
      await tx.employeeBackup.deleteMany({
        where: { id: { in: old.map((item) => item.id) } },
      });
    }
    return backup;
  }
}
