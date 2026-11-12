import type { ConfigService } from '@nestjs/config';
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type JWK,
  type KeyLike,
} from 'jose';
import {
  InvalidCredentialsError,
  InvalidInputError,
} from '../../shared/errors/domain-errors';
import { MicrosoftTokenVerifier } from './microsoft-token.verifier';

const CLIENT_ID = 'c637606d-4217-431e-a9ec-f61e5b17e6ae';
const TENANT_ID = '65d77e7e-5b27-4d01-b534-ed753ba621fc';
const OTHER_TENANT = 'aaaa1111-2222-4333-8444-555566667777';
const PERSONAL_TENANT = '9188040d-6c67-4c5b-b112-36a304b66dad';
let publicJwk: JWK;

// As chaves vêm da internet em produção; aqui, de um par gerado só para o teste.
jest.mock('jose', () => ({
  ...jest.requireActual<typeof import('jose')>('jose'),
  createRemoteJWKSet: () => (protectedHeader: never, token: never) =>
    createLocalJWKSet({ keys: [publicJwk] })(protectedHeader, token),
}));

describe('MicrosoftTokenVerifier', () => {
  let privateKey: KeyLike;
  const config = (values: Record<string, string>) =>
    ({ get: (name: string) => values[name] }) as unknown as ConfigService;
  const verifier = () =>
    new MicrosoftTokenVerifier(config({ AZURE_AD_CLIENT_ID: CLIENT_ID }));

  function tokenWith(
    claims: Record<string, unknown> = {},
    options: { key?: KeyLike; audience?: string; issuer?: string; expires?: string } = {},
  ): Promise<string> {
    return new SignJWT({
      oid: 'aad-ana',
      tid: TENANT_ID,
      scp: 'access_as_user',
      name: 'Ana',
      preferred_username: 'ana@empresa.com',
      ...claims,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'chave-teste' })
      .setIssuedAt()
      .setIssuer(options.issuer ?? `https://login.microsoftonline.com/${TENANT_ID}/v2.0`)
      .setAudience(options.audience ?? CLIENT_ID)
      .setExpirationTime(options.expires ?? '1h')
      .sign(options.key ?? privateKey);
  }

  beforeAll(async () => {
    const pair = await generateKeyPair('RS256');
    privateKey = pair.privateKey;
    publicJwk = {
      ...(await exportJWK(pair.publicKey)),
      kid: 'chave-teste',
      alg: 'RS256',
    };
  });

  it('aceita o token certo e devolve a identidade, com o tenant (tid)', async () => {
    await expect(verifier().verify(await tokenWith())).resolves.toEqual({
      tenantId: TENANT_ID,
      objectId: 'aad-ana',
      name: 'Ana',
      email: 'ana@empresa.com',
    });
  });

  it('aceita o formato v1 (emissor sts e aud api://)', async () => {
    const token = await tokenWith(
      {},
      { issuer: `https://sts.windows.net/${TENANT_ID}/`, audience: `api://${CLIENT_ID}` },
    );

    await expect(verifier().verify(token)).resolves.toMatchObject({
      objectId: 'aad-ana',
    });
  });

  it('aceita conta corporativa de outra empresa (quem decide o acesso é a tabela organization)', async () => {
    const token = await tokenWith(
      { tid: OTHER_TENANT },
      { issuer: `https://login.microsoftonline.com/${OTHER_TENANT}/v2.0` },
    );

    await expect(verifier().verify(token)).resolves.toMatchObject({
      tenantId: OTHER_TENANT,
    });
  });

  it('recusa conta pessoal (Outlook/Hotmail) com mensagem própria', async () => {
    const token = await tokenWith(
      { tid: PERSONAL_TENANT },
      { issuer: `https://login.microsoftonline.com/${PERSONAL_TENANT}/v2.0` },
    );

    await expect(verifier().verify(token)).rejects.toThrow('contas pessoais');
  });

  it.each<[string, Record<string, unknown>, Parameters<typeof tokenWith>[1]]>([
    // tid de uma empresa, mas emitido "em nome" de outra: não bate, recusa.
    ['com tid diferente do emissor', { tid: OTHER_TENANT }, {}],
    [
      'com tid que não é GUID',
      { tid: 'outro-tenant' },
      {
        issuer: 'https://login.microsoftonline.com/outro-tenant/v2.0',
      },
    ],
    ['sem tid', { tid: undefined }, {}],
    ['sem a permissão', { scp: 'User.Read' }, {}],
    ['sem o id da pessoa', { oid: undefined }, {}],
    ['para outro app', {}, { audience: 'outro-app' }],
    ['de outro emissor', {}, { issuer: 'https://atacante.exemplo/v2.0' }],
    ['expirado', {}, { expires: '-1h' }],
  ])('recusa token %s', async (_label, claims, options) => {
    await expect(
      verifier().verify(await tokenWith(claims, options)),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
  });

  it('recusa assinatura de outra chave', async () => {
    const other = await generateKeyPair('RS256');
    const token = await tokenWith({}, { key: other.privateKey });

    await expect(verifier().verify(token)).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
  });

  it('avisa quando o login Microsoft não está configurado', async () => {
    await expect(
      new MicrosoftTokenVerifier(config({})).verify('qualquer'),
    ).rejects.toBeInstanceOf(InvalidInputError);
  });
});
