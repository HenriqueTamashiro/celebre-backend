import { Module } from '@nestjs/common';
import { DirectoryController } from './directory.controller';
import { MicrosoftDirectory } from './microsoft-directory.service';
import { MicrosoftTokenVerifier } from './microsoft-token.verifier';

@Module({
  controllers: [DirectoryController],
  providers: [MicrosoftTokenVerifier, MicrosoftDirectory],
  exports: [MicrosoftTokenVerifier, MicrosoftDirectory],
})
export class MicrosoftModule {}
