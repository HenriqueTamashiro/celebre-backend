import type { ConfigService } from '@nestjs/config';
import type { SchedulerRegistry } from '@nestjs/schedule';
import type { AnnouncementChannel } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';
import type { BusinessCalendar } from '../../shared/time/business-calendar.service';
import { aCelebration } from '../../test-support/fixtures';
import type { CelebrationAgenda } from '../celebrations/celebration-agenda.service';
import type { AnnouncementChannelsService } from '../channels/announcement-channels.service';
import type { ConversationMessenger } from '../teams/conversation-messenger';
import type { AnnouncementMessageFactory } from './announcement-message-factory';
import { DailyCelebrationAnnouncer } from './daily-celebration-announcer.service';

describe('DailyCelebrationAnnouncer', () => {
  const today = { year: 2026, month: 3, day: 15 };
  const maria = aCelebration();
  const channel: AnnouncementChannel = {
    id: '22222222-2222-4222-8222-222222222222',
    channelId: '19:c@thread.tacv2',
    channelName: 'Geral',
    teamId: '19:t',
    teamName: 'RH',
    conversationReference: { serviceUrl: 'https://smba.trafficmanager.net/br/' },
    registeredBy: 'aad-admin',
    createdAt: new Date(0),
  };
  const card = { text: 'Parabéns!' };

  // Dublês (mocks): objetos com só os métodos que o anunciador usa.
  let findUnique: jest.Mock;
  let createAnnouncement: jest.Mock;
  let send: jest.Mock;
  let announcer: DailyCelebrationAnnouncer;

  beforeEach(() => {
    findUnique = jest.fn().mockResolvedValue(null);
    createAnnouncement = jest.fn().mockResolvedValue({});
    send = jest.fn().mockResolvedValue(undefined);

    const prisma = {
      celebrationAnnouncement: { findUnique, create: createAnnouncement },
    } as unknown as PrismaService;
    const calendar = { today: () => today } as BusinessCalendar;
    const agenda = {
      celebrationsOn: jest.fn().mockResolvedValue([maria]),
    } as unknown as CelebrationAgenda;
    const channels = {
      listAll: jest.fn().mockResolvedValue([channel]),
    } as unknown as AnnouncementChannelsService;
    const factory: AnnouncementMessageFactory = { create: () => Promise.resolve(card) };
    const messenger: ConversationMessenger = { send };

    announcer = new DailyCelebrationAnnouncer(
      prisma,
      calendar,
      agenda,
      channels,
      factory,
      messenger,
      {} as ConfigService,
      {} as SchedulerRegistry,
    );
  });

  it('envia e registra o anúncio', async () => {
    const summary = await announcer.announceToday();

    expect(send).toHaveBeenCalledWith(channel.conversationReference, card);
    expect(createAnnouncement).toHaveBeenCalledTimes(1);
    expect(summary.sent).toBe(1);
  });

  it('não repete um anúncio já feito hoje', async () => {
    findUnique.mockResolvedValue({ id: 'ja-existe' });

    const summary = await announcer.announceToday();

    expect(send).not.toHaveBeenCalled();
    expect(summary.skipped).toBe(1);
  });

  it('falha de envio não é registrada, para a próxima rodada tentar de novo', async () => {
    send.mockRejectedValue(new Error('Teams fora do ar'));

    const summary = await announcer.announceToday();

    expect(createAnnouncement).not.toHaveBeenCalled();
    expect(summary.failed).toBe(1);
  });
});
