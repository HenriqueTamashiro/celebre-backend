import type { MessageSource } from '../../celebrations/domain/message';
import type { Occurrence } from '../../celebrations/domain/occurrence';
import type { GreetingWriter } from '../../greetings/greeting-writer';
import type { ImageStorage } from '../../uploads/image-storage.service';
import { CelebrationAnnouncementCard } from './celebration-announcement.card';

describe('card publicado no canal', () => {
  const diego = { aadObjectId: 'aad-diego', name: 'Diego Manarelli' };
  const images = {
    publicUrlOf: (file: string) => `https://celebre.exemplo.com/api/uploads/${file}`,
  } as unknown as ImageStorage;

  const occurrence = (message: Partial<MessageSource>): Occurrence =>
    ({
      organizationId: 'org-1',
      emoji: '🏖️',
      title: 'COWé na areia',
      message: {
        baseText: '',
        useAi: false,
        aiInstructions: null,
        aiPrompt: null,
        values: {},
        person: null,
        occasion: 'COWé',
        requiredText: null,
        style: { length: 'SHORT', tones: [] },
        mentions: [],
        imageFile: null,
        ...message,
      },
    }) as unknown as Occurrence;

  async function render(message: Partial<MessageSource>, aiText: string | null = null) {
    const writer: GreetingWriter = { write: () => Promise.resolve(aiText) };
    const activity = await new CelebrationAnnouncementCard(writer, images).create(
      occurrence(message),
    );
    const content = activity.attachments![0].content as {
      body: { type: string; text?: string; url?: string }[];
      msteams?: { entities?: { text: string; mentioned: { id: string } }[] };
    };
    return {
      texts: content.body
        .filter((item) => item.type === 'TextBlock')
        .map((item) => item.text),
      images: content.body
        .filter((item) => item.type === 'Image')
        .map((item) => item.url),
      entities: content.msteams?.entities ?? [],
    };
  }

  it('a pessoa marcada no texto-base vira @menção que notifica', async () => {
    const card = await render({
      baseText: '{@Diego Manarelli} já divulgou! Valeu, {@Diego Manarelli}.',
      mentions: [diego],
    });

    expect(card.texts[1]).toBe(
      '**<at>Diego Manarelli</at>** já divulgou! Valeu, **Diego Manarelli**.',
    );
    expect(card.entities).toEqual([
      expect.objectContaining({
        text: '<at>Diego Manarelli</at>',
        mentioned: { id: 'aad-diego', name: 'Diego Manarelli' },
      }),
    ]);
  });

  it('o texto da IA traz {marcado1}, que vira a mesma @menção', async () => {
    const card = await render(
      { baseText: '{@Diego Manarelli} avisou', useAi: true, mentions: [diego] },
      'Sexta tem COWé, e {marcado1} já avisou! 🏖️',
    );

    expect(card.texts[1]).toBe(
      'Sexta tem COWé, e **<at>Diego Manarelli</at>** já avisou! 🏖️',
    );
    expect(card.entities).toHaveLength(1);
  });

  it('a pessoa celebrada também marcada recebe uma menção só', async () => {
    const card = await render({
      baseText: 'Parabéns, {Nome}! Quem avisou foi {@Diego Manarelli}.',
      values: { Nome: 'Diego Manarelli' },
      person: { name: 'Diego Manarelli', aadObjectId: 'aad-diego' },
      mentions: [diego],
    });

    expect(card.entities).toHaveLength(1);
    expect(card.texts[1]).toBe(
      'Parabéns, **<at>Diego Manarelli</at>**! Quem avisou foi **Diego Manarelli**.',
    );
  });

  it('a imagem vai no fim do card, pelo link público', async () => {
    const card = await render({ baseText: 'Sexta!', imageFile: 'org-1/abc.png' });

    expect(card.images).toEqual([
      'https://celebre.exemplo.com/api/uploads/org-1/abc.png',
    ]);
  });

  it('sem imagem e sem marcação, o card fica como antes', async () => {
    const card = await render({ baseText: 'Sexta!' });

    expect(card.images).toEqual([]);
    expect(card.entities).toEqual([]);
  });
});
