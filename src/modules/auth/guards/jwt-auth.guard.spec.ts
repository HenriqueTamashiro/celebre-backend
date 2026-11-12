import {
  ForbiddenException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import type { JwtService } from '@nestjs/jwt';
import { OrganizationStatus } from '@prisma/client';
import type { PrismaService } from '../../../prisma/prisma.service';
import { ORG_ACME, ORG_SOLO } from '../../../test-support/fixtures';
import type { AuthenticatedRequest } from '../jwt/jwt-payload';
import { JwtAuthGuard } from './jwt-auth.guard';
import { PlatformAdminGuard } from './platform-admin.guard';

describe('JwtAuthGuard + PlatformAdminGuard', () => {
  const payload = { sub: 'user-1', org: ORG_SOLO, roles: ['ADMIN'] };
  const activeUser = {
    active: true,
    organizationId: ORG_SOLO,
    platformAdmin: false,
    organization: { status: OrganizationStatus.ACTIVE },
  };

  let findUnique: jest.Mock;
  let request: Partial<AuthenticatedRequest>;
  let context: ExecutionContext;
  let guard: JwtAuthGuard;

  beforeEach(() => {
    findUnique = jest.fn().mockResolvedValue(activeUser);
    request = { headers: { authorization: 'Bearer token-celebre' } };
    context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    guard = new JwtAuthGuard(
      { verifyAsync: jest.fn().mockResolvedValue(payload) } as unknown as JwtService,
      { appUser: { findUnique } } as unknown as PrismaService,
    );
  });

  it('token válido de usuário ativo passa, com platformAdmin lido do banco', async () => {
    findUnique.mockResolvedValue({ ...activeUser, platformAdmin: true });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toMatchObject({ sub: 'user-1', platformAdmin: true });
  });

  it.each([
    ['usuário removido', null],
    ['usuário desativado', { ...activeUser, active: false }],
    [
      'empresa suspensa',
      { ...activeUser, organization: { status: OrganizationStatus.SUSPENDED } },
    ],
    ['usuário movido para outra empresa', { ...activeUser, organizationId: ORG_ACME }],
  ])(
    '%s perde o acesso na hora, mesmo com o token ainda válido',
    async (_label, user) => {
      findUnique.mockResolvedValue(user);

      await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    },
  );

  it('admin de empresa (sem platformAdmin) recebe 403 na área da plataforma', async () => {
    await guard.canActivate(context);

    expect(() => new PlatformAdminGuard().canActivate(context)).toThrow(
      ForbiddenException,
    );
  });
});
