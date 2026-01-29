/**
 * LLM 调用层抽象类型
 */

export interface LlmChatRequest {
    message: string;
    model: string;
    systemPrompt?: string;
    history?: { role: 'user' | 'assistant' | 'system'; content: string }[];
    apiKey?: string;
    baseURL?: string;
    tools?: unknown[];
}

export interface LlmChatResponse {
    message: string;
    error?: string;
}

/**
 * LLM 客户端抽象，便于切换实现（LangChain / 原生 OpenAI / 其他）
 */
export interface ILlmClient {
    chat(request: LlmChatRequest): Promise<LlmChatResponse>;

    chatStream(
        request: LlmChatRequest,
        onChunk: (chunk: string) => void
    ): Promise<void>;
}
