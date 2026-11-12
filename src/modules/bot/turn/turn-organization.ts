import type { TurnContext } from 'botbuilder';

/**
 * De qual empresa é a mensagem que o bot está tratando.
 *
 *   mensagem do Teams (conversation.tenantId = "65d77e7e-…")
 *     → CelebreBot: OrganizationsService.findActiveByTenant() → "org-solo"
 *     → setTurnOrganization(context, "org-solo")
 *     → comando: organizationIdOf(context) = "org-solo"
 *
 * O tenantId é confiável: a mensagem chega assinada pelo Bot Framework (o CloudAdapter
 * confere o token antes de chamar o bot), e quem preenche o tenant é o Teams.
 *
 * `turnState` é um Map que vive só durante o turno (uma mensagem): um lugar seguro para
 * passar dados do CelebreBot até os comandos sem mudar a assinatura de cada um.
 */
const ORGANIZATION_KEY = Symbol('celebre.organizationId');

/** tenant da conversa. Em canais, o Teams também o repete em channelData.tenant.id. */
export function tenantIdOf(context: TurnContext): string | undefined {
  const channelData = context.activity.channelData as
    { tenant?: { id?: string } } | undefined;
  return context.activity.conversation?.tenantId ?? channelData?.tenant?.id;
}

export function setTurnOrganization(context: TurnContext, organizationId: string): void {
  context.turnState.set(ORGANIZATION_KEY, organizationId);
}

/** Lança erro se o CelebreBot não resolveu a organização antes (erro de programação). */
export function organizationIdOf(context: TurnContext): string {
  const organizationId = context.turnState.get<string | undefined>(ORGANIZATION_KEY);
  if (!organizationId) throw new Error('Organização do turno não definida.');
  return organizationId;
}
