import { Module } from '@nestjs/common';
import { CardsModule } from '../bot/cards/cards.module';
import { CelebrationsModule } from '../celebrations/celebrations.module';
import { ChannelsModule } from '../channels/channels.module';
import { DailyCelebrationAnnouncer } from './daily-celebration-announcer.service';

@Module({
  imports: [CelebrationsModule, ChannelsModule, CardsModule],
  providers: [DailyCelebrationAnnouncer],
  exports: [DailyCelebrationAnnouncer],
})
export class AnnouncementsModule {}
