import type { Employee, EmployeeField } from '@prisma/client';
import { backupDataOf, parseBackupData } from './employee-backup';

const field: EmployeeField = {
  id: 'f1',
  organizationId: 'org',
  name: 'Hobby',
  type: 'TEXT',
  position: 0,
  createdAt: new Date('2026-11-01T12:00:00Z'),
};

const beatriz: Employee = {
  id: 'e1',
  organizationId: 'org',
  name: 'Beatriz Monteiro',
  email: 'beatriz@empresa.com',
  aadObjectId: '9f1c',
  jobTitle: 'Especialista',
  birthDate: '1993-11-17',
  hireDate: '2021-05-10',
  customFields: { f1: 'fotografia' },
  createdAt: new Date('2026-11-02T12:00:00Z'),
  updatedAt: new Date('2026-11-03T12:00:00Z'),
};

describe('conteúdo do backup de funcionários', () => {
  it('guarda colunas, pessoas (com o id) e apagados, e lê de volta igual', () => {
    const data = backupDataOf(
      [field],
      [beatriz],
      [{ aadObjectId: 'x9', createdAt: new Date('2026-11-04T12:00:00Z') }],
    );

    expect(data.employees[0]).toEqual({
      id: 'e1',
      name: 'Beatriz Monteiro',
      email: 'beatriz@empresa.com',
      aadObjectId: '9f1c',
      jobTitle: 'Especialista',
      birthDate: '1993-11-17',
      hireDate: '2021-05-10',
      customFields: { f1: 'fotografia' },
      createdAt: '2026-11-02T12:00:00.000Z',
    });
    // Passa pelo JSON do banco e volta.
    expect(parseBackupData(JSON.parse(JSON.stringify(data)))).toEqual(data);
  });

  it('formato desconhecido ou quebrado: null (não restaura pela metade)', () => {
    expect(parseBackupData(null)).toBeNull();
    expect(
      parseBackupData({ version: 2, fields: [], employees: [], exclusions: [] }),
    ).toBeNull();
    expect(
      parseBackupData({
        version: 1,
        fields: [],
        employees: [{ id: 'e1' }],
        exclusions: [],
      }),
    ).toBeNull();
    expect(
      parseBackupData({
        version: 1,
        fields: [{ ...field, type: 'NUMBER', createdAt: 'x' }],
        employees: [],
        exclusions: [],
      }),
    ).toBeNull();
  });
});
