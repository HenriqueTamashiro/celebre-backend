import { Injectable } from '@nestjs/common';

/**
 * Fonte de "agora". Quem precisa da hora atual recebe o Clock por injeção em vez
 * de chamar `new Date()` direto — nos testes basta passar `{ now: () => dataFixa }`.
 */
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}
