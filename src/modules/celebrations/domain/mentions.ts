/**
 * Pessoas marcadas com @ no texto-base de uma celebração ou anúncio.
 *
 *   texto-base  "Como sabem, teremos FESTA no dia 04/12. {@Diego Manarelli} já divulgou!"
 *   mentions    [{ aadObjectId: "9f1c…", name: "Diego Manarelli" }]
 *
 * O caminho de "{@Diego Manarelli}":
 *   → para a IA: "{marcado1}" (o nome nunca sai do servidor, como o {pessoa});
 *   → no card:   "<at>Diego Manarelli</at>" + a entidade de menção (o Teams notifica o Diego).
 */
// `type` (e não `interface`): assim o Prisma aceita a lista direto na coluna Json.
export type Mention = {
  /** oid da Microsoft: é ele que o Teams usa para saber QUEM foi marcado. */
  aadObjectId: string;
  name: string;
};

export const MAX_MENTIONS = 10;

/** "{@Diego Manarelli}": o "@" logo depois da chave separa a marcação dos {Marcadores}. */
const MENTION_TOKEN = /\{@([^{}\n]{1,150})\}/g;

/** O marcador que a IA recebe no lugar da 1ª, 2ª… pessoa marcada. */
export function mentionMarker(index: number): string {
  return `{marcado${index + 1}}`;
}

/** Qualquer "{marcadoN}" (para conferir a resposta da IA). */
export const MENTION_MARKER = /\{marcado(\d{1,2})\}/g;

export function mentionToken(name: string): string {
  return `{@${name}}`;
}

/** Nomes marcados no texto, na ordem e sem repetir: "{@Ana} e {@Bia} e {@Ana}" → ["Ana", "Bia"]. */
export function mentionedNames(text: string): string[] {
  const names = [...text.matchAll(MENTION_TOKEN)].map((match) => match[1].trim());
  return [...new Set(names)];
}

/**
 * "{@Diego Manarelli}" → "{marcado1}" (posição em `mentions`).
 * Nome que não está em `mentions` (ex.: digitado à mão) vira só o nome, sem menção.
 */
export function withMentionMarkers(text: string, mentions: Mention[]): string {
  return text.replace(MENTION_TOKEN, (_, raw: string) => {
    const name = raw.trim();
    const index = mentions.findIndex((mention) => mention.name === name);
    return index === -1 ? name : mentionMarker(index);
  });
}

/** Prévia do painel e da Agenda: "{@Diego Manarelli}" → "@Diego Manarelli". */
export function withMentionNames(text: string): string {
  return text.replace(MENTION_TOKEN, (_, name: string) => `@${name.trim()}`);
}

/** "{marcado1}" → "@Diego Manarelli" (prévia de um texto escrito pela IA). */
export function markersToNames(text: string, mentions: Mention[]): string {
  return text.replace(MENTION_MARKER, (whole, n: string) => {
    const mention = mentions[Number(n) - 1];
    return mention ? `@${mention.name}` : whole;
  });
}

/**
 * A coluna `mentions` é JSON: lê com cuidado (um valor editado à mão no banco não
 * derruba a publicação, só some).
 */
export function mentionsOf(value: unknown): Mention[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is Mention =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as Mention).aadObjectId === 'string' &&
      typeof (item as Mention).name === 'string',
  );
}
