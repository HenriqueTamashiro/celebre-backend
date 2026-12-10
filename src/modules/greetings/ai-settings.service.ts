import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AiProviderKey, AiSettings, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InvalidInputError } from '../../shared/errors/domain-errors';
import { DEFAULT_TONES } from './ai-models';
import {
  AI_PROVIDER_IDS,
  AI_PROVIDERS,
  API_KEY_PATTERN,
  cleanApiKey,
  defaultModelOf,
  normalizeAzureEndpoint,
  providerOf,
  type AiEndpointInfo,
  type AiModelOption,
  type AiProvider,
} from './ai-providers';
import type { UpdateAiSettingsDto } from './dto/update-ai-settings.dto';
import {
  DEFAULT_GREETING_LENGTH,
  GREETING_LENGTHS,
  type GreetingLength,
} from './greeting-writer';
import { keyHint, SecretBox } from './secret-box';

/** O que o GreetingWriter precisa para chamar a IA. Tem a chave em texto: nunca sai do servidor. */
export interface AiRuntimeConfig {
  enabled: boolean;
  provider: AiProvider;
  model: string;
  length: GreetingLength;
  instructions: string | null;
  tones: string[];
  apiKey: string | null;
  /** Só no Azure: origem do recurso (https://<recurso>.openai.azure.com). */
  endpoint: string | null;
  /** Nome da empresa, citado nas regras da IA ("canal do Teams da empresa Solo"). */
  organizationName: string | null;
}

/** De onde vem a chave em uso. O painel tem prioridade sobre o .env. */
export type AiKeySource = 'panel' | 'env' | 'none';

export interface AiKeyStatus {
  source: AiKeySource;
  hint: string | null;
  problem: string | null;
  /** Só no Azure. Não é segredo (é o endereço do recurso), então o painel mostra inteiro. */
  endpoint: string | null;
}

/** Um provedor como o painel vê: dados públicos + situação da chave DESTA empresa. */
export interface AiProviderView {
  id: AiProvider;
  name: string;
  envVar: string;
  keyUrl: string;
  keyPlaceholder: string;
  /** Não nulo: o painel pede o endpoint junto com a chave (Azure). */
  endpoint: AiEndpointInfo | null;
  models: readonly AiModelOption[];
  key: AiKeyStatus;
}

/** O que o painel vê. Sem a chave: só a dica ("sk-a••••wxyz"). */
export interface AiSettingsView {
  enabled: boolean;
  /** Provedor em uso. `models` e `key` são os DELE (atalho para o painel). */
  provider: AiProvider;
  providers: AiProviderView[];
  model: string;
  models: readonly AiModelOption[];
  length: GreetingLength;
  lengths: { id: GreetingLength; label: string; hint: string }[];
  instructions: string;
  tones: string[];
  defaultTones: string[];
  key: AiKeyStatus;
  canStoreKey: boolean;
  lastSuccessAt: Date | null;
  lastErrorAt: Date | null;
  lastError: string | null;
  updatedAt: Date | null;
}

interface ResolvedKey extends AiKeyStatus {
  apiKey: string | null;
}

/** A linha de configuração e as chaves salvas da organização, lidas juntas. */
interface Stored {
  row: AiSettings | null;
  keys: AiProviderKey[];
  provider: AiProvider;
}

/**
 * Configuração da IA dos parabéns, editada pelos admins no painel. Uma linha por
 * organização (chave primária = organizationId): a empresa A não vê a chave da B.
 *
 * A empresa pode guardar uma API key por provedor (Anthropic, OpenAI, Gemini...) e escolhe
 * qual provedor está em uso. Trocar de provedor não apaga as outras chaves.
 *
 * Sem linha no banco, vale o padrão: IA ligada, Anthropic, Haiku, tons padrão e a
 * ANTHROPIC_API_KEY do .env. Quem já usava só o .env continua funcionando sem mexer em nada.
 */
@Injectable()
export class AiSettingsService {
  private readonly logger = new Logger(AiSettingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly secrets: SecretBox,
    private readonly config: ConfigService,
  ) {}

  async view(organizationId: string): Promise<AiSettingsView> {
    const { row, keys, provider } = await this.load(organizationId);
    const providers = AI_PROVIDER_IDS.map((id): AiProviderView => {
      const { name, envVar, keyUrl, keyPlaceholder, endpoint, models } = AI_PROVIDERS[id];
      const resolved = this.resolveKey(id, keys);
      return {
        id,
        name,
        envVar,
        keyUrl,
        keyPlaceholder,
        endpoint,
        models,
        key: {
          source: resolved.source,
          hint: resolved.hint,
          problem: resolved.problem,
          endpoint: resolved.endpoint,
        },
      };
    });
    const active = providers.find((item) => item.id === provider)!;
    return {
      enabled: row?.enabled ?? true,
      provider,
      providers,
      model: row?.model ?? defaultModelOf(provider),
      models: active.models,
      length: lengthOf(row),
      lengths: Object.entries(GREETING_LENGTHS).map(([id, { label, hint }]) => ({
        id: id as GreetingLength,
        label,
        hint,
      })),
      instructions: row?.instructions ?? '',
      tones: row?.tones.length ? row.tones : DEFAULT_TONES,
      defaultTones: DEFAULT_TONES,
      key: active.key,
      canStoreKey: this.secrets.available,
      lastSuccessAt: row?.lastSuccessAt ?? null,
      lastErrorAt: row?.lastErrorAt ?? null,
      lastError: row?.lastError ?? null,
      updatedAt: row?.updatedAt ?? null,
    };
  }

  async update(
    organizationId: string,
    dto: UpdateAiSettingsDto,
  ): Promise<AiSettingsView> {
    if (dto.apiKey && dto.removeApiKey) {
      throw new InvalidInputError(
        'Envie uma nova API key ou peça para remover, não os dois.',
      );
    }

    const stored = await this.load(organizationId);
    const provider = dto.provider ?? stored.provider;
    // A chave enviada é do provedor indicado em keyProvider; sem ele, do provedor escolhido.
    const keyProvider = dto.keyProvider ?? provider;
    const savedKey = stored.keys.find((key) => key.provider === keyProvider);
    const endpoint = this.endpointFrom(dto, keyProvider);

    const data: Prisma.AiSettingsUncheckedUpdateInput = { updatedAt: new Date() };
    if (dto.enabled !== undefined) data.enabled = dto.enabled;
    if (dto.provider !== undefined && dto.provider !== stored.provider) {
      data.provider = dto.provider;
      // O modelo de um provedor não existe no outro: sem modelo no corpo, vale o padrão do novo.
      data.model = dto.model ?? defaultModelOf(dto.provider);
      data.lastError = null; // o erro antigo era do provedor anterior
      data.lastErrorAt = null;
    }
    if (dto.model !== undefined) data.model = dto.model;
    if (dto.length !== undefined) data.length = dto.length;
    if (dto.instructions !== undefined)
      data.instructions = dto.instructions.trim() || null;
    if (dto.tones !== undefined) data.tones = normalizeTones(dto.tones);

    // A chave é gravada antes da configuração: se a cifra falhar (sem
    // CREDENTIALS_ENCRYPTION_KEY → erro 400), nada é salvo.
    if (dto.removeApiKey) {
      await this.prisma.aiProviderKey.deleteMany({
        where: { organizationId, provider: keyProvider },
      });
    } else if (dto.apiKey) {
      const apiKey = cleanApiKey(dto.apiKey);
      if (!API_KEY_PATTERN.test(apiKey)) {
        throw new InvalidInputError(
          'API key inválida: cole só a chave, sem espaços no meio.',
        );
      }
      const sealed = this.secrets.seal(apiKey);
      const keyEndpoint = endpoint ?? savedKey?.endpoint ?? null;
      if (AI_PROVIDERS[keyProvider].endpoint && !keyEndpoint) {
        throw new InvalidInputError(
          `Informe o endpoint do recurso junto com a chave da ${AI_PROVIDERS[keyProvider].name}.`,
        );
      }
      const key = {
        encryptedApiKey: sealed.value,
        iv: sealed.iv,
        authTag: sealed.authTag,
        keyHint: keyHint(apiKey),
        endpoint: keyEndpoint,
        updatedAt: new Date(),
      };
      await this.prisma.aiProviderKey.upsert({
        where: { organizationId_provider: { organizationId, provider: keyProvider } },
        create: { ...key, organizationId, provider: keyProvider },
        update: key,
      });
      if (keyProvider === provider) {
        data.lastError = null; // o erro antigo era da chave anterior
        data.lastErrorAt = null;
      }
    } else if (endpoint) {
      // Só o endpoint mudou (a chave salva continua a mesma).
      if (!savedKey) {
        throw new InvalidInputError('Salve a API key junto com o endpoint.');
      }
      await this.prisma.aiProviderKey.update({
        where: { organizationId_provider: { organizationId, provider: keyProvider } },
        data: { endpoint, updatedAt: new Date() },
      });
      if (keyProvider === provider) {
        data.lastError = null;
        data.lastErrorAt = null;
      }
    }

    await this.upsert(organizationId, data);
    return this.view(organizationId);
  }

  /** Lido a cada anúncio: uma mudança no painel vale na hora, sem reiniciar o servidor. */
  async runtime(organizationId: string): Promise<AiRuntimeConfig> {
    const [{ row, keys, provider }, organization] = await Promise.all([
      this.load(organizationId),
      this.prisma.organization.findUnique({
        where: { id: organizationId },
        select: { name: true },
      }),
    ]);
    const { apiKey, endpoint } = this.resolveKey(provider, keys);
    return {
      enabled: row?.enabled ?? true,
      provider,
      model: row?.model ?? defaultModelOf(provider),
      length: lengthOf(row),
      instructions: row?.instructions ?? null,
      tones: row?.tones.length ? row.tones : DEFAULT_TONES,
      apiKey,
      endpoint,
      organizationName: organization?.name.trim() || null,
    };
  }

  /** Guarda o resultado da última chamada para o painel mostrar se a IA está funcionando. */
  async recordSuccess(organizationId: string): Promise<void> {
    await this.record(organizationId, { lastSuccessAt: new Date() });
  }

  async recordFailure(organizationId: string, reason: string): Promise<void> {
    await this.record(organizationId, {
      lastErrorAt: new Date(),
      lastError: reason.slice(0, 500),
    });
  }

  /** Configuração e chaves em paralelo: são tabelas independentes. */
  private async load(organizationId: string): Promise<Stored> {
    const [row, keys] = await Promise.all([
      this.prisma.aiSettings.findUnique({ where: { organizationId } }),
      this.prisma.aiProviderKey.findMany({ where: { organizationId } }),
    ]);
    return { row, keys, provider: providerOf(row?.provider) };
  }

  /**
   * upsert: cria a linha da organização na primeira gravação.
   * `create` reaproveita os mesmos campos do `update`, mais a organização.
   */
  private async upsert(
    organizationId: string,
    data: Prisma.AiSettingsUncheckedUpdateInput,
  ): Promise<void> {
    await this.prisma.aiSettings.upsert({
      where: { organizationId },
      create: { ...(data as Prisma.AiSettingsUncheckedCreateInput), organizationId },
      update: data,
    });
  }

  private async record(
    organizationId: string,
    data: Prisma.AiSettingsUncheckedUpdateInput,
  ): Promise<void> {
    try {
      await this.upsert(organizationId, data);
    } catch (error) {
      // Só um registro de diagnóstico: não pode atrapalhar o anúncio.
      this.logger.warn(`Não foi possível registrar o status da IA: ${String(error)}`);
    }
  }

  /** Endpoint enviado no corpo, já validado. Só o Azure aceita; inválido → erro 400. */
  private endpointFrom(dto: UpdateAiSettingsDto, keyProvider: AiProvider): string | null {
    if (dto.endpoint === undefined) return null;
    const { name, endpoint: info } = AI_PROVIDERS[keyProvider];
    if (!info) throw new InvalidInputError(`A ${name} não usa endpoint.`);
    const endpoint = normalizeAzureEndpoint(dto.endpoint);
    if (!endpoint) {
      throw new InvalidInputError(
        `Endpoint inválido. Use o endereço https do recurso, ex.: ${info.placeholder}`,
      );
    }
    return endpoint;
  }

  /**
   * Painel primeiro; se não houver (ou não der para abrir), a variável do .env DAQUELE
   * provedor (ex.: OPENAI_API_KEY para a OpenAI). No Azure, o endpoint vem junto: do
   * painel, a chave e o endpoint salvos; do .env, AZURE_OPENAI_API_KEY + AZURE_OPENAI_ENDPOINT.
   */
  private resolveKey(provider: AiProvider, keys: AiProviderKey[]): ResolvedKey {
    const { name, envVar, endpoint: endpointInfo } = AI_PROVIDERS[provider];
    const saved = keys.find((key) => key.provider === provider);
    let problem: string | null = null;

    if (saved) {
      try {
        // cleanApiKey também na leitura: corrige chaves salvas antes da limpeza existir
        // (ex.: "api-key" grudado na frente).
        const apiKey = cleanApiKey(
          this.secrets.open({
            value: saved.encryptedApiKey,
            iv: saved.iv,
            authTag: saved.authTag,
          }),
        );
        const endpoint = endpointInfo ? normalizeAzureEndpoint(saved.endpoint) : null;
        if (!endpointInfo || endpoint) {
          return {
            apiKey,
            source: 'panel',
            hint: saved.keyHint,
            problem: null,
            endpoint,
          };
        }
        problem = `Falta o endpoint da ${name}. Informe-o no painel.`;
      } catch {
        problem = `A API key da ${name} salva no painel não pode ser lida: CREDENTIALS_ENCRYPTION_KEY mudou ou está vazia. Salve a chave de novo.`;
        this.logger.warn(problem);
      }
    }

    const envKey = this.config.get<string>(envVar)?.trim();
    if (envKey && endpointInfo) {
      const endpoint = normalizeAzureEndpoint(
        this.config.get<string>(endpointInfo.envVar),
      );
      if (!endpoint) {
        problem ??= `${envVar} está no .env, mas ${endpointInfo.envVar} está vazio ou inválido.`;
        return { apiKey: null, source: 'none', hint: null, problem, endpoint: null };
      }
      return { apiKey: envKey, source: 'env', hint: keyHint(envKey), problem, endpoint };
    }
    if (envKey) {
      return {
        apiKey: envKey,
        source: 'env',
        hint: keyHint(envKey),
        problem,
        endpoint: null,
      };
    }
    return { apiKey: null, source: 'none', hint: null, problem, endpoint: null };
  }
}

/** Valor desconhecido no banco (ex.: editado à mão) volta para o padrão. */
function lengthOf(row: AiSettings | null): GreetingLength {
  const value = row?.length;
  return value && value in GREETING_LENGTHS
    ? (value as GreetingLength)
    : DEFAULT_GREETING_LENGTH;
}

/** Tira espaços e repetidos. Igual ao padrão → [] (assim o padrão pode evoluir no código). */
export function normalizeTones(tones: string[]): string[] {
  const unique = [...new Set(tones.map((tone) => tone.trim()).filter(Boolean))];
  const isDefault =
    unique.length === DEFAULT_TONES.length &&
    unique.every((tone, index) => tone === DEFAULT_TONES[index]);
  return isDefault ? [] : unique;
}
