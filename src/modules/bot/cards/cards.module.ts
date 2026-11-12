import { Module } from '@nestjs/common';
import { ANNOUNCEMENT_MESSAGE_FACTORY } from '../../announcements/announcement-message-factory';
import { GreetingsModule } from '../../greetings/greetings.module';
import { CelebrationAnnouncementCard } from './celebration-announcement.card';
import { CelebrationFormCard } from './celebration-form.card';
import { CelebrationListCard } from './celebration-list.card';
import { UpcomingCelebrationsCard } from './upcoming-celebrations.card';
import { WelcomeCard } from './welcome.card';

/**
 * Módulo só de cards, importado pelo bot E pelo agendador. Se os cards ficassem no
 * BotModule, haveria um ciclo: bot → agendador ("anunciar hoje") → bot (card).
 */
@Module({
  imports: [GreetingsModule],
  providers: [
    WelcomeCard,
    CelebrationListCard,
    UpcomingCelebrationsCard,
    CelebrationFormCard,
    CelebrationAnnouncementCard,
    { provide: ANNOUNCEMENT_MESSAGE_FACTORY, useExisting: CelebrationAnnouncementCard },
  ],
  exports: [
    WelcomeCard,
    CelebrationListCard,
    UpcomingCelebrationsCard,
    CelebrationFormCard,
    ANNOUNCEMENT_MESSAGE_FACTORY,
  ],
})
export class CardsModule {}
