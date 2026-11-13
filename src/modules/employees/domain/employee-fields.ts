import { EmployeeFieldType, type Employee, type EmployeeField } from '@prisma/client';
import { CelebrationDate } from '../../celebrations/domain/celebration-date';

export { EmployeeFieldType };
export type { Employee, EmployeeField };

/** Ids dos campos de data que todo funcionário tem. Os personalizados usam o id do EmployeeField. */
export const BIRTH_DATE = 'birthDate';
export const HIRE_DATE = 'hireDate';

/** Campos fixos que podem ser usados como "Campo de data" de uma celebração. */
export const BUILT_IN_DATE_FIELDS = [
  { id: BIRTH_DATE, name: 'Data de Nascimento' },
  { id: HIRE_DATE, name: 'Admissão' },
] as const;

/**
 * Nomes que já são marcadores do texto ({Nome}, {Anos}…): um campo personalizado com o
 * mesmo nome deixaria o texto ambíguo.
 */
export const RESERVED_FIELD_NAMES = [
  'Nome',
  'PrimeiroNome',
  'Anos',
  'Data',
  'Data de Nascimento',
  'Admissão',
  'Cargo',
  'E-mail',
];

/** { "<id do campo>": "texto" | "2020-02-10" } — o JSON guardado em employee.custom_fields. */
export type CustomFieldValues = Record<string, string>;

export function customValuesOf(
  employee: Pick<Employee, 'customFields'>,
): CustomFieldValues {
  const raw = employee.customFields;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  );
}

/** A data do funcionário no campo escolhido pela celebração; null se vazia. */
export function dateOfField(
  employee: Pick<Employee, 'birthDate' | 'hireDate' | 'customFields'>,
  fieldId: string,
): CelebrationDate | null {
  if (fieldId === BIRTH_DATE) return CelebrationDate.fromStorage(employee.birthDate);
  if (fieldId === HIRE_DATE) return CelebrationDate.fromStorage(employee.hireDate);
  return CelebrationDate.fromStorage(customValuesOf(employee)[fieldId]);
}

/** "Data de Nascimento", "Admissão" ou o nome do campo personalizado. */
export function dateFieldName(fieldId: string, fields: EmployeeField[]): string | null {
  const builtIn = BUILT_IN_DATE_FIELDS.find((field) => field.id === fieldId);
  if (builtIn) return builtIn.name;
  return (
    fields.find((field) => field.id === fieldId && field.type === 'DATE')?.name ?? null
  );
}

/** "Henrique Tamashiro" → "Henrique" */
export function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

/**
 * Valores dos marcadores que vêm do funcionário. A Data de Nascimento sai sem o ano:
 * a idade nunca aparece numa mensagem.
 *
 * Ex.: { Nome: "Beatriz Monteiro", PrimeiroNome: "Beatriz", "Data de Nascimento": "17/11",
 *        "Admissão": "10/05/2021", Cargo: "Especialista M365", Hobby: "fotografia" }
 */
export function employeeValues(
  employee: Employee,
  fields: EmployeeField[],
): Record<string, string> {
  const custom = customValuesOf(employee);
  const values: Record<string, string> = {
    Nome: employee.name,
    PrimeiroNome: firstNameOf(employee.name),
    'Data de Nascimento':
      CelebrationDate.fromStorage(employee.birthDate)?.toDayMonthText() ?? '',
    Admissão: CelebrationDate.fromStorage(employee.hireDate)?.toText() ?? '',
    Cargo: employee.jobTitle ?? '',
  };
  for (const field of fields) {
    const value = custom[field.id] ?? '';
    values[field.name] =
      field.type === 'DATE'
        ? (CelebrationDate.fromStorage(value)?.toText() ?? '')
        : value;
  }
  return values;
}
