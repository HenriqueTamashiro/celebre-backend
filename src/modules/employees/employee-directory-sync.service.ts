import { Injectable } from '@nestjs/common';
import type { Employee } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CelebrationDate } from '../celebrations/domain/celebration-date';
import { personKey } from './domain/person-key';
import { BackupReason, EmployeeBackups } from './employee-backups.service';
import {
  MicrosoftDirectory,
  type DirectoryPersonDates,
} from '../microsoft/microsoft-directory.service';

/**
 * - new: será cadastrada (ou foi, fora da prévia);
 * - updated: já estava no Celebre; a Microsoft completa campos vazios;
 * - excluded: o admin apagou essa pessoa do Celebre, então ela não volta.
 * Quem já está igual não aparece na lista (só na contagem `unchanged`).
 */
export type SyncRowStatus = 'new' | 'updated' | 'excluded';

export interface SyncRow {
  personId: string;
  name: string;
  email: string;
  status: SyncRowStatus;
  /** O que entra ou é completado. Ex.: ["Admissão: 10/02/2020", "Cargo: Analista"] */
  changes: string[];
}

export interface SyncResult {
  /** false na prévia ou quando não havia nada a gravar. */
  synced: boolean;
  /** Pessoas lidas da Microsoft (contas ativas, sem convidados). */
  people: number;
  created: number;
  updated: number;
  unchanged: number;
  /**
   * true: a empresa ainda não liberou User.Read.All. Vieram só nome, e-mail e a @menção;
   * cargo, nascimento e admissão precisam da permissão (ou de planilha/edição na tabela).
   */
  limited: boolean;
  rows: SyncRow[];
}

type Patch = Partial<
  Pick<Employee, 'aadObjectId' | 'email' | 'jobTitle' | 'birthDate' | 'hireDate'>
>;

/**
 * Carrega as pessoas do Microsoft Entra ID na tabela de funcionários.
 *
 *   Microsoft: Beatriz (nascimento 17/11/1993, admissão 10/05/2021, "Especialista M365")
 *     → já existe? (pelo Object ID; senão, pelo e-mail ou pelo nome, entre quem não tem Object ID)
 *         não → cria com tudo                sim → só completa o que está VAZIO no Celebre
 *     → o admin apagou a Beatriz antes? → não recria
 *
 * Nunca sobrescreve o que o admin preencheu e nunca apaga ninguém.
 */
@Injectable()
export class EmployeeDirectorySync {
  constructor(
    private readonly prisma: PrismaService,
    private readonly directory: MicrosoftDirectory,
    private readonly backups: EmployeeBackups,
  ) {}

  /** Botão do painel: consulta a Microsoft com o login do admin. */
  async syncWithUser(
    organizationId: string,
    userId: string,
    microsoftToken: string | undefined,
    dryRun: boolean,
  ): Promise<SyncResult> {
    const { people, limited } = await this.directory.listPeopleWithDates(
      userId,
      microsoftToken,
    );
    return this.sync(organizationId, people, dryRun, limited);
  }

  /** Sincronização diária: consulta a Microsoft com o token do próprio app. */
  async syncTenant(organizationId: string, tenantId: string): Promise<SyncResult> {
    const { people } = await this.directory.listPeopleWithDatesOfTenant(tenantId);
    return this.sync(organizationId, people, false);
  }

  async sync(
    organizationId: string,
    people: DirectoryPersonDates[],
    dryRun: boolean,
    limited = false,
  ): Promise<SyncResult> {
    const [employees, exclusions] = await Promise.all([
      this.prisma.employee.findMany({ where: { organizationId } }),
      this.prisma.directorySyncExclusion.findMany({
        where: { organizationId },
        select: { aadObjectId: true },
      }),
    ]);
    const index = new EmployeeIndex(employees);
    const excluded = new Set(exclusions.map((item) => item.aadObjectId));

    const rows: SyncRow[] = [];
    const toCreate: DirectoryPersonDates[] = [];
    const toUpdate: { id: string; patch: Patch }[] = [];
    let unchanged = 0;

    for (const person of people) {
      const row = { personId: person.id, name: person.name, email: person.email };
      if (excluded.has(person.id)) {
        rows.push({
          ...row,
          status: 'excluded',
          changes: ['Foi apagada no Celebre: não volta.'],
        });
        continue;
      }
      const match = index.find(person);
      if (!match) {
        toCreate.push(person);
        index.claim(person.id);
        rows.push({ ...row, status: 'new', changes: describe(fromMicrosoft(person)) });
        continue;
      }
      index.claim(person.id, match);
      const patch = fillEmpty(match, fromMicrosoft(person));
      if (Object.keys(patch).length === 0) {
        unchanged++;
        continue;
      }
      toUpdate.push({ id: match.id, patch });
      rows.push({ ...row, status: 'updated', changes: describe(patch) });
    }

    const summary = {
      people: people.length,
      unchanged,
      limited,
      rows,
    };
    if (dryRun || toCreate.length + toUpdate.length === 0) {
      return { ...summary, synced: false, created: 0, updated: 0 };
    }

    // Antes de gravar, a foto da tabela: o admin pode voltar atrás (Funcionários → Backups).
    await this.backups.create(organizationId, BackupReason.SYNC);
    await this.prisma.$transaction([
      this.prisma.employee.createMany({
        data: toCreate.map((person) => ({
          organizationId,
          name: person.name,
          ...fromMicrosoft(person),
        })),
        skipDuplicates: true,
      }),
      ...toUpdate.map(({ id, patch }) =>
        this.prisma.employee.update({ where: { id }, data: patch }),
      ),
    ]);
    return {
      ...summary,
      synced: true,
      created: toCreate.length,
      updated: toUpdate.length,
    };
  }
}

/** O que a Microsoft sabe da pessoa, já no formato das colunas. */
function fromMicrosoft(person: DirectoryPersonDates): Patch {
  return {
    aadObjectId: person.id,
    email: person.email ? person.email.toLowerCase() : null,
    jobTitle: person.jobTitle,
    birthDate: person.birthday
      ? CelebrationDate.fromPlainDate(person.birthday, true).toStorage()
      : null,
    hireDate: person.hireDate
      ? CelebrationDate.fromPlainDate(person.hireDate, true).toStorage()
      : null,
  };
}

/** Só os valores da Microsoft que preenchem um campo VAZIO no Celebre. */
function fillEmpty(employee: Employee, microsoft: Patch): Patch {
  const patch: Patch = {};
  for (const key of Object.keys(microsoft) as (keyof Patch)[]) {
    if (microsoft[key] && !employee[key]) patch[key] = microsoft[key];
  }
  return patch;
}

const LABELS: Record<keyof Patch, string> = {
  aadObjectId: '@menção no Teams',
  email: 'E-mail',
  jobTitle: 'Cargo',
  birthDate: 'Data de Nascimento',
  hireDate: 'Admissão',
};

function describe(patch: Patch): string[] {
  return (Object.keys(patch) as (keyof Patch)[])
    .filter((key) => patch[key])
    .map((key) => {
      if (key === 'aadObjectId') return LABELS[key];
      if (key === 'birthDate' || key === 'hireDate') {
        return `${LABELS[key]}: ${CelebrationDate.fromStorage(patch[key])?.toText() ?? ''}`;
      }
      return `${LABELS[key]}: ${patch[key]}`;
    });
}

/**
 * Acha o funcionário de uma pessoa da Microsoft:
 * 1. pelo Object ID;
 * 2. senão, pelo e-mail ou pelo nome, só entre quem ainda NÃO tem Object ID
 *    (duas "Maria Silva" com Object IDs diferentes são pessoas diferentes).
 * Cada funcionário é usado uma vez só por rodada.
 */
class EmployeeIndex {
  private readonly byObjectId = new Map<string, Employee>();
  private readonly byEmail = new Map<string, Employee>();
  private readonly byName = new Map<string, Employee>();
  private readonly claimed = new Set<string>();

  constructor(employees: Employee[]) {
    for (const employee of employees) {
      if (employee.aadObjectId) {
        this.byObjectId.set(employee.aadObjectId, employee);
        continue;
      }
      if (employee.email) this.byEmail.set(employee.email.toLowerCase(), employee);
      this.byName.set(personKey(employee.name), employee);
    }
  }

  find(person: DirectoryPersonDates): Employee | undefined {
    if (this.claimed.has(person.id)) return undefined;
    const candidates = [
      this.byObjectId.get(person.id),
      this.byEmail.get(person.email.toLowerCase()),
      this.byName.get(personKey(person.name)),
    ];
    return candidates.find((employee) => employee && !this.claimed.has(employee.id));
  }

  claim(personId: string, employee?: Employee): void {
    this.claimed.add(personId);
    if (employee) this.claimed.add(employee.id);
  }
}
