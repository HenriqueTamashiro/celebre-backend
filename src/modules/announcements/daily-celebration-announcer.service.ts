import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import type { Activity } from 'botbuilder';
import type { AnnouncementChannel } from '@prisma/client';
import { CronJob } from 'cron';
import { PrismaService } from '../../prisma/prisma.service';
import { BusinessCalendar } from '../../shared/time/business-calendar.service';
import { toUtcMidnight, type PlainDate } from '../../shared/time/plain-date';
import { CelebrationAgenda } from '../celebrations/celebration-agenda.service';
import type { Occurrence } from '../celebrations/domain/occurrence';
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
  /** Ocorrências que já chegaram no horário (ou todas, no "anunciar hoje"). */
  celebrations: number;
  channels: number;
  sent: number;
  /** Já publicado hoje naquele canal. */
  skipped: number;
  /** Deu erro; a próxima rodada tenta de novo. */
  failed: number;
}

type Outcome = 'sent' | 'skipped' | 'failed';

/**
 * Publica nos canais de cada organização o que a Agenda prevê para hoje, no horário de
 * cada celebração.
 *
 * Fluxo de 17/11, com a Beatriz fazendo aniversário (celebração "Aniversário", 09:00, canal Geral):
 *   cron (a cada 5 min)  → announceAllOrganizations() → para cada empresa ACTIVE:
 *   09:00                → agenda de hoje = [Aniversário · Beatriz, 09:00]
 *                          09:00 <= 09:00 → já publicado hoje no Geral? não → card → grava post
 *   09:05                → já publicado? sim → pula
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

  /** Registra o cron com o intervalo e o fuso do .env (decorators não leem config em tempo de execução). */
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
   * Publica o que é de hoje e já chegou no horário. `force` (comando "anunciar hoje")
   * publica tudo o que é de hoje, sem esperar o horário.
   *
   * Nunca envia a mesma coisa duas vezes no mesmo dia e canal (tabela post).
   * Ocorrências e canais vêm da MESMA organização.
   */
  async announceToday(
    organizationId: string,
    { force = false }: { force?: boolean } = {},
  ): Promise<AnnouncementSummary> {
    const today = this.calendar.today();
    const now = this.calendar.currentTime();
    const [occurrences, channels] = await Promise.all([
      this.agenda.occurrences(organizationId, today, today),
      this.channels.listAll(organizationId),
    ]);
    const due = force ? occurrences : occurrences.filter((item) => item.time <= now);
    const summary: AnnouncementSummary = {
      celebrations: due.length,
      channels: channels.length,
      sent: 0,
      skipped: 0,
      failed: 0,
    };

    for (const occurrence of due) {
      const targets = occurrence.channelId
        ? channels.filter((channel) => channel.id === occurrence.channelId)
        : channels;
      // A mensagem é montada uma vez só (a IA não escreve um texto diferente por canal).
      let message: Promise<Partial<Activity>> | undefined;
      const messageOnce = () => (message ??= this.messageFactory.create(occurrence));
      for (const channel of targets) {
        summary[await this.announce(occurrence, channel, today, messageOnce)]++;
      }
    }
    return summary;
  }

  private async announce(
    occurrence: Occurrence,
    channel: AnnouncementChannel,
    today: PlainDate,
    message: () => Promise<Partial<Activity>>,
  ): Promise<Outcome> {
    const key = {
      subjectKey: occurrence.key,
      channelId: channel.id,
      occursOn: toUtcMidnight(today),
    };
    const alreadyPosted = await this.prisma.post.findUnique({
      where: { oncePerDay: key },
    });
    if (alreadyPosted) return 'skipped';

    try {
      await this.messenger.send(conversationReferenceOf(channel), await message());
      await this.prisma.post.create({
        data: {
          ...key,
          organizationId: occurrence.organizationId,
          templateId: occurrence.template?.id ?? null,
          employeeId: occurrence.employee?.id ?? null,
          noticeId: occurrence.notice?.id ?? null,
        },
      });
      return 'sent';
    } catch (error) {
      // Sem registro gravado: a próxima rodada do cron tenta de novo.
      this.logger.error(
        `Falha ao publicar ${occurrence.key} no canal=${channel.id}: ${String(error)}`,
      );
      return 'failed';
    }
  }
}
