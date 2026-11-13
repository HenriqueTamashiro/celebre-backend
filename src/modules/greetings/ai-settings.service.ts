import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AiSettings, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InvalidInputError } from '../../shared/errors/domain-errors';
import { AI_MODELS, DEFAULT_AI_MODEL, DEFAULT_TONES } from './ai-models';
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
  model: string;
  length: GreetingLength;
  instructions: string | null;
  tones: string[];
  apiKey: string | null;
}

/** De onde vem a chave em uso. O painel tem prioridade sobre o .env. */
export type AiKeySource = 'panel' | 'env' | 'none';

/** O que o painel vê. Sem a chave: só a dica ("sk-a••••wxyz"). */
export interface AiSettingsView {
  enabled: boolean;
  model: string;
  models: typeof AI_MODELS;
  length: GreetingLength;
  lengths: { id: GreetingLength; label: string; hint: string }[];
  instructions: string;
  tones: string[];
  defaultTones: string[];
  key: { source: AiKeySource; hint: string | null; problem: string | null };
  canStoreKey: boolean;
  lastSuccessAt: Date | null;
  lastErrorAt: Date | null;
  lastError: string | null;
  updatedAt: Date | null;
}

interface ResolvedKey {
  apiKey: string | null;
  source: AiKeySource;
  hint: string | null;
  problem: string | null;
}

/**
 * Configuração da IA dos parabéns, editada pelos admins no painel. Uma linha por
 * organização (chave primária = organizationId): a empresa A não vê a chave da B.
 *
 * Sem linha no banco, vale o padrão: IA ligada, Haiku, tons padrão e a ANTHROPIC_API_KEY
 * do .env. Quem já usava só o .env continua funcionando sem mexer em nada.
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
    const row = await this.prisma.aiSettings.findUnique({ where: { organizationId } });
    const { source, hint, problem } = this.resolveKey(row);
    return {
      enabled: row?.enabled ?? true,
      model: row?.model ?? DEFAULT_AI_MODEL,
      models: AI_MODELS,
      length: lengthOf(row),
      lengths: Object.entries(GREETING_LENGTHS).map(([id, { label, hint }]) => ({
        id: id as GreetingLength,
        label,
        hint,
      })),
      instructions: row?.instructions ?? '',
      tones: row?.tones.length ? row.tones : DEFAULT_TONES,
      defaultTones: DEFAULT_TONES,
      key: { source, hint, problem },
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

    const data: Prisma.AiSettingsUncheckedUpdateInput = { updatedAt: new Date() };
    if (dto.enabled !== undefined) data.enabled = dto.enabled;
    if (dto.model !== undefined) data.model = dto.model;
    if (dto.length !== undefined) data.length = dto.length;
    if (dto.instructions !== undefined)
      data.instructions = dto.instructions.trim() || null;
    if (dto.tones !== undefined) data.tones = normalizeTones(dto.tones);

    if (dto.removeApiKey) {
      Object.assign(data, {
        encryptedApiKey: null,
        iv: null,
        authTag: null,
        keyHint: null,
      });
    } else if (dto.apiKey) {
      const apiKey = dto.apiKey.trim();
      const sealed = this.secrets.seal(apiKey); // sem CREDENTIALS_ENCRYPTION_KEY: erro 400
      Object.assign(data, {
        encryptedApiKey: sealed.value,
        iv: sealed.iv,
        authTag: sealed.authTag,
        keyHint: keyHint(apiKey),
        lastError: null, // o erro antigo era da chave anterior
        lastErrorAt: null,
      });
    }

    await this.upsert(organizationId, data);
    return this.view(organizationId);
  }

  /** Lido a cada anúncio: uma mudança no painel vale na hora, sem reiniciar o servidor. */
  async runtime(organizationId: string): Promise<AiRuntimeConfig> {
    const row = await this.prisma.aiSettings.findUnique({ where: { organizationId } });
    return {
      enabled: row?.enabled ?? true,
      model: row?.model ?? DEFAULT_AI_MODEL,
      length: lengthOf(row),
      instructions: row?.instructions ?? null,
      tones: row?.tones.length ? row.tones : DEFAULT_TONES,
      apiKey: this.resolveKey(row).apiKey,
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

  /** Painel primeiro; se não houver (ou não der para abrir), a ANTHROPIC_API_KEY do .env. */
  private resolveKey(row: AiSettings | null): ResolvedKey {
    let problem: string | null = null;

    if (row?.encryptedApiKey && row.iv && row.authTag) {
      try {
        const apiKey = this.secrets.open({
          value: row.encryptedApiKey,
          iv: row.iv,
          authTag: row.authTag,
        });
        return { apiKey, source: 'panel', hint: row.keyHint, problem: null };
      } catch {
        problem =
          'A API key salva no painel não pode ser lida: CREDENTIALS_ENCRYPTION_KEY mudou ou está vazia. Salve a chave de novo.';
        this.logger.warn(problem);
      }
    }

    const envKey = this.config.get<string>('ANTHROPIC_API_KEY')?.trim();
    if (envKey) return { apiKey: envKey, source: 'env', hint: keyHint(envKey), problem };
    return { apiKey: null, source: 'none', hint: null, problem };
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
