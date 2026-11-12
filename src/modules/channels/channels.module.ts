import { Module } from '@nestjs/common';
import { AnnouncementChannelsController } from './announcement-channels.controller';
import { AnnouncementChannelsService } from './announcement-channels.service';

@Module({
  controllers: [AnnouncementChannelsController],
  providers: [AnnouncementChannelsService],
  exports: [AnnouncementChannelsService],
})
export class ChannelsModule {}
