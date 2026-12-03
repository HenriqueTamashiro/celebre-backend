/**
 * Provedores de IA que a empresa pode usar para escrever as mensagens. Cada um tem a
 * própria API key (tabela ai_provider_key) e a própria variável no .env.
 *
 * Só a Anthropic usa SDK próprio. Os outros falam o formato "Chat Completions" da OpenAI,
 * que virou padrão: muda só o endereço (baseUrl). Para incluir mais um provedor compatível,
 * basta acrescentar uma entrada aqui.
 *
 * O Azure OpenAI é o único sem endereço fixo: cada empresa tem o próprio recurso
 * (https://<recurso>.openai.azure.com), salvo junto com a chave.
 */
export const AI_PROVIDER_IDS = [
  'anthropic',
  'openai',
  'azure',
  'gemini',
  'deepseek',
  'mistral',
  'openrouter',
] as const;

/** 'anthropic' | 'openai' | ... (o tipo sai da lista acima, então os dois nunca divergem). */
export type AiProvider = (typeof AI_PROVIDER_IDS)[number];

export const DEFAULT_AI_PROVIDER: AiProvider = 'anthropic';

export interface AiModelOption {
  id: string;
  name: string;
  hint: string;
}

/** Como o servidor fala com o provedor. */
export type AiApiKind = 'anthropic' | 'openai-compatible' | 'azure';

/** Provedores cujo endereço muda por empresa (Azure): o painel pede o endpoint. */
export interface AiEndpointInfo {
  /** Variável do .env com o endpoint, usada junto com a chave do .env. */
  envVar: string;
  placeholder: string;
  hint: string;
}

export interface AiProviderInfo {
  id: AiProvider;
  name: string;
  /** Variável do .env usada quando a empresa não salvou a chave no painel. */
  envVar: string;
  /** Onde o admin cria a chave. */
  keyUrl: string;
  /** Onde o admin recarrega créditos (usado na mensagem de "sem créditos"). */
  billingUrl: string;
  /** Começo típico da chave, para o campo do painel. */
  keyPlaceholder: string;
  api: AiApiKind;
  /** Endereço fixo da API compatível com a OpenAI. null: Anthropic (SDK) ou Azure (endpoint). */
  baseUrl: string | null;
  /** Só no Azure: o endpoint do recurso, informado pela empresa. */
  endpoint: AiEndpointInfo | null;
  /**
   * Sugestões do painel. O primeiro é o padrão ao trocar de provedor. O admin também
   * pode digitar outro ID: os provedores lançam modelos o tempo todo.
   */
  models: readonly AiModelOption[];
}

export const AI_PROVIDERS: Record<AiProvider, AiProviderInfo> = {
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic (Claude)',
    envVar: 'ANTHROPIC_API_KEY',
    keyUrl: 'https://platform.claude.com',
    billingUrl: 'platform.claude.com → Plans & Billing',
    keyPlaceholder: 'sk-ant-...',
    api: 'anthropic',
    baseUrl: null,
    endpoint: null,
    models: [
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
    ],
  },
  openai: {
    id: 'openai',
    name: 'OpenAI (GPT)',
    envVar: 'OPENAI_API_KEY',
    keyUrl: 'https://platform.openai.com/api-keys',
    billingUrl: 'platform.openai.com → Billing',
    keyPlaceholder: 'sk-...',
    api: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    endpoint: null,
    models: [
      { id: 'gpt-5-mini', name: 'GPT-5 mini', hint: 'Rápido e barato.' },
      { id: 'gpt-5', name: 'GPT-5', hint: 'Mais elaborado; custa mais por frase.' },
    ],
  },
  azure: {
    id: 'azure',
    name: 'Azure OpenAI',
    envVar: 'AZURE_OPENAI_API_KEY',
    keyUrl: 'https://portal.azure.com',
    billingUrl: 'portal.azure.com → Gerenciamento de Custos',
    keyPlaceholder: 'KEY 1 do recurso',
    api: 'azure',
    baseUrl: null,
    endpoint: {
      envVar: 'AZURE_OPENAI_ENDPOINT',
      placeholder: 'https://meu-recurso.openai.azure.com',
      hint: 'No portal do Azure: recurso do Azure OpenAI → Chaves e Ponto de Extremidade.',
    },
    models: [
      {
        id: 'gpt-5-mini',
        name: 'Implantação "gpt-5-mini"',
        hint: 'No Azure, o modelo é o NOME DA IMPLANTAÇÃO (deployment). Se a sua tem outro nome, escolha "Outro modelo" e digite-o.',
      },
    ],
  },
  gemini: {
    id: 'gemini',
    name: 'Google (Gemini)',
    envVar: 'GEMINI_API_KEY',
    keyUrl: 'https://aistudio.google.com/apikey',
    billingUrl: 'aistudio.google.com → Billing',
    keyPlaceholder: 'AIza...',
    api: 'openai-compatible',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    endpoint: null,
    models: [
      {
        id: 'gemini-flash-lite-latest',
        name: 'Gemini Flash-Lite (mais recente)',
        hint: 'O mais barato do Google.',
      },
      {
        id: 'gemini-flash-latest',
        name: 'Gemini Flash (mais recente)',
        hint: 'Equilíbrio entre qualidade e custo.',
      },
    ],
  },
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek',
    envVar: 'DEEPSEEK_API_KEY',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    billingUrl: 'platform.deepseek.com → Top up',
    keyPlaceholder: 'sk-...',
    api: 'openai-compatible',
    baseUrl: 'https://api.deepseek.com/v1',
    endpoint: null,
    models: [{ id: 'deepseek-chat', name: 'DeepSeek Chat', hint: 'Muito barato.' }],
  },
  mistral: {
    id: 'mistral',
    name: 'Mistral AI',
    envVar: 'MISTRAL_API_KEY',
    keyUrl: 'https://console.mistral.ai/api-keys',
    billingUrl: 'console.mistral.ai → Billing',
    keyPlaceholder: 'chave da Mistral',
    api: 'openai-compatible',
    baseUrl: 'https://api.mistral.ai/v1',
    endpoint: null,
    models: [
      {
        id: 'mistral-small-latest',
        name: 'Mistral Small (mais recente)',
        hint: 'Rápido e barato.',
      },
      {
        id: 'mistral-medium-latest',
        name: 'Mistral Medium (mais recente)',
        hint: 'Textos mais elaborados.',
      },
    ],
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    envVar: 'OPENROUTER_API_KEY',
    keyUrl: 'https://openrouter.ai/keys',
    billingUrl: 'openrouter.ai → Credits',
    keyPlaceholder: 'sk-or-...',
    api: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    endpoint: null,
    models: [
      {
        id: 'openrouter/auto',
        name: 'Automático',
        hint: 'O OpenRouter escolhe o modelo. Para fixar um, digite o ID (ex.: openai/gpt-5-mini).',
      },
    ],
  },
};

/** Valor desconhecido no banco (ex.: editado à mão) volta para o padrão. */
export function providerOf(value: string | null | undefined): AiProvider {
  return value && (AI_PROVIDER_IDS as readonly string[]).includes(value)
    ? (value as AiProvider)
    : DEFAULT_AI_PROVIDER;
}

export function defaultModelOf(provider: AiProvider): string {
  return AI_PROVIDERS[provider].models[0].id;
}

/** Domínios dos recursos do Azure OpenAI / Azure AI Foundry. */
const AZURE_HOST_SUFFIXES = [
  '.openai.azure.com',
  '.cognitiveservices.azure.com',
  '.services.ai.azure.com',
];

/**
 * Aceita o endpoint como o portal mostra (ou até uma URL completa de exemplo) e guarda só
 * a origem: "https://meu-recurso.openai.azure.com/openai/deployments/x?..." →
 * "https://meu-recurso.openai.azure.com".
 *
 * Só https e só domínios do Azure: o servidor faz a chamada, então um endereço qualquer
 * permitiria usá-lo para acessar a rede interna (SSRF). null: endpoint inválido.
 */
export function normalizeAzureEndpoint(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const allowed =
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    AZURE_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
  return allowed ? url.origin.toLowerCase() : null;
}

/**
 * Rótulos que costumam vir grudados na chave quando ela é copiada do portal ou de um
 * exemplo de código. Ordem importa: o mais longo primeiro.
 *
 *   "api-key: abc123"            → "abc123"
 *   "api-keyabc123"              → "abc123"   (rótulo colado sem separador)
 *   "Authorization: Bearer sk-1" → "sk-1"
 *   "OPENAI_API_KEY=sk-1"        → "sk-1"
 *   "\"sk-1\""                    → "sk-1"
 */
const KEY_LABELS = [
  /^authorization\s*[:=]?\s*/i,
  /^bearer\s+/i,
  /^[a-z_]*api_key\s*[:=]\s*/i, // OPENAI_API_KEY=..., AZURE_OPENAI_API_KEY=...
  /^(x-)?api-key\s*[:=]?\s*/i,
];

/** Formato final de uma chave: 20 a 300 caracteres sem espaço. */
export const API_KEY_PATTERN = /^\S{20,300}$/;

/** Tira espaços, aspas e rótulos colados. Depois disso, a chave deve casar com API_KEY_PATTERN. */
export function cleanApiKey(raw: string): string {
  let key = raw.trim();
  let changed = true;
  while (changed) {
    changed = false;
    for (const label of KEY_LABELS) {
      const next = key.replace(label, '');
      if (next !== key) {
        key = next.trim();
        changed = true;
      }
    }
    const unquoted = key.replace(/^(["'`])(.*)\1$/, '$2').trim();
    if (unquoted !== key) {
      key = unquoted;
      changed = true;
    }
  }
  return key;
}

/** IDs de modelo: letras, números e . _ : / - (ex.: "openai/gpt-5-mini"). Cabe no VARCHAR(64). */
export const MODEL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,63}$/;

/**
 * Traduz o erro do provedor para uma frase que o admin entende e sabe resolver.
 * Usa o `status` HTTP (e não `instanceof`) para funcionar igual com o SDK da Anthropic,
 * com o fetch dos provedores compatíveis e com os simulados nos testes.
 */
export function describeAiError(provider: AiProvider, error: unknown): string {
  const { name, billingUrl } = AI_PROVIDERS[provider];
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number(error.status)
      : undefined;
  const message = error instanceof Error ? error.message : String(error);

  // Cada provedor diz "sem saldo" de um jeito: Anthropic "credit balance", OpenAI
  // "insufficient_quota", DeepSeek "Insufficient Balance", OpenRouter status 402.
  if (
    status === 402 ||
    /credit balance|insufficient.?(quota|balance|credits)|exceeded your current quota/i.test(
      message,
    )
  ) {
    return `A conta da ${name} está sem créditos. Recarregue em ${billingUrl}.`;
  }
  if (status === 401) return `API key da ${name} inválida ou revogada.`;
  if (status === 403)
    return `A API key da ${name} não tem permissão para usar este modelo.`;
  const hint =
    typeof error === 'object' && error !== null && 'hint' in error
      ? error.hint
      : undefined;
  if (typeof hint === 'string' && hint) return hint;
  if (status === 404 && provider === 'azure') {
    return 'Implantação não encontrada no Azure: confira o nome da implantação (campo Modelo) e o endpoint.';
  }
  if (status === 404) return `Modelo não disponível na ${name}. Confira o ID do modelo.`;
  if (status === 400 && /model/i.test(message)) {
    return `A ${name} recusou o modelo: ${message.slice(0, 200)}`;
  }
  if (status === 429)
    return `Limite de uso da ${name} atingido. Tente de novo mais tarde.`;
  if (status !== undefined && status >= 500) return `A ${name} está instável no momento.`;
  if (/timeout|timed out|connection|aborted|fetch failed/i.test(message)) {
    return `Sem resposta da ${name} (rede ou tempo esgotado).`;
  }
  return `Erro inesperado da IA (${name}): ${message.slice(0, 200)}`;
}
