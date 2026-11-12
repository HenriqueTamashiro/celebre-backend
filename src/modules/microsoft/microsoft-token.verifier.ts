import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import {
  InvalidCredentialsError,
  InvalidInputError,
} from '../../shared/errors/domain-errors';

const REQUIRED_SCOPE = 'access_as_user';

/** Quem é a pessoa, segundo um token assinado pela Microsoft. Ex.: { objectId: "6f1e...", ... } */
export interface MicrosoftIdentity {
  /** `tid`: de qual empresa (tenant) é a conta. Escolhe a Organization no login. */
  tenantId: string;
  objectId: string;
  name: string;
  email: string;
}

interface MicrosoftClaims extends JWTPayload {
  oid?: string;
  tid?: string;
  scp?: string;
  name?: string;
  preferred_username?: string;
  upn?: string;
}

/**
 * Valida o token que o painel recebeu da Microsoft. Só depois disso os dados dele são
 * confiáveis: assinatura (chaves públicas da Microsoft), emissor, destino (`aud` = este
 * app), validade, tenant da empresa e permissão `access_as_user`.
 */
@Injectable()
export class MicrosoftTokenVerifier {
  private readonly clientId: string;
  private readonly tenantId: string;
  private readonly keys?: ReturnType<typeof createRemoteJWKSet>;

  constructor(config: ConfigService) {
    this.clientId = config.get<string>('AZURE_AD_CLIENT_ID') ?? '';
    this.tenantId = config.get<string>('TEAMS_APP_TENANT_ID') ?? '';
    if (this.clientId && this.tenantId) {
      this.keys = createRemoteJWKSet(
        new URL(`https://login.microsoftonline.com/${this.tenantId}/discovery/v2.0/keys`),
      );
    }
  }

  async verify(token: string): Promise<MicrosoftIdentity> {
    if (!this.keys) {
      throw new InvalidInputError('O login Microsoft não está configurado no servidor.');
    }

    let claims: MicrosoftClaims;
    try {
      ({ payload: claims } = await jwtVerify<MicrosoftClaims>(token, this.keys, {
        algorithms: ['RS256'],
        // v1 e v2 dependem de "accessTokenAcceptedVersion" no registro do app.
        issuer: [
          `https://login.microsoftonline.com/${this.tenantId}/v2.0`,
          `https://sts.windows.net/${this.tenantId}/`,
        ],
        audience: [this.clientId, `api://${this.clientId}`],
      }));
    } catch {
      throw new InvalidCredentialsError('Token da Microsoft inválido ou expirado.');
    }

    const hasScope = (claims.scp ?? '').split(' ').includes(REQUIRED_SCOPE);
    if (claims.tid !== this.tenantId || !hasScope || !claims.oid) {
      throw new InvalidCredentialsError('Token da Microsoft inválido ou expirado.');
    }

    const email = claims.preferred_username ?? claims.upn ?? '';
    return {
      tenantId: claims.tid,
      objectId: claims.oid,
      name: claims.name ?? email,
      email,
    };
  }
}
