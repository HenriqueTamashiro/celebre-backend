import Anthropic from '@anthropic-ai/sdk';
import { AI_PROVIDERS, type AiProvider } from './ai-providers';

const REQUEST_TIMEOUT_MS = 30_000;

/** Um pedido de texto, igual para todos os provedores. */
export interface ChatRequest {
  model: string;
  system: string;
  prompt: string;
  /** Mensagem longa tem mais chance de escorregar: um pouco mais de esforço compensa. */
  effort: 'low' | 'medium';
}

/** finished = false: o provedor cortou a resposta (limite de tokens, filtro etc.). */
export interface ChatReply {
  text: string;
  finished: boolean;
  stopReason: string;
}

/** O que o GreetingWriter precisa de qualquer provedor: mandar um pedido e receber o texto. */
export interface ChatClient {
  complete(request: ChatRequest): Promise<ChatReply>;
}

/** Erro HTTP com `status`, no mesmo formato do SDK da Anthropic (describeAiError lê os dois). */
export class AiHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Explicação pronta para o admin (ex.: as implantações que existem no Azure). */
    readonly hint?: string,
  ) {
    super(message);
  }
}

/**
 * endpoint: só o Azure usa (a origem do recurso, já validada por normalizeAzureEndpoint).
 *
 *   anthropic → SDK oficial
 *   azure     → https://<recurso>.openai.azure.com/openai/v1 + cabeçalho "api-key"
 *   demais    → baseUrl fixo do catálogo + "Authorization: Bearer <chave>"
 */
export function createChatClient(
  provider: AiProvider,
  apiKey: string,
  endpoint: string | null = null,
): ChatClient {
  const info = AI_PROVIDERS[provider];
  if (info.api === 'anthropic') return new AnthropicChatClient(apiKey);
  if (info.api === 'azure') {
    if (!endpoint) throw new Error('Endpoint do Azure não configurado.');
    return new AzureChatClient(endpoint, apiKey);
  }
  return new OpenAiCompatibleChatClient(provider, info.baseUrl!, {
    authorization: `Bearer ${apiKey}`,
  });
}

/** Anthropic: SDK oficial (Messages API). */
class AnthropicChatClient implements ChatClient {
  private readonly client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey, timeout: REQUEST_TIMEOUT_MS, maxRetries: 1 });
  }

  async complete(request: ChatRequest): Promise<ChatReply> {
    const response = await this.client.messages.create({
      model: request.model,
      max_tokens: 2000,
      output_config: { effort: request.effort },
      system: request.system,
      messages: [{ role: 'user', content: request.prompt }],
    });
    return {
      text: response.content
        .flatMap((block) => (block.type === 'text' ? [block.text] : []))
        .join(''),
      finished: response.stop_reason === 'end_turn',
      stopReason: String(response.stop_reason),
    };
  }
}

/**
 * Azure OpenAI: igual aos compatíveis, mas o "modelo" é o nome de uma implantação criada
 * pela empresa. Quando ela não existe (404), lista as que existem no recurso para o painel
 * dizer exatamente o que digitar.
 */
class AzureChatClient implements ChatClient {
  private readonly inner: OpenAiCompatibleChatClient;

  constructor(
    private readonly endpoint: string,
    private readonly apiKey: string,
  ) {
    this.inner = new OpenAiCompatibleChatClient('azure', `${endpoint}/openai/v1`, {
      'api-key': apiKey,
    });
  }

  async complete(request: ChatRequest): Promise<ChatReply> {
    try {
      return await this.inner.complete(request);
    } catch (error) {
      if (!(error instanceof AiHttpError) || error.status !== 404) throw error;
      const deployments = await this.listDeployments();
      const available = deployments?.length
        ? `Implantações disponíveis neste recurso: ${deployments.join(', ')}.`
        : 'Confira o nome no portal do Azure (Azure AI Foundry → Implantações).';
      throw new AiHttpError(
        404,
        error.message,
        `A implantação "${request.model}" não existe no Azure. ${available} Ajuste o campo Implantação.`,
      );
    }
  }

  /**
   * GET /openai/deployments (API de dados do Azure OpenAI). A versão 2022-12-01 é a que
   * ainda lista as implantações com a chave do recurso. Falhou: null (só perde a dica).
   */
  private async listDeployments(): Promise<string[] | null> {
    try {
      const response = await fetch(
        `${this.endpoint}/openai/deployments?api-version=2022-12-01`,
        {
          headers: { 'api-key': this.apiKey },
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (!response.ok) return null;
      const body = (await response.json()) as {
        data?: { id?: string; model?: string }[];
      };
      return (body.data ?? [])
        .filter((item) => item.id)
        .map((item) => (item.model ? `${item.id} (${item.model})` : item.id!));
    } catch {
      return null;
    }
  }
}

/** Resposta do POST /chat/completions (só os campos que usamos). */
interface ChatCompletion {
  choices?: { message?: { content?: string | null }; finish_reason?: string | null }[];
}

/**
 * OpenAI, Azure, Gemini, DeepSeek, Mistral e OpenRouter: todos aceitam o formato Chat
 * Completions. Usa o fetch do Node (sem SDK extra): muda o baseUrl e o cabeçalho da chave.
 */
class OpenAiCompatibleChatClient implements ChatClient {
  constructor(
    private readonly provider: AiProvider,
    private readonly baseUrl: string,
    private readonly authHeaders: Record<string, string>,
  ) {}

  async complete(request: ChatRequest): Promise<ChatReply> {
    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...this.authHeaders },
      body: JSON.stringify(this.bodyFor(request)),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new AiHttpError(response.status, await errorMessageOf(response));
    }

    const data = (await response.json()) as ChatCompletion;
    const choice = data.choices?.[0];
    const stopReason = choice?.finish_reason ?? 'unknown';
    return {
      text: choice?.message?.content ?? '',
      finished: stopReason === 'stop',
      stopReason,
    };
  }

  /**
   * Modelos que "pensam" antes de responder (GPT-5, o3, Gemini 2.5+) gastam tokens no
   * raciocínio: o limite é folgado para a frase não ser cortada.
   */
  private bodyFor(request: ChatRequest): Record<string, unknown> {
    const body: Record<string, unknown> = {
      model: request.model,
      messages: [
        { role: 'system', content: request.system },
        { role: 'user', content: request.prompt },
      ],
    };
    if (this.provider === 'openai') {
      // A OpenAI recusa max_tokens nos modelos de raciocínio; max_completion_tokens vale para todos.
      body.max_completion_tokens = 4000;
      if (/^(gpt-5|o\d)/.test(request.model)) body.reasoning_effort = request.effort;
    } else if (this.provider === 'azure') {
      // No Azure o "model" é o nome da implantação, que pode ser qualquer um: não dá para
      // saber se o modelo raciocina, então reasoning_effort fica de fora (vale o padrão dele).
      body.max_completion_tokens = 4000;
    } else {
      body.max_tokens = 4000;
    }
    return body;
  }
}

/** Os provedores devolvem o erro em formatos parecidos: { error: { message } }, { message }... */
async function errorMessageOf(response: Response): Promise<string> {
  const raw = await response.text().catch(() => '');
  try {
    const parsed: unknown = JSON.parse(raw);
    const body: unknown = Array.isArray(parsed) ? parsed[0] : parsed;
    const message = findMessage(body);
    if (message) return `${response.status} ${message}`;
  } catch {
    // Não era JSON: usa o texto cru.
  }
  return `${response.status} ${raw.slice(0, 300) || response.statusText}`;
}

function findMessage(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const record = body as Record<string, unknown>;
  if (typeof record.message === 'string') return record.message;
  if (typeof record.error === 'string') return record.error;
  return findMessage(record.error);
}
