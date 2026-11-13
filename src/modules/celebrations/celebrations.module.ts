import { Module } from '@nestjs/common';
import { ChannelsModule } from '../channels/channels.module';
import { GreetingsModule } from '../greetings/greetings.module';
import { AgendaController } from './agenda.controller';
import { CelebrationAgenda } from './celebration-agenda.service';
import { CelebrationTemplatesService } from './celebration-templates.service';
import { CelebrationsController, NoticesController } from './celebrations.controller';
import { MessagePreviewService } from './message-preview.service';
import { NoticesService } from './notices.service';

/** Celebrações (modelos), anúncios (datas fixas) e a agenda que junta tudo com os funcionários. */
@Module({
  imports: [ChannelsModule, GreetingsModule],
  controllers: [CelebrationsController, NoticesController, AgendaController],
  providers: [
    CelebrationTemplatesService,
    NoticesService,
    CelebrationAgenda,
    MessagePreviewService,
  ],
  exports: [CelebrationAgenda],
})
export class CelebrationsModule {}
