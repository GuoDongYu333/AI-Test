/**
 * 聊天相关类型定义
 */

export interface ChatMessage {
    role: 'user' | 'assistant' | 'system' | 'tool';
    content: string;
    tool_calls?: any[];
    tool_call_id?: string;
    name?: string;
}

export interface ChatRequest {
    message: string;
    model: string;
    prompt: string;
    history?: ChatMessage[];
    apiKey?: string;
    baseURL?: string;
    tools?: any[];
}

export interface ChatResponse {
    message: string;
    error?: string;
    toolCalls?: any[];
}

export interface AIConfig {
    apiKey: string;
    baseURL: string;
    model: string;
}
