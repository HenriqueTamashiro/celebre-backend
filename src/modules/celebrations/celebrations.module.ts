import { Module } from '@nestjs/common';
import { MicrosoftModule } from '../microsoft/microsoft.module';
import { CelebrationImporter } from './celebration-importer.service';
import { CelebrationAgenda } from './celebration-agenda.service';
import { CelebrationsController } from './celebrations.controller';
import { CelebrationsService } from './celebrations.service';

@Module({
  imports: [MicrosoftModule],
  controllers: [CelebrationsController],
  providers: [CelebrationsService, CelebrationAgenda, CelebrationImporter],
  exports: [CelebrationsService, CelebrationAgenda],
})
export class CelebrationsModule {}
