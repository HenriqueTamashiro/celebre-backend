import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import type { AppUser } from '@prisma/client';
import { OrganizationsService } from '../organizations/organizations.service';
import { PrismaService } from '../../prisma/prisma.service';
import { InvalidCredentialsError } from '../../shared/errors/domain-errors';
import { MicrosoftTokenVerifier } from '../microsoft/microsoft-token.verifier';
import { AdminsService } from './admins.service';
import type { JwtPayload } from './jwt/jwt-payload';
import { normalizeEmail } from './normalize-email';

const INVALID_LOGIN = 'E-mail ou senha inválidos.';
const NO_ACCESS =
  'Sua conta Microsoft não tem acesso ao Celebre. Peça a um administrador.';
const NO_ORGANIZATION =
  'Sua empresa ainda não usa o Celebre. Peça ao administrador de TI para conectá-la.';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  /** Hash de uma senha qualquer: gasta o mesmo tempo quando o e-mail não existe. */
  private readonly dummyHash = argon2.hash('celebre-dummy-password');

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly microsoftTokens: MicrosoftTokenVerifier,
    private readonly admins: AdminsService,
    private readonly organizations: OrganizationsService,
  ) {}

  /**
   * Mesma mensagem e mesmo tempo de resposta para "e-mail inexistente" e "senha errada":
   * assim ninguém descobre quais e-mails estão cadastrados.
   */
  async login(email: string, password: string): Promise<string> {
    const user = await this.prisma.appUser.findUnique({
      where: { email: normalizeEmail(email) },
    });
    const hashToCheck = user?.passwordHash ?? (await this.dummyHash);
    const passwordMatches = await argon2.verify(hashToCheck, password);

    // `!user?.passwordHash`: conta só Microsoft nunca entra por senha, nem com a do dummyHash.
    if (!user?.passwordHash || !passwordMatches || !user.active) {
      throw new InvalidCredentialsError(INVALID_LOGIN);
    }
    // Empresa suspensa: mesma mensagem genérica, para não revelar que a conta existe.
    if (!(await this.organizations.isActive(user.organizationId))) {
      throw new InvalidCredentialsError(INVALID_LOGIN);
    }

    return this.issueToken(user);
  }

  /**
   * @param microsoftToken vem do cliente: só é usado depois de validado.
   * A Microsoft diz QUEM é a pessoa e DE QUAL EMPRESA (tid); a tabela organization diz
   * se a empresa usa o Celebre, e a app_user diz SE a pessoa pode entrar.
   */
  async loginWithMicrosoft(microsoftToken: string): Promise<string> {
    const identity = await this.microsoftTokens.verify(microsoftToken);
    const organization = await this.organizations.findActiveByTenant(identity.tenantId);
    if (!organization) {
      this.logger.warn(
        `Login Microsoft: tenant ${identity.tenantId} sem organização ativa.`,
      );
      throw new InvalidCredentialsError(NO_ORGANIZATION);
    }

    const user = await this.admins.findForMicrosoftLogin(organization, {
      id: identity.objectId,
      name: identity.name,
      email: identity.email,
    });
    if (!user?.active) {
      this.logger.warn(
        `Login Microsoft: oid ${identity.objectId} sem acesso em "${organization.name}".`,
      );
      throw new InvalidCredentialsError(NO_ACCESS);
    }

    return this.issueToken(user);
  }

  private issueToken(user: AppUser): Promise<string> {
    const payload: JwtPayload = {
      sub: user.id,
      org: user.organizationId,
      roles: [user.role],
    };
    return this.jwtService.signAsync(payload);
  }

  /** @param userId vem do token assinado (claim "sub"), nunca do corpo da requisição */
  async getProfile(userId: string) {
    const user = await this.prisma.appUser.findUnique({
      where: { id: userId },
      // nunca o passwordHash
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        platformAdmin: true,
        organization: { select: { name: true } },
      },
    });
    if (!user) throw new InvalidCredentialsError('Usuário não encontrado.');
    const { organization, ...profile } = user;
    return { ...profile, organizationName: organization.name };
  }
}
