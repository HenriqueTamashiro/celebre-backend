import { Injectable } from '@nestjs/common';
import type { TurnContext } from 'botbuilder';
import { AnnouncementChannelsService } from '../../channels/announcement-channels.service';
import { readTeamsChannelData } from '../../teams/teams-channel-data';
import type { CommandInput } from '../turn/command-input';
import { organizationIdOf } from '../turn/turn-organization';
import type { CommandHandler } from './command-handler';

/** "@Celebre remover canal" — o canal atual deixa de receber os parabéns. */
@Injectable()
export class RemoveChannelCommand implements CommandHandler {
  readonly requiresAdmin = true;

  constructor(private readonly channels: AnnouncementChannelsService) {}

  canHandle(input: CommandInput): boolean {
    return input.is('remover canal', 'desconfigurar canal');
  }

  async handle(context: TurnContext): Promise<void> {
    const { channelId } = readTeamsChannelData(context.activity.channelData);
    if (!channelId) {
      await context.sendActivity(
        'Use este comando dentro do canal que deve parar de receber os parabéns.',
      );
      return;
    }
    const removed = await this.channels.unregisterByChannelId(
      organizationIdOf(context),
      channelId,
    );
    await context.sendActivity(
      removed
        ? '👋 Ok, não vou mais publicar celebrações neste canal.'
        : 'Este canal não estava configurado.',
    );
  }
}
