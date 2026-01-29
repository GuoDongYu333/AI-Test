/**
 * AI 服务：对 core/llm 的薄封装，兼容现有 ChatRequest/ChatResponse
 */
import { LangChainLlmClient } from '../core/llm';
import type { ChatMessage, ChatRequest, ChatResponse } from '../types/chat';

function toLlmHistory(history?: ChatMessage[]): { role: 'user' | 'assistant' | 'system'; content: string }[] | undefined {
    if (!history?.length) return undefined;
    const allowed = new Set(['user', 'assistant', 'system']);
    const out = history
        .filter(m => allowed.has(m.role))
        .map(m => ({ role: m.role as 'user' | 'assistant' | 'system', content: m.content }));
    return out.length ? out : undefined;
}

export class AIService {
    private llm = new LangChainLlmClient();

    async chat(req: ChatRequest): Promise<ChatResponse> {
        const res = await this.llm.chat({
            message: req.message,
            model: req.model,
            systemPrompt: req.prompt || undefined,
            history: toLlmHistory(req.history),
            apiKey: req.apiKey,
            baseURL: req.baseURL,
            tools: req.tools
        });
        return { message: res.message, error: res.error };
    }

    async chatStream(req: ChatRequest, onChunk: (chunk: string) => void): Promise<void> {
        await this.llm.chatStream(
            {
                message: req.message,
                model: req.model,
                systemPrompt: req.prompt || undefined,
                history: toLlmHistory(req.history),
                apiKey: req.apiKey,
                baseURL: req.baseURL,
                tools: req.tools
            },
            onChunk
        );
    }
}
