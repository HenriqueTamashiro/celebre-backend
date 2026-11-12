import { applyDecorators, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { PlatformAdminGuard } from '../guards/platform-admin.guard';

/**
 * `@UseGuards(JwtAuthGuard, PlatformAdminGuard)`: primeiro "quem é você?", depois
 * "você opera a plataforma?". Uso: em cima dos controllers de /platform.
 */
export function PlatformAdminOnly() {
  return applyDecorators(UseGuards(JwtAuthGuard, PlatformAdminGuard));
}
