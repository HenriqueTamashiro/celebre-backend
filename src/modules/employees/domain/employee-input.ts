import { InvalidInputError } from '../../../shared/errors/domain-errors';
import { CelebrationDate } from '../../celebrations/domain/celebration-date';
import type { EmployeeDto } from '../dto/employee.dto';
import { customValuesOf, type Employee, type EmployeeField } from './employee-fields';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_TEXT_FIELD = 200;

/** As colunas que um cadastro/edição altera. Só as chaves presentes mudam. */
export interface EmployeeChanges {
  name?: string;
  email?: string | null;
  aadObjectId?: string | null;
  jobTitle?: string | null;
  birthDate?: string | null;
  hireDate?: string | null;
  customFields?: Record<string, string>;
}

/**
 * Normaliza (apara espaços, "" vira null) e valida o que o admin enviou.
 *
 * - `current`: o funcionário atual numa edição; os campos personalizados enviados são
 *   mesclados aos que ele já tem.
 * - Admissão precisa do ano (é com ele que se contam os anos de casa).
 *
 * Ex.: { hireDate: "2020-02-10", customFields: { f1: "" } } → { hireDate: "2020-02-10",
 *      customFields: { ...os outros campos, sem f1 } }
 */
export function employeeChanges(
  dto: EmployeeDto,
  fields: EmployeeField[],
  current: Employee | null,
): EmployeeChanges {
  const changes: EmployeeChanges = {};

  if (dto.name !== undefined || !current) {
    const name = (dto.name ?? '').trim().replace(/\s+/g, ' ');
    if (!name) throw new InvalidInputError('Informe o nome do funcionário.');
    changes.name = name;
  }
  if (dto.email !== undefined) {
    const email = dto.email.trim().toLowerCase() || null;
    if (email && !EMAIL_PATTERN.test(email)) {
      throw new InvalidInputError(`E-mail inválido: ${email}.`);
    }
    changes.email = email;
  }
  if (dto.aadObjectId !== undefined) changes.aadObjectId = dto.aadObjectId.trim() || null;
  if (dto.jobTitle !== undefined) changes.jobTitle = dto.jobTitle.trim() || null;
  if (dto.birthDate !== undefined) {
    changes.birthDate = storedDate(dto.birthDate, 'Data de Nascimento');
  }
  if (dto.hireDate !== undefined) {
    const hireDate = storedDate(dto.hireDate, 'Admissão');
    if (hireDate?.startsWith('-')) {
      throw new InvalidInputError('A Admissão precisa do ano (ex.: 10/02/2020).');
    }
    changes.hireDate = hireDate;
  }
  if (dto.customFields !== undefined) {
    changes.customFields = mergeCustomFields(
      current ? customValuesOf(current) : {},
      dto.customFields,
      fields,
    );
  }
  return changes;
}

function storedDate(value: string, label: string): string | null {
  if (!value.trim()) return null;
  const date = CelebrationDate.fromStorage(value);
  if (!date) throw new InvalidInputError(`${label}: data inválida.`);
  return date.toStorage();
}

function mergeCustomFields(
  current: Record<string, string>,
  changes: Record<string, unknown>,
  fields: EmployeeField[],
): Record<string, string> {
  const merged = { ...current };
  for (const [fieldId, raw] of Object.entries(changes)) {
    const field = fields.find((item) => item.id === fieldId);
    if (!field) throw new InvalidInputError('Campo personalizado não encontrado.');
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!value) {
      delete merged[fieldId];
    } else if (field.type === 'DATE') {
      const date = storedDate(value, field.name);
      if (date) merged[fieldId] = date;
    } else {
      if (value.length > MAX_TEXT_FIELD) {
        throw new InvalidInputError(
          `${field.name} deve ter no máximo ${MAX_TEXT_FIELD} caracteres.`,
        );
      }
      merged[fieldId] = value;
    }
  }
  return merged;
}
