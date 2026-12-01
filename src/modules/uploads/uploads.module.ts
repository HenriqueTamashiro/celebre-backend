import { Global, Module } from '@nestjs/common';
import { ImageStorage } from './image-storage.service';
import { UploadsController } from './uploads.controller';

/** `@Global()`: celebrações, anúncios e o card do bot usam o ImageStorage. */
@Global()
@Module({
  controllers: [UploadsController],
  providers: [ImageStorage],
  exports: [ImageStorage],
})
export class UploadsModule {}
