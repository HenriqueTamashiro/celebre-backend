import { Inject, Injectable } from '@nestjs/common';
import { CardFactory, type Activity } from 'botbuilder';
import type { AnnouncementMessageFactory } from '../../announcements/announcement-message-factory';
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
import { cardContent, mentionEntity, mentionText, text, title } from './adaptive-cards';

/**
 * O card publicado no canal. Implementa AnnouncementMessageFactory, a interface que o
 * agendador conhece.
 *
 * A mensagem vem da IA quando a celebração usa IA (e a IA da empresa está ligada); senão,
 * ou se a IA falhar, vem do texto-base. A @menção é sempre colocada aqui, pelo código.
 *
 * Exemplo (Beatriz, celebração "Aniversário", texto-base "🎂 Hoje é aniversário de {Nome}!"):
 *   🎂 Aniversário
 *   🎂 Hoje é aniversário de @Beatriz Monteiro!
 */
@Injectable()
export class CelebrationAnnouncementCard implements AnnouncementMessageFactory {
  constructor(@Inject(GREETING_WRITER) private readonly writer: GreetingWriter) {}

  async create(occurrence: Occurrence): Promise<Partial<Activity>> {
    const source = occurrence.message;
    const request = greetingRequestOf(source);
    const fromAi = request
      ? await this.writer.write(occurrence.organizationId, request)
      : null;
    const message = placePerson(
      fromAi ?? withPersonMarkers(source.baseText, source),
      source,
    );

    const lines = message.split('\n');
    const content = cardContent([
      title(`${occurrence.emoji} ${occurrence.title}`),
      // Cada linha vira um bloco: no Teams, um "\n" solto dentro do texto nem sempre quebra a linha.
      ...lines.map((line, index) =>
        text(line, {
          size: lines.length === 1 ? 'Medium' : 'Default',
          spacing: index === 0 ? 'Default' : 'Small',
        }),
      ),
    ]);

    // A menção só entra se o texto tiver "<at>Nome</at>": o Teams recusa uma menção que
    // não aparece no texto (um texto-base pode não citar o nome).
    const person = source.person;
    if (person?.aadObjectId && message.includes(mentionText(person.name))) {
      // msteams.entities liga o "<at>Nome</at>" do texto à pessoa real no Teams.
      content.msteams = {
        width: 'Full',
        entities: [mentionEntity(person.name, person.aadObjectId)],
      };
    }
    return { attachments: [CardFactory.adaptiveCard(content)] };
  }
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
  return message
    .replace(PERSON_PLACEHOLDER, `**${reference}**`)
    .replaceAll(PERSON_PLACEHOLDER, `**${person.name}**`)
    .replaceAll(FIRST_NAME_PLACEHOLDER, firstNameOf(person.name));
}
