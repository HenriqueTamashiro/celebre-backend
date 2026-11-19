import { Inject, Injectable } from '@nestjs/common';
import { TurnContext, type Activity } from 'botbuilder';
import {
  CONVERSATION_MESSENGER,
  type ConversationMessenger,
} from '../../teams/conversation-messenger';
import { readTeamsChannelData } from '../../teams/teams-channel-data';
import { cardContent, text } from '../cards/adaptive-cards';
import type { CommandInput } from '../turn/command-input';
import type { CommandHandler } from './command-handler';

/**
 * "@Celebre testar menção do canal" — EXPERIMENTO.
 *
 * A Microsoft não documenta bot mencionando @Canal (só pessoas e etiquetas). Este comando
 * publica 2 posts novos no canal com a menção no formato que o Teams usa para pessoas,
 * trocando o id da pessoa pelo id do canal ("19:…@thread.tacv2"):
 *
 *   1. mensagem de texto      → text: "<at>Geral</at> …" + entities[{ mentioned: { id: canal } }]
 *   2. Adaptive Card          → TextBlock "<at>Geral</at> …" + msteams.entities (como o aniversariante)
 *
 * Se algum dos dois NOTIFICAR os membros do canal, a opção "avisar @Canal" vira definitiva.
 * Se não, este comando sai do código.
 */
@Injectable()
export class TestChannelMentionCommand implements CommandHandler {
  readonly requiresAdmin = true;

  constructor(
    @Inject(CONVERSATION_MESSENGER) private readonly messenger: ConversationMessenger,
  ) {}

  canHandle(input: CommandInput): boolean {
    return input.is('testar mencao do canal', 'testar mencao canal', 'testar canal');
  }

  async handle(context: TurnContext): Promise<void> {
    const { activity } = context;
    const data = readTeamsChannelData(activity.channelData);
    if (activity.conversation.conversationType !== 'channel' || !data.channelId) {
      await context.sendActivity(
        'Use este comando dentro de um canal, mencionando o bot.',
      );
      return;
    }

    // O canal "Geral" tem o mesmo id da equipe, e o Teams não manda o nome dele.
    const name = data.channelName ?? (data.channelId === data.teamId ? 'Geral' : 'Canal');
    const mention = `<at>${name}</at>`;
    const entity = {
      type: 'mention',
      text: mention,
      mentioned: { id: data.channelId, name },
    };

    // Mesmo endereço do "configurar canal": a conversa é o CANAL, então sai um post novo
    // (e não uma resposta dentro da thread onde o comando foi digitado).
    const channel = {
      ...TurnContext.getConversationReference(activity),
      activityId: undefined,
      conversation: { ...activity.conversation, id: data.channelId },
    };

    const asText: Partial<Activity> = {
      type: 'message',
      text: `${mention} 🔔 Teste 1 de 2 (texto): você recebeu notificação deste post?`,
      entities: [entity],
    };
    const asCard: Partial<Activity> = {
      type: 'message',
      attachments: [
        {
          contentType: 'application/vnd.microsoft.card.adaptive',
          content: {
            ...cardContent([
              text(
                `${mention} 🔔 Teste 2 de 2 (card): você recebeu notificação deste post?`,
              ),
            ]),
            msteams: { width: 'Full', entities: [entity] },
          },
        },
      ],
    };

    await this.messenger.send(channel, asText);
    await this.messenger.send(channel, asCard);
    await context.sendActivity(
      [
        `🧪 Publiquei 2 posts de teste no canal, mencionando **@${name}**.`,
        'Peça a outra pessoa do canal para conferir:',
        '- o nome aparece **destacado** como menção?',
        '- chegou **notificação** (sino/atividade) para ela?',
      ].join('\n'),
    );
  }
}
