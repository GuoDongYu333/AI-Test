/**
 * LLM 调用：LangChain ChatOpenAI 实现
 */
import { ChatOpenAI } from '@langchain/openai';
import { HumanMessage, SystemMessage, AIMessage } from '@langchain/core/messages';
import type { ILlmClient, LlmChatRequest, LlmChatResponse } from './llmClient.types';
import { ConfigService } from '../../services/configService';
import { formatSize, logAICall, logBeforeAfter, estimateTokens } from '../utils/textSize';
import { Logger } from '../utils/logger';

const logger = Logger.getInstance().module('LangChainLlmClient');

function toLangChainMessages(req: LlmChatRequest): (SystemMessage | HumanMessage | AIMessage)[] {
    const out: (SystemMessage | HumanMessage | AIMessage)[] = [];
    if (req.systemPrompt) {
        out.push(new SystemMessage(req.systemPrompt));
    }
    if (req.history?.length) {
        for (const m of req.history) {
            if (m.role === 'system') out.push(new SystemMessage(m.content));
            else if (m.role === 'assistant') out.push(new AIMessage(m.content));
            else out.push(new HumanMessage(m.content));
        }
    }
    out.push(new HumanMessage(req.message));
    return out;
}

function buildConfig(apiKey?: string, baseURL?: string, model?: string) {
    const key = apiKey || ConfigService.getApiKey();
    const url = baseURL || ConfigService.getBaseURL();
    const name = model || 'gpt-4';
    const c: Record<string, unknown> = {
        apiKey: key,
        model: name,
        temperature: 0.7,
        maxTokens: 2000,
        streaming: true
    };
    if (url && url !== 'https://api.openai.com/v1') {
        (c as any).configuration = { baseURL: url };
    }
    return { key, url, name, c };
}

export class LangChainLlmClient implements ILlmClient {
    private model: ChatOpenAI | null = null;

    private getModel(req: LlmChatRequest): ChatOpenAI {
        const { key, c } = buildConfig(req.apiKey, req.baseURL, req.model);
        if (!key) {
            throw new Error('API Key 未配置，请先在设置中配置 API Key');
        }
        this.model = new ChatOpenAI(c as any);
        return this.model;
    }

    async chat(req: LlmChatRequest): Promise<LlmChatResponse> {
        try {
            const model = this.getModel(req);
            const messages = toLangChainMessages(req);
            
            // 计算输入大小
            const systemPrompt = req.systemPrompt || '';
            const userMessage = req.message || '';
            const historyText = req.history?.map(h => h.content).join('\n') || '';
            const totalInput = systemPrompt + '\n' + historyText + '\n' + userMessage;
            
            logger.info('LLM 调用');
            logAICall('llm', req.model || 'unknown', totalInput, false);
            logger.info(`   System Prompt: ${systemPrompt.length} 字符`);
            logger.info(`   History: ${historyText.length} 字符 (${req.history?.length || 0} 条消息)`);
            logger.info(`   User Message: ${userMessage.length} 字符`);
            if (userMessage.length > 200) {
                logger.info(`   User 预览: ${userMessage.substring(0, 200)}...`);
            }
            
            const res = await model.invoke(messages);
            const text = (res.content as string) || '';
            
            logBeforeAfter('LLM 调用', totalInput, text, `输入 → 响应`);
            return { message: text };
        } catch (e: any) {
            let err = '调用 AI 服务失败';
            if (e?.status === 401 || String(e?.message || '').includes('401')) err = 'API Key 无效，请检查配置';
            else if (e?.status === 429 || String(e?.message || '').includes('429')) err = 'API 调用频率超限，请稍后再试';
            else if (e?.code === 'ENOTFOUND' || e?.code === 'ECONNREFUSED') err = '网络连接失败，请检查 Base URL 配置';
            else if (e?.message) err = e.message;
            return { message: '', error: err };
        }
    }

    async chatStream(req: LlmChatRequest, onChunk: (chunk: string) => void): Promise<void> {
        const model = this.getModel(req);
        const messages = toLangChainMessages(req);
        const stream = await model.stream(messages);
        for await (const chunk of stream) {
            let content = '';
            if (typeof chunk.content === 'string') content = chunk.content;
            else if (Array.isArray(chunk.content)) {
                content = (chunk.content as any[]).map(c => (typeof c === 'string' ? c : (c?.text || ''))).join('');
            }
            if (content) onChunk(content);
        }
    }
}
