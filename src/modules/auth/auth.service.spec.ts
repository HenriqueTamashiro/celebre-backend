import type { JwtService } from '@nestjs/jwt';
import { Role, type AppUser } from '@prisma/client';
import * as argon2 from 'argon2';
import type { PrismaService } from '../../prisma/prisma.service';
import { InvalidCredentialsError } from '../../shared/errors/domain-errors';
import type { MicrosoftTokenVerifier } from '../microsoft/microsoft-token.verifier';
import type { AdminsService } from './admins.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const identity = { objectId: 'aad-ana', name: 'Ana', email: 'ana@empresa.com' };
  const anAdmin = (overrides: Partial<AppUser> = {}): AppUser => ({
    id: 'user-1',
    name: 'Ana',
    email: 'ana@empresa.com',
    passwordHash: null,
    aadObjectId: 'aad-ana',
    role: Role.ADMIN,
    createdAt: new Date(0),
    ...overrides,
  });

  let findUnique: jest.Mock;
  let verify: jest.Mock;
  let findForMicrosoftLogin: jest.Mock;
  let service: AuthService;

  beforeEach(() => {
    findUnique = jest.fn();
    verify = jest.fn().mockResolvedValue(identity);
    findForMicrosoftLogin = jest.fn();
    service = new AuthService(
      { appUser: { findUnique } } as unknown as PrismaService,
      { signAsync: jest.fn().mockResolvedValue('jwt') } as unknown as JwtService,
      { verify } as unknown as MicrosoftTokenVerifier,
      { findForMicrosoftLogin } as unknown as AdminsService,
    );
  });

  describe('login com senha', () => {
    it('conta só Microsoft não entra, nem com a senha do hash fictício', async () => {
      findUnique.mockResolvedValue(anAdmin({ passwordHash: null }));

      await expect(
        service.login('ana@empresa.com', 'celebre-dummy-password'),
      ).rejects.toBeInstanceOf(InvalidCredentialsError);
    });

    it('senha correta entra', async () => {
      const passwordHash = await argon2.hash('senha-correta');
      findUnique.mockResolvedValue(anAdmin({ passwordHash }));

      await expect(service.login('ana@empresa.com', 'senha-correta')).resolves.toBe(
        'jwt',
      );
    });
  });

  describe('login Microsoft', () => {
    it('admin cadastrado recebe o JWT do Celebre', async () => {
      findForMicrosoftLogin.mockResolvedValue(anAdmin());

      await expect(service.loginWithMicrosoft('token-ms')).resolves.toBe('jwt');
      expect(findForMicrosoftLogin).toHaveBeenCalledWith({
        id: 'aad-ana',
        name: 'Ana',
        email: 'ana@empresa.com',
      });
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
      expect(findForMicrosoftLogin).not.toHaveBeenCalled();
    });
  });
});
