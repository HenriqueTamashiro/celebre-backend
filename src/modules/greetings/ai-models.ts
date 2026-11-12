/** Modelos que o painel oferece. Para uma frase curta, o Haiku basta e é o mais barato. */
export const AI_MODELS = [
  {
    id: 'claude-haiku-5-5',
    name: 'Claude Haiku 5.5',
    hint: 'Recomendado: rápido e o mais barato.',
  },
  {
    id: 'claude-sonnet-5-5',
    name: 'Claude Sonnet 5.5',
    hint: 'Textos um pouco mais elaborados; custa mais por frase.',
  },
] as const;

export const AI_MODEL_IDS = AI_MODELS.map((model) => model.id);
export const DEFAULT_AI_MODEL = AI_MODELS[0].id;

/** Sorteados a cada frase para os textos variarem de um anúncio para outro. */
export const DEFAULT_TONES = [
  'caloroso',
  'bem-humorado',
  'entusiasmado',
  'simples e sincero',
  'poético e leve',
];

export const MAX_INSTRUCTIONS_LENGTH = 500;
export const MAX_TONES = 10;
export const MAX_TONE_LENGTH = 40;

/**
 * Traduz o erro da Anthropic para uma frase que o admin entende e sabe resolver.
 * Usa o `status` HTTP (e não `instanceof`) para funcionar igual com o SDK simulado nos testes.
 */
export function describeAiError(error: unknown): string {
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number(error.status)
      : undefined;
  const message = error instanceof Error ? error.message : String(error);

  if (/credit balance/i.test(message)) {
    return 'A conta da Anthropic está sem créditos. Recarregue em platform.claude.com → Plans & Billing.';
  }
  if (status === 401) return 'API key inválida ou revogada.';
  if (status === 403) return 'A API key não tem permissão para usar este modelo.';
  if (status === 404) return 'Modelo não disponível para esta API key.';
  if (status === 429)
    return 'Limite de uso da Anthropic atingido. Tente de novo mais tarde.';
  if (status !== undefined && status >= 500)
    return 'A Anthropic está instável no momento.';
  if (/timeout|timed out|connection/i.test(message)) {
    return 'Sem resposta da Anthropic (rede ou tempo esgotado).';
  }
  return `Erro inesperado da IA: ${message.slice(0, 200)}`;
}
