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
import { CelebrationFormReader } from './card-actions/celebration-form.reader';
import { DeleteCelebrationAction } from './card-actions/delete-celebration.action';
import { RunCommandAction } from './card-actions/run-command.action';
import { SaveCelebrationAction } from './card-actions/save-celebration.action';
import { CardsModule } from './cards/cards.module';
import { CelebreBot } from './celebre.bot';
import { AddCelebrationCommand } from './commands/add-celebration.command';
import { AnnounceTodayCommand } from './commands/announce-today.command';
import { CelebrationCommandParser } from './commands/celebration-command.parser';
import { COMMAND_HANDLERS, type CommandHandler } from './commands/command-handler';
import { CommandRouter } from './commands/command-router.service';
import { ConfigureChannelCommand } from './commands/configure-channel.command';
import { HelpCommand } from './commands/help.command';
import { ListCelebrationsCommand } from './commands/list-celebrations.command';
import { NewCelebrationFormCommand } from './commands/new-celebration-form.command';
import { RemoveChannelCommand } from './commands/remove-channel.command';
import { UpcomingCelebrationsCommand } from './commands/upcoming-celebrations.command';
import { BotAdminPolicy } from './security/bot-admin-policy.service';

/** A ordem importa: o primeiro comando cujo canHandle() for true é o escolhido. */
const COMMANDS = [
  HelpCommand,
  ListCelebrationsCommand,
  UpcomingCelebrationsCommand,
  NewCelebrationFormCommand,
  AddCelebrationCommand,
  ConfigureChannelCommand,
  RemoveChannelCommand,
  AnnounceTodayCommand,
];

const CARD_ACTIONS = [SaveCelebrationAction, DeleteCelebrationAction, RunCommandAction];

@Module({
  imports: [CelebrationsModule, ChannelsModule, AnnouncementsModule, CardsModule],
  controllers: [BotController],
  providers: [
    CelebreBot,
    BotAdminPolicy,
    CommandRouter,
    CardActionRouter,
    CelebrationCommandParser,
    CelebrationFormReader,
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
