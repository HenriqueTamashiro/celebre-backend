/**
 * Formatação das mensagens: o subconjunto de Markdown que os TextBlocks do Teams mostram.
 *   **negrito**   _itálico_   "- item" (lista)   "1. item" (lista numerada)
 *
 * O admin formata o texto-base, a mensagem fixada e a mensagem do dia; o card publica
 * o texto como está (cada linha vira um TextBlock).
 */

/** "- item", "* item", "• item" ou "1. item" / "1) item" no começo da linha. */
const LIST_PREFIX = /^[ \t]*(?:[-*•]|\d{1,3}[.)])[ \t]+/gm;
const BOLD = /\*\*(\S(?:[^\n]*?\S)?)\*\*/g;
const ITALIC = /(^|[^\p{L}\p{N}_])_(\S(?:[^\n]*?\S)?)_(?![\p{L}\p{N}_])/gu;

/**
 * Tira a formatação. Usado no exemplo que vai para a IA: ela não pode escrever markdown
 * (a resposta com "**" é descartada), então não deve ver markdown no texto-base.
 *
 *   "**Sexta** tem _COWé_!\n- bolo\n- café" → "Sexta tem COWé!\nbolo\ncafé"
 */
export function withoutFormatting(text: string): string {
  return text.replace(LIST_PREFIX, '').replace(BOLD, '$1').replace(ITALIC, '$1$2');
}

/**
 * A posição `offset` está dentro de um **negrito** já aberto na mesma linha?
 * Conta os "**" antes dela: número ímpar = dentro.
 *
 *   insideBold("**Parabéns, {pessoa}!**", 12) → true
 */
export function insideBold(text: string, offset: number): boolean {
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
  const before = text.slice(lineStart, offset);
  return (before.match(/\*\*/g) ?? []).length % 2 === 1;
}
