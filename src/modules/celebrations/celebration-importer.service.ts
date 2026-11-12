import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { DomainError, InvalidInputError } from '../../shared/errors/domain-errors';
import {
  MicrosoftDirectory,
  type DirectoryUser,
} from '../microsoft/microsoft-directory.service';
import { CelebrationDate } from './domain/celebration-date';
import {
  createCelebrationDetails,
  type CelebrationDetails,
} from './domain/celebration-details';
import { CelebrationType } from './domain/celebration-type';
import type { ImportRowDto } from './dto/import-celebrations.dto';

export type ImportRowStatus = 'ok' | 'duplicate' | 'error';

export interface ImportRowResult {
  line: number;
  /** Nome da pessoa ou título, para o admin reconhecer a linha. */
  label: string;
  status: ImportRowStatus;
  /** Motivo do erro, ou um aviso que não impede a importação. */
  message: string | null;
  /** true: o card vai @mencionar a pessoa. */
  mention: boolean;
}

export interface ImportResult {
  /** false na pré-visualização, ou quando há erros. */
  imported: boolean;
  created: number;
  duplicates: number;
  errors: number;
  rows: ImportRowResult[];
}

/** Uma linha que passou nas regras, ainda sem a pessoa da Microsoft. */
interface ValidRow {
  result: ImportRowResult;
  details: CelebrationDetails;
  email: string | null;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Importa datas de uma planilha (já convertida em linhas pelo painel).
 *
 *   linhas → regras do formulário (createCelebrationDetails) → repetidas?
 *     → e-mail → pessoa na Microsoft (para a @menção) → grava tudo junto
 *
 * Tudo ou nada: com qualquer linha com erro, nada é gravado. As repetidas (já
 * cadastradas, ou duas vezes na planilha) são ignoradas, então reenviar a mesma
 * planilha não duplica nada.
 */
@Injectable()
export class CelebrationImporter {
  constructor(
    private readonly prisma: PrismaService,
    private readonly directory: MicrosoftDirectory,
  ) {}

  async import(
    organizationId: string,
    userId: string,
    microsoftToken: string | undefined,
    rows: ImportRowDto[],
    dryRun: boolean,
  ): Promise<ImportResult> {
    const results: ImportRowResult[] = [];
    const toCreate: ValidRow[] = [];
    const seen = await this.existingKeys(organizationId);

    for (const row of rows) {
      const parsed = parseRow(row);
      results.push(parsed.result);
      if (!parsed.valid) continue;

      const key = duplicateKey(parsed.valid.details);
      if (seen.has(key)) {
        parsed.result.status = 'duplicate';
        parsed.result.message = 'Já cadastrada: será ignorada.';
        continue;
      }
      seen.add(key);
      toCreate.push(parsed.valid);
    }

    await this.findPeople(userId, microsoftToken, toCreate);

    const errors = results.filter((result) => result.status === 'error').length;
    const summary = {
      created: 0,
      duplicates: results.filter((result) => result.status === 'duplicate').length,
      errors,
      rows: results,
    };
    if (dryRun || toCreate.length === 0) return { ...summary, imported: false };
    if (errors > 0) {
      throw new InvalidInputError('Corrija as linhas com erro antes de importar.');
    }

    await this.prisma.celebration.createMany({
      data: toCreate.map(({ details }) => ({ ...toRow(details), organizationId })),
    });
    return { ...summary, imported: true, created: toCreate.length };
  }

  /** Repetida = já existe NESTA organização (outra empresa pode ter uma "Maria Silva" em 15/03). */
  private async existingKeys(organizationId: string): Promise<Set<string>> {
    const existing = await this.prisma.celebration.findMany({
      where: { organizationId },
      select: { type: true, personName: true, title: true, day: true, month: true },
    });
    return new Set(existing.map(duplicateKeyOf));
  }

  /**
   * E-mail → pessoa na Microsoft. Nunca impede a importação: sem a pessoa, a data é
   * criada sem @menção e a linha mostra um aviso.
   */
  private async findPeople(
    userId: string,
    microsoftToken: string | undefined,
    rows: ValidRow[],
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
      const reason = error instanceof Error ? error.message : 'erro desconhecido';
      warnAll(withEmail, `Sem @menção: ${reason}`);
      return;
    }

    for (const row of withEmail) {
      const person = people.get(row.email!);
      if (!person) {
        row.result.message = 'E-mail não encontrado na organização: sem @menção.';
        continue;
      }
      row.details = { ...row.details, personAadObjectId: person.id };
      row.result.mention = true;
    }
  }
}

function parseRow(row: ImportRowDto): { result: ImportRowResult; valid?: ValidRow } {
  const result: ImportRowResult = {
    line: row.line,
    label: (row.personName || row.title || '').trim() || '—',
    status: 'ok',
    message: null,
    mention: false,
  };

  try {
    const type = toType(row.type);
    if (row.day === undefined || row.month === undefined) {
      throw new InvalidInputError('Informe a data (ex.: 15/03 ou 15/03/1990).');
    }
    // Aniversário: o ano é descartado, porque a idade nunca é usada nem exibida.
    const year = type === CelebrationType.BIRTHDAY ? null : (row.year ?? null);
    const details = createCelebrationDetails({
      type,
      title: type === CelebrationType.CUSTOM ? row.title : null,
      personName: type === CelebrationType.CUSTOM ? null : row.personName,
      date: CelebrationDate.of(row.day, row.month, year),
      message: row.message,
    });

    const email = type === CelebrationType.CUSTOM ? '' : (row.email ?? '').trim();
    if (email && !EMAIL_PATTERN.test(email)) {
      throw new InvalidInputError(`E-mail inválido: ${email}.`);
    }
    return { result, valid: { result, details, email: email.toLowerCase() || null } };
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    result.status = 'error';
    result.message = error.message;
    return { result };
  }
}

function toType(value: string | undefined): CelebrationType {
  const type = (value ?? '').trim();
  if (Object.values(CelebrationType).includes(type as CelebrationType)) {
    return type as CelebrationType;
  }
  throw new InvalidInputError(
    `Tipo inválido: "${type}". Use Aniversário, Tempo de empresa ou Data especial.`,
  );
}

function warnAll(rows: ValidRow[], message: string): void {
  for (const row of rows) row.result.message = message;
}

/** "Maria Silva" e " maria  silva " no mesmo dia e tipo contam como a mesma data. */
function duplicateKeyOf(celebration: {
  type: CelebrationType;
  personName: string | null;
  title: string | null;
  day: number;
  month: number;
}): string {
  const name = (celebration.personName ?? celebration.title ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return [celebration.type, name, celebration.day, celebration.month].join('|');
}

function duplicateKey(details: CelebrationDetails): string {
  return duplicateKeyOf({ ...details, day: details.date.day, month: details.date.month });
}

function toRow(details: CelebrationDetails) {
  return {
    type: details.type,
    title: details.title,
    personName: details.personName,
    personAadObjectId: details.personAadObjectId,
    day: details.date.day,
    month: details.date.month,
    year: details.date.year,
    message: details.message,
  };
}
