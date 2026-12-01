import { TeamsInfo, type TurnContext } from 'botbuilder';
import { GENERAL_CHANNEL_NAME, withChannelNames } from './teams-channel-names';

const TEAM = '19:a0c5@thread.tacv2';
const CHANNEL = '19:7944@thread.tacv2';
const context = {} as TurnContext;

describe('withChannelNames', () => {
  let details: jest.SpyInstance;
  let channels: jest.SpyInstance;

  beforeEach(() => {
    details = jest
      .spyOn(TeamsInfo, 'getTeamDetails')
      .mockResolvedValue({ id: TEAM, name: 'RH' });
    channels = jest.spyOn(TeamsInfo, 'getTeamChannels').mockResolvedValue([
      { id: TEAM }, // o canal Geral: mesmo id da equipe, sem nome
      { id: CHANNEL, name: 'Aniversários' },
    ]);
  });

  afterEach(() => jest.restoreAllMocks());

  it('busca no Teams os nomes que a mensagem não trouxe', async () => {
    const result = await withChannelNames(context, { teamId: TEAM, channelId: CHANNEL });

    expect(result).toEqual({
      teamId: TEAM,
      channelId: CHANNEL,
      teamName: 'RH',
      channelName: 'Aniversários',
    });
  });

  it('o canal padrão da equipe vira "Geral"', async () => {
    const result = await withChannelNames(context, { teamId: TEAM, channelId: TEAM });

    expect(result.channelName).toBe(GENERAL_CHANNEL_NAME);
  });

  it('com os nomes já na mensagem, não chama o Teams', async () => {
    const data = {
      teamId: TEAM,
      channelId: CHANNEL,
      teamName: 'RH',
      channelName: 'Geral',
    };

    await expect(withChannelNames(context, data)).resolves.toEqual(data);
    expect(details).not.toHaveBeenCalled();
    expect(channels).not.toHaveBeenCalled();
  });

  it('se o Teams falhar, devolve o que tinha (o cadastro continua)', async () => {
    details.mockRejectedValue(new Error('403'));
    channels.mockRejectedValue(new Error('403'));

    const result = await withChannelNames(context, { teamId: TEAM, channelId: CHANNEL });

    expect(result).toEqual({
      teamId: TEAM,
      channelId: CHANNEL,
      teamName: undefined,
      channelName: undefined,
    });
  });
});
