import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CloudAdapter,
  ConfigurationBotFrameworkAuthentication,
  type Activity,
  type ConversationReference,
  type TurnContext,
} from 'botbuilder';
import type { Request, Response } from 'express';
import type { ConversationMessenger } from './conversation-messenger';

/**
 * Envolve o CloudAdapter do botbuilder, que cuida do protocolo do Bot Framework:
 * - ENTRADA: `process()` valida o token que o Teams manda em /api/messages;
 * - SAÍDA: `send()` obtém o token do bot no Azure AD e posta na conversa.
 */
@Injectable()
export class BotFrameworkAdapter implements ConversationMessenger {
  private readonly logger = new Logger(BotFrameworkAdapter.name);
  private readonly adapter: CloudAdapter;
  private readonly appId: string;

  constructor(config: ConfigService) {
    this.appId = config.get<string>('BOT_ID') ?? '';
    if (!this.appId) {
      this.logger.warn(
        'BOT_ID vazio: /api/messages aceitará requisições SEM autenticação (só para dev).',
      );
    }

    // Sem App ID (desenvolvimento local), o botbuilder só aceita o modo anônimo:
    // passar "SingleTenant" sem App ID faz ele falhar na inicialização.
    const credentials = this.appId
      ? {
          MicrosoftAppId: this.appId,
          MicrosoftAppPassword: config.get<string>('BOT_PASSWORD'),
          MicrosoftAppType: config.get<string>('BOT_APP_TYPE'),
          MicrosoftAppTenantId: config.get<string>('TEAMS_APP_TENANT_ID'),
        }
      : {};
    this.adapter = new CloudAdapter(
      new ConfigurationBotFrameworkAuthentication(credentials),
    );

    // Último recurso: erros que escaparam do bot. A conversa pode nem existir mais.
    this.adapter.onTurnError = async (context, error) => {
      this.logger.error(`Erro não tratado no turno: ${String(error)}`);
      await context
        .sendActivity('😕 Algo deu errado. Tente de novo em instantes.')
        .catch(() => undefined);
    };
  }

  process(
    request: Request,
    response: Response,
    logic: (context: TurnContext) => Promise<void>,
  ) {
    return this.adapter.process(request, response, logic);
  }

  async send(
    destination: Partial<ConversationReference>,
    activity: Partial<Activity>,
  ): Promise<void> {
    await this.adapter.continueConversationAsync(
      this.appId,
      destination,
      async (context) => {
        await context.sendActivity(activity);
      },
    );
  }
}
