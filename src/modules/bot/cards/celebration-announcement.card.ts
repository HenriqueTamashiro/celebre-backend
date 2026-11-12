import { Inject, Injectable } from '@nestjs/common';
import { CardFactory, type Activity } from 'botbuilder';
import type { PlainDate } from '../../../shared/time/plain-date';
import type { AnnouncementMessageFactory } from '../../announcements/announcement-message-factory';
import { dateOf, type Celebration } from '../../celebrations/domain/celebration';
import { YEARS_PLACEHOLDER } from '../../celebrations/domain/celebration-details';
import { CelebrationType } from '../../celebrations/domain/celebration-type';
import {
  FIRST_NAME_PLACEHOLDER,
  GREETING_WRITER,
  PERSON_PLACEHOLDER,
  type GreetingRequest,
  type GreetingWriter,
} from '../../greetings/greeting-writer';
import {
  cardContent,
  highlight,
  mentionEntity,
  mentionText,
  text,
  title,
  type CardElement,
} from './adaptive-cards';
import { yearsLabel } from './celebration-labels';

interface Headline {
  title: string;
  /** Texto fixo: usado quando a IA não devolve uma frase. */
  message: string;
  /** O que a IA recebe para escrever a frase. Não inclui o nome da pessoa. */
  greeting: GreetingRequest;
}

/**
 * O card de parabéns publicado no canal. Implementa AnnouncementMessageFactory,
 * a interface que o agendador conhece. A frase principal vem da IA (GreetingWriter),
 * com o texto fixo como plano B; a menção à pessoa é sempre colocada aqui, pelo código.
 *
 * Exemplo (João, admitido em 10/02/2020, anunciado em 10/02/2026):
 *   🏆 Tempo de casa!
 *   Hoje @João Souza completa 6 anos de empresa! Obrigado por fazer parte do time. 👏
 *   ┃ 💬 Obrigado por tudo, João!
 */
@Injectable()
export class CelebrationAnnouncementCard implements AnnouncementMessageFactory {
  constructor(@Inject(GREETING_WRITER) private readonly writer: GreetingWriter) {}

  async create(
    celebration: Celebration,
    celebratedOn: PlainDate,
  ): Promise<Partial<Activity> | null> {
    const headline = this.headline(celebration, celebratedOn);
    if (!headline) return null;

    // 1º a frase do admin; 2º a da IA; 3º o texto padrão. A IA só é chamada se precisar.
    if (celebration.headline) {
      const message = customHeadline(
        celebration,
        dateOf(celebration).yearsCompletedOn(celebratedOn),
      );
      return { attachments: [this.toCard(celebration, { ...headline, message })] };
    }

    const greeting = await this.writer.write(
      celebration.organizationId,
      headline.greeting,
    );
    const message = greeting
      ? greeting
          .replace(PERSON_PLACEHOLDER, `**${personReference(celebration)}**`)
          .replaceAll(FIRST_NAME_PLACEHOLDER, firstName(celebration))
      : headline.message;
    return { attachments: [this.toCard(celebration, { ...headline, message })] };
  }

  /** Título + frase principal. `null` quando não faz sentido anunciar. */
  private headline(celebration: Celebration, on: PlainDate): Headline | null {
    const person = personReference(celebration);
    const years = dateOf(celebration).yearsCompletedOn(on);

    switch (celebration.type) {
      case CelebrationType.BIRTHDAY:
        return {
          title: '🎂 Feliz aniversário!',
          message: `Hoje é aniversário de **${person}**! 🎉 Deixe seus parabéns aqui na conversa.`,
          greeting: {
            occasion: 'aniversário de uma pessoa do time',
            mentionsPerson: true,
          },
        };

      case CelebrationType.WORK_ANNIVERSARY:
        if (years === null || years < 0) return null; // admissão no futuro: nada a celebrar
        return years === 0
          ? {
              title: '👋 Boas-vindas!',
              message: `Hoje é o primeiro dia de **${person}** com a gente! Deem as boas-vindas. 🎈`,
              greeting: {
                occasion: 'primeiro dia de uma pessoa na empresa',
                mentionsPerson: true,
              },
            }
          : {
              title: '🏆 Tempo de casa!',
              message: `Hoje **${person}** completa **${yearsLabel(years)}** de empresa! Obrigado por fazer parte do time. 👏`,
              greeting: {
                occasion: `uma pessoa do time completa ${yearsLabel(years)} de empresa`,
                mentionsPerson: true,
                requiredText: yearsLabel(years),
              },
            };

      case CelebrationType.CUSTOM:
        return years !== null && years > 0
          ? {
              title: `📅 ${celebration.title}`,
              message: `Hoje celebramos **${yearsLabel(years)}** de ${celebration.title}! 🎉`,
              greeting: {
                occasion: `${yearsLabel(years)} de ${celebration.title}`,
                mentionsPerson: false,
                requiredText: yearsLabel(years),
              },
            }
          : {
              title: `📅 ${celebration.title}`,
              message: `Hoje é dia de **${celebration.title}**! 🎉`,
              greeting: { occasion: `${celebration.title}`, mentionsPerson: false },
            };

      default:
        return null;
    }
  }

  private toCard(celebration: Celebration, headline: Headline) {
    // Cada linha vira um bloco: no Teams, um "\n" solto dentro do texto nem sempre quebra a linha.
    const lines = headline.message.split('\n');
    const body: CardElement[] = [
      title(headline.title),
      ...lines.map((line, index) =>
        text(line, {
          size: lines.length === 1 ? 'Medium' : 'Default',
          spacing: index === 0 ? 'Default' : 'Small',
        }),
      ),
    ];
    if (celebration.message) {
      body.push({
        ...highlight([text(`💬 ${celebration.message}`, { isSubtle: true })]),
        spacing: 'Medium',
      });
    }

    const content = cardContent(body);
    // A menção só entra se o texto tiver "<at>Nome</at>". Uma frase personalizada pode não citar
    // o nome, e o Teams recusa uma menção que não aparece no texto.
    if (
      canMention(celebration) &&
      headline.message.includes(mentionText(celebration.personName!))
    ) {
      // msteams.entities liga o "<at>Nome</at>" do texto à pessoa real no Teams.
      content.msteams = {
        width: 'Full',
        entities: [
          mentionEntity(celebration.personName!, celebration.personAadObjectId!),
        ],
      };
    }
    return CardFactory.adaptiveCard(content);
  }
}

/** "@Maria" (menção que notifica) quando sabemos quem ela é no Teams; senão, só o nome. */
function personReference(celebration: Celebration): string {
  return canMention(celebration)
    ? mentionText(celebration.personName!)
    : (celebration.personName ?? '');
}

/**
 * A frase do admin, pronta para o card:
 *   "Hoje Fernanda Lima completa {anos} de empresa!"  (admitida em 2021, anunciada em 2026)
 *   → "Hoje **@Fernanda Lima** completa **5 anos** de empresa!"
 *
 * - {anos} vira o número de anos daquele ano (assim a frase serve todo ano);
 * - a primeira vez que o nome aparece vira a @menção (ou o nome em negrito).
 */
function customHeadline(celebration: Celebration, years: number | null): string {
  let text = celebration.headline ?? '';
  if (years !== null)
    text = text.replaceAll(YEARS_PLACEHOLDER, `**${yearsLabel(years)}**`);

  const name = celebration.personName;
  if (name && text.includes(name)) {
    text = text.replace(name, `**${personReference(celebration)}**`);
  }
  return text;
}

/** "Henrique Tamashiro" → "Henrique" (texto simples: a menção que notifica é a do {pessoa}). */
function firstName(celebration: Celebration): string {
  return (celebration.personName ?? '').trim().split(/\s+/)[0] ?? '';
}

function canMention(celebration: Celebration): boolean {
  return Boolean(celebration.personName && celebration.personAadObjectId);
}
