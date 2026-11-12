import { Global, Module } from '@nestjs/common';
import { BotFrameworkAdapter } from './bot-framework-adapter.service';
import { CONVERSATION_MESSENGER } from './conversation-messenger';

/**
 * Infraestrutura do Teams. Não sabe nada de celebrações.
 *
 * `useExisting`: o token CONVERSATION_MESSENGER aponta para a MESMA instância do
 * BotFrameworkAdapter (um único CloudAdapter para receber e enviar).
 */
@Global()
@Module({
  providers: [
    BotFrameworkAdapter,
    { provide: CONVERSATION_MESSENGER, useExisting: BotFrameworkAdapter },
  ],
  exports: [BotFrameworkAdapter, CONVERSATION_MESSENGER],
})
export class TeamsModule {}
