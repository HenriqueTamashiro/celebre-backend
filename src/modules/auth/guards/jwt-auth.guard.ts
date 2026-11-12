import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { OrganizationStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type { AuthenticatedRequest, JwtPayload } from '../jwt/jwt-payload';

/**
 * AUTENTICAÇÃO: "quem é você?". Lê `Authorization: Bearer <token>`, confere a
 * assinatura e a validade, e guarda o conteúdo em `request.user`.
 *
 * Depois da assinatura, confere o BANCO: o token vale 1h, mas um usuário desativado,
 * removido ou de empresa suspensa precisa perder o acesso na hora, não daqui a 1h.
 * O mesmo SELECT traz `platformAdmin` atualizado (dar ou tirar esse acesso vale na hora).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');

    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException('Token não encontrado.');
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token);
      // Tokens emitidos antes do Celebre multiempresa não têm "org": a pessoa entra de novo.
      if (
        typeof payload.sub !== 'string' ||
        typeof payload.org !== 'string' ||
        !Array.isArray(payload.roles)
      ) {
        throw new Error('payload incompleto');
      }
    } catch {
      throw new UnauthorizedException('Token inválido ou expirado.');
    }

    const user = await this.prisma.appUser.findUnique({
      where: { id: payload.sub },
      select: {
        active: true,
        organizationId: true,
        platformAdmin: true,
        organization: { select: { status: true } },
      },
    });
    if (
      !user?.active ||
      user.organizationId !== payload.org ||
      user.organization.status !== OrganizationStatus.ACTIVE
    ) {
      throw new UnauthorizedException('Seu acesso foi encerrado. Entre novamente.');
    }

    request.user = { ...payload, platformAdmin: user.platformAdmin };
    return true;
  }
}
