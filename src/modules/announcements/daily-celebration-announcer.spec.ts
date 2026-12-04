import type { ConfigService } from '@nestjs/config';
import type { SchedulerRegistry } from '@nestjs/schedule';
import type { AnnouncementChannel } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';
import type { BusinessCalendar } from '../../shared/time/business-calendar.service';
import { anEmployee, aTemplate, ORG_ACME, ORG_SOLO } from '../../test-support/fixtures';
import type { CelebrationAgenda } from '../celebrations/celebration-agenda.service';
import type { Occurrence } from '../celebrations/domain/occurrence';
import type { AnnouncementChannelsService } from '../channels/announcement-channels.service';
import type { OrganizationsService } from '../organizations/organizations.service';
import {
  DailyCelebrationAnnouncer,
  isDueNow,
} from './daily-celebration-announcer.service';

describe('DailyCelebrationAnnouncer', () => {
  const today = { year: 2026, month: 11, day: 17 };
  const aChannel = (id: string): AnnouncementChannel => ({
    id,
    organizationId: ORG_SOLO,
    channelId: `19:${id}@thread.tacv2`,
    channelName: 'Geral',
    teamId: '19:t',
    teamName: 'RH',
    conversationReference: { serviceUrl: 'https://smba.trafficmanager.net/br/', id },
    registeredBy: 'aad-admin',
    createdAt: new Date(0),
  });
  const geral = aChannel('22222222-2222-4222-8222-222222222222');
  const rh = aChannel('44444444-4444-4444-8444-444444444444');

  /** Aniversário da Beatriz hoje, no horário informado. */
  const birthday = (time: string, channelId: string | null = null): Occurrence => {
    const template = aTemplate({ time, channelId });
    const employee = anEmployee();
    return {
      key: `t:${template.id}:${employee.id}`,
      organizationId: ORG_SOLO,
      date: today,
      time,
      kind: 'celebration',
      emoji: '🎂',
      title: 'Aniversário',
      label: 'Beatriz',
      years: null,
      channelId,
      template,
      employee,
      notice: null,
      customText: null,
      fixedText: null,
      message: {
        baseText: 'Oi {Nome}',
        useAi: false,
        aiInstructions: null,
        aiPrompt: null,
        mentions: [],
        imageFile: null,
        values: { Nome: 'Beatriz Monteiro' },
        person: { name: 'Beatriz Monteiro', aadObjectId: null },
        occasion: 'aniversário',
        requiredText: null,
        style: { length: 'SHORT', tones: [] },
      },
    };
  };
  const activity = { text: 'Parabéns!' };
  const card = { activity, text: 'Parabéns!' };

  let now: string;
  let findUnique: jest.Mock;
  let createPost: jest.Mock;
  let send: jest.Mock;
  let create: jest.Mock;
  let occurrences: jest.Mock;
  let listChannels: jest.Mock;
  let announcer: DailyCelebrationAnnouncer;

  beforeEach(() => {
    now = '09:03';
    findUnique = jest.fn().mockResolvedValue(null);
    createPost = jest.fn().mockResolvedValue({});
    send = jest.fn().mockResolvedValue(undefined);
    create = jest.fn().mockResolvedValue(card);
    occurrences = jest.fn().mockResolvedValue([birthday('09:00')]);
    listChannels = jest.fn().mockResolvedValue([geral, rh]);

    announcer = new DailyCelebrationAnnouncer(
      { post: { findUnique, create: createPost } } as unknown as PrismaService,
      { today: () => today, currentTime: () => now } as BusinessCalendar,
      { occurrences } as unknown as CelebrationAgenda,
      { listAll: listChannels } as unknown as AnnouncementChannelsService,
      {
        listActive: jest.fn().mockResolvedValue([
          { id: ORG_SOLO, name: 'Solo' },
          { id: ORG_ACME, name: 'Acme' },
        ]),
      } as unknown as OrganizationsService,
      { create },
      { send },
      { get: () => undefined } as unknown as ConfigService,
      {} as SchedulerRegistry,
    );
  });

  it('sem canal escolhido, publica em todos os canais, montando a mensagem uma vez só', async () => {
    const summary = await announcer.announceToday(ORG_SOLO);

    expect(send).toHaveBeenCalledTimes(2);
    expect(create).toHaveBeenCalledTimes(1);
    const [[{ data }]] = createPost.mock.calls as [[{ data: Record<string, unknown> }]];
    expect(data).toMatchObject({
      subjectKey: birthday('09:00').key,
      channelId: geral.id,
      employeeId: anEmployee().id,
      text: 'Parabéns!',
    });
    expect(summary).toMatchObject({ celebrations: 1, sent: 2 });
  });

  it('com canal escolhido, publica só nele', async () => {
    occurrences.mockResolvedValue([birthday('09:00', rh.id)]);

    await announcer.announceToday(ORG_SOLO);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(rh.conversationReference, activity);
  });

  it('espera o horário da celebração; "anunciar hoje" (force) não espera', async () => {
    occurrences.mockResolvedValue([birthday('14:30')]);

    expect((await announcer.announceToday(ORG_SOLO)).celebrations).toBe(0);
    expect(send).not.toHaveBeenCalled();

    await announcer.announceToday(ORG_SOLO, { force: true });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('passou da janela (ex.: criada às 15:00 para as 09:00): não publica', async () => {
    now = '15:00';

    expect((await announcer.announceToday(ORG_SOLO)).celebrations).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });

  it('janela: do horário até 5 minutos depois', () => {
    expect(isDueNow('09:00', '08:59', 5)).toBe(false);
    expect(isDueNow('09:00', '09:00', 5)).toBe(true);
    expect(isDueNow('09:00', '09:04', 5)).toBe(true);
    expect(isDueNow('09:00', '09:05', 5)).toBe(false);
    expect(isDueNow('23:55', '00:02', 5)).toBe(false); // outro dia: outra agenda
  });

  it('não repete o que já saiu hoje no canal', async () => {
    findUnique.mockResolvedValue({ id: 'ja-existe' });

    const summary = await announcer.announceToday(ORG_SOLO);

    expect(send).not.toHaveBeenCalled();
    expect(summary.skipped).toBe(2);
  });

  it('falha de envio não é registrada, para a próxima rodada tentar de novo', async () => {
    send.mockRejectedValue(new Error('Teams fora do ar'));

    const summary = await announcer.announceToday(ORG_SOLO);

    expect(createPost).not.toHaveBeenCalled();
    expect(summary.failed).toBe(2);
  });

  it('busca ocorrências e canais da MESMA organização', async () => {
    await announcer.announceToday(ORG_ACME);

    expect(occurrences).toHaveBeenCalledWith(ORG_ACME, today, today);
    expect(listChannels).toHaveBeenCalledWith(ORG_ACME);
  });

  it('o erro de uma organização não para as outras', async () => {
    occurrences.mockImplementation((organizationId: string) =>
      organizationId === ORG_SOLO
        ? Promise.reject(new Error('banco fora do ar'))
        : Promise.resolve([birthday('09:00')]),
    );

    await announcer.announceAllOrganizations();

    expect(occurrences).toHaveBeenCalledWith(ORG_SOLO, today, today);
    expect(send).toHaveBeenCalledTimes(2); // só a Acme publicou
  });
});
