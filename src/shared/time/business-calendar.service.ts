import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Clock } from './clock';
import type { PlainDate } from './plain-date';

/**
 * Responde "que dia é hoje?" no fuso da empresa (CELEBRE_TIME_ZONE).
 *
 * Exemplo do porquê: às 22h de 14/03 em São Paulo já é 15/03 em UTC. Se usássemos
 * `new Date().getUTCDate()`, um aniversário de 15/03 sairia na noite anterior.
 */
@Injectable()
export class BusinessCalendar {
  private readonly formatter: Intl.DateTimeFormat;
  private readonly timeFormatter: Intl.DateTimeFormat;

  constructor(
    config: ConfigService,
    private readonly clock: Clock,
  ) {
    this.formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: config.getOrThrow<string>('CELEBRE_TIME_ZONE'),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    this.timeFormatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: config.getOrThrow<string>('CELEBRE_TIME_ZONE'),
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23', // meia-noite é "00:00", nunca "24:00"
    });
  }

  /**
   * "Que horas são?" no fuso da empresa, como "HH:MM". Compara direto com o horário das
   * celebrações: "09:00" <= "09:05" é true (texto com zeros à esquerda ordena como hora).
   */
  currentTime(): string {
    const parts = Object.fromEntries(
      this.timeFormatter
        .formatToParts(this.clock.now())
        .map((part) => [part.type, part.value]),
    );
    return `${parts.hour}:${parts.minute}`;
  }

  today(): PlainDate {
    // formatToParts devolve [{type:'year', value:'2026'}, {type:'literal', value:'-'}, ...]
    const parts = Object.fromEntries(
      this.formatter
        .formatToParts(this.clock.now())
        .map((part) => [part.type, part.value]),
    );
    return {
      year: Number(parts.year),
      month: Number(parts.month),
      day: Number(parts.day),
    };
  }
}
