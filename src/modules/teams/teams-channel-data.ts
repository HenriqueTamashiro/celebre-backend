/**
 * Leitura tipada de `activity.channelData` (formato livre, específico do Teams).
 *
 * Entrada de exemplo:
 * { "team": { "id": "19:t", "name": "RH" }, "channel": { "id": "19:c@thread.tacv2", "name": "Geral" } }
 * O Teams nem sempre manda os nomes, por isso eles podem ser `undefined`.
 */
export interface TeamsChannelData {
  teamId?: string;
  teamName?: string;
  channelId?: string;
  channelName?: string;
}

export function readTeamsChannelData(channelData: unknown): TeamsChannelData {
  const data = isRecord(channelData) ? channelData : {};
  const team = isRecord(data.team) ? data.team : {};
  const channel = isRecord(data.channel) ? data.channel : {};
  return {
    teamId: textOrUndefined(team.id),
    teamName: textOrUndefined(team.name),
    channelId: textOrUndefined(channel.id),
    channelName: textOrUndefined(channel.name),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function textOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}
