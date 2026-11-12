import type { JwtService } from '@nestjs/jwt';
import { Role, type AppUser } from '@prisma/client';
import * as argon2 from 'argon2';
import type { PrismaService } from '../../prisma/prisma.service';
import { InvalidCredentialsError } from '../../shared/errors/domain-errors';
import { ORG_ACME, ORG_SOLO } from '../../test-support/fixtures';
import type { MicrosoftTokenVerifier } from '../microsoft/microsoft-token.verifier';
import type { OrganizationsService } from '../organizations/organizations.service';
import type { AdminsService } from './admins.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const ACME_TENANT = 'aaaa1111-0000-4000-8000-000000000000';
  const identity = {
    tenantId: ACME_TENANT,
    objectId: 'aad-ana',
    name: 'Ana',
    email: 'ana@acme.com',
  };
  const acme = { id: ORG_ACME, tenantId: ACME_TENANT };
  const anAdmin = (overrides: Partial<AppUser> = {}): AppUser => ({
    id: 'user-1',
    organizationId: ORG_SOLO,
    name: 'Ana',
    email: 'ana@empresa.com',
    passwordHash: null,
    aadObjectId: 'aad-ana',
    role: Role.ADMIN,
    active: true,
    platformAdmin: false,
    createdAt: new Date(0),
    ...overrides,
  });

  let findUnique: jest.Mock;
  let signAsync: jest.Mock;
  let verify: jest.Mock;
  let findForMicrosoftLogin: jest.Mock;
  let findActiveByTenant: jest.Mock;
  let isActive: jest.Mock;
  let service: AuthService;

  beforeEach(() => {
    findUnique = jest.fn();
    signAsync = jest.fn().mockResolvedValue('jwt');
    verify = jest.fn().mockResolvedValue(identity);
    findForMicrosoftLogin = jest.fn();
    findActiveByTenant = jest.fn().mockResolvedValue(acme);
    isActive = jest.fn().mockResolvedValue(true);
    service = new AuthService(
      { appUser: { findUnique } } as unknown as PrismaService,
      { signAsync } as unknown as JwtService,
      { verify } as unknown as MicrosoftTokenVerifier,
      { findForMicrosoftLogin } as unknown as AdminsService,
      { findActiveByTenant, isActive } as unknown as OrganizationsService,
    );
  });

  describe('login com senha', () => {
    it('conta só Microsoft não entra, nem com a senha do hash fictício', async () => {
      findUnique.mockResolvedValue(anAdmin({ passwordHash: null }));

      await expect(
        service.login('ana@empresa.com', 'celebre-dummy-password'),
      ).rejects.toBeInstanceOf(InvalidCredentialsError);
    });

    it('senha correta entra, e o token leva a organização do usuário', async () => {
      const passwordHash = await argon2.hash('senha-correta');
      findUnique.mockResolvedValue(anAdmin({ passwordHash }));

      await expect(service.login('ana@empresa.com', 'senha-correta')).resolves.toBe(
        'jwt',
      );
      expect(signAsync).toHaveBeenCalledWith({
        sub: 'user-1',
        org: ORG_SOLO,
        roles: [Role.ADMIN],
      });
    });

    it('organização suspensa não entra, mesmo com a senha certa', async () => {
      const passwordHash = await argon2.hash('senha-correta');
      findUnique.mockResolvedValue(anAdmin({ passwordHash }));
      isActive.mockResolvedValue(false);

      await expect(
        service.login('ana@empresa.com', 'senha-correta'),
      ).rejects.toBeInstanceOf(InvalidCredentialsError);
    });
  });

  describe('login Microsoft', () => {
    it('a organização vem do tid do token da Microsoft', async () => {
      findForMicrosoftLogin.mockResolvedValue(anAdmin({ organizationId: ORG_ACME }));

      await expect(service.loginWithMicrosoft('token-ms')).resolves.toBe('jwt');
      expect(findActiveByTenant).toHaveBeenCalledWith(ACME_TENANT);
      expect(findForMicrosoftLogin).toHaveBeenCalledWith(acme, {
        id: 'aad-ana',
        name: 'Ana',
        email: 'ana@acme.com',
      });
      expect(signAsync).toHaveBeenCalledWith(expect.objectContaining({ org: ORG_ACME }));
    });

    it('empresa que não usa o Celebre é recusada antes de procurar a pessoa', async () => {
      findActiveByTenant.mockResolvedValue(null);

      await expect(service.loginWithMicrosoft('token-ms')).rejects.toBeInstanceOf(
        InvalidCredentialsError,
      );
      expect(findForMicrosoftLogin).not.toHaveBeenCalled();
    });

    it('pessoa válida na Microsoft, mas sem acesso ao Celebre, é recusada', async () => {
      findForMicrosoftLogin.mockResolvedValue(null);

      await expect(service.loginWithMicrosoft('token-ms')).rejects.toBeInstanceOf(
        InvalidCredentialsError,
      );
    });

    it('token inválido é recusado antes de olhar o banco', async () => {
      verify.mockRejectedValue(new InvalidCredentialsError('inválido'));

      await expect(service.loginWithMicrosoft('forjado')).rejects.toBeInstanceOf(
        InvalidCredentialsError,
      );
      expect(findActiveByTenant).not.toHaveBeenCalled();
      expect(findForMicrosoftLogin).not.toHaveBeenCalled();
    });
  });
});
