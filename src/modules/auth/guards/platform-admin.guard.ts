import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../jwt/jwt-payload';

/**
 * AUTORIZAÇÃO da área da plataforma: só quem opera o Celebre (app_user.platform_admin).
 * Roda DEPOIS do JwtAuthGuard, que leu `platformAdmin` do banco nesta mesma requisição.
 * Admin de empresa cliente recebe 403, mesmo sendo ADMIN da própria empresa.
 */
@Injectable()
export class PlatformAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!user?.platformAdmin) {
      throw new ForbiddenException('Acesso restrito aos administradores da plataforma.');
    }
    return true;
  }
}
