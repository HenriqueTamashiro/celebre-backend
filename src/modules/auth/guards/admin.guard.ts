import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import type { AuthenticatedRequest } from '../jwt/jwt-payload';

/**
 * AUTORIZAÇÃO: "você pode fazer isso?". Roda DEPOIS do JwtAuthGuard e exige o
 * papel ADMIN no token. Separado do JwtAuthGuard para cada um ter uma só função.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!user?.roles.includes(Role.ADMIN)) {
      throw new ForbiddenException('Acesso restrito a administradores.');
    }
    return true;
  }
}
