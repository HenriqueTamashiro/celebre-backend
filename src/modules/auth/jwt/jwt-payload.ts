import type { Request } from 'express';
import type { Role } from '@prisma/client';

/**
 * Conteúdo do token emitido no login. Ex.:
 * { "sub": "3f2a...", "org": "00000000-...-0001", "roles": ["ADMIN"], "iat": 1760000000, "exp": 1760003600 }
 *
 * `sub` ("subject") é o id do usuário. Como o token é ASSINADO com JWT_SECRET,
 * o cliente não consegue trocá-lo — por isso ele é uma fonte confiável de "quem é você"
 * e de "de qual empresa você é" (`org`).
 */
export interface JwtPayload {
  sub: string;
  /** id da Organization do usuário. Todo dado lido ou gravado é filtrado por ele. */
  org: string;
  roles: Role[];
  iat?: number;
  exp?: number;
}

/**
 * O que o JwtAuthGuard coloca em `request.user`: o token + dados lidos do banco agora
 * (não do token, que pode ter até 1h e estar desatualizado).
 */
export interface AuthenticatedUser extends JwtPayload {
  platformAdmin: boolean;
}

/** Request depois que o JwtAuthGuard validou o token e preencheu `user`. */
export interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser;
}
