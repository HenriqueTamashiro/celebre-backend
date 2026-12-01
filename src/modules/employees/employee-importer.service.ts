import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { InvalidInputError } from '../../shared/errors/domain-errors';
import { CelebrationDate } from '../celebrations/domain/celebration-date';
import {
  MicrosoftDirectory,
  type DirectoryUser,
} from '../microsoft/microsoft-directory.service';
import { personKey } from './domain/person-key';
import type { ImportEmployeeRowDto } from './dto/employee.dto';
import { BackupReason, EmployeeBackups } from './employee-backups.service';

export type ImportRowStatus = 'ok' | 'duplicate' | 'error';

export interface ImportRowResult {
  line: number;
  label: string;
  status: ImportRowStatus;
  /** Motivo do erro, ou um aviso que não impede a importação. */
  message: string | null;
  /** true: as celebrações vão @mencionar a pessoa. */
  mention: boolean;
}

export interface ImportResult {
  imported: boolean;
  created: number;
  duplicates: number;
  errors: number;
  rows: ImportRowResult[];
}

interface ValidRow {
  result: ImportRowResult;
  name: string;
  email: string | null;
  jobTitle: string | null;
  birthDate: string | null;
  hireDate: string | null;
  aadObjectId: string | null;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Importa funcionários de uma planilha (já convertida em linhas pelo painel).
 *
 *   linhas → regras → já cadastrado? (e-mail ou nome) → e-mail → pessoa na Microsoft
 *     → grava tudo junto
 *
 * Tudo ou nada: com qualquer linha com erro, nada é gravado. Os repetidos são ignorados,
 * então reenviar a mesma planilha não duplica ninguém.
 */
@Injectable()
export class EmployeeImporter {
  constructor(
    private readonly prisma: PrismaService,
    private readonly directory: MicrosoftDirectory,
    private readonly backups: EmployeeBackups,
  ) {}

  async import(
    organizationId: string,
    userId: string,
    microsoftToken: string | undefined,
    rows: ImportEmployeeRowDto[],
    dryRun: boolean,
  ): Promise<ImportResult> {
    const existing = await this.prisma.employee.findMany({
      where: { organizationId },
      select: { name: true, email: true, aadObjectId: true },
    });
    const seen = new Set<string>();
    for (const employee of existing) {
      seen.add(`nome:${personKey(employee.name)}`);
      if (employee.email) seen.add(`email:${employee.email.toLowerCase()}`);
    }
    const linkedObjectIds = new Set(existing.map((employee) => employee.aadObjectId));

    const results: ImportRowResult[] = [];
    const toCreate: ValidRow[] = [];
    for (const row of rows) {
      const valid = parseRow(row);
      results.push(valid.result);
      if (valid.result.status === 'error') continue;

      const keys = [`nome:${personKey(valid.name)}`];
      if (valid.email) keys.push(`email:${valid.email}`);
      if (keys.some((key) => seen.has(key))) {
        valid.result.status = 'duplicate';
        valid.result.message = 'Já cadastrado: será ignorado.';
        continue;
      }
      keys.forEach((key) => seen.add(key));
      toCreate.push(valid);
    }

    await this.findPeople(userId, microsoftToken, toCreate, linkedObjectIds);

    const errors = results.filter((result) => result.status === 'error').length;
    const summary = {
      created: 0,
      duplicates: results.filter((result) => result.status === 'duplicate').length,
      errors,
      rows: results,
    };
    if (dryRun || toCreate.length === 0) return { ...summary, imported: false };
    if (errors > 0)
      throw new InvalidInputError('Corrija as linhas com erro antes de importar.');

    await this.backups.create(organizationId, BackupReason.IMPORT);
    await this.prisma.employee.createMany({
      data: toCreate.map((row) => ({
        organizationId,
        name: row.name,
        email: row.email,
        jobTitle: row.jobTitle,
        birthDate: row.birthDate,
        hireDate: row.hireDate,
        aadObjectId: row.aadObjectId,
      })),
      skipDuplicates: true,
    });
    return { ...summary, imported: true, created: toCreate.length };
  }

  /** E-mail → pessoa na Microsoft, para a @menção. Nunca impede a importação. */
  private async findPeople(
    userId: string,
    microsoftToken: string | undefined,
    rows: ValidRow[],
    linkedObjectIds: Set<string | null>,
  ): Promise<void> {
    const withEmail = rows.filter((row) => row.email !== null);
    if (withEmail.length === 0) return;
    if (!microsoftToken) {
      warnAll(withEmail, 'Entre com a conta Microsoft para @mencionar pelo e-mail.');
      return;
    }

    let people: Map<string, DirectoryUser>;
    try {
      people = await this.directory.findByEmails(
        userId,
        microsoftToken,
        withEmail.map((row) => row.email!),
      );
    } catch (error) {
      warnAll(
        withEmail,
        `Sem @menção: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
      );
      return;
    }

    for (const row of withEmail) {
      const person = people.get(row.email!);
      if (!person) {
        row.result.message = 'E-mail não encontrado na organização: sem @menção.';
      } else if (linkedObjectIds.has(person.id)) {
        row.result.message = 'Essa pessoa da Microsoft já está na tabela: sem @menção.';
      } else {
        linkedObjectIds.add(person.id);
        row.aadObjectId = person.id;
        row.result.mention = true;
      }
    }
  }
}

function parseRow(row: ImportEmployeeRowDto): ValidRow {
  const name = (row.name ?? '').trim().replace(/\s+/g, ' ');
  const valid: ValidRow = {
    result: {
      line: row.line,
      label: name || '—',
      status: 'ok',
      message: null,
      mention: false,
    },
    name,
    email: (row.email ?? '').trim().toLowerCase() || null,
    jobTitle: (row.jobTitle ?? '').trim().slice(0, 150) || null,
    birthDate: null,
    hireDate: null,
    aadObjectId: null,
  };

  const problem = (() => {
    if (!name) return 'Informe o nome.';
    if (name.length > 150) return 'Nome deve ter no máximo 150 caracteres.';
    if (valid.email && !EMAIL_PATTERN.test(valid.email))
      return `E-mail inválido: ${valid.email}.`;

    const birth = optionalDate(row.birthDate);
    if (birth === undefined)
      return `Data de nascimento inválida: ${row.birthDate}. Use 15/03/1990 ou 15/03.`;
    const hire = optionalDate(row.hireDate);
    if (hire === undefined) return `Admissão inválida: ${row.hireDate}. Use 10/02/2020.`;
    if (hire && hire.year === null) return 'A Admissão precisa do ano (ex.: 10/02/2020).';

    valid.birthDate = birth?.toStorage() ?? null;
    valid.hireDate = hire?.toStorage() ?? null;
    return null;
  })();

  if (problem) {
    valid.result.status = 'error';
    valid.result.message = problem;
  }
  return valid;
}

/** Vazio → null; inválido → undefined. */
function optionalDate(value: string | undefined): CelebrationDate | null | undefined {
  if (!value?.trim()) return null;
  return CelebrationDate.fromText(value) ?? undefined;
}

function warnAll(rows: ValidRow[], message: string): void {
  for (const row of rows) row.result.message = message;
}
