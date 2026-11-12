import type { PrismaService } from '../../prisma/prisma.service';
import { InvalidInputError } from '../../shared/errors/domain-errors';
import { ORG_SOLO } from '../../test-support/fixtures';
import type { MicrosoftDirectory } from '../microsoft/microsoft-directory.service';
import { CelebrationImporter } from './celebration-importer.service';
import type { ImportRowDto } from './dto/import-celebrations.dto';

describe('CelebrationImporter', () => {
  const maria: ImportRowDto = {
    line: 2,
    type: 'BIRTHDAY',
    personName: 'Maria Silva',
    email: 'Maria@Empresa.com',
    day: 15,
    month: 3,
    year: 1990,
  };
  const joao: ImportRowDto = {
    line: 3,
    type: 'WORK_ANNIVERSARY',
    personName: 'João',
    day: 10,
    month: 2,
    year: 2020,
  };

  let findMany: jest.Mock;
  let createMany: jest.Mock;
  let findByEmails: jest.Mock;
  let importer: CelebrationImporter;

  beforeEach(() => {
    findMany = jest.fn().mockResolvedValue([]);
    createMany = jest.fn().mockResolvedValue({ count: 0 });
    findByEmails = jest
      .fn()
      .mockResolvedValue(
        new Map([['maria@empresa.com', { id: 'aad-maria', name: 'Maria', email: '' }]]),
      );
    importer = new CelebrationImporter(
      { celebration: { findMany, createMany } } as unknown as PrismaService,
      { findByEmails } as unknown as MicrosoftDirectory,
    );
  });

  it('pré-visualização confere tudo e não grava', async () => {
    const result = await importer.import(
      ORG_SOLO,
      'user-1',
      'token-ms',
      [maria, joao],
      true,
    );

    expect(result).toMatchObject({ imported: false, errors: 0, duplicates: 0 });
    expect(result.rows.map((row) => row.status)).toEqual(['ok', 'ok']);
    expect(createMany).not.toHaveBeenCalled();
  });

  it('grava as linhas válidas juntas, com a @menção achada pelo e-mail', async () => {
    const result = await importer.import(
      ORG_SOLO,
      'user-1',
      'token-ms',
      [maria, joao],
      false,
    );

    expect(result).toMatchObject({ imported: true, created: 2 });
    const [[{ data }]] = createMany.mock.calls as [[{ data: Record<string, unknown>[] }]];
    expect(data[0]).toMatchObject({
      personName: 'Maria Silva',
      personAadObjectId: 'aad-maria',
      year: null, // aniversário: o ano não é guardado
    });
    expect(data[1]).toMatchObject({ personName: 'João', year: 2020 });
  });

  it('linha inválida mostra o motivo com o número da linha e bloqueia a gravação', async () => {
    const semAno = { ...joao, year: undefined };

    const preview = await importer.import(
      ORG_SOLO,
      'user-1',
      'token-ms',
      [maria, semAno],
      true,
    );
    expect(preview.rows[1]).toMatchObject({ line: 3, status: 'error' });
    expect(preview.rows[1].message).toContain('ano de admissão');

    await expect(
      importer.import(ORG_SOLO, 'user-1', 'token-ms', [maria, semAno], false),
    ).rejects.toBeInstanceOf(InvalidInputError);
    expect(createMany).not.toHaveBeenCalled();
  });

  it.each<[string, Partial<ImportRowDto>, string]>([
    ['tipo desconhecido', { type: 'Festa' }, 'Tipo inválido'],
    ['sem data', { day: undefined }, 'Informe a data'],
    ['data impossível', { day: 31, month: 4 }, 'Data inválida'],
    ['sem nome', { personName: ' ' }, 'nome'],
    ['e-mail inválido', { email: 'maria@' }, 'E-mail inválido'],
  ])('recusa %s', async (_label, change, message) => {
    const result = await importer.import(
      ORG_SOLO,
      'user-1',
      'token-ms',
      [{ ...maria, ...change }],
      true,
    );

    expect(result.rows[0].status).toBe('error');
    expect(result.rows[0].message).toContain(message);
  });

  it('grava na organização do token e só compara com as datas dela', async () => {
    await importer.import(ORG_SOLO, 'user-1', 'token-ms', [maria], false);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: ORG_SOLO } }),
    );
    const [[{ data }]] = createMany.mock.calls as [[{ data: Record<string, unknown>[] }]];
    expect(data[0]).toMatchObject({ organizationId: ORG_SOLO });
  });

  it('ignora o que já está cadastrado, sem diferenciar acento e maiúscula', async () => {
    findMany.mockResolvedValue([
      { type: 'BIRTHDAY', personName: 'maria  silva', title: null, day: 15, month: 3 },
    ]);

    const result = await importer.import(
      ORG_SOLO,
      'user-1',
      'token-ms',
      [maria, joao],
      false,
    );

    expect(result).toMatchObject({ created: 1, duplicates: 1 });
    expect(result.rows[0].status).toBe('duplicate');
  });

  it('a mesma pessoa duas vezes na planilha entra uma vez só', async () => {
    const result = await importer.import(
      ORG_SOLO,
      'user-1',
      'token-ms',
      [maria, { ...maria, line: 9 }],
      true,
    );

    expect(result.rows.map((row) => row.status)).toEqual(['ok', 'duplicate']);
  });

  it('sem login Microsoft importa sem @menção e avisa', async () => {
    const result = await importer.import(ORG_SOLO, 'user-1', undefined, [maria], false);

    expect(findByEmails).not.toHaveBeenCalled();
    expect(result.rows[0]).toMatchObject({ status: 'ok', mention: false });
    expect(result.rows[0].message).toContain('Microsoft');
    expect(result.created).toBe(1);
  });

  it('falha na Microsoft não impede a importação', async () => {
    findByEmails.mockRejectedValue(new InvalidInputError('Falta consentimento.'));

    const result = await importer.import(ORG_SOLO, 'user-1', 'token-ms', [maria], false);

    expect(result.created).toBe(1);
    expect(result.rows[0].message).toContain('Falta consentimento');
  });

  it('e-mail que não existe na organização vira aviso', async () => {
    findByEmails.mockResolvedValue(new Map());

    const result = await importer.import(ORG_SOLO, 'user-1', 'token-ms', [maria], true);

    expect(result.rows[0]).toMatchObject({ status: 'ok', mention: false });
    expect(result.rows[0].message).toContain('não encontrado');
  });
});
