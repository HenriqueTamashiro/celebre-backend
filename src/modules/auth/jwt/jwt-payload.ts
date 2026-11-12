import type { Request } from 'express';
import type { Role } from '@prisma/client';

/**
 * Conteúdo do token emitido no login. Ex.:
 * { "sub": "3f2a...", "roles": ["ADMIN"], "iat": 1760000000, "exp": 1760003600 }
 *
 * `sub` ("subject") é o id do usuário. Como o token é ASSINADO com JWT_SECRET,
 * o cliente não consegue trocá-lo — por isso ele é uma fonte confiável de "quem é você".
 */
export interface JwtPayload {
  sub: string;
  roles: Role[];
  iat?: number;
  exp?: number;
}

/** Request depois que o JwtAuthGuard validou o token e preencheu `user`. */
export interface AuthenticatedRequest extends Request {
  user: JwtPayload;
}
