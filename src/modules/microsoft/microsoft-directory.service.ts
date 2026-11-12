import {
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { InvalidInputError, NotFoundError } from '../../shared/errors/domain-errors';
import { MicrosoftTokenVerifier } from './microsoft-token.verifier';

const GRAPH_SCOPE = 'https://graph.microsoft.com/User.ReadBasic.All';
const GRAPH_URL = 'https://graph.microsoft.com/v1.0';
const USER_FIELDS = 'id,displayName,mail,userPrincipalName';
const MAX_RESULTS = '10';
/** Máximo que o Graph devolve numa página de /users. */
const MAX_PEOPLE = 999;
const EMAIL_LOOKUP_CONCURRENCY = 5;
/** Limite de pedidos num POST /$batch do Graph. */
export const MAX_PHOTOS_PER_REQUEST = 20;
/** Os ids vão na URL do Graph: só aceitamos GUIDs, nada de "/" ou "?" vindo do cliente. */
const OBJECT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** AADSTS65001: falta consentimento para a permissão do Graph. */
const CONSENT_MISSING = 'AADSTS65001';

/** Uma pessoa da organização. `id` é o AAD Object ID usado na @menção do Teams. */
export interface DirectoryUser {
  id: string;
  name: string;
  email: string;
}

/** A lista da organização. `truncated`: havia mais de MAX_PEOPLE; o painel usa a busca. */
export interface DirectoryPeople {
  people: DirectoryUser[];
  truncated: boolean;
}

interface GraphUser {
  id: string;
  displayName: string | null;
  mail: string | null;
  userPrincipalName: string | null;
}

/**
 * Consulta as pessoas da organização NO NOME de quem está logado:
 *
 *   painel ──token Microsoft do admin──▶ este service ──on-behalf-of──▶ Entra ID
 *     └ recebe um token para o Graph ──▶ GET /users ──▶ { id, name, email }
 *
 * Só o backend conhece AZURE_AD_CLIENT_SECRET; o navegador nunca fala com o Graph.
 */
@Injectable()
export class MicrosoftDirectory {
  private readonly logger = new Logger(MicrosoftDirectory.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly verifier: MicrosoftTokenVerifier,
  ) {}

  /** @param search texto digitado (dado do cliente): sem aspas, não altera a consulta */
  async search(
    userId: string,
    microsoftToken: string | undefined,
    search: string,
  ): Promise<DirectoryUser[]> {
    const term = search.replace(/["\\]/g, '').trim();
    if (term.length < 2 || term.length > 100) {
      throw new InvalidInputError('Digite de 2 a 100 caracteres para buscar.');
    }

    const graphToken = await this.graphTokenFor(userId, microsoftToken);
    const query = new URLSearchParams({
      $search: `"displayName:${term}" OR "mail:${term}"`,
      $select: USER_FIELDS,
      $top: MAX_RESULTS,
    });
    const response = await this.callGraph(`/users?${query.toString()}`, graphToken, {
      ConsistencyLevel: 'eventual', // exigido pelo Graph para usar $search
    });
    if (!response.ok) throw this.unavailable(`busca: HTTP ${response.status}`);

    const { value } = (await response.json()) as { value: GraphUser[] };
    return value.map(toDirectoryUser);
  }

  /**
   * Pessoas da organização de quem está logado, em ordem alfabética, para escolher numa lista.
   *
   *   GET /users?$select=id,displayName,mail,userPrincipalName&$orderby=displayName&$top=999
   *
   * A organização não é parâmetro: ela vem do token do Graph, trocado no tenant da empresa do
   * usuário (ver graphTokenFor). Ficam de fora convidados (#EXT# no login) e contas sem e-mail,
   * como salas de reunião sem caixa de correio.
   */
  async listPeople(
    userId: string,
    microsoftToken: string | undefined,
  ): Promise<DirectoryPeople> {
    const graphToken = await this.graphTokenFor(userId, microsoftToken);
    const query = new URLSearchParams({
      $select: USER_FIELDS,
      $orderby: 'displayName',
      $top: String(MAX_PEOPLE),
    });
    const response = await this.callGraph(`/users?${query.toString()}`, graphToken);
    if (!response.ok) throw this.unavailable(`lista: HTTP ${response.status}`);

    // "@odata.nextLink" existe quando há mais páginas: mais de 999 pessoas.
    const body = (await response.json()) as {
      value: GraphUser[];
      '@odata.nextLink'?: string;
    };
    return {
      people: body.value.filter(isPerson).map(toDirectoryUser),
      truncated: Boolean(body['@odata.nextLink']),
    };
  }

  /**
   * Fotos pequenas (48x48) de várias pessoas numa ida só ao Graph, com o $batch:
   *
   *   POST /$batch { requests: [{ id: "0", method: "GET", url: "/users/6f1e…/photos/48x48/$value" }, …] }
   *   → { responses: [{ id: "0", status: 200, headers: { Content-Type: "image/jpeg" }, body: "<base64>" }] }
   *
   * Dentro do $batch, a imagem já volta em base64; aqui ela vira um "data URL", que o
   * <img src> do painel mostra direto. Pessoa sem foto (404) → null: o painel mostra as iniciais.
   *
   * @param ids vêm do cliente: só GUIDs, sem repetição, no máximo 20
   */
  async photos(
    userId: string,
    microsoftToken: string | undefined,
    ids: string[],
  ): Promise<Record<string, string | null>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0 || unique.length > MAX_PHOTOS_PER_REQUEST) {
      throw new InvalidInputError(`Peça de 1 a ${MAX_PHOTOS_PER_REQUEST} fotos por vez.`);
    }
    if (!unique.every((id) => OBJECT_ID.test(id))) {
      throw new InvalidInputError('Id de pessoa inválido.');
    }

    const graphToken = await this.graphTokenFor(userId, microsoftToken);
    const response = await this.fetchMicrosoft(`${GRAPH_URL}/$batch`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${graphToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: unique.map((id, index) => ({
          id: String(index),
          method: 'GET',
          url: `/users/${id}/photos/48x48/$value`,
        })),
      }),
    });
    if (!response.ok) throw this.unavailable(`fotos: HTTP ${response.status}`);

    const { responses } = (await response.json()) as { responses: GraphBatchResponse[] };
    // Começa com todos null; preenche só quem tem foto.
    const photos: Record<string, string | null> = Object.fromEntries(
      unique.map((id) => [id, null]),
    );
    for (const item of responses) {
      const id = unique[Number(item.id)];
      const type = item.headers?.['Content-Type'] ?? '';
      if (
        id &&
        item.status === 200 &&
        type.startsWith('image/') &&
        typeof item.body === 'string'
      ) {
        photos[id] = `data:${type};base64,${item.body}`;
      }
    }
    return photos;
  }

  async getUser(
    userId: string,
    microsoftToken: string | undefined,
    objectId: string,
  ): Promise<DirectoryUser> {
    const graphToken = await this.graphTokenFor(userId, microsoftToken);
    const response = await this.callGraph(
      `/users/${encodeURIComponent(objectId)}?$select=${USER_FIELDS}`,
      graphToken,
    );
    if (response.status === 404) {
      throw new NotFoundError('Pessoa não encontrada na organização.');
    }
    if (!response.ok) throw this.unavailable(`usuário: HTTP ${response.status}`);
    return toDirectoryUser((await response.json()) as GraphUser);
  }

  /**
   * E-mail → pessoa, para a planilha. Uma troca de token só, e no máximo
   * EMAIL_LOOKUP_CONCURRENCY consultas ao mesmo tempo, para não sobrecarregar o Graph.
   * @returns só os e-mails encontrados, já em minúsculas
   */
  async findByEmails(
    userId: string,
    microsoftToken: string | undefined,
    emails: string[],
  ): Promise<Map<string, DirectoryUser>> {
    const graphToken = await this.graphTokenFor(userId, microsoftToken);
    const pending = [...new Set(emails.map((email) => email.toLowerCase()))];
    const found = new Map<string, DirectoryUser>();

    const worker = async () => {
      for (let email = pending.shift(); email; email = pending.shift()) {
        const person = await this.findByEmail(graphToken, email);
        if (person) found.set(email, person);
      }
    };
    await Promise.all(Array.from({ length: EMAIL_LOOKUP_CONCURRENCY }, worker));
    return found;
  }

  /** O e-mail vem da planilha: as aspas simples são dobradas para não alterar o filtro. */
  private async findByEmail(
    graphToken: string,
    email: string,
  ): Promise<DirectoryUser | null> {
    const quoted = email.replace(/'/g, "''");
    const query = new URLSearchParams({
      $filter: `mail eq '${quoted}' or userPrincipalName eq '${quoted}'`,
      $select: USER_FIELDS,
      $top: '1',
    });
    const response = await this.callGraph(`/users?${query.toString()}`, graphToken);
    if (!response.ok) throw this.unavailable(`e-mail: HTTP ${response.status}`);

    const { value } = (await response.json()) as { value: GraphUser[] };
    return value[0] ? toDirectoryUser(value[0]) : null;
  }

  private async graphTokenFor(
    userId: string,
    microsoftToken: string | undefined,
  ): Promise<string> {
    if (!microsoftToken) {
      throw new InvalidInputError('Entre com a conta Microsoft para buscar pessoas.');
    }

    // O token Microsoft vem do cliente: precisa ser da MESMA pessoa e da MESMA empresa
    // do JWT do Celebre. `include` traz junto a organização do usuário (um JOIN).
    const identity = await this.verifier.verify(microsoftToken);
    const user = await this.prisma.appUser.findUnique({
      where: { id: userId },
      include: { organization: true },
    });
    if (
      !user?.organization.tenantId ||
      user.aadObjectId !== identity.objectId ||
      user.organization.tenantId !== identity.tenantId
    ) {
      throw new ForbiddenException('O token Microsoft não pertence a este usuário.');
    }

    // A troca acontece no tenant DA EMPRESA do usuário: o token do Graph que volta só
    // enxerga o diretório dela. Joana (Acme) nunca recebe um token que leia a Solo.
    return this.exchangeOnBehalfOf(microsoftToken, user.organization.tenantId);
  }

  private async exchangeOnBehalfOf(assertion: string, tenantId: string): Promise<string> {
    const response = await this.fetchMicrosoft(
      `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
          client_id: this.config.get<string>('AZURE_AD_CLIENT_ID') ?? '',
          client_secret: this.config.get<string>('AZURE_AD_CLIENT_SECRET') ?? '',
          assertion,
          scope: GRAPH_SCOPE,
          requested_token_use: 'on_behalf_of',
        }),
      },
    );

    const body = (await response.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };
    if (body.access_token) return body.access_token;

    if (body.error_description?.includes(CONSENT_MISSING)) {
      throw new InvalidInputError(
        'Falta consentimento para a permissão User.ReadBasic.All. Peça a um administrador do tenant para aprovar.',
      );
    }
    throw this.unavailable(`on-behalf-of: ${body.error}`);
  }

  private callGraph(
    path: string,
    token: string,
    headers: Record<string, string> = {},
  ): Promise<Response> {
    return this.fetchMicrosoft(`${GRAPH_URL}${path}`, {
      headers: { Authorization: `Bearer ${token}`, ...headers },
    });
  }

  private async fetchMicrosoft(url: string, init: RequestInit): Promise<Response> {
    try {
      return await fetch(url, init);
    } catch (error) {
      throw this.unavailable(String(error));
    }
  }

  /** O detalhe fica só no log, sem tokens; o cliente recebe uma mensagem genérica. */
  private unavailable(detail: string): ServiceUnavailableException {
    this.logger.warn(`Falha ao consultar a Microsoft (${detail}).`);
    return new ServiceUnavailableException(
      'Não foi possível consultar a Microsoft. Tente novamente.',
    );
  }
}

/** Convidado de outra empresa: o login vira "maria_acme.com#EXT#@solo.onmicrosoft.com". */
function isPerson(user: GraphUser): boolean {
  const email = user.mail ?? user.userPrincipalName ?? '';
  return (
    email !== '' &&
    !email.includes('#EXT#') &&
    !(user.userPrincipalName ?? '').includes('#EXT#')
  );
}

interface GraphBatchResponse {
  id: string;
  status: number;
  headers?: Record<string, string>;
  body?: unknown;
}

function toDirectoryUser(user: GraphUser): DirectoryUser {
  const email = user.mail ?? user.userPrincipalName ?? '';
  return { id: user.id, name: user.displayName ?? email, email };
}
