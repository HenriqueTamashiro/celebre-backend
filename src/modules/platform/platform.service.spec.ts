import { OrganizationStatus, Role } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';
import { InvalidInputError, NotFoundError } from '../../shared/errors/domain-errors';
import { ORG_ACME, ORG_SOLO } from '../../test-support/fixtures';
import { PlatformService, type PlatformActor } from './platform.service';

describe('PlatformService', () => {
  /** Henrique, da Solo (a empresa que opera o Celebre), é admin da plataforma. */
  const actor: PlatformActor = { userId: 'user-henrique', organizationId: ORG_SOLO };
  const acme = {
    id: ORG_ACME,
    name: 'Acme',
    tenantId: 'aaaa1111-2222-4333-8444-555566667777',
    status: OrganizationStatus.ACTIVE,
    createdAt: new Date(0),
  };
  const joana = {
    id: 'user-joana',
    organizationId: ORG_ACME,
    name: 'Joana',
    email: 'joana@acme.com.br',
    passwordHash: null,
    aadObjectId: null,
    role: Role.ADMIN,
    active: true,
    platformAdmin: false,
    createdAt: new Date(0),
    organization: { name: 'Acme' },
  };

  let prisma: {
    organization: Record<string, jest.Mock>;
    appUser: Record<string, jest.Mock>;
    $transaction: jest.Mock;
  };
  let service: PlatformService;

  beforeEach(() => {
    prisma = {
      organization: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue(acme),
        update: jest.fn().mockResolvedValue(acme),
        delete: jest.fn().mockResolvedValue(acme),
      },
      appUser: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue(joana),
        update: jest.fn().mockResolvedValue(joana),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      // A transação recebe o mesmo cliente falso: o que for criado dentro dela é conferido igual.
      $transaction: jest.fn((work: (tx: unknown) => Promise<unknown>) => work(prisma)),
    };
    service = new PlatformService(prisma as unknown as PrismaService);
  });

  describe('empresas', () => {
    it('cria a empresa e o primeiro admin (convite, sem ID da Microsoft) numa transação', async () => {
      await service.createOrganization({
        name: 'Acme',
        tenantId: acme.tenantId,
        adminName: 'Joana',
        adminEmail: 'joana@acme.com.br',
      });

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      const [[userArgs]] = prisma.appUser.create.mock.calls as [
        [{ data: Record<string, unknown> }],
      ];
      expect(userArgs.data).toMatchObject({
        organizationId: ORG_ACME,
        email: 'joana@acme.com.br',
        aadObjectId: null,
        role: Role.ADMIN,
      });
    });

    it('recusa tenant que já é de outra empresa, sem criar nada', async () => {
      prisma.organization.findUnique.mockResolvedValue(acme);

      await expect(
        service.createOrganization({ name: 'Acme 2', tenantId: acme.tenantId }),
      ).rejects.toThrow('já pertence à empresa "Acme"');
      expect(prisma.organization.create).not.toHaveBeenCalled();
    });

    it('recusa e-mail do primeiro admin que já tem acesso por outra empresa', async () => {
      prisma.appUser.findUnique.mockResolvedValue({
        ...joana,
        organization: { name: 'Solo' },
      });

      await expect(
        service.createOrganization({
          name: 'Acme',
          tenantId: acme.tenantId,
          adminEmail: 'joana@acme.com.br',
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('não deixa suspender nem excluir a própria empresa', async () => {
      prisma.organization.findUnique.mockResolvedValue({
        ...acme,
        id: ORG_SOLO,
        name: 'Solo',
      });

      await expect(
        service.updateOrganization(actor, ORG_SOLO, {
          status: OrganizationStatus.SUSPENDED,
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);
      await expect(
        service.deleteOrganization(actor, ORG_SOLO, 'Solo'),
      ).rejects.toBeInstanceOf(InvalidInputError);
      expect(prisma.organization.update).not.toHaveBeenCalled();
      expect(prisma.organization.delete).not.toHaveBeenCalled();
    });

    it('excluir exige digitar o nome exato da empresa', async () => {
      prisma.organization.findUnique.mockResolvedValue(acme);

      await expect(service.deleteOrganization(actor, ORG_ACME, 'acme')).rejects.toThrow(
        'nome exato',
      );
      await service.deleteOrganization(actor, ORG_ACME, 'Acme');
      expect(prisma.organization.delete).toHaveBeenCalledWith({
        where: { id: ORG_ACME },
      });
    });
  });

  describe('usuários', () => {
    it('cria o usuário na empresa da URL', async () => {
      prisma.organization.findUnique.mockResolvedValue(acme);

      await service.createUser(ORG_ACME, { name: 'Joana', email: 'joana@acme.com.br' });

      const [[args]] = prisma.appUser.create.mock.calls as [
        [{ data: Record<string, unknown> }],
      ];
      expect(args.data).toMatchObject({ organizationId: ORG_ACME, role: Role.ADMIN });
    });

    it('empresa inexistente → "não encontrada"', async () => {
      await expect(
        service.createUser(ORG_ACME, { name: 'Joana', email: 'joana@acme.com.br' }),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it('não deixa desativar a si mesmo nem tirar o próprio acesso de plataforma', async () => {
      prisma.appUser.findUnique.mockResolvedValue({ ...joana, id: actor.userId });

      await expect(
        service.updateUser(actor, actor.userId, { active: false }),
      ).rejects.toBeInstanceOf(InvalidInputError);
      await expect(
        service.updateUser(actor, actor.userId, { platformAdmin: false }),
      ).rejects.toBeInstanceOf(InvalidInputError);
      expect(prisma.appUser.update).not.toHaveBeenCalled();
    });

    it('cliente nunca vira admin da plataforma (só gente da empresa de quem opera)', async () => {
      prisma.appUser.findUnique.mockResolvedValue(joana); // Joana é da Acme

      await expect(
        service.updateUser(actor, joana.id, { platformAdmin: true }),
      ).rejects.toThrow('Só pessoas da sua empresa');
      expect(prisma.appUser.update).not.toHaveBeenCalled();
    });

    it('aadObjectId "" desfaz o vínculo (volta a ser convite)', async () => {
      prisma.appUser.findUnique.mockResolvedValue({ ...joana, aadObjectId: 'bbbb' });

      await service.updateUser(actor, joana.id, { aadObjectId: '' });

      const [[args]] = prisma.appUser.update.mock.calls as [
        [{ data: Record<string, unknown> }],
      ];
      expect(args.data).toEqual({ aadObjectId: null });
    });

    it('não exclui a própria conta', async () => {
      await expect(service.deleteUser(actor, actor.userId)).rejects.toBeInstanceOf(
        InvalidInputError,
      );
      expect(prisma.appUser.deleteMany).not.toHaveBeenCalled();
    });

    it('mostra convite pendente e nunca o hash da senha', async () => {
      prisma.appUser.findMany.mockResolvedValue([
        { ...joana, passwordHash: 'hash-secreto' },
      ]);
      prisma.appUser.findMany.mockResolvedValueOnce([joana]);

      const [view] = await service.listUsers(ORG_ACME);

      expect(view).toMatchObject({ invitePending: true, organizationName: 'Acme' });
      expect(JSON.stringify(view)).not.toContain('passwordHash');
    });
  });
});
