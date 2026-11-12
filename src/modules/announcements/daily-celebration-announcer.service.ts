import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import type { AnnouncementChannel } from '@prisma/client';
import { CronJob } from 'cron';
import { PrismaService } from '../../prisma/prisma.service';
import { BusinessCalendar } from '../../shared/time/business-calendar.service';
import { toUtcMidnight, type PlainDate } from '../../shared/time/plain-date';
import type { Celebration } from '../celebrations/domain/celebration';
import { CelebrationAgenda } from '../celebrations/celebration-agenda.service';
import { OrganizationsService } from '../organizations/organizations.service';
import {
  AnnouncementChannelsService,
  conversationReferenceOf,
} from '../channels/announcement-channels.service';
import {
  CONVERSATION_MESSENGER,
  type ConversationMessenger,
} from '../teams/conversation-messenger';
import {
  ANNOUNCEMENT_MESSAGE_FACTORY,
  type AnnouncementMessageFactory,
} from './announcement-message-factory';

/** Resultado de uma rodada, usado no log e na resposta do comando "anunciar hoje". */
export interface AnnouncementSummary {
  celebrations: number;
  channels: number;
  sent: number;
  /** Já anunciado hoje ou sem o que anunciar. */
  skipped: number;
  /** Deu erro; a próxima rodada tenta de novo. */
  failed: number;
}

type Outcome = 'sent' | 'skipped' | 'failed';

/**
 * Publica os parabéns do dia nos canais de cada organização.
 *
 * Fluxo de um 15/03 com o aniversário da Maria (empresa Solo) e 1 canal da Solo:
 *   cron (9h)          → announceAllOrganizations() → para cada empresa ACTIVE:
 *   announceToday("org-solo")
 *   BusinessCalendar   → hoje = 2026-03-15
 *   CelebrationAgenda  → [aniversário da Maria]      (só datas da Solo)
 *   ChannelsService    → [RH › Geral]                (só canais da Solo)
 *   já anunciado hoje? → não → monta card → messenger.send() → grava celebration_announcement
 *   cron (10h)         → já anunciado hoje? → sim → pula
 */
@Injectable()
export class DailyCelebrationAnnouncer implements OnModuleInit {
  private readonly logger = new Logger(DailyCelebrationAnnouncer.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly calendar: BusinessCalendar,
    private readonly agenda: CelebrationAgenda,
    private readonly channels: AnnouncementChannelsService,
    private readonly organizations: OrganizationsService,
    @Inject(ANNOUNCEMENT_MESSAGE_FACTORY)
    private readonly messageFactory: AnnouncementMessageFactory,
    @Inject(CONVERSATION_MESSENGER) private readonly messenger: ConversationMessenger,
    private readonly config: ConfigService,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  /** Registra o cron com o horário e o fuso do .env (decorators não leem config em tempo de execução). */
  onModuleInit(): void {
    const job = CronJob.from({
      cronTime: this.config.getOrThrow<string>('CELEBRE_ANNOUNCEMENT_CRON'),
      timeZone: this.config.getOrThrow<string>('CELEBRE_TIME_ZONE'),
      onTick: () => void this.announceOnSchedule(),
    });
    this.scheduler.addCronJob('daily-celebrations', job);
    job.start();
  }

  private async announceOnSchedule(): Promise<void> {
    try {
      await this.announceAllOrganizations();
    } catch (error) {
      this.logger.error(`Rodada de anúncios falhou: ${String(error)}`);
    }
  }

  /** Uma empresa com erro não impede as outras de receberem os parabéns. */
  async announceAllOrganizations(): Promise<void> {
    for (const organization of await this.organizations.listActive()) {
      try {
        const summary = await this.announceToday(organization.id);
        if (summary.sent > 0 || summary.failed > 0) {
          this.logger.log(`${organization.name}: ${JSON.stringify(summary)}`);
        }
      } catch (error) {
        this.logger.error(`Anúncios de ${organization.name} falharam: ${String(error)}`);
      }
    }
  }

  /**
   * Pode rodar a qualquer hora (ex.: comando "anunciar hoje"): por causa do registro
   * de anúncios, nunca envia a mesma data duas vezes no mesmo dia e canal.
   * Datas e canais vêm da MESMA organização: a data da empresa A nunca vai para o canal da B.
   */
  async announceToday(organizationId: string): Promise<AnnouncementSummary> {
    const today = this.calendar.today();
    const [celebrations, channels] = await Promise.all([
      this.agenda.celebrationsOn(organizationId, today),
      this.channels.listAll(organizationId),
    ]);
    const summary: AnnouncementSummary = {
      celebrations: celebrations.length,
      channels: channels.length,
      sent: 0,
      skipped: 0,
      failed: 0,
    };

    for (const channel of channels) {
      for (const celebration of celebrations) {
        summary[await this.announce(celebration, channel, today)]++;
      }
    }
    return summary;
  }

  private async announce(
    celebration: Celebration,
    channel: AnnouncementChannel,
    today: PlainDate,
  ): Promise<Outcome> {
    const key = {
      celebrationId: celebration.id,
      channelId: channel.id,
      celebratedOn: toUtcMidnight(today),
    };
    const alreadyAnnounced = await this.prisma.celebrationAnnouncement.findUnique({
      where: { oncePerDay: key },
    });
    if (alreadyAnnounced) return 'skipped';

    const message = await this.messageFactory.create(celebration, today);
    if (!message) return 'skipped';

    try {
      await this.messenger.send(conversationReferenceOf(channel), message);
      await this.prisma.celebrationAnnouncement.create({ data: key });
      return 'sent';
    } catch (error) {
      // Sem registro gravado: a próxima rodada do cron tenta de novo.
      this.logger.error(
        `Falha ao anunciar celebration=${celebration.id} no canal=${channel.id}: ${String(error)}`,
      );
      return 'failed';
    }
  }
}
