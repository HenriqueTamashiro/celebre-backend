import { Inject, Injectable } from '@nestjs/common';
import { CardFactory } from 'botbuilder';
import type {
  AnnouncementMessage,
  AnnouncementMessageFactory,
} from '../../announcements/announcement-message-factory';
import { insideBold } from '../../celebrations/domain/formatting';
import { mentionMarker, type Mention } from '../../celebrations/domain/mentions';
import {
  greetingRequestOf,
  withPersonMarkers,
  type MessageSource,
} from '../../celebrations/domain/message';
import type { Occurrence } from '../../celebrations/domain/occurrence';
import { firstNameOf } from '../../employees/domain/employee-fields';
import {
  FIRST_NAME_PLACEHOLDER,
  GREETING_WRITER,
  PERSON_PLACEHOLDER,
  type GreetingWriter,
} from '../../greetings/greeting-writer';
import { ImageStorage } from '../../uploads/image-storage.service';
import {
  cardContent,
  image,
  mentionEntity,
  mentionText,
  text,
  title,
} from './adaptive-cards';

/**
 * O card publicado no canal. Implementa AnnouncementMessageFactory, a interface que o
 * agendador conhece.
 *
 * Se o admin editou a mensagem daquele dia na Agenda, é ela que sai. Senão, a mensagem vem da IA quando a celebração usa IA (e a IA da empresa está ligada); senão,
 * ou se a IA falhar, vem do texto-base. As @menções são sempre colocadas aqui, pelo código.
 *
 * Exemplo (Beatriz, celebração "Aniversário", texto-base "🎂 Hoje é aniversário de {Nome}!"):
 *   🎂 Aniversário
 *   🎂 Hoje é aniversário de @Beatriz Monteiro!
 *
 * Pessoas marcadas no texto-base ("{@Diego Manarelli}") também viram @menção, e a imagem
 * da celebração (se houver) vai no fim do card.
 */
@Injectable()
export class CelebrationAnnouncementCard implements AnnouncementMessageFactory {
  constructor(
    @Inject(GREETING_WRITER) private readonly writer: GreetingWriter,
    private readonly images: ImageStorage,
  ) {}

  async create(occurrence: Occurrence): Promise<AnnouncementMessage> {
    const source = occurrence.message;
    // Mensagem editada na Agenda para este dia, ou a da IA fixada no anúncio: sai
    // exatamente assim, sem chamar a IA de novo.
    const ready = occurrence.customText ?? occurrence.fixedText;
    const request = ready ? null : greetingRequestOf(source);
    const fromAi = request
      ? await this.writer.write(occurrence.organizationId, request)
      : null;
    const withPerson = placePerson(
      ready ?? fromAi ?? withPersonMarkers(source.baseText, source),
      source,
    );

    // A menção da pessoa celebrada só entra se o texto tiver "<at>Nome</at>": o Teams
    // recusa uma menção que não aparece no texto (um texto-base pode não citar o nome).
    const person = source.person;
    const celebrated: Mention | null =
      person?.aadObjectId && withPerson.includes(mentionText(person.name))
        ? { aadObjectId: person.aadObjectId, name: person.name }
        : null;
    const { message, mentioned } = placeMentions(
      withPerson,
      source.mentions,
      celebrated?.aadObjectId,
    );

    const lines = message.split('\n');
    const imageUrl = source.imageFile ? this.images.publicUrlOf(source.imageFile) : null;
    const content = cardContent([
      title(`${occurrence.emoji} ${occurrence.title}`),
      // Cada linha vira um bloco: no Teams, um "\n" solto dentro do texto nem sempre quebra a linha.
      ...lines.map((line, index) =>
        text(line, {
          size: lines.length === 1 ? 'Medium' : 'Default',
          spacing: index === 0 ? 'Default' : 'Small',
        }),
      ),
      ...(imageUrl ? [image(imageUrl, occurrence.title)] : []),
    ]);

    const people = [...(celebrated ? [celebrated] : []), ...mentioned];
    if (people.length > 0) {
      // msteams.entities liga cada "<at>Nome</at>" do texto à pessoa real no Teams.
      content.msteams = {
        width: 'Full',
        entities: people.map((who) => mentionEntity(who.name, who.aadObjectId)),
      };
    }
    return {
      activity: { attachments: [CardFactory.adaptiveCard(content)] },
      text: readableText(message),
    };
  }
}

/**
 * "**<at>Beatriz Monteiro</at>** _chegou_" → "**@Beatriz Monteiro** _chegou_": como a Agenda
 * mostra o que saiu. A formatação fica, para a Agenda mostrá-la como no Teams.
 */
function readableText(message: string): string {
  return message.replace(/<at>([^<]*)<\/at>/g, '@$1');
}

/**
 * Troca cada `marker` pelo nome em negrito: o 1º por `first`, os outros por `rest`.
 * Dentro de um trecho que o admin já pôs em **negrito**, vai sem "**" (senão o
 * "**" a mais fecharia o negrito dele no meio).
 */
function placeBold(text: string, marker: string, first: string, rest: string): string {
  let seen = 0;
  return text.replaceAll(marker, (_match: string, offset: number) => {
    const name = seen++ === 0 ? first : rest;
    return insideBold(text, offset) ? name : `**${name}**`;
  });
}

/**
 * Troca os marcadores pelo nome:
 *   1º {pessoa} → **@Beatriz Monteiro** (menção que notifica) ou **Beatriz Monteiro**;
 *   os outros {pessoa} → **Beatriz Monteiro**;  {primeiro_nome} → Beatriz.
 */
function placePerson(message: string, source: MessageSource): string {
  const person = source.person;
  if (!person) return message;
  const reference = person.aadObjectId ? mentionText(person.name) : person.name;
  return placeBold(message, PERSON_PLACEHOLDER, reference, person.name).replaceAll(
    FIRST_NAME_PLACEHOLDER,
    firstNameOf(person.name),
  );
}

/**
 * Troca as marcações: 1º {marcado1} → **@Diego Manarelli** (menção que notifica);
 * os outros {marcado1} → **Diego Manarelli**. Quem já foi mencionado como a pessoa
 * celebrada (`skip`) fica só com o nome: uma menção por pessoa.
 */
function placeMentions(
  text: string,
  mentions: Mention[],
  skip: string | undefined,
): { message: string; mentioned: Mention[] } {
  const mentioned: Mention[] = [];
  let message = text;
  mentions.forEach((mention, index) => {
    const marker = mentionMarker(index);
    if (!message.includes(marker)) return;
    const notify = mention.aadObjectId !== skip;
    const first = notify ? mentionText(mention.name) : mention.name;
    message = placeBold(message, marker, first, mention.name);
    if (notify) mentioned.push(mention);
  });
  return { message, mentioned };
}
