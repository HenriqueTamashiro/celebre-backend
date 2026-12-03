import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  HttpCode,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { AnnouncementChannel } from '@prisma/client';
import { InvalidInputError, NotFoundError } from '../../shared/errors/domain-errors';
import { BusinessCalendar } from '../../shared/time/business-calendar.service';
import {
  addDays,
  daysBetween,
  parseIsoDate,
  toIsoDate,
  type PlainDate,
} from '../../shared/time/plain-date';
import { AdminOnly } from '../auth/decorators/admin-only.decorator';
import { CurrentOrganizationId } from '../auth/decorators/current-organization-id.decorator';
import {
  AnnouncementChannelsService,
  channelDisplayName,
} from '../channels/announcement-channels.service';
import { AiSettingsService } from '../greetings/ai-settings.service';
import { greetingPromptPreview } from '../greetings/ai-greeting-writer.service';
import { CelebrationAgenda, postedKeyOf } from './celebration-agenda.service';
import { greetingRequestOf, previewText } from './domain/message';
import { AgendaAiPreviewDto } from './dto/agenda-ai-preview.dto';
import { MessagePreviewService } from './message-preview.service';
import type { Occurrence } from './domain/occurrence';

const MAX_RANGE_DAYS = 120;
const ALL_CHANNELS = 'Todos os canais configurados';
/** Cada exemplo da IA é uma chamada paga ao provedor de IA: no máximo 10 por minuto. */
const PREVIEW_LIMIT = { default: { limit: 10, ttl: 60_000 } };

/** Um item da Agenda, como o painel recebe. */
export interface AgendaItem {
  key: string;
  date: string; // "2026-11-17"
  time: string; // "09:00"
  daysUntil: number;
  kind: Occurrence['kind'];
  emoji: string;
  title: string;
  label: string;
  personName: string | null;
  employeeId: string | null;
  templateId: string | null;
  noticeId: string | null;
  channelId: string | null;
  /** "Team Solo › General" ou "Todos os canais configurados" */
  channelLabel: string;
  years: number | null;
  /** O texto-base já preenchido (é o que sai quando a IA não escreve). */
  message: string;
  /** O que a IA recebe. null: a mensagem é o texto-base. */
  aiPrompt: string | null;
  /** "ai": a IA escreve na hora de publicar; "text": publica o texto-base. */
  writtenBy: 'ai' | 'text';
  /** Quando saiu no Teams (ISO). null: ainda não publicada. */
  postedAt: string | null;
}

/**
 * GET /agenda?from=2026-11-08&to=2026-12-12   → tudo o que será (ou foi) publicado no período
 * GET /agenda/upcoming?days=30                → de hoje até daqui a N dias (painel inicial)
 * POST /agenda/ai-preview { date, key }       → um exemplo da IA para aquele item
 */
@Controller('agenda')
@AdminOnly()
export class AgendaController {
  constructor(
    private readonly agenda: CelebrationAgenda,
    private readonly calendar: BusinessCalendar,
    private readonly channels: AnnouncementChannelsService,
    private readonly aiSettings: AiSettingsService,
    private readonly preview: MessagePreviewService,
  ) {}

  /**
   * Exemplo da IA para um item da Agenda: monta a ocorrência de novo no servidor (a partir
   * de date + key) em vez de confiar em texto vindo do navegador, e escreve como na publicação.
   */
  @Post('ai-preview')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle(PREVIEW_LIMIT)
  async aiPreview(
    @CurrentOrganizationId() organizationId: string,
    @Body() dto: AgendaAiPreviewDto,
  ) {
    const date = parseIsoDate(dto.date);
    if (!date) throw new InvalidInputError('Informe "date" no formato AAAA-MM-DD.');
    const occurrences = await this.agenda.occurrences(organizationId, date, date);
    const occurrence = occurrences.find((item) => item.key === dto.key);
    if (!occurrence) throw new NotFoundError('Item da agenda não encontrado.');
    return this.preview.occurrence(organizationId, occurrence.message);
  }

  @Get()
  range(
    @CurrentOrganizationId() organizationId: string,
    @Query('from') fromText: string | undefined,
    @Query('to') toText: string | undefined,
  ): Promise<AgendaItem[]> {
    const from = parseIsoDate(fromText ?? '');
    const to = parseIsoDate(toText ?? '');
    if (!from || !to)
      throw new InvalidInputError('Informe "from" e "to" no formato AAAA-MM-DD.');
    const days = daysBetween(from, to);
    if (days < 0 || days > MAX_RANGE_DAYS) {
      throw new InvalidInputError(`O período deve ter de 0 a ${MAX_RANGE_DAYS} dias.`);
    }
    return this.items(organizationId, from, to);
  }

  @Get('upcoming')
  upcoming(
    @CurrentOrganizationId() organizationId: string,
    @Query('days', new DefaultValuePipe(30), ParseIntPipe) days: number,
  ): Promise<AgendaItem[]> {
    if (days < 0 || days > MAX_RANGE_DAYS) {
      throw new InvalidInputError(`"days" deve estar entre 0 e ${MAX_RANGE_DAYS}.`);
    }
    const today = this.calendar.today();
    return this.items(organizationId, today, addDays(today, days));
  }

  private async items(
    organizationId: string,
    from: PlainDate,
    to: PlainDate,
  ): Promise<AgendaItem[]> {
    const [occurrences, posted, channels, ai] = await Promise.all([
      this.agenda.occurrences(organizationId, from, to),
      this.agenda.postedBetween(organizationId, from, to),
      this.channels.listAll(organizationId),
      this.aiSettings.runtime(organizationId),
    ]);
    const aiActive = ai.enabled && Boolean(ai.apiKey);
    const today = this.calendar.today();
    return occurrences.map((occurrence) =>
      toAgendaItem(occurrence, {
        today,
        channels,
        aiActive,
        postedAt: posted.get(postedKeyOf(occurrence)) ?? null,
      }),
    );
  }
}

function toAgendaItem(
  occurrence: Occurrence,
  context: {
    today: PlainDate;
    channels: AnnouncementChannel[];
    aiActive: boolean;
    postedAt: Date | null;
  },
): AgendaItem {
  const channel = context.channels.find((item) => item.id === occurrence.channelId);
  const request = greetingRequestOf(occurrence.message);
  return {
    key: occurrence.key,
    date: toIsoDate(occurrence.date),
    time: occurrence.time,
    daysUntil: daysBetween(context.today, occurrence.date),
    kind: occurrence.kind,
    emoji: occurrence.emoji,
    title: occurrence.title,
    label: occurrence.label,
    personName: occurrence.employee?.name ?? null,
    employeeId: occurrence.employee?.id ?? null,
    templateId: occurrence.template?.id ?? null,
    noticeId: occurrence.notice?.id ?? null,
    channelId: channel?.id ?? null,
    channelLabel: channel ? channelDisplayName(channel) : ALL_CHANNELS,
    years: occurrence.years,
    message: previewText(occurrence.message.baseText, occurrence.message),
    aiPrompt: request ? greetingPromptPreview(request).prompt : null,
    writtenBy: request && context.aiActive ? 'ai' : 'text',
    postedAt: context.postedAt?.toISOString() ?? null,
  };
}
