import type { Employee, EmployeeField, EmployeeFieldType } from '@prisma/client';

/**
 * O conteúdo de um backup, guardado em `employee_backup.data` (JSON).
 *
 *   {
 *     "version": 1,
 *     "fields":     [{ "id": "7c1e…", "name": "Hobby", "type": "TEXT", "position": 0, … }],
 *     "employees":  [{ "id": "a3f0…", "name": "Beatriz Monteiro", "birthDate": "1993-11-17", … }],
 *     "exclusions": [{ "aadObjectId": "9f1c…", "createdAt": "2026-11-20T12:00:00.000Z" }]
 *   }
 *
 * Os `id` são guardados de propósito: ao restaurar, a Beatriz volta com o MESMO id, e o
 * histórico de posts dela (tabela post) continua ligado a ela.
 */
export interface BackupData {
  version: 1;
  fields: BackupField[];
  employees: BackupEmployee[];
  exclusions: BackupExclusion[];
}

export interface BackupField {
  id: string;
  name: string;
  type: EmployeeFieldType;
  position: number;
  createdAt: string;
}

export interface BackupEmployee {
  id: string;
  name: string;
  email: string | null;
  aadObjectId: string | null;
  jobTitle: string | null;
  birthDate: string | null;
  hireDate: string | null;
  customFields: Record<string, string>;
  createdAt: string;
}

export interface BackupExclusion {
  aadObjectId: string;
  createdAt: string;
}

/** Monta o backup a partir das linhas do banco (sem organizationId: o backup já é da empresa). */
export function backupDataOf(
  fields: EmployeeField[],
  employees: Employee[],
  exclusions: { aadObjectId: string; createdAt: Date }[],
): BackupData {
  return {
    version: 1,
    fields: fields.map((field) => ({
      id: field.id,
      name: field.name,
      type: field.type,
      position: field.position,
      createdAt: field.createdAt.toISOString(),
    })),
    employees: employees.map((employee) => ({
      id: employee.id,
      name: employee.name,
      email: employee.email,
      aadObjectId: employee.aadObjectId,
      jobTitle: employee.jobTitle,
      birthDate: employee.birthDate,
      hireDate: employee.hireDate,
      customFields: textRecord(employee.customFields),
      createdAt: employee.createdAt.toISOString(),
    })),
    exclusions: exclusions.map((exclusion) => ({
      aadObjectId: exclusion.aadObjectId,
      createdAt: exclusion.createdAt.toISOString(),
    })),
  };
}

/**
 * Lê o JSON do banco de volta. Um backup de formato desconhecido (ex.: uma versão futura)
 * devolve null: restaurar algo pela metade seria pior que não restaurar.
 */
export function parseBackupData(json: unknown): BackupData | null {
  if (!isObject(json) || json.version !== 1) return null;
  const { fields, employees, exclusions } = json;
  if (!Array.isArray(fields) || !Array.isArray(employees) || !Array.isArray(exclusions)) {
    return null;
  }
  const valid =
    fields.every(
      (field) =>
        isObject(field) &&
        isString(field.id) &&
        isString(field.name) &&
        (field.type === 'TEXT' || field.type === 'DATE') &&
        typeof field.position === 'number' &&
        isString(field.createdAt),
    ) &&
    employees.every(
      (employee) =>
        isObject(employee) &&
        isString(employee.id) &&
        isString(employee.name) &&
        isString(employee.createdAt) &&
        isObject(employee.customFields) &&
        ['email', 'aadObjectId', 'jobTitle', 'birthDate', 'hireDate'].every(
          (key) => employee[key] === null || isString(employee[key]),
        ),
    ) &&
    exclusions.every(
      (exclusion) =>
        isObject(exclusion) &&
        isString(exclusion.aadObjectId) &&
        isString(exclusion.createdAt),
    );
  return valid ? (json as unknown as BackupData) : null;
}

function textRecord(value: unknown): Record<string, string> {
  if (!isObject(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] =>
      isString(entry[1]),
    ),
  );
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}
