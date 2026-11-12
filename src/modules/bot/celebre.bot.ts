import { Injectable, Logger } from '@nestjs/common';
import { ActivityHandler, TurnContext } from 'botbuilder';
import { DomainError } from '../../shared/errors/domain-errors';
import { OrganizationsService } from '../organizations/organizations.service';
import { CardActionRouter } from './card-actions/card-action-router.service';
import { WelcomeCard } from './cards/welcome.card';
import { CommandRouter } from './commands/command-router.service';
import { CommandInput } from './turn/command-input';
import { SubmitData } from './turn/submit-data';
import { setTurnOrganization, tenantIdOf } from './turn/turn-organization';

const UNKNOWN_ORGANIZATION =
  '🔒 Esta organização ainda não usa o Celebre. Peça ao administrador de TI para conectá-la.';

/**
 * Lógica do bot por tipo de activity. O ActivityHandler do botbuilder chama:
 * - onMessage: texto digitado OU clique em botão de card (activity.value preenchido);
 * - onInstallationUpdateAdd: o app foi instalado num chat/time → boas-vindas.
 */
@Injectable()
export class CelebreBot extends ActivityHandler {
  private readonly logger = new Logger(CelebreBot.name);

  constructor(
    private readonly commandRouter: CommandRouter,
    private readonly cardActionRouter: CardActionRouter,
    private readonly welcomeCard: WelcomeCard,
    private readonly organizations: OrganizationsService,
  ) {
    super();

    this.onMessage(async (context, next) => {
      await this.withFriendlyErrors(context, () => this.handleMessage(context));
      await next();
    });

    this.onInstallationUpdateAdd(async (context, next) => {
      await context.sendActivity({ attachments: [this.welcomeCard.create()] });
      await next();
    });
  }

  private async handleMessage(context: TurnContext): Promise<void> {
    // 1º de qual empresa é a mensagem; tudo o que vem depois lê e grava só nela.
    const organization = await this.organizations.findActiveByTenant(tenantIdOf(context));
    if (!organization) {
      await context.sendActivity(UNKNOWN_ORGANIZATION);
      return;
    }
    setTurnOrganization(context, organization.id);

    const submitData = SubmitData.from(context.activity.value);
    if (submitData.hasAction()) {
      await this.cardActionRouter.dispatch(context, submitData);
      return;
    }
    // Em canais o texto vem "<at>Celebre</at> listar": removemos a menção ao próprio bot.
    const text = TurnContext.removeRecipientMention(context.activity);
    await this.commandRouter.dispatch(context, CommandInput.of(text));
  }

  /**
   * Erros "esperados" (InvalidInputError, NotFoundError) já têm mensagem escrita para o
   * usuário: respondemos com ela. O resto sobe para o onTurnError do adapter.
   */
  private async withFriendlyErrors(
    context: TurnContext,
    work: () => Promise<void>,
  ): Promise<void> {
    try {
      await work();
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      this.logger.debug(`Erro de negócio: ${error.message}`);
      await context.sendActivity(`⚠️ ${error.message}`);
    }
  }
}
