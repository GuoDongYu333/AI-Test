/**
 * 向量库：内存实现（LangChain Embeddings + 自实现检索）
 */
import { OpenAIEmbeddings } from '@langchain/openai';
import { ConfigService } from '../../services/configService';
import { formatSize, logAICall, logBeforeAfter } from '../utils/textSize';
import { Logger } from '../utils/logger';
import type {
    IVectorStore,
    VectorDocMetadata,
    VectorDocument,
    VectorStoreOptions
} from './vectorStore.types';

const logger = Logger.getInstance().module('MemoryVectorStore');

interface Stored {
    embedding: number[];
    metadata: VectorDocMetadata;
}

/**
 * Embedding 配置（固定）
 * 按需求：构建向量库/检索一律使用通义千问 DashScope 的 text-embedding-v4
 */
const FIXED_EMBEDDING_BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const FIXED_EMBEDDING_API_KEY = 'sk-58417511c6fa4cf78341d3a6e6ecbec0';
const FIXED_EMBEDDING_MODEL = 'text-embedding-v4';

function getEmbeddingModels(): string[] {
    return [FIXED_EMBEDDING_MODEL];
}

function createEmbeddings(opts?: VectorStoreOptions): OpenAIEmbeddings {
    // 固定走 DashScope embedding（不使用用户配置，避免“走错 baseURL / apiKey”）
    const apiKey = FIXED_EMBEDDING_API_KEY;
    const baseURL = FIXED_EMBEDDING_BASE_URL;
    const model = FIXED_EMBEDDING_MODEL;
    
    const c: Record<string, unknown> = { apiKey, model };
    (c as any).configuration = { baseURL };
    return new OpenAIEmbeddings(c as any);
}

export class MemoryVectorStore implements IVectorStore {
    private defaultEmbeddings: OpenAIEmbeddings;
    private store: Stored[] = [];

    constructor() {
        this.defaultEmbeddings = createEmbeddings();
    }

    async build(docs: VectorDocument[], options?: VectorStoreOptions): Promise<void> {
        this.store = [];
        if (!docs.length) return;
        
        // DashScope 限制：单次批量最多 10 个文本（text-embedding-v4）
        const batchSize = 10;
        try {
            const embeddings = createEmbeddings(options);
            const texts = docs.map(d => d.text);
            const totalText = texts.join('\n');

            const allVectors: number[][] = [];
            const totalBatches = Math.ceil(texts.length / batchSize);
            for (let i = 0; i < texts.length; i += batchSize) {
                const batch = texts.slice(i, i + batchSize);
                const batchText = batch.join('\n');

                logger.info(`批次 ${Math.floor(i / batchSize) + 1}/${totalBatches}，${batch.length} 个文本`);
                logAICall('embedding', FIXED_EMBEDDING_MODEL, batchText, false);

                const batchVectors = await embeddings.embedDocuments(batch);
                allVectors.push(...batchVectors);
            }

            this.store = allVectors.map((vec, i) => ({ embedding: vec, metadata: docs[i].metadata }));
            logBeforeAfter(
                'Embedding 向量构建',
                totalText,
                totalText,
                `未压缩，${docs.length} 个文档，分 ${totalBatches} 批提交`
            );
            return;
        } catch (e: any) {
            logger.error('向量构建失败，将降级为无向量检索模式', e);
            return;
        }
    }

    async search(query: string, k: number = 10, options?: VectorStoreOptions): Promise<VectorDocMetadata[]> {
        if (!this.store.length) return [];
        try {
            const embeddings = createEmbeddings(options);
            logger.info('向量检索');
            logAICall('embedding', FIXED_EMBEDDING_MODEL, query, false);
            const [qv] = await embeddings.embedDocuments([query]);
            const scored = this.store.map(s => ({
                score: this.cosineSim(qv, s.embedding),
                metadata: s.metadata
            }));
            scored.sort((a, b) => b.score - a.score);
            const result = scored.slice(0, k).map(x => x.metadata);
            logBeforeAfter('Embedding 检索查询', query, query, `未压缩，返回 Top-${result.length} 条`);
            return result;
        } catch (e: any) {
            logger.error('向量检索失败', e);
            return [];
        }
    }

    private cosineSim(a: number[], b: number[]): number {
        if (a.length !== b.length || !a.length) return 0;
        let dot = 0, na = 0, nb = 0;
        for (let i = 0; i < a.length; i++) {
            dot += a[i] * b[i];
            na += a[i] * a[i];
            nb += b[i] * b[i];
        }
        return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
    }
}
