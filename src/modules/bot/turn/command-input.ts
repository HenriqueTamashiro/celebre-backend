/**
 * O texto digitado em duas versões:
 * - `original`: como veio ("cadastrar aniversário 15/03 Maria Silva") — preserva nomes;
 * - `normalized`: minúsculo, sem acentos e com espaços simples
 *   ("cadastrar aniversario 15/03 maria silva") — facilita reconhecer comandos.
 */
export class CommandInput {
  private constructor(
    readonly original: string,
    readonly normalized: string,
  ) {}

  static of(text: string | undefined | null): CommandInput {
    const original = (text ?? '').trim().replace(/\s+/g, ' ');
    const normalized = original
      .normalize('NFD')
      .replace(/\p{M}/gu, '') // \p{M} = acentos que o NFD separou da letra
      .toLowerCase();
    return new CommandInput(original, normalized);
  }

  is(...alternatives: string[]): boolean {
    return alternatives.includes(this.normalized);
  }
}
