import type { PrismaService } from '../../prisma/prisma.service';
import { NotFoundError } from '../../shared/errors/domain-errors';
import { aCelebration, ORG_ACME, ORG_SOLO } from '../../test-support/fixtures';
import { CelebrationsService } from './celebrations.service';
import { createCelebrationDetails } from './domain/celebration-details';
import { CelebrationDate } from './domain/celebration-date';
import { CelebrationType } from './domain/celebration-type';

/**
 * Isolamento entre empresas: a Solo tem a data "maria"; a Acme tenta lê-la, editá-la e
 * apagá-la pelo id. O banco falso só devolve a linha quando o filtro traz a organização dona.
 */
describe('CelebrationsService (isolamento entre organizações)', () => {
  const maria = aCelebration({ organizationId: ORG_SOLO });
  const details = createCelebrationDetails({
    type: CelebrationType.BIRTHDAY,
    personName: 'Maria',
    date: CelebrationDate.of(15, 3, null),
  });

  let findFirst: jest.Mock;
  let findMany: jest.Mock;
  let create: jest.Mock;
  let update: jest.Mock;
  let remove: jest.Mock;
  let service: CelebrationsService;

  beforeEach(() => {
    findFirst = jest.fn(({ where }: { where: { id: string; organizationId: string } }) =>
      Promise.resolve(
        where.id === maria.id && where.organizationId === maria.organizationId
          ? maria
          : null,
      ),
    );
    findMany = jest.fn().mockResolvedValue([]);
    create = jest.fn().mockResolvedValue(maria);
    update = jest.fn().mockResolvedValue(maria);
    remove = jest.fn().mockResolvedValue(maria);
    service = new CelebrationsService({
      celebration: { findFirst, findMany, create, update, delete: remove },
    } as unknown as PrismaService);
  });

  it('a dona lê a própria data', async () => {
    await expect(service.getById(ORG_SOLO, maria.id)).resolves.toBe(maria);
  });

  it('outra empresa recebe "não encontrada" (404), como se o id não existisse', async () => {
    await expect(service.getById(ORG_ACME, maria.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('outra empresa não consegue editar nem apagar pelo id', async () => {
    await expect(service.update(ORG_ACME, maria.id, details)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(service.delete(ORG_ACME, maria.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it('cria com a organização recebida e lista só a dela', async () => {
    await service.create(ORG_ACME, details);
    await service.listAll(ORG_ACME);

    const [[{ data }]] = create.mock.calls as [[{ data: Record<string, unknown> }]];
    expect(data.organizationId).toBe(ORG_ACME);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: ORG_ACME } }),
    );
  });
});
