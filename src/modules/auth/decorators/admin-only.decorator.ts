import { applyDecorators, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../guards/admin.guard';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';

/**
 * Atalho para `@UseGuards(JwtAuthGuard, AdminGuard)`. Os guards rodam na ordem:
 * primeiro valida o token, depois confere o papel.
 *
 * Uso: `@AdminOnly()` em cima do controller protege todas as rotas dele.
 */
export function AdminOnly() {
  return applyDecorators(UseGuards(JwtAuthGuard, AdminGuard));
}
