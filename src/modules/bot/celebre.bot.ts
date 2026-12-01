import { Injectable, Logger } from '@nestjs/common';
import { TeamsActivityHandler, TurnContext } from 'botbuilder';
import { DomainError } from '../../shared/errors/domain-errors';
import { AnnouncementChannelsService } from '../channels/announcement-channels.service';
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
 * Lógica do bot por tipo de activity. O TeamsActivityHandler do botbuilder (um
 * ActivityHandler com os eventos próprios do Teams) chama:
 * - onMessage: texto digitado OU clique em botão de card (activity.value preenchido);
 * - onInstallationUpdateAdd: o app foi instalado num chat/time → boas-vindas;
 * - onTeamsChannelRenamedEvent / onTeamsTeamRenamedEvent: alguém renomeou o canal ou a
 *   equipe no Teams → o nome salvo acompanha (o painel e a agenda mostram o nome novo).
 */
@Injectable()
export class CelebreBot extends TeamsActivityHandler {
  private readonly logger = new Logger(CelebreBot.name);

  constructor(
    private readonly commandRouter: CommandRouter,
    private readonly cardActionRouter: CardActionRouter,
    private readonly welcomeCard: WelcomeCard,
    private readonly organizations: OrganizationsService,
    private readonly channels: AnnouncementChannelsService,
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

    // channelInfo.id = "19:7944…@thread.tacv2", o mesmo channelId salvo no cadastro.
    this.onTeamsChannelRenamedEvent(async (channelInfo, _teamInfo, context, next) => {
      const name = channelInfo.name?.trim();
      if (channelInfo.id && name) {
        await this.inOrganization(context, (organizationId) =>
          this.channels.renameChannel(organizationId, channelInfo.id!, name),
        );
      }
      await next();
    });

    this.onTeamsTeamRenamedEvent(async (teamInfo, context, next) => {
      const name = teamInfo.name?.trim();
      if (teamInfo.id && name) {
        await this.inOrganization(context, (organizationId) =>
          this.channels.renameTeam(organizationId, teamInfo.id!, name),
        );
      }
      await next();
    });
  }

  /**
   * Eventos (renomear) não têm quem leia uma resposta: empresa não cadastrada é ignorada,
   * e um erro vira só log, sem derrubar o turno.
   */
  private async inOrganization(
    context: TurnContext,
    work: (organizationId: string) => Promise<void>,
  ): Promise<void> {
    try {
      const organization = await this.organizations.findActiveByTenant(
        tenantIdOf(context),
      );
      if (organization) await work(organization.id);
    } catch (error) {
      this.logger.warn(`Evento ${context.activity.type} não aplicado: ${String(error)}`);
    }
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
