import type { ConfigService } from '@nestjs/config';
import { Role, type AppUser } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';
import { InvalidInputError } from '../../shared/errors/domain-errors';
import type { MicrosoftDirectory } from '../microsoft/microsoft-directory.service';
import { AdminsService } from './admins.service';

describe('AdminsService', () => {
  const maria = { id: 'aad-maria', name: 'Maria', email: 'Maria@Empresa.com' };
  const anAdmin = (overrides: Partial<AppUser> = {}): AppUser => ({
    id: 'user-1',
    name: 'Ana',
    email: 'ana@empresa.com',
    passwordHash: 'hash',
    aadObjectId: null,
    role: Role.ADMIN,
    createdAt: new Date(0),
    ...overrides,
  });

  let findUnique: jest.Mock;
  let count: jest.Mock;
  let create: jest.Mock;
  let update: jest.Mock;
  let remove: jest.Mock;
  let getUser: jest.Mock;

  function serviceWith(bootstrapIds = ''): AdminsService {
    return new AdminsService(
      {
        appUser: { findUnique, count, create, update, delete: remove },
      } as unknown as PrismaService,
      { get: () => bootstrapIds } as unknown as ConfigService,
      { getUser } as unknown as MicrosoftDirectory,
    );
  }

  beforeEach(() => {
    findUnique = jest.fn().mockResolvedValue(null);
    count = jest.fn().mockResolvedValue(0);
    create = jest
      .fn()
      .mockImplementation(({ data }: { data: Partial<AppUser> }) =>
        Promise.resolve(anAdmin(data)),
      );
    update = jest
      .fn()
      .mockImplementation(({ data }: { data: Partial<AppUser> }) =>
        Promise.resolve(anAdmin(data)),
      );
    remove = jest.fn().mockResolvedValue({});
    getUser = jest.fn().mockResolvedValue(maria);
  });

  describe('login Microsoft', () => {
    it('quem não está no Celebre nem na lista inicial não entra', async () => {
      await expect(
        serviceWith('outro-id').findForMicrosoftLogin(maria),
      ).resolves.toBeNull();
      expect(create).not.toHaveBeenCalled();
    });

    it('lista inicial cria o primeiro admin Microsoft', async () => {
      await serviceWith('outro-id, aad-maria').findForMicrosoftLogin(maria);

      expect(create).toHaveBeenCalledTimes(1);
    });

    it('lista inicial não vale depois que já existe admin Microsoft', async () => {
      count.mockResolvedValue(1);

      await expect(
        serviceWith('aad-maria').findForMicrosoftLogin(maria),
      ).resolves.toBeNull();
      expect(create).not.toHaveBeenCalled();
    });

    it('lista vazia não libera ninguém', async () => {
      await expect(
        serviceWith('').findForMicrosoftLogin({ ...maria, id: '' }),
      ).resolves.toBeNull();
    });
  });

  describe('adicionar', () => {
    it('usa os dados do Graph, com e-mail normalizado', async () => {
      const added = await serviceWith().add('user-1', 'token-ms', 'aad-maria');

      expect(getUser).toHaveBeenCalledWith('user-1', 'token-ms', 'aad-maria');
      expect(create).toHaveBeenCalledWith({
        data: {
          name: 'Maria',
          email: 'maria@empresa.com',
          aadObjectId: 'aad-maria',
          role: Role.ADMIN,
        },
      });
      expect(added).not.toHaveProperty('passwordHash');
    });

    it('conta por senha com o mesmo e-mail ganha o vínculo', async () => {
      findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(anAdmin({ email: 'maria@empresa.com' }));

      await serviceWith().add('user-1', 'token-ms', 'aad-maria');

      expect(update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { aadObjectId: 'aad-maria' },
      });
      expect(create).not.toHaveBeenCalled();
    });

    it('recusa e-mail vinculado a outra conta Microsoft', async () => {
      findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(anAdmin({ aadObjectId: 'outro' }));

      await expect(
        serviceWith().add('user-1', 'token-ms', 'aad-maria'),
      ).rejects.toBeInstanceOf(InvalidInputError);
    });
  });

  describe('remover', () => {
    it('não remove o próprio acesso (assim sempre sobra um admin)', async () => {
      await expect(serviceWith().remove('user-1', 'user-1')).rejects.toBeInstanceOf(
        InvalidInputError,
      );
      expect(remove).not.toHaveBeenCalled();
    });

    it('remove outro admin', async () => {
      findUnique.mockResolvedValue(anAdmin({ id: 'user-2' }));

      await serviceWith().remove('user-1', 'user-2');

      expect(remove).toHaveBeenCalledWith({ where: { id: 'user-2' } });
    });
  });
});
