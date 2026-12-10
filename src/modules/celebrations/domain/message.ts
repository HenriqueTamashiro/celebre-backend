import {
  DEFAULT_GREETING_LENGTH,
  FIRST_NAME_PLACEHOLDER,
  GREETING_LENGTHS,
  PERSON_PLACEHOLDER,
  type GreetingLength,
  type GreetingRequest,
  type GreetingStyle,
} from '../../greetings/greeting-writer';
import type { PlainDate } from '../../../shared/time/plain-date';
import { firstNameOf } from '../../employees/domain/employee-fields';
import { withoutFormatting } from './formatting';
import {
  MENTION_MARKER,
  markersToNames,
  mentionMarker,
  withMentionMarkers,
  withMentionNames,
  type Mention,
} from './mentions';

/** 1 → "1 ano", 6 → "6 anos" */
export function yearsLabel(years: number): string {
  return years === 1 ? '1 ano' : `${years} anos`;
}

/**
 * Tempo de casa em `on`, contado em meses completos.
 *   admissão 10/02/2020, em 10/02/2026 → "6 anos"
 *   admissão 10/02/2026, em 15/10/2026 → "8 meses"
 *   admissão 10/02/2026, em 10/02/2026 → "menos de 1 mês"
 * Admissão depois de `on` → null (ainda não há tempo de casa).
 */
export function tenureLabel(hireDate: PlainDate, on: PlainDate): string | null {
  const months =
    (on.year - hireDate.year) * 12 +
    (on.month - hireDate.month) -
    (on.day < hireDate.day ? 1 : 0);
  if (months < 0) return null;
  if (months >= 12) return yearsLabel(Math.floor(months / 12));
  if (months === 0) return 'menos de 1 mês';
  return months === 1 ? '1 mês' : `${months} meses`;
}

const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/**
 * Estação no Brasil (hemisfério sul) e datas da época. Sem isso a IA chuta pela lógica do
 * hemisfério norte (ex.: "festas juninas e começo de inverno" em dezembro).
 * As trocas de estação usam os dias aproximados dos equinócios/solstícios (20–22).
 */
function seasonInBrazil(date: PlainDate): string {
  const { month, day } = date;
  const season =
    (month === 12 && day >= 21) || month <= 2 || (month === 3 && day < 20)
      ? 'verão'
      : month < 6 || (month === 6 && day < 21)
        ? 'outono'
        : month < 9 || (month === 9 && day < 22)
          ? 'inverno'
          : 'primavera';
  const extras: Record<number, string> = {
    1: 'começo de ano e férias de verão',
    6: 'festas juninas',
    7: 'férias de julho',
    12: 'Natal e fim de ano',
  };
  return extras[month] ? `${season}; época de ${extras[month]}` : season;
}

/**
 * A data como a IA recebe: "10 de dezembro (no Brasil: primavera; época de Natal e fim de ano)".
 * Vai na linha <data> do pedido.
 */
export function dateForAi(date: PlainDate): string {
  return `${date.day} de ${MONTHS[date.month - 1]} (no Brasil: ${seasonInBrazil(date)})`;
}

/** "{Nome}", "{Data de Nascimento}"… — o nome entre chaves, sem chaves dentro. */
const PLACEHOLDER = /\{([^{}\n]{1,60})\}/g;

/**
 * Troca cada {Marcador} conhecido pelo valor. Marcador desconhecido fica como está,
 * para o admin perceber o erro de digitação no exemplo.
 *
 *   fillPlaceholders("Feliz aniversário, {PrimeiroNome}!", { PrimeiroNome: "Ana" })
 *   → "Feliz aniversário, Ana!"
 */
export function fillPlaceholders(text: string, values: Record<string, string>): string {
  return text.replace(PLACEHOLDER, (whole, key: string) =>
    Object.hasOwn(values, key) ? values[key] : whole,
  );
}

/** O que é preciso para montar a mensagem de uma ocorrência (celebração ou anúncio). */
export interface MessageSource {
  baseText: string;
  useAi: boolean;
  aiInstructions: string | null;
  /** Pedido à IA editado pelo admin. null: o pedido automático. */
  aiPrompt: string | null;
  /** Valores dos marcadores ({Nome}, {Anos}, {Hobby}…). */
  values: Record<string, string>;
  /**
   * Quem é celebrado. null nos anúncios. Para a IA vão só o primeiro nome, o cargo e o
   * tempo de casa; o que estiver ausente, a IA só não comenta.
   */
  person: {
    name: string;
    aadObjectId: string | null;
    jobTitle?: string | null;
    /** Ex.: "6 anos", "8 meses" */
    tenure?: string | null;
  } | null;
  /** O que a IA sabe da ocasião. Ex.: "uma pessoa do time completa 6 anos de empresa" */
  occasion: string;
  /** Fato que precisa aparecer igual no texto da IA. Ex.: "6 anos" */
  requiredText: string | null;
  /** Dia da publicação. Ausente (prévia do formulário): a IA não fala de data nem de época. */
  date?: PlainDate | null;
  /** Tamanho e tons da mensagem da IA, escolhidos na celebração (ou no anúncio). */
  style: GreetingStyle;
  /** Pessoas marcadas com {@Nome} no texto-base. */
  mentions: Mention[];
  /** Imagem do post ("<organização>/<arquivo>"). null: sem imagem. */
  imageFile: string | null;
}

/** Valor desconhecido no banco (ex.: editado à mão) volta para o padrão. */
export function styleOf(row: { aiLength: string; aiTones: string[] }): GreetingStyle {
  const length =
    row.aiLength in GREETING_LENGTHS
      ? (row.aiLength as GreetingLength)
      : DEFAULT_GREETING_LENGTH;
  return { length, tones: row.aiTones };
}

/**
 * O texto com {pessoa}, {primeiro_nome} e {marcado1}… no lugar dos nomes: é assim que ele
 * vai para a IA (o nome completo não sai do servidor) e é assim que o card coloca as @menções.
 */
export function withPersonMarkers(text: string, source: MessageSource): string {
  // As marcações primeiro: "{@Diego}" não pode ser confundido com um {Marcador}.
  text = withMentionMarkers(text, source.mentions);
  if (!source.person) return fillPlaceholders(text, source.values);
  const values = {
    ...source.values,
    Nome: PERSON_PLACEHOLDER,
    PrimeiroNome: FIRST_NAME_PLACEHOLDER,
  };
  return fillPlaceholders(text, values);
}

/** O pedido à IA; null quando a ocorrência publica o texto-base. */
export function greetingRequestOf(source: MessageSource): GreetingRequest | null {
  if (!source.useAi) return null;
  // Sem **negrito**/listas: a IA não pode escrever markdown, então nem o vê no exemplo.
  const example = withoutFormatting(withPersonMarkers(source.baseText, source));
  // Quem foi marcado no texto-base precisa continuar marcado no texto da IA.
  const mentionMarkers = [...new Set(example.match(MENTION_MARKER) ?? [])];
  const person = source.person;
  return {
    occasion: source.occasion,
    mentionsPerson: person !== null,
    ...(source.date && { date: dateForAi(source.date) }),
    // Só o primeiro nome (concordância de gênero); o nome completo fica no servidor.
    ...(person && {
      person: {
        firstName: firstNameOf(person.name),
        ...(person.jobTitle?.trim() && { jobTitle: person.jobTitle.trim() }),
        ...(person.tenure && { tenure: person.tenure }),
      },
    }),
    ...(source.requiredText && { requiredText: source.requiredText }),
    ...(source.aiInstructions && {
      instructions: withPersonMarkers(source.aiInstructions, source),
    }),
    example,
    ...(mentionMarkers.length > 0 && { mentionMarkers }),
    // {Hobby} e {Nome} também valem no pedido editado: o nome vira {pessoa} aqui.
    ...(source.aiPrompt && {
      promptTemplate: withPersonMarkers(source.aiPrompt, source),
    }),
    style: source.style,
  };
}

/** Texto com os nomes de verdade (prévia do painel; o card do Teams usa a @menção). */
export function previewText(text: string, source: MessageSource): string {
  return fillPlaceholders(withMentionNames(text), source.values);
}

/** Tamanho máximo da mensagem editada à mão para um dia (Agenda). */
export const MAX_CUSTOM_TEXT_LENGTH = 2000;

/**
 * Texto guardado (com marcadores) → como o painel mostra e o admin edita.
 *   "Parabéns, {pessoa}! {marcado1} preparou o bolo."
 *   → "Parabéns, @Victor Almeida! @Diego Manarelli preparou o bolo."
 */
export function customTextForDisplay(
  text: string,
  source: Pick<MessageSource, 'person' | 'mentions'>,
): string {
  const person = source.person;
  const withPerson = person
    ? text
        .replaceAll(PERSON_PLACEHOLDER, `@${person.name}`)
        .replaceAll(FIRST_NAME_PLACEHOLDER, person.name.split(/\s+/)[0])
    : text;
  return markersToNames(withPerson, source.mentions);
}

/**
 * O que o admin digitou → como é guardado. Os nomes da pessoa celebrada e das marcadas
 * (com ou sem "@") voltam a ser marcadores, para o card fazer a @menção de verdade.
 * "<at>" digitado à mão sai: só o código cria menções (o Teams recusa menção sem dono).
 *
 *   "Parabéns, @Victor Almeida!" → "Parabéns, {pessoa}!"
 */
export function customTextToMarkers(
  text: string,
  source: Pick<MessageSource, 'person' | 'mentions'>,
): string {
  const names: Array<{ name: string; marker: string }> = [
    ...(source.person ? [{ name: source.person.name, marker: PERSON_PLACEHOLDER }] : []),
    ...source.mentions.map((mention, index) => ({
      name: mention.name,
      marker: mentionMarker(index),
    })),
  ]
    .filter((item) => item.name.trim().length > 0)
    // O nome mais longo primeiro: "Ana Maria Souza" não pode virar "{x} Souza" por causa de "Ana Maria".
    .sort((a, b) => b.name.length - a.name.length);

  // "{@Diego Manarelli}" (o formato do texto-base) também vale: vira "@Diego Manarelli".
  let result = text
    .replace(/\{@([^{}\n]{1,150})\}/g, (_, name: string) => `@${name.trim()}`)
    .replace(/<\/?at\b[^>]*>/gi, '')
    .replace(/\r\n/g, '\n')
    .trim();
  for (const { name, marker } of names) {
    result = result.replace(new RegExp(`@?${escapeRegExp(name)}`, 'g'), marker);
  }
  return result;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
