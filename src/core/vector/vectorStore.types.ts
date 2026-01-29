/**
 * 向量库抽象类型，便于切换实现（内存 / pgvector / Chroma 等）
 */

export interface VectorDocMetadata {
    path: string;
    summary: string;
    /** chunk 唯一 id，用于回查 IndexedChunk */
    chunkId?: string;
}

export interface VectorDocument {
    id: string;
    text: string;
    metadata: VectorDocMetadata;
}

export interface VectorStoreOptions {
    apiKey?: string;
    baseURL?: string;
    /** 可选：手动指定 embedding 模型名称（覆盖自动选择） */
    embeddingModel?: string;
}

export interface IVectorStore {
    build(docs: VectorDocument[], options?: VectorStoreOptions): Promise<void>;
    search(query: string, k?: number, options?: VectorStoreOptions): Promise<VectorDocMetadata[]>;
}
