import { Module } from '@nestjs/common';
import { AiSettingsController } from './ai-settings.controller';
import { AiSettingsService } from './ai-settings.service';
import { ClaudeGreetingWriter } from './claude-greeting-writer.service';
import { GREETING_WRITER } from './greeting-writer';
import { SecretBox } from './secret-box';

/**
 * IA dos parabéns. O card pede um GREETING_WRITER (a interface); aqui ele aponta para a
 * MESMA instância do ClaudeGreetingWriter que o controller usa no botão "Testar".
 */
@Module({
  controllers: [AiSettingsController],
  providers: [
    SecretBox,
    AiSettingsService,
    ClaudeGreetingWriter,
    { provide: GREETING_WRITER, useExisting: ClaudeGreetingWriter },
  ],
  exports: [GREETING_WRITER, AiSettingsService, ClaudeGreetingWriter],
})
export class GreetingsModule {}
