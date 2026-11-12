import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../../prisma/prisma.service';
import { InvalidInputError, NotFoundError } from '../../shared/errors/domain-errors';
import { MicrosoftDirectory } from './microsoft-directory.service';
import type { MicrosoftTokenVerifier } from './microsoft-token.verifier';

describe('MicrosoftDirectory', () => {
  const ACME_TENANT = 'aaaa1111-2222-4333-8444-555566667777';
  /** O admin logado no Celebre: Ana, da Acme. */
  const ana = { aadObjectId: 'aad-ana', organization: { tenantId: ACME_TENANT } };
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status });
  const graphUser = {
    id: 'aad-maria',
    displayName: 'Maria Silva',
    mail: null,
    userPrincipalName: 'maria@empresa.com',
  };

  let fetchMock: jest.SpyInstance;
  let findUnique: jest.Mock;
  let directory: MicrosoftDirectory;

  beforeEach(() => {
    fetchMock = jest.spyOn(global, 'fetch');
    findUnique = jest.fn().mockResolvedValue(ana);
    directory = new MicrosoftDirectory(
      {
        get: () => 'valor',
        getOrThrow: () => 'tenant',
      } as unknown as ConfigService,
      { appUser: { findUnique } } as unknown as PrismaService,
      {
        verify: jest
          .fn()
          .mockResolvedValue({ objectId: 'aad-ana', tenantId: ACME_TENANT }),
      } as unknown as MicrosoftTokenVerifier,
    );
  });

  afterEach(() => fetchMock.mockRestore());

  describe('fotos', () => {
    const MARIA = '11111111-1111-4111-8111-111111111111';
    const JOAO = '22222222-2222-4222-8222-222222222222';

    it('busca várias fotos num $batch e devolve data URLs (null para quem não tem)', async () => {
      fetchMock
        .mockResolvedValueOnce(json({ access_token: 'token-graph' }))
        .mockResolvedValueOnce(
          json({
            responses: [
              {
                id: '0',
                status: 200,
                headers: { 'Content-Type': 'image/jpeg' },
                body: 'AAAA',
              },
              { id: '1', status: 404, headers: {}, body: { error: {} } },
            ],
          }),
        );

      await expect(
        directory.photos('user-1', 'token-ms', [MARIA, JOAO, MARIA]),
      ).resolves.toEqual({
        [MARIA]: 'data:image/jpeg;base64,AAAA',
        [JOAO]: null,
      });

      const [url, init] = fetchMock.mock.calls[1] as [string, { body: string }];
      expect(url).toBe('https://graph.microsoft.com/v1.0/$batch');
      const { requests } = JSON.parse(init.body) as { requests: { url: string }[] };
      expect(requests.map((request) => request.url)).toEqual([
        `/users/${MARIA}/photos/48x48/$value`,
        `/users/${JOAO}/photos/48x48/$value`,
      ]);
    });

    it.each([
      ['id que não é GUID (tentativa de mudar a URL do Graph)', ['../me/messages']],
      ['nenhum id', []],
      [
        'mais de 20 ids',
        Array.from(
          { length: 21 },
          (_, i) => `${String(i).padStart(8, '0')}-1111-4111-8111-111111111111`,
        ),
      ],
    ])('recusa %s sem chamar a Microsoft', async (_label, ids) => {
      await expect(directory.photos('user-1', 'token-ms', ids)).rejects.toBeInstanceOf(
        InvalidInputError,
      );
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('lista da organização', () => {
    const guest = {
      id: 'aad-convidado',
      displayName: 'Convidado',
      mail: 'joao@outra.com',
      userPrincipalName: 'joao_outra.com#EXT#@solo.onmicrosoft.com',
    };
    const room = {
      id: 'aad-sala',
      displayName: 'Sala 1',
      mail: null,
      userPrincipalName: null,
    };

    it('pede em ordem alfabética e tira convidados e contas sem e-mail', async () => {
      fetchMock
        .mockResolvedValueOnce(json({ access_token: 'token-graph' }))
        .mockResolvedValueOnce(json({ value: [graphUser, guest, room] }));

      await expect(directory.listPeople('user-1', 'token-ms')).resolves.toEqual({
        people: [{ id: 'aad-maria', name: 'Maria Silva', email: 'maria@empresa.com' }],
        truncated: false,
      });

      const [url] = fetchMock.mock.calls[1] as [string];
      const params = new URL(url).searchParams;
      expect(params.get('$orderby')).toBe('displayName');
      expect(params.get('$top')).toBe('999');
    });

    it('avisa quando a organização tem mais pessoas do que cabem numa página', async () => {
      fetchMock
        .mockResolvedValueOnce(json({ access_token: 'token-graph' }))
        .mockResolvedValueOnce(
          json({
            value: [graphUser],
            '@odata.nextLink': 'https://graph.microsoft.com/…',
          }),
        );

      await expect(directory.listPeople('user-1', 'token-ms')).resolves.toMatchObject({
        truncated: true,
      });
    });

    it('sem token Microsoft, não consulta nada', async () => {
      await expect(directory.listPeople('user-1', undefined)).rejects.toBeInstanceOf(
        InvalidInputError,
      );
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it('troca o token e busca no Graph em nome do admin', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ access_token: 'token-graph' }))
      .mockResolvedValueOnce(json({ value: [graphUser] }));

    await expect(directory.search('user-1', 'token-ms', 'Maria')).resolves.toEqual([
      { id: 'aad-maria', name: 'Maria Silva', email: 'maria@empresa.com' },
    ]);

    const [exchangeUrl, exchange] = fetchMock.mock.calls[0] as [
      string,
      { body: URLSearchParams },
    ];
    // A troca acontece no tenant da empresa da Ana: o Graph só enxerga a Acme.
    expect(exchangeUrl).toBe(
      `https://login.microsoftonline.com/${ACME_TENANT}/oauth2/v2.0/token`,
    );
    expect(exchange.body.get('requested_token_use')).toBe('on_behalf_of');
    expect(exchange.body.get('assertion')).toBe('token-ms');

    const [url, search] = fetchMock.mock.calls[1] as [
      string,
      { headers: Record<string, string> },
    ];
    expect(new URL(url).searchParams.get('$search')).toBe(
      '"displayName:Maria" OR "mail:Maria"',
    );
    expect(search.headers).toMatchObject({
      Authorization: 'Bearer token-graph',
      ConsistencyLevel: 'eventual',
    });
  });

  it('remove aspas do termo, para ele não alterar a consulta', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ access_token: 'token-graph' }))
      .mockResolvedValueOnce(json({ value: [] }));

    await directory.search('user-1', 'token-ms', 'Ma"ria\\');

    const [url] = fetchMock.mock.calls[1] as [string];
    expect(new URL(url).searchParams.get('$search')).toBe(
      '"displayName:Maria" OR "mail:Maria"',
    );
  });

  it('exige ao menos 2 caracteres, sem chamar a Microsoft', async () => {
    await expect(directory.search('user-1', 'token-ms', ' a ')).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('admin que entrou por senha precisa entrar com a Microsoft', async () => {
    await expect(directory.search('user-1', undefined, 'Maria')).rejects.toBeInstanceOf(
      InvalidInputError,
    );
  });

  it('recusa token Microsoft de outra empresa, mesmo com o mesmo oid', async () => {
    findUnique.mockResolvedValue({ ...ana, organization: { tenantId: 'outro-tenant' } });

    await expect(directory.search('user-1', 'token-ms', 'Maria')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('recusa token Microsoft de outra pessoa', async () => {
    findUnique.mockResolvedValue({ ...ana, aadObjectId: 'aad-outra' });

    await expect(directory.search('user-1', 'token-ms', 'Maria')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('explica quando falta consentimento', async () => {
    fetchMock.mockResolvedValueOnce(
      json(
        { error: 'invalid_grant', error_description: 'AADSTS65001: consent required' },
        400,
      ),
    );

    await expect(directory.search('user-1', 'token-ms', 'Maria')).rejects.toThrow(
      'consentimento',
    );
  });

  it('falha do Graph vira erro temporário', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ access_token: 'token-graph' }))
      .mockResolvedValueOnce(json({}, 500));

    await expect(directory.search('user-1', 'token-ms', 'Maria')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('pessoa inexistente vira 404', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ access_token: 'token-graph' }))
      .mockResolvedValueOnce(json({}, 404));

    await expect(directory.getUser('user-1', 'token-ms', 'aad-x')).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});
