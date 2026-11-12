import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AuthenticatedRequest, JwtPayload } from '../jwt/jwt-payload';

/**
 * AUTENTICAÇÃO: "quem é você?". Lê `Authorization: Bearer <token>`, confere a
 * assinatura e a validade, e guarda o conteúdo em `request.user`.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');

    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException('Token não encontrado.');
    }

    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(token);
      // Tokens emitidos antes do Celebre multiempresa não têm "org": a pessoa entra de novo.
      if (
        typeof payload.sub !== 'string' ||
        typeof payload.org !== 'string' ||
        !Array.isArray(payload.roles)
      ) {
        throw new Error('payload incompleto');
      }
      request.user = payload;
      return true;
    } catch {
      throw new UnauthorizedException('Token inválido ou expirado.');
    }
  }
}
