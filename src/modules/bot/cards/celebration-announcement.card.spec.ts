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

  const occurrence = (
    message: Partial<MessageSource>,
    customText: string | null = null,
    fixedText: string | null = null,
  ): Occurrence =>
    ({
      organizationId: 'org-1',
      customText,
      fixedText,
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

  const write = jest.fn<Promise<string | null>, unknown[]>();

  async function render(
    message: Partial<MessageSource>,
    aiText: string | null = null,
    customText: string | null = null,
    fixedText: string | null = null,
  ) {
    write.mockReset().mockResolvedValue(aiText);
    const writer = { write } as unknown as GreetingWriter;
    const { activity, text } = await new CelebrationAnnouncementCard(
      writer,
      images,
    ).create(occurrence(message, customText, fixedText));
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
      text,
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

  it('a formatação do admin sai como está; @menção já em negrito não ganha "**" de novo', async () => {
    const card = await render(
      {
        baseText: 'Parabéns, {Nome}!',
        values: { Nome: 'Victor Almeida' },
        person: { name: 'Victor Almeida', aadObjectId: 'aad-victor' },
        mentions: [diego],
      },
      null,
      '**Parabéns, {pessoa}!** O bolo é do _{marcado1}_.\n- Café às 15h',
    );

    expect(card.texts.slice(1)).toEqual([
      '**Parabéns, <at>Victor Almeida</at>!** O bolo é do _**<at>Diego Manarelli</at>**_.',
      '- Café às 15h',
    ]);
    expect(card.text).toBe(
      '**Parabéns, @Victor Almeida!** O bolo é do _**@Diego Manarelli**_.\n- Café às 15h',
    );
    expect(card.entities).toHaveLength(2);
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

  it('mensagem editada na Agenda: sai exatamente ela, com as @menções, sem chamar a IA', async () => {
    const card = await render(
      {
        baseText: 'Parabéns, {Nome}!',
        useAi: true,
        values: { Nome: 'Victor Almeida' },
        person: { name: 'Victor Almeida', aadObjectId: 'aad-victor' },
        mentions: [diego],
      },
      'texto da IA que não deve sair',
      'Parabéns, {pessoa}! O bolo é do {marcado1}.',
    );

    expect(write).not.toHaveBeenCalled();
    expect(card.texts[1]).toBe(
      'Parabéns, **<at>Victor Almeida</at>**! O bolo é do **<at>Diego Manarelli</at>**.',
    );
    // O texto guardado no post (o que a Agenda mostra depois de publicado).
    expect(card.text).toBe(
      'Parabéns, **@Victor Almeida**! O bolo é do **@Diego Manarelli**.',
    );
    expect(card.entities).toHaveLength(2);
  });

  it('anúncio com a mensagem da IA fixada: sai ela, sem chamar a IA de novo', async () => {
    const card = await render(
      { baseText: '{@Diego Manarelli} avisou', useAi: true, mentions: [diego] },
      'texto novo que não deve sair',
      null,
      'Sexta tem COWé! Quem avisou foi {marcado1}. 🏖️',
    );

    expect(write).not.toHaveBeenCalled();
    expect(card.texts[1]).toBe(
      'Sexta tem COWé! Quem avisou foi **<at>Diego Manarelli</at>**. 🏖️',
    );
  });

  it('a mensagem editada para o dia vale mais que a fixada no anúncio', async () => {
    const card = await render({ useAi: true }, null, 'Texto do dia', 'Texto fixado');
    expect(card.texts[1]).toBe('Texto do dia');
  });
});
