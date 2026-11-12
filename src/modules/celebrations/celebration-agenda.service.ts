import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  addDays,
  compareDates,
  toUtcMidnight,
  type PlainDate,
} from '../../shared/time/plain-date';
import {
  dateOf,
  displayNameOf,
  type Celebration,
  type UpcomingCelebration,
} from './domain/celebration';

/**
 * Perguntas de AGENDA: "o que celebramos hoje?" e "o que vem por aí?".
 * Separado do CelebrationsService (cadastro) porque muda por motivos diferentes.
 */
@Injectable()
export class CelebrationAgenda {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Busca pelo mês e filtra com `occursOn`, que conhece a regra do 29/02:
   * em 28/02 de ano não bissexto, quem nasceu em 29/02 também aparece.
   */
  async celebrationsOn(organizationId: string, date: PlainDate): Promise<Celebration[]> {
    const ofMonth = await this.prisma.celebration.findMany({
      where: { organizationId, month: date.month },
      orderBy: { day: 'asc' },
    });
    return ofMonth.filter((celebration) => dateOf(celebration).occursOn(date));
  }

  /**
   * Quais celebrações já foram publicadas em `date`, e quando (o primeiro envio, em
   * qualquer canal). Lê a mesma tabela que o agendador usa para não repetir anúncios.
   *
   * Ex.: Map { "5c47b2df-..." → 2026-11-09T16:00:01Z }
   */
  async announcedOn(organizationId: string, date: PlainDate): Promise<Map<string, Date>> {
    const sent = await this.prisma.celebrationAnnouncement.findMany({
      // `celebration: { organizationId }` filtra pela tabela relacionada (um JOIN).
      where: { celebratedOn: toUtcMidnight(date), celebration: { organizationId } },
      orderBy: { sentAt: 'asc' },
      select: { celebrationId: true, sentAt: true },
    });
    const firstSent = new Map<string, Date>();
    for (const { celebrationId, sentAt } of sent) {
      if (!firstSent.has(celebrationId)) firstSent.set(celebrationId, sentAt);
    }
    return firstSent;
  }

  /**
   * De `from` até `from + days` (inclusive), da mais próxima para a mais distante.
   * Calcula em memória: simples e rápido para as centenas de datas de uma empresa.
   */
  async upcoming(
    organizationId: string,
    from: PlainDate,
    days: number,
  ): Promise<UpcomingCelebration[]> {
    const until = addDays(from, days);
    const all = await this.prisma.celebration.findMany({ where: { organizationId } });
    return all
      .map((celebration) => ({
        celebration,
        date: dateOf(celebration).nextOccurrence(from),
      }))
      .filter((item) => compareDates(item.date, until) <= 0)
      .sort(
        (a, b) =>
          compareDates(a.date, b.date) ||
          displayNameOf(a.celebration).localeCompare(displayNameOf(b.celebration)),
      );
  }
}
