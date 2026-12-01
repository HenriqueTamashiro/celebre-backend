import { Injectable } from '@nestjs/common';
import { Prisma, type Employee, type EmployeeField } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InvalidInputError, NotFoundError } from '../../shared/errors/domain-errors';
import { RESERVED_FIELD_NAMES } from './domain/employee-fields';
import { employeeChanges, type EmployeeChanges } from './domain/employee-input';
import type { EmployeeDto, EmployeeFieldDto } from './dto/employee.dto';
import { BackupReason, EmployeeBackups } from './employee-backups.service';

/** O que a tabela de funcionários do painel precisa numa ida só. */
export interface EmployeeTable {
  fields: EmployeeField[];
  employees: Employee[];
}

/**
 * Funcionários e as colunas extras da tabela ("Hobby", "Data da promoção"…).
 *
 * `organizationId` é o primeiro parâmetro de todo método e vem sempre do token: o
 * funcionário de outra empresa responde "não encontrado".
 */
@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly backups: EmployeeBackups,
  ) {}

  async table(organizationId: string): Promise<EmployeeTable> {
    const [fields, employees] = await Promise.all([
      this.listFields(organizationId),
      this.prisma.employee.findMany({
        where: { organizationId },
        orderBy: { name: 'asc' },
      }),
    ]);
    return { fields, employees };
  }

  async get(organizationId: string, id: string): Promise<Employee> {
    const employee = await this.prisma.employee.findFirst({
      where: { id, organizationId },
    });
    if (!employee) throw new NotFoundError('Funcionário não encontrado.');
    return employee;
  }

  async create(organizationId: string, dto: EmployeeDto): Promise<Employee> {
    const changes = employeeChanges(dto, await this.listFields(organizationId), null);
    return this.saving(() =>
      this.prisma.employee.create({
        data: { ...toData(changes), name: changes.name!, organizationId },
      }),
    );
  }

  async update(organizationId: string, id: string, dto: EmployeeDto): Promise<Employee> {
    const current = await this.get(organizationId, id);
    const changes = employeeChanges(dto, await this.listFields(organizationId), current);
    return this.saving(() =>
      this.prisma.employee.update({ where: { id }, data: toData(changes) }),
    );
  }

  /**
   * Quem veio da Microsoft fica anotado: a sincronização não o recria no dia seguinte.
   * As duas gravações acontecem juntas ou nenhuma.
   */
  async delete(organizationId: string, id: string): Promise<void> {
    const employee = await this.get(organizationId, id);
    const { aadObjectId } = employee;
    await this.backups.create(
      organizationId,
      BackupReason.DELETE_EMPLOYEE(employee.name),
    );
    if (!aadObjectId) {
      await this.prisma.employee.delete({ where: { id } });
      return;
    }
    const key = { organizationId, aadObjectId };
    await this.prisma.$transaction([
      this.prisma.directorySyncExclusion.upsert({
        where: { organizationId_aadObjectId: key },
        create: key,
        update: {},
      }),
      this.prisma.employee.delete({ where: { id } }),
    ]);
  }

  listFields(organizationId: string): Promise<EmployeeField[]> {
    return this.prisma.employeeField.findMany({
      where: { organizationId },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async createField(
    organizationId: string,
    dto: EmployeeFieldDto,
  ): Promise<EmployeeField> {
    const name = fieldName(dto.name);
    const position = await this.prisma.employeeField.count({ where: { organizationId } });
    return this.saving(() =>
      this.prisma.employeeField.create({
        data: { organizationId, name, type: dto.type, position },
      }),
    );
  }

  /** Renomear muda o marcador do texto ({Hobby} → {Passatempo}): avisamos no painel. */
  async renameField(
    organizationId: string,
    id: string,
    name: string,
  ): Promise<EmployeeField> {
    await this.getField(organizationId, id);
    return this.saving(() =>
      this.prisma.employeeField.update({
        where: { id },
        data: { name: fieldName(name) },
      }),
    );
  }

  /** Um campo de data usado por uma celebração não pode sumir: a celebração ficaria sem data. */
  async deleteField(organizationId: string, id: string): Promise<void> {
    const field = await this.getField(organizationId, id);
    const usedBy = await this.prisma.celebrationTemplate.findFirst({
      where: { organizationId, dateField: id },
      select: { name: true },
    });
    if (usedBy) {
      throw new InvalidInputError(
        `O campo "${field.name}" é o campo de data da celebração "${usedBy.name}". Troque o campo dela antes.`,
      );
    }
    await this.backups.create(organizationId, BackupReason.DELETE_FIELD(field.name));
    await this.prisma.employeeField.delete({ where: { id } });
  }

  private async getField(organizationId: string, id: string): Promise<EmployeeField> {
    const field = await this.prisma.employeeField.findFirst({
      where: { id, organizationId },
    });
    if (!field) throw new NotFoundError('Campo não encontrado.');
    return field;
  }

  /** P2002 = violou uma @@unique: mesmo nome de campo, ou a mesma pessoa da Microsoft. */
  private async saving<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new InvalidInputError(
          'Já existe um cadastro igual (mesmo nome de campo ou mesma pessoa da Microsoft).',
        );
      }
      throw error;
    }
  }
}

function fieldName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (!name) throw new InvalidInputError('Informe o nome do campo.');
  if (/[{}]/.test(name))
    throw new InvalidInputError('O nome do campo não pode ter { ou }.');
  if (
    RESERVED_FIELD_NAMES.some((reserved) => reserved.toLowerCase() === name.toLowerCase())
  ) {
    throw new InvalidInputError(`"${name}" já é uma coluna da tabela.`);
  }
  return name;
}

/** As mudanças no formato que o Prisma aceita (o JSON dos campos extras vira InputJsonValue). */
function toData(
  changes: EmployeeChanges,
): Omit<EmployeeChanges, 'customFields'> & { customFields?: Prisma.InputJsonValue } {
  const { customFields, ...rest } = changes;
  return customFields === undefined ? rest : { ...rest, customFields };
}
