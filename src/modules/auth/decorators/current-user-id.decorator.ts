import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthenticatedRequest } from '../jwt/jwt-payload';

/**
 * Injeta no parâmetro o id do usuário AUTENTICADO (claim `sub` do token).
 *
 * Uso: `me(@CurrentUserId() userId: string)`.
 * Diferente de `@Body('userId')`, que viria do cliente e poderia ser forjado.
 * Exige o JwtAuthGuard na rota (é ele quem preenche `request.user`).
 */
export const CurrentUserId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user.sub,
);
