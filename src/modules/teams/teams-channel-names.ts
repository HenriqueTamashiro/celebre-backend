import { Logger } from '@nestjs/common';
import { TeamsInfo, type TurnContext } from 'botbuilder';
import type { TeamsChannelData } from './teams-channel-data';

/** Nome que o Teams mostra para o canal padrão de toda equipe (a API devolve sem nome). */
export const GENERAL_CHANNEL_NAME = 'Geral';

const logger = new Logger('TeamsChannelNames');

/**
 * Completa os nomes da equipe e do canal, que o Teams NÃO manda nas mensagens comuns
 * (o `channelData` de "@Celebre configurar canal" só traz os ids).
 *
 * Exemplo:
 *   entrada { teamId: "19:a0c5…", channelId: "19:7944…" }
 *   → TeamsInfo.getTeamDetails  → { name: "RH" }
 *   → TeamsInfo.getTeamChannels → [{ id: "19:a0c5…" (sem nome) }, { id: "19:7944…", name: "Aniversários" }]
 *   saída  { teamId, channelId, teamName: "RH", channelName: "Aniversários" }
 *
 * As duas chamadas vão para o serviço do Bot Framework com a identidade do bot (não é a
 * Graph): funcionam em qualquer equipe onde o app está instalado, sem permissão extra.
 * Se falharem, devolve o que já havia: o cadastro do canal não pode depender do nome.
 */
export async function withChannelNames(
  context: TurnContext,
  data: TeamsChannelData,
): Promise<TeamsChannelData> {
  if (!data.teamId || (data.teamName && data.channelName)) return data;
  const teamId = data.teamId;

  const [team, channels] = await Promise.all([
    data.teamName
      ? Promise.resolve(null)
      : TeamsInfo.getTeamDetails(context, teamId).catch((error: unknown) => {
          logger.warn(`Nome da equipe ${teamId} indisponível: ${String(error)}`);
          return null;
        }),
    data.channelName
      ? Promise.resolve(null)
      : TeamsInfo.getTeamChannels(context, teamId).catch((error: unknown) => {
          logger.warn(`Canais da equipe ${teamId} indisponíveis: ${String(error)}`);
          return null;
        }),
  ]);

  return {
    ...data,
    teamName: data.teamName ?? team?.name ?? undefined,
    channelName: data.channelName ?? channelNameIn(channels, data.channelId, teamId),
  };
}

/** O canal Geral tem o MESMO id da equipe e vem sem nome. */
function channelNameIn(
  channels: { id?: string; name?: string }[] | null,
  channelId: string | undefined,
  teamId: string,
): string | undefined {
  if (!channels || !channelId) return undefined;
  const channel = channels.find((item) => item.id === channelId);
  if (channel?.name?.trim()) return channel.name;
  return channel && channelId === teamId ? GENERAL_CHANNEL_NAME : undefined;
}
