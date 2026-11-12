/**
 * Leitura segura de `activity.value`: os dados de um botão Action.Submit + os campos
 * (Input.*) preenchidos no card.
 *
 * Ex.: ao clicar "Salvar" no formulário, o Teams envia
 * { "action": "saveCelebration", "type": "BIRTHDAY", "personName": "Maria", "date": "2026-03-15" }
 *
 * ATENÇÃO: tudo aqui vem do CLIENTE e pode ser forjado. Serve só como entrada a validar;
 * QUEM clicou deve ser lido de `activity.from`, nunca daqui.
 */
export class SubmitData {
  private constructor(private readonly data: Record<string, unknown>) {}

  static from(value: unknown): SubmitData {
    const isObject = typeof value === 'object' && value !== null && !Array.isArray(value);
    return new SubmitData(isObject ? (value as Record<string, unknown>) : {});
  }

  get action(): string {
    return this.text('action');
  }

  hasAction(): boolean {
    return this.action !== '';
  }

  /** Valor do campo como texto, sem espaços nas pontas; "" quando ausente. */
  text(field: string): string {
    const value = this.data[field];
    return typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
      ? String(value).trim()
      : '';
  }
}
