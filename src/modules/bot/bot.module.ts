import { Module } from '@nestjs/common';
import { AnnouncementsModule } from '../announcements/announcements.module';
import { CelebrationsModule } from '../celebrations/celebrations.module';
import { ChannelsModule } from '../channels/channels.module';
import { BotController } from './bot.controller';
import {
  CARD_ACTION_HANDLERS,
  type CardActionHandler,
} from './card-actions/card-action-handler';
import { CardActionRouter } from './card-actions/card-action-router.service';
import { RunCommandAction } from './card-actions/run-command.action';
import { CardsModule } from './cards/cards.module';
import { CelebreBot } from './celebre.bot';
import { AnnounceTodayCommand } from './commands/announce-today.command';
import { COMMAND_HANDLERS, type CommandHandler } from './commands/command-handler';
import { CommandRouter } from './commands/command-router.service';
import { ConfigureChannelCommand } from './commands/configure-channel.command';
import { HelpCommand } from './commands/help.command';
import { RemoveChannelCommand } from './commands/remove-channel.command';
import { TestChannelMentionCommand } from './commands/test-channel-mention.command';
import { UpcomingCelebrationsCommand } from './commands/upcoming-celebrations.command';
import { BotAdminPolicy } from './security/bot-admin-policy.service';

/**
 * O bot publica e responde consultas; o cadastro (funcionários, celebrações, anúncios)
 * é feito no painel. A ordem importa: o primeiro comando cujo canHandle() for true é o escolhido.
 */
const COMMANDS = [
  HelpCommand,
  UpcomingCelebrationsCommand,
  ConfigureChannelCommand,
  RemoveChannelCommand,
  AnnounceTodayCommand,
  TestChannelMentionCommand, // experimento: ver test-channel-mention.command.ts
];

const CARD_ACTIONS = [RunCommandAction];

@Module({
  imports: [CelebrationsModule, ChannelsModule, AnnouncementsModule, CardsModule],
  controllers: [BotController],
  providers: [
    CelebreBot,
    BotAdminPolicy,
    CommandRouter,
    CardActionRouter,
    ...COMMANDS,
    ...CARD_ACTIONS,
    /**
     * Junta as instâncias numa lista injetável (`@Inject(COMMAND_HANDLERS)`).
     * `inject` diz ao Nest quais providers passar para a factory, na mesma ordem.
     */
    {
      provide: COMMAND_HANDLERS,
      inject: COMMANDS,
      useFactory: (...handlers: CommandHandler[]) => handlers,
    },
    {
      provide: CARD_ACTION_HANDLERS,
      inject: CARD_ACTIONS,
      useFactory: (...handlers: CardActionHandler[]) => handlers,
    },
  ],
})
export class BotModule {}
