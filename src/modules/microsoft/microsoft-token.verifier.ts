import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import {
  InvalidCredentialsError,
  InvalidInputError,
} from '../../shared/errors/domain-errors';

const REQUIRED_SCOPE = 'access_as_user';

/**
 * Chaves públicas da Microsoft válidas para QUALQUER empresa (tenant). São as mesmas que
 * cada tenant publica em /{tenant}/discovery/v2.0/keys.
 */
const COMMON_KEYS_URL = 'https://login.microsoftonline.com/common/discovery/v2.0/keys';

/** Tenant fixo das contas pessoais (Outlook, Hotmail): não têm empresa, então ficam de fora. */
const PERSONAL_ACCOUNTS_TENANT = '9188040d-6c67-4c5b-b112-36a304b66dad';

/** "65d77e7e-5b27-4d01-b534-ed753ba621fc" — o tid é sempre um GUID. */
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
 * confiáveis: assinatura (chaves públicas da Microsoft), destino (`aud` = este app),
 * validade, emissor coerente com o tenant e permissão `access_as_user`.
 *
 * Aceita conta corporativa de QUALQUER empresa: decidir se a empresa usa o Celebre é
 * papel do AuthService (tabela organization), não deste verificador.
 */
@Injectable()
export class MicrosoftTokenVerifier {
  private readonly logger = new Logger(MicrosoftTokenVerifier.name);
  private readonly clientId: string;
  private readonly keys?: ReturnType<typeof createRemoteJWKSet>;

  constructor(config: ConfigService) {
    this.clientId = config.get<string>('AZURE_AD_CLIENT_ID') ?? '';
    if (this.clientId) {
      this.keys = createRemoteJWKSet(new URL(COMMON_KEYS_URL));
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
        audience: [this.clientId, `api://${this.clientId}`],
        // Sem `issuer` aqui: ele depende do tid de cada token e é conferido logo abaixo.
      }));
    } catch (error) {
      // Só o motivo (ex.: 'unexpected "aud" claim value'), nunca o token.
      this.logger.warn(`Token Microsoft recusado: ${describeJoseError(error)}`);
      throw new InvalidCredentialsError('Token da Microsoft inválido ou expirado.');
    }

    const hasScope = (claims.scp ?? '').split(' ').includes(REQUIRED_SCOPE);
    if (!issuedForOwnTenant(claims) || !hasScope || !claims.oid) {
      this.logger.warn(
        `Token Microsoft recusado: emissor coerente=${issuedForOwnTenant(claims)}, ` +
          `scp="${claims.scp ?? ''}", oid=${claims.oid ? 'presente' : 'ausente'}`,
      );
      throw new InvalidCredentialsError('Token da Microsoft inválido ou expirado.');
    }
    if (claims.tid!.toLowerCase() === PERSONAL_ACCOUNTS_TENANT) {
      throw new InvalidCredentialsError(
        'Use a conta Microsoft da sua empresa: contas pessoais não têm acesso ao Celebre.',
      );
    }

    const email = claims.preferred_username ?? claims.upn ?? '';
    return {
      tenantId: claims.tid!.toLowerCase(),
      objectId: claims.oid,
      name: claims.name ?? email,
      email,
    };
  }
}

/** Erros do jose têm `code` (ex.: ERR_JWT_EXPIRED) e uma mensagem sem dados do token. */
function describeJoseError(error: unknown): string {
  if (!(error instanceof Error)) return 'erro desconhecido';
  const code = (error as { code?: string }).code;
  return code ? `${code}: ${error.message}` : error.message;
}

/**
 * Com chaves comuns a todas as empresas, a assinatura sozinha não prova de qual empresa
 * o token é. A Microsoft emite cada token com `iss` contendo o MESMO tid, então:
 *
 *   tid = "aaaa1111-…"  e  iss = "https://login.microsoftonline.com/aaaa1111-…/v2.0"  → ok
 *   tid = "aaaa1111-…"  e  iss = "https://login.microsoftonline.com/65d77e7e-…/v2.0"  → recusa
 *
 * v1 (`sts.windows.net`) e v2 dependem de "accessTokenAcceptedVersion" no registro do app.
 */
function issuedForOwnTenant(claims: MicrosoftClaims): boolean {
  const tid = claims.tid;
  if (!tid || !GUID.test(tid)) return false;
  return (
    claims.iss === `https://login.microsoftonline.com/${tid}/v2.0` ||
    claims.iss === `https://sts.windows.net/${tid}/`
  );
}
