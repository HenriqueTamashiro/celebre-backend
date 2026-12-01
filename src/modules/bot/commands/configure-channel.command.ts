import { Injectable } from '@nestjs/common';
import { TurnContext } from 'botbuilder';
import {
  AnnouncementChannelsService,
  channelDisplayName,
} from '../../channels/announcement-channels.service';
import { readTeamsChannelData } from '../../teams/teams-channel-data';
import { withChannelNames } from '../../teams/teams-channel-names';
import type { CommandInput } from '../turn/command-input';
import { organizationIdOf } from '../turn/turn-organization';
import type { CommandHandler } from './command-handler';

/**
 * "@Celebre configurar canal" — escrito DENTRO do canal que deve receber os parabéns.
 *
 * De onde vem cada dado gravado:
 * - channelId/teamId → `activity.channelData` (enviado pelo Teams, só com os ids);
 * - nomes da equipe e do canal → `withChannelNames` (pergunta ao Teams pelo bot);
 * - endereço (serviceUrl, bot) → `TurnContext.getConversationReference(activity)`;
 * - registeredBy → `activity.from.aadObjectId` (quem escreveu).
 *
 * Detalhe: `activity.conversation.id` num canal é a THREAD da mensagem
 * ("19:x@thread.tacv2;messageid=1718..."). Trocamos pelo id do canal ("19:x@thread.tacv2")
 * para os parabéns saírem como posts novos, e não como respostas nesta thread.
 */
@Injectable()
export class ConfigureChannelCommand implements CommandHandler {
  readonly requiresAdmin = true;

  constructor(private readonly channels: AnnouncementChannelsService) {}

  canHandle(input: CommandInput): boolean {
    return input.is('configurar canal', 'configurar', 'usar este canal');
  }

  async handle(context: TurnContext): Promise<void> {
    const { activity } = context;
    const ids = readTeamsChannelData(activity.channelData);

    if (activity.conversation.conversationType !== 'channel' || !ids.channelId) {
      await context.sendActivity(
        'Use este comando dentro de um canal de time, mencionando o bot: `@Celebre configurar canal`.',
      );
      return;
    }

    const channelData = await withChannelNames(context, ids);
    const reference = TurnContext.getConversationReference(activity);
    const channel = await this.channels.register(organizationIdOf(context), {
      channelId: ids.channelId,
      channelName: channelData.channelName,
      teamId: channelData.teamId,
      teamName: channelData.teamName,
      // `{ ...reference, conversation: {...} }` copia tudo e troca só a conversa.
      conversationReference: {
        ...reference,
        activityId: undefined,
        conversation: { ...activity.conversation, id: ids.channelId },
      },
      registeredBy: activity.from.aadObjectId,
    });

    await context.sendActivity(
      `✅ Pronto! Vou publicar as celebrações em **${channelDisplayName(channel)}**.`,
    );
  }
}
