import { aCelebration, ORG_SOLO } from '../../../test-support/fixtures';
import { CelebrationType } from '../../celebrations/domain/celebration-type';
import type { GreetingRequest } from '../../greetings/greeting-writer';
import { CelebrationAnnouncementCard } from './celebration-announcement.card';

describe('CelebrationAnnouncementCard', () => {
  const write = jest.fn<Promise<string | null>, [string, GreetingRequest]>();
  const factory = new CelebrationAnnouncementCard({ write });

  beforeEach(() => write.mockReset().mockResolvedValue(null));

  /** Renderiza a mensagem como JSON para procurar textos dentro do card. */
  async function render(
    celebration: ReturnType<typeof aCelebration>,
    on = { year: 2026, month: 3, day: 15 },
  ) {
    const activity = await factory.create(celebration, on);
    expect(activity).not.toBeNull();
    return JSON.stringify(activity);
  }

  it('aniversário menciona a pessoa quando o id do Teams é conhecido', async () => {
    const json = await render(aCelebration({ personAadObjectId: 'aad-maria' }));

    expect(json).toContain('Feliz aniversário');
    expect(json).toContain('<at>Maria</at>');
    expect(json).toContain('"mentioned":{"id":"aad-maria","name":"Maria"}');
  });

  it('aniversário sem id do Teams usa só o nome', async () => {
    const json = await render(aCelebration());

    expect(json).toContain('**Maria**');
    expect(json).not.toContain('<at>');
    expect(json).not.toContain('entities');
  });

  it('tempo de empresa mostra os anos completos', async () => {
    const joao = aCelebration({
      type: CelebrationType.WORK_ANNIVERSARY,
      personName: 'João',
      day: 10,
      month: 2,
      year: 2020,
    });

    expect(await render(joao, { year: 2026, month: 2, day: 10 })).toContain('**6 anos**');
  });

  it('no dia da admissão é uma boas-vindas', async () => {
    const joao = aCelebration({
      type: CelebrationType.WORK_ANNIVERSARY,
      day: 10,
      month: 2,
      year: 2026,
    });

    expect(await render(joao, { year: 2026, month: 2, day: 10 })).toContain(
      'Boas-vindas',
    );
  });

  it('admissão no futuro não é anunciada', async () => {
    const joao = aCelebration({
      type: CelebrationType.WORK_ANNIVERSARY,
      day: 10,
      month: 2,
      year: 2027,
    });

    await expect(
      factory.create(joao, { year: 2026, month: 2, day: 10 }),
    ).resolves.toBeNull();
  });

  it('data especial com ano conta os anos', async () => {
    const founding = aCelebration({
      type: CelebrationType.CUSTOM,
      title: 'Fundação da empresa',
      personName: null,
      day: 1,
      month: 8,
      year: 2010,
    });

    expect(await render(founding, { year: 2026, month: 8, day: 1 })).toContain(
      '**16 anos** de Fundação da empresa',
    );
  });

  it('pede a frase com a configuração de IA da organização da celebração', async () => {
    await render(aCelebration({ organizationId: ORG_SOLO }));

    expect(write).toHaveBeenCalledWith(ORG_SOLO, expect.anything());
  });

  it('usa a frase da IA e coloca a menção real no lugar do marcador', async () => {
    write.mockResolvedValue('Parabéns, {pessoa}! 🎉');

    const json = await render(aCelebration({ personAadObjectId: 'aad-maria' }));

    expect(json).toContain('Parabéns, **<at>Maria</at>**! 🎉');
    expect(json).not.toContain('{pessoa}');
    expect(json).toContain('"mentioned":{"id":"aad-maria","name":"Maria"}');
  });

  it('mensagem longa: cada linha vira um bloco e {primeiro_nome} vira o primeiro nome', async () => {
    write.mockResolvedValue(
      '🎉 Hoje é dia de festa!\nParabéns, {pessoa}!\nAproveite, {primeiro_nome}!',
    );

    const json = await render(
      aCelebration({ personName: 'Maria Silva', personAadObjectId: 'aad-maria' }),
    );

    expect(json).toContain('"text":"🎉 Hoje é dia de festa!"');
    expect(json).toContain('"text":"Parabéns, **<at>Maria Silva</at>**!"');
    expect(json).toContain('"text":"Aproveite, Maria!"');
    expect(json).not.toContain('{primeiro_nome}');
  });

  it('frase do admin: usada como está, sem IA, com {anos} e a @menção no lugar do nome', async () => {
    const fernanda = aCelebration({
      type: CelebrationType.WORK_ANNIVERSARY,
      personName: 'Fernanda Lima',
      personAadObjectId: 'aad-fernanda',
      day: 9,
      month: 11,
      year: 2021,
      headline: 'Hoje Fernanda Lima completa {anos} de casa! Valeu, time!',
    });

    const json = await render(fernanda, { year: 2026, month: 11, day: 9 });

    expect(write).not.toHaveBeenCalled();
    expect(json).toContain(
      'Hoje **<at>Fernanda Lima</at>** completa **5 anos** de casa! Valeu, time!',
    );
    expect(json).toContain('"mentioned":{"id":"aad-fernanda","name":"Fernanda Lima"}');
  });

  it('frase do admin sem o nome: sai sem a menção (o Teams recusaria)', async () => {
    const json = await render(
      aCelebration({
        personAadObjectId: 'aad-maria',
        headline: 'Parabéns pelo seu dia! 🎂',
      }),
    );

    expect(json).toContain('Parabéns pelo seu dia! 🎂');
    expect(json).not.toContain('entities');
  });

  it('não envia o nome da pessoa para a IA', async () => {
    await render(aCelebration({ personName: 'Maria Silva' }));

    expect(JSON.stringify(write.mock.calls)).not.toContain('Maria');
  });

  it('usa o texto fixo quando a IA não devolve frase', async () => {
    expect(await render(aCelebration())).toContain('Hoje é aniversário de **Maria**');
  });
});
