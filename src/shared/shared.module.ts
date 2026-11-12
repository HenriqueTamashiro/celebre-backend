import { Global, Module } from '@nestjs/common';
import { BusinessCalendar } from './time/business-calendar.service';
import { Clock } from './time/clock';

/** `@Global()`: Clock e BusinessCalendar ficam disponíveis em todos os módulos sem importar. */
@Global()
@Module({
  providers: [Clock, BusinessCalendar],
  exports: [Clock, BusinessCalendar],
})
export class SharedModule {}
