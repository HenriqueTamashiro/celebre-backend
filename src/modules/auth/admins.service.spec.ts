import type { ConfigService } from '@nestjs/config';
import {
  OrganizationStatus,
  Role,
  type AppUser,
  type Organization,
} from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';
import { InvalidInputError, NotFoundError } from '../../shared/errors/domain-errors';
import { ORG_ACME, ORG_SOLO } from '../../test-support/fixtures';
import type { MicrosoftDirectory } from '../microsoft/microsoft-directory.service';
import { AdminsService } from './admins.service';

const SOLO_TENANT = '65d77e7e-0000-4000-8000-000000000000';
const ACME_TENANT = 'aaaa1111-0000-4000-8000-000000000000';

const anOrganization = (id: string, tenantId: string): Organization => ({
  id,
  name: id === ORG_SOLO ? 'Solo' : 'Acme',
  tenantId,
  status: OrganizationStatus.ACTIVE,
  createdAt: new Date(0),
  directorySyncEnabled: false,
  directorySyncedAt: null,
  directorySyncError: null,
});
const solo = anOrganization(ORG_SOLO, SOLO_TENANT);
const acme = anOrganization(ORG_ACME, ACME_TENANT);

describe('AdminsService', () => {
  const maria = { id: 'aad-maria', name: 'Maria', email: 'Maria@Empresa.com' };
  const anAdmin = (overrides: Partial<AppUser> = {}): AppUser => ({
    id: 'user-1',
    organizationId: ORG_SOLO,
    name: 'Ana',
    email: 'ana@empresa.com',
    passwordHash: 'hash',
    aadObjectId: null,
    role: Role.ADMIN,
    active: true,
    platformAdmin: false,
    createdAt: new Date(0),
    ...overrides,
  });

  let findUnique: jest.Mock;
  let findFirst: jest.Mock;
  let findMany: jest.Mock;
  let count: jest.Mock;
  let create: jest.Mock;
  let update: jest.Mock;
  let remove: jest.Mock;
  let getUser: jest.Mock;

  /** O .env do teste: tenant da Solo + a lista inicial de admins. */
  function serviceWith(bootstrapIds = ''): AdminsService {
    const env: Record<string, string> = {
      BOOTSTRAP_ADMIN_AAD_OBJECT_IDS: bootstrapIds,
      TEAMS_APP_TENANT_ID: SOLO_TENANT,
    };
    return new AdminsService(
      {
        appUser: {
          findUnique,
          findFirst,
          findMany,
          count,
          create,
          update,
          delete: remove,
        },
      } as unknown as PrismaService,
      { get: (key: string) => env[key] } as unknown as ConfigService,
      { getUser } as unknown as MicrosoftDirectory,
    );
  }

  beforeEach(() => {
    findUnique = jest.fn().mockResolvedValue(null);
    findFirst = jest.fn().mockResolvedValue(null);
    findMany = jest.fn().mockResolvedValue([]);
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
    it('procura a pessoa pelo par organização + oid', async () => {
      await serviceWith().findForMicrosoftLogin(solo, maria);

      expect(findUnique).toHaveBeenCalledWith({
        where: {
          organizationId_aadObjectId: {
            organizationId: ORG_SOLO,
            aadObjectId: 'aad-maria',
          },
        },
      });
    });

    it('convite pendente: o primeiro login liga a conta Microsoft pelo e-mail, só na própria empresa', async () => {
      findFirst.mockResolvedValue(anAdmin({ id: 'convite-maria', aadObjectId: null }));

      await serviceWith().findForMicrosoftLogin(acme, maria);

      expect(findFirst).toHaveBeenCalledWith({
        where: {
          organizationId: ORG_ACME,
          email: 'maria@empresa.com',
          aadObjectId: null,
        },
      });
      expect(update).toHaveBeenCalledWith({
        where: { id: 'convite-maria' },
        data: { aadObjectId: 'aad-maria' },
      });
    });

    it('quem não está no Celebre nem na lista inicial não entra', async () => {
      await expect(
        serviceWith('outro-id').findForMicrosoftLogin(solo, maria),
      ).resolves.toBeNull();
      expect(create).not.toHaveBeenCalled();
    });

    it('lista inicial cria o primeiro admin Microsoft na organização do .env, já admin da plataforma', async () => {
      await serviceWith('outro-id, aad-maria').findForMicrosoftLogin(solo, maria);

      const [[{ data }]] = create.mock.calls as [[{ data: Partial<AppUser> }]];
      expect(data).toMatchObject({
        organizationId: ORG_SOLO,
        aadObjectId: 'aad-maria',
        platformAdmin: true,
      });
    });

    it('lista inicial NÃO vale para outra empresa, mesmo com o mesmo oid', async () => {
      await expect(
        serviceWith('aad-maria').findForMicrosoftLogin(acme, maria),
      ).resolves.toBeNull();
      expect(create).not.toHaveBeenCalled();
    });

    it('lista inicial não vale depois que já existe admin Microsoft', async () => {
      count.mockResolvedValue(1);

      await expect(
        serviceWith('aad-maria').findForMicrosoftLogin(solo, maria),
      ).resolves.toBeNull();
      expect(create).not.toHaveBeenCalled();
    });

    it('lista vazia não libera ninguém', async () => {
      await expect(
        serviceWith('').findForMicrosoftLogin(solo, { ...maria, id: '' }),
      ).resolves.toBeNull();
    });
  });

  describe('listar', () => {
    it('só os admins da organização do token', async () => {
      await serviceWith().listAll(ORG_ACME);

      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { organizationId: ORG_ACME, role: Role.ADMIN },
        }),
      );
    });
  });

  describe('adicionar', () => {
    it('usa os dados do Graph, com e-mail normalizado, na organização de quem adiciona', async () => {
      const added = await serviceWith().add(ORG_SOLO, 'user-1', 'token-ms', 'aad-maria');

      expect(getUser).toHaveBeenCalledWith('user-1', 'token-ms', 'aad-maria');
      expect(create).toHaveBeenCalledWith({
        data: {
          name: 'Maria',
          email: 'maria@empresa.com',
          aadObjectId: 'aad-maria',
          role: Role.ADMIN,
          // admin da empresa adicionado pelo painel NUNCA vira admin da plataforma
          platformAdmin: false,
          organizationId: ORG_SOLO,
        },
      });
      expect(added).not.toHaveProperty('passwordHash');
    });

    it('conta por senha com o mesmo e-mail ganha o vínculo', async () => {
      findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(anAdmin({ email: 'maria@empresa.com' }));

      await serviceWith().add(ORG_SOLO, 'user-1', 'token-ms', 'aad-maria');

      expect(update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { aadObjectId: 'aad-maria' },
      });
      expect(create).not.toHaveBeenCalled();
    });

    it('recusa e-mail que já tem acesso por outra organização', async () => {
      findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(anAdmin({ organizationId: ORG_ACME }));

      await expect(
        serviceWith().add(ORG_SOLO, 'user-1', 'token-ms', 'aad-maria'),
      ).rejects.toBeInstanceOf(InvalidInputError);
      expect(update).not.toHaveBeenCalled();
    });

    it('recusa e-mail vinculado a outra conta Microsoft', async () => {
      findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(anAdmin({ aadObjectId: 'outro' }));

      await expect(
        serviceWith().add(ORG_SOLO, 'user-1', 'token-ms', 'aad-maria'),
      ).rejects.toBeInstanceOf(InvalidInputError);
    });
  });

  describe('remover', () => {
    it('não remove o próprio acesso (assim sempre sobra um admin)', async () => {
      await expect(
        serviceWith().remove(ORG_SOLO, 'user-1', 'user-1'),
      ).rejects.toBeInstanceOf(InvalidInputError);
      expect(remove).not.toHaveBeenCalled();
    });

    it('remove outro admin da mesma organização', async () => {
      findFirst.mockResolvedValue(anAdmin({ id: 'user-2' }));

      await serviceWith().remove(ORG_SOLO, 'user-1', 'user-2');

      expect(findFirst).toHaveBeenCalledWith({
        where: { id: 'user-2', organizationId: ORG_SOLO },
      });
      expect(remove).toHaveBeenCalledWith({ where: { id: 'user-2' } });
    });

    it('admin de outra organização responde "não encontrado" e não é removido', async () => {
      findFirst.mockResolvedValue(null); // o filtro por organização não acha o id da Acme

      await expect(
        serviceWith().remove(ORG_SOLO, 'user-1', 'id-de-um-admin-da-acme'),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(remove).not.toHaveBeenCalled();
    });
  });
});
