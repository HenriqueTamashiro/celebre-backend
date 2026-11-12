import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthenticatedRequest } from '../jwt/jwt-payload';

/**
 * Injeta o id da organização do usuário AUTENTICADO (claim `org` do token do Celebre).
 *
 * Uso: `list(@CurrentOrganizationId() organizationId: string)`.
 * Nunca use `@Query('organizationId')`, `@Body()` ou `@Headers()` para isso: viriam do
 * cliente, e qualquer um poderia pedir os dados de outra empresa.
 * Exige o JwtAuthGuard na rota (é ele quem preenche `request.user`).
 */
export const CurrentOrganizationId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user.org,
);
