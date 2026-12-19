import { ApiError } from '../errors/ApiError.js';

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiProvider {
  generate(messages: AiChatMessage[]): Promise<string>;
  generateJson?(messages: AiChatMessage[]): Promise<string>;
  name: string;
}

export interface AiProviderConfig {
  apiKey?: string;
  apiUrl?: string;
  model?: string;
  timeoutMs?: number;
}

export function createOpenAiCompatibleProvider(config: AiProviderConfig): AiProvider | null {
  if (!config.apiKey) return null;

  const apiUrl = (config.apiUrl ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = config.model ?? 'gpt-4o-mini';

  async function generate(messages: AiChatMessage[], jsonMode: boolean): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.timeoutMs ?? 30000);
    try {
      const response = await fetch(`${apiUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model,
          messages,
          ...(jsonMode ? { response_format: { type: 'json_object' } } : {})
        }),
        signal: controller.signal
      });

      const payload = await response.json() as {
        error?: { message?: string };
        choices?: Array<{ message?: { content?: string } }>;
      };
      if (!response.ok) {
        throw new ApiError(502, payload.error?.message
          ? `Falha no provedor de IA: ${payload.error.message}`
          : 'Falha ao consultar o provedor de IA.');
      }

      const content = payload.choices?.[0]?.message?.content?.trim();
      if (!content) throw new ApiError(502, 'O provedor de IA retornou uma resposta vazia.');
      return content;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ApiError(504, 'O provedor de IA excedeu o tempo limite.');
      }
      throw new ApiError(502, 'Não foi possível conectar ao provedor de IA.');
    } finally {
      clearTimeout(timeout);
    }
  }

  return {
    name: 'OpenAI-compatible',
    generate: (messages) => generate(messages, false),
    generateJson: (messages) => generate(messages, true)
  };
}
