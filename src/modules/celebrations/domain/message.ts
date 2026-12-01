import {
  DEFAULT_GREETING_LENGTH,
  FIRST_NAME_PLACEHOLDER,
  GREETING_LENGTHS,
  PERSON_PLACEHOLDER,
  type GreetingLength,
  type GreetingRequest,
  type GreetingStyle,
} from '../../greetings/greeting-writer';
import {
  MENTION_MARKER,
  withMentionMarkers,
  withMentionNames,
  type Mention,
} from './mentions';

/** 1 → "1 ano", 6 → "6 anos" */
export function yearsLabel(years: number): string {
  return years === 1 ? '1 ano' : `${years} anos`;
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
  /** Quem é celebrado. null nos anúncios. */
  person: { name: string; aadObjectId: string | null } | null;
  /** O que a IA sabe da ocasião. Ex.: "uma pessoa do time completa 6 anos de empresa" */
  occasion: string;
  /** Fato que precisa aparecer igual no texto da IA. Ex.: "6 anos" */
  requiredText: string | null;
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
 * vai para a IA (nome nenhum sai do servidor) e é assim que o card coloca as @menções.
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
  const example = withPersonMarkers(source.baseText, source);
  // Quem foi marcado no texto-base precisa continuar marcado no texto da IA.
  const mentionMarkers = [...new Set(example.match(MENTION_MARKER) ?? [])];
  return {
    occasion: source.occasion,
    mentionsPerson: source.person !== null,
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
