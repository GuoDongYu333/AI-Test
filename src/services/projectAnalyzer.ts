/**
 * 项目代码分析与语义检索（code-chunk + 向量检索）
 *
 * 1. buildChunkIndex: 用 code-chunk 按函数/类分块，存储 chunk（含 contextualizedText）
 * 2. findRelevantChunksByPRD: 用 embedding 计算 PRD 与各 chunk 相似度，返回 Top-K
 * 3. buildContextFromRelevantChunks: 直接拼接选中 chunk 的 contextualizedText
 */

import * as fs from 'fs';
import * as path from 'path';
import { AIService } from './aiService';
import { MemoryVectorStore } from '../core/vector';
import type { VectorDocument, VectorStoreOptions } from '../core/vector';
import { PRDContent } from '../types/workflow';
import { formatSize, logBeforeAfter } from '../core/utils/textSize';
import { Logger } from '../core/utils/logger';
import { buildImpactAnalysisPrompt } from '../core/prompts/impactAnalysis';
import { extractJSON } from '../core/utils/jsonExtractor';

const logger = Logger.getInstance().module('ProjectAnalyzer');

const MAX_CONTEXT_SIZE = 30_000;
const MAX_DEPTH = 3;
const SKIP_DIRS = ['node_modules', 'dist', 'build', 'out', '.git'];
const SUPPORTED_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.vue'];
const MAX_INDEX_FILES = 200;
const MAX_CHUNK_SIZE = 1500;
const TOP_K_CHUNKS = 24;

/** code-chunk 支持的语言（不含 .vue） */
const CHUNKABLE_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs'];

export interface IndexedChunk {
    id: string;
    relativePath: string;
    chunkIndex: number;
    contextualizedText: string;
    typeHint: 'page' | 'router' | 'component' | 'other';
}

export interface ProjectChunkIndex {
    projectPath: string;
    /** 所有按函数/类分好的代码块 */
    chunks: IndexedChunk[];
    /** 文件级依赖图：from -> toList（相对路径） */
    fileDeps?: Record<string, string[]>;
    /** 反向依赖图：to -> fromList（相对路径） */
    reverseFileDeps?: Record<string, string[]>;
}

export interface RelevantChunk {
    chunkId: string;
    path: string;
}

/** 影响范围：精确定位 PRD 要改的具体位置 */
export interface ImpactScope {
    impactPoints: Array<{
        filePath: string;      // 文件路径（相对路径）
        target: string;         // 函数名/类名/导出名
        type: 'function' | 'class' | 'interface' | 'type' | 'module' | 'component';
        reason: string;        // 为什么要改这个位置
    }>;
}

/** 兼容旧调用方：仍导出 ProjectIndex / RelevantFile，实际为 chunk 体系的别名或适配 */
export type ProjectIndex = ProjectChunkIndex;
export type RelevantFile = RelevantChunk;

function typeHintFromPath(relativePath: string): IndexedChunk['typeHint'] {
    const lower = relativePath.toLowerCase().replace(/\\/g, '/');
    if (lower.includes('/pages/') || lower.includes('/views/') || /page|screen/.test(lower)) return 'page';
    if (lower.includes('router') || lower.includes('route')) return 'router';
    if (lower.includes('/components/')) return 'component';
    return 'other';
}

export class ProjectAnalyzer {
    private aiService: AIService;
    private vectorStore: MemoryVectorStore;

    constructor(aiService: AIService) {
        this.aiService = aiService;
        this.vectorStore = new MemoryVectorStore();
    }

    /**
     * 扫描项目，用 code-chunk 按函数/类分块，建立 chunk 索引
     */
    async buildChunkIndex(projectPath: string): Promise<ProjectChunkIndex> {
        const srcPath = path.join(projectPath, 'src');
        const fileList: { filepath: string; code: string; relativePath: string }[] = [];
        const fileDeps: Map<string, Set<string>> = new Map();
        const reverseFileDeps: Map<string, Set<string>> = new Map();

        const readDir = (dir: string, depth: number = 0) => {
            if (depth > MAX_DEPTH) return;
            if (!fs.existsSync(dir)) return;

            const items = fs.readdirSync(dir);
            for (const item of items) {
                const fullPath = path.join(dir, item);
                const stat = fs.statSync(fullPath);

                if (stat.isDirectory()) {
                    if (!SKIP_DIRS.includes(item)) readDir(fullPath, depth + 1);
                    continue;
                }
                if (!stat.isFile()) continue;

                const ext = path.extname(item);
                if (!SUPPORTED_EXTS.includes(ext)) continue;
                if (fileList.length >= MAX_INDEX_FILES) return;

                try {
                    const code = fs.readFileSync(fullPath, 'utf8');
                    if (!code.trim()) continue;
                    const relativePath = path.relative(projectPath, fullPath).replace(/\\/g, '/');
                    fileList.push({ filepath: relativePath, code, relativePath });
                    // 预先初始化依赖映射
                    if (!fileDeps.has(relativePath)) fileDeps.set(relativePath, new Set());
                    if (!reverseFileDeps.has(relativePath)) reverseFileDeps.set(relativePath, new Set());

                    // 粗略解析 import/require，构建文件级依赖关系
                    try {
                        const dir = path.dirname(relativePath);
                        const importRegex = /import\s+[^'"]*['"]([^'"]+)['"]/g;
                        const requireRegex = /require\(\s*['"]([^'"]+)['"]\s*\)/g;
                        const relDeps = fileDeps.get(relativePath)!;

                        const collect = (regex: RegExp) => {
                            let m: RegExpExecArray | null;
                            while ((m = regex.exec(code)) !== null) {
                                const spec = m[1];
                                // 只处理相对路径或 src/ 前缀，其他包名忽略
                                if (!spec || (!spec.startsWith('.') && !spec.startsWith('src/'))) continue;
                                let depPath = spec;
                                if (spec.startsWith('.')) {
                                    const abs = path.join(projectPath, dir, spec);
                                    // 还原成相对项目根的路径
                                    depPath = path
                                        .relative(projectPath, abs)
                                        .replace(/\\/g, '/')
                                        // 去掉可能的扩展名（由后续 buildChunkIndex 再匹配具体文件）
                                        .replace(/\.(ts|tsx|js|jsx|mjs|cjs|mts|cts|vue)$/, '');
                                }
                                relDeps.add(depPath);
                            }
                        };

                        collect(importRegex);
                        collect(requireRegex);
                    } catch (e) {
                        logger.warn('解析文件依赖失败（忽略）', relativePath, e);
                    }
                } catch (e) {
                    logger.error('读取文件失败（索引）', e, fullPath);
                }
            }
        };

        readDir(srcPath);

        const chunks: IndexedChunk[] = [];
        const batchInput = fileList.map(f => ({ filepath: f.relativePath, code: f.code }));

        if (batchInput.length === 0) {
            return { projectPath, chunks };
        }

        const runChunk = async () => {
            const supported = batchInput.filter(f =>
                CHUNKABLE_EXTS.some(e => f.filepath.toLowerCase().endsWith(e))
            );
            const vueOnly = batchInput.filter(f =>
                f.filepath.toLowerCase().endsWith('.vue')
            );

            type BatchItem = { filepath: string; chunks?: Array<{ contextualizedText?: string; text?: string }> | null; error?: unknown };
            let results: BatchItem[] = [];
            if (supported.length) {
                // 使用 new Function 执行 import()，避免 tsc 将 ESM 转为 require；code-chunk 仅 ESM，无 require 入口
                const dynamicImport = new Function('return (s) => import(s)')() as (s: string) => Promise<{ chunkBatch: (files: unknown[], opts?: unknown) => Promise<BatchItem[]> }>;
                const { chunkBatch } = await dynamicImport('code-chunk');
                results = await chunkBatch(supported, {
                    maxChunkSize: MAX_CHUNK_SIZE,
                    contextMode: 'full',
                    siblingDetail: 'signatures',
                    concurrency: 8
                });
            }

            for (const r of results) {
                if (r.error || !r.chunks) {
                    logger.warn('code-chunk 失败', r.error, r.filepath);
                    continue;
                }
                const rel = r.filepath.replace(/\\/g, '/');
                const hint = typeHintFromPath(rel);
                for (let i = 0; i < r.chunks.length; i++) {
                    const c = r.chunks[i];
                    const contextualizedText =
                        (typeof (c as any).contextualizedText === 'string'
                            ? (c as any).contextualizedText
                            : (c as any).text) || '';
                    const id = `${rel}::${i}`;
                    chunks.push({
                        id,
                        relativePath: rel,
                        chunkIndex: i,
                        contextualizedText,
                        typeHint: hint
                    });
                }
            }

            for (const v of vueOnly) {
                const rel = v.filepath.replace(/\\/g, '/');
                const hint = typeHintFromPath(rel);
                const cap = 8_000;
                const slice = v.code.length > cap ? v.code.slice(0, cap) + '\n\n// ...' : v.code;
                const contextualizedText = `# ${rel}\n# TYPE: ${hint}\n\n${slice}`;
                chunks.push({
                    id: `${rel}::0`,
                    relativePath: rel,
                    chunkIndex: 0,
                    contextualizedText,
                    typeHint: hint
                });
            }
        };

        await runChunk();

        // 将依赖表中的去扩展名路径，与实际文件相互对齐，补全缺失的后缀
        const existingFiles = new Set(fileList.map(f => f.relativePath));
        const normalizeDepPath = (p: string): string | null => {
            if (existingFiles.has(p)) return p;
            // 尝试补充常见扩展名
            const exts = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.vue'];
            for (const ext of exts) {
                const candidate = `${p}${ext}`;
                if (existingFiles.has(candidate)) return candidate;
            }
            return null;
        };

        const fileDepsObj: Record<string, string[]> = {};
        const reverseFileDepsObj: Record<string, string[]> = {};
        for (const [from, set] of fileDeps.entries()) {
            const resolved: string[] = [];
            for (const raw of set) {
                const norm = normalizeDepPath(raw);
                if (!norm) continue;
                resolved.push(norm);
                if (!reverseFileDeps.has(norm)) reverseFileDeps.set(norm, new Set());
                reverseFileDeps.get(norm)!.add(from);
            }
            if (resolved.length) {
                fileDepsObj[from] = Array.from(new Set(resolved));
            }
        }
        for (const [to, set] of reverseFileDeps.entries()) {
            if (set.size) {
                reverseFileDepsObj[to] = Array.from(set);
            }
        }

        const rawJoined = fileList.map(f => f.code).join('\n');
        const afterJoined = chunks.map(c => c.contextualizedText).join('\n');
        if (rawJoined.length || afterJoined.length) {
            logBeforeAfter(
                '第1层: code-chunk 分块',
                rawJoined || ' ',
                afterJoined || ' ',
                `文件 ${fileList.length} 个 → chunk ${chunks.length} 个`
            );
        }

        return { projectPath, chunks, fileDeps: fileDepsObj, reverseFileDeps: reverseFileDepsObj };
    }

    /**
     * 兼容旧 API：buildIndex 改为异步，返回 chunk 索引
     */
    async buildIndex(projectPath: string): Promise<ProjectChunkIndex> {
        return this.buildChunkIndex(projectPath);
    }

    /**
     * 基于 PRD 用 embedding 检索 Top-K 相关 chunk
     */
    async findRelevantChunksByPRD(
        prd: PRDContent,
        index: ProjectChunkIndex,
        options?: { apiKey?: string; baseURL?: string }
    ): Promise<RelevantChunk[]> {
        if (!index.chunks.length) return [];

        const vectorOpts: VectorStoreOptions = {
            apiKey: options?.apiKey,
            baseURL: options?.baseURL
        };

        const docs: VectorDocument[] = index.chunks.map(c => ({
            id: c.id,
            text: c.contextualizedText,
            metadata: {
                path: c.relativePath,
                summary: `chunk ${c.chunkIndex}`,
                chunkId: c.id
            }
        }));

        await this.vectorStore.build(docs, vectorOpts);

        const prdText = [
            prd.title && `标题: ${prd.title}`,
            prd.description && `描述: ${prd.description}`,
            prd.features?.length ? `功能点: ${prd.features.join('；')}` : '',
            prd.requirements?.length ? `需求: ${prd.requirements.join('；')}` : ''
        ]
            .filter(Boolean)
            .join('\n');

        const meta = await this.vectorStore.search(prdText, TOP_K_CHUNKS, vectorOpts);
        const relevant = meta
            .filter(m => m.chunkId)
            .map(m => ({ chunkId: m.chunkId!, path: m.path }));

        const idToChunk = new Map(index.chunks.map(c => [c.id, c]));
        const beforeAll = index.chunks.map(c => c.contextualizedText).join('\n');
        const chosenChunks = relevant.map(r => idToChunk.get(r.chunkId)).filter(Boolean) as IndexedChunk[];
        const afterTopK = chosenChunks.map(c => c.contextualizedText).join('\n');
        if (beforeAll.length || afterTopK.length) {
            logBeforeAfter(
                '第2层: 向量检索 Top-K',
                beforeAll || ' ',
                afterTopK || ' ',
                `chunk ${index.chunks.length} 个 → Top-${chosenChunks.length} 个`
            );
        }

        return relevant;
    }

    /**
     * 影响分析：基于 PRD 和 seed chunks，精确定位要改的具体位置
     * 这是三层架构的第2层，在语义检索（粗粒度）和依赖扩展之间
     */
    async analyzeImpactScope(
        prd: PRDContent,
        seedChunks: RelevantChunk[],
        index: ProjectChunkIndex,
        options?: { apiKey?: string; baseURL?: string; model?: string }
    ): Promise<ImpactScope> {
        if (!seedChunks.length) {
            logger.warn('影响分析：seed chunks 为空，返回空结果');
            return { impactPoints: [] };
        }

        logger.info(`开始影响分析：seed chunks=${seedChunks.length}`);

        try {
            // 1. 提取 seed chunks 对应的代码内容
            const idToChunk = new Map(index.chunks.map(c => [c.id, c]));
            const seedCodeBlocks: string[] = [];
            const seenFiles = new Set<string>();

            for (const seed of seedChunks) {
                const chunk = idToChunk.get(seed.chunkId);
                if (!chunk) continue;

                // 每个文件只取一次，避免重复
                if (!seenFiles.has(chunk.relativePath)) {
                    seenFiles.add(chunk.relativePath);
                    seedCodeBlocks.push(
                        `// --- ${chunk.relativePath} ---\n${chunk.contextualizedText}`
                    );
                }
            }

            if (!seedCodeBlocks.length) {
                logger.warn('影响分析：无法提取代码内容');
                return { impactPoints: [] };
            }

            const seedCodeContext = seedCodeBlocks.join('\n\n---\n\n');
            const prdJson = JSON.stringify(prd, null, 2);

            // 2. 构建 prompt 并调用 LLM
            const { system, user } = buildImpactAnalysisPrompt({
                prdJson,
                seedCodeContext: seedCodeContext.slice(0, 15000) // 限制长度，避免超出 token 限制
            });

            const response = await this.aiService.chat({
                message: user,
                model: options?.model || 'qwen-turbo', // 使用小模型，任务相对简单
                prompt: system,
                apiKey: options?.apiKey,
                baseURL: options?.baseURL
            });

            // 3. 解析 JSON 结果
            try {
                const result = extractJSON(response.message);
                if (!result.impactPoints || !Array.isArray(result.impactPoints)) {
                    throw new Error('JSON 格式不正确：缺少 impactPoints 数组');
                }

                const impactScope: ImpactScope = {
                    impactPoints: result.impactPoints.map((p: any) => ({
                        filePath: p.filePath || '',
                        target: p.target || '',
                        type: p.type || 'module',
                        reason: p.reason || ''
                    })).filter((p: any) => p.filePath && p.target)
                };

                logger.info(`影响分析完成：定位到 ${impactScope.impactPoints.length} 个精确位置`);
                impactScope.impactPoints.forEach(p => {
                    logger.info(`  - ${p.filePath}::${p.target} (${p.type}): ${p.reason}`);
                });

                return impactScope;
            } catch (error) {
                logger.error('影响分析 JSON 解析失败', error, 'AI 响应:', response.message.substring(0, 500));
                // 容错：返回空结果，后续会回退到基于 seed 扩展
                return { impactPoints: [] };
            }
        } catch (error) {
            logger.error('影响分析失败', error);
            // 容错：返回空结果
            return { impactPoints: [] };
        }
    }

    /**
     * 基于影响范围（精确定位）扩展依赖
     * 只扩展 impactPoints 中精确定位的位置的依赖，而不是所有 seed 的依赖
     */
    expandRelevantChunksByImpactScope(
        index: ProjectChunkIndex,
        impactScope: ImpactScope,
        opts?: { maxDepth?: number; maxFiles?: number }
    ): RelevantChunk[] {
        if (!impactScope.impactPoints.length) {
            logger.warn('影响范围为空，无法扩展依赖');
            return [];
        }

        logger.info(`基于影响范围扩展依赖：${impactScope.impactPoints.length} 个精确位置`);

        // 1. 找到 impactPoints 对应的 chunk
        const impactChunks: RelevantChunk[] = [];

        for (const point of impactScope.impactPoints) {
            // 查找该文件中包含 target 的 chunk
            const matchingChunks = index.chunks.filter(c => {
                if (c.relativePath !== point.filePath) return false;
                
                // 如果 type 是 module，包含该文件的所有 chunk
                if (point.type === 'module') return true;
                
                // 否则检查 contextualizedText 是否包含 target
                return c.contextualizedText.includes(point.target);
            });

            if (matchingChunks.length > 0) {
                impactChunks.push(...matchingChunks.map(c => ({
                    chunkId: c.id,
                    path: c.relativePath
                })));
            } else {
                // 如果找不到匹配的 chunk，至少包含该文件的第一个 chunk
                const fileChunks = index.chunks.filter(c => c.relativePath === point.filePath);
                if (fileChunks.length > 0) {
                    impactChunks.push({
                        chunkId: fileChunks[0].id,
                        path: fileChunks[0].relativePath
                    });
                }
            }
        }

        if (!impactChunks.length) {
            logger.warn('无法找到影响范围对应的 chunk');
            return [];
        }

        logger.info(`找到 ${impactChunks.length} 个影响范围对应的 chunk`);

        // 2. 基于这些精确定位的 chunk 扩展依赖
        // 使用更保守的参数，因为起点已经更精确了
        const expanded = this.expandRelevantChunksByDependency(index, impactChunks, {
            maxDepth: opts?.maxDepth ?? 2,
            maxFiles: opts?.maxFiles ?? 50 // 降低 maxFiles，因为起点更精确
        });

        logger.info(`基于影响范围扩展后: ${expanded.length} 个代码块`);
        return expanded;
    }


    /**
     * 基于文件级依赖图，对 Top-K 相关 chunk 做“影响面扩展”
     * 从相关文件出发，沿着依赖图向上/向下各扩散若干层，得到更完整的受影响文件集合，
     * 再将这些文件对应的所有 chunk 一并纳入 context。
     */
    expandRelevantChunksByDependency(
        index: ProjectChunkIndex,
        seed: RelevantChunk[],
        opts?: { maxDepth?: number; maxFiles?: number }
    ): RelevantChunk[] {
        if (!index.fileDeps && !index.reverseFileDeps) {
            return seed;
        }
        const fileDeps = index.fileDeps || {};
        const reverse = index.reverseFileDeps || {};
        const maxDepth = opts?.maxDepth ?? 2;
        const maxFiles = opts?.maxFiles ?? 80;

        const queue: Array<{ path: string; depth: number }> = [];
        const visited = new Set<string>();

        for (const r of seed) {
            if (!visited.has(r.path)) {
                visited.add(r.path);
                queue.push({ path: r.path, depth: 0 });
            }
        }

        while (queue.length > 0 && visited.size < maxFiles) {
            const { path: cur, depth } = queue.shift()!;
            if (depth >= maxDepth) continue;

            const nextPaths = new Set<string>([
                ...(fileDeps[cur] || []),
                ...(reverse[cur] || [])
            ]);
            for (const nxt of nextPaths) {
                if (!visited.has(nxt)) {
                    visited.add(nxt);
                    queue.push({ path: nxt, depth: depth + 1 });
                }
            }
        }

        // 将受影响的文件集合映射回所有对应的 chunk
        const impacted = new Set<string>();
        for (const c of index.chunks) {
            if (visited.has(c.relativePath)) {
                impacted.add(c.id);
            }
        }

        const existed = new Set(seed.map(r => r.chunkId));
        const expanded: RelevantChunk[] = [];
        for (const id of impacted) {
            if (!existed.has(id)) {
                const chunk = index.chunks.find(c => c.id === id);
                if (chunk) {
                    expanded.push({ chunkId: id, path: chunk.relativePath });
                }
            }
        }

        const all = [...seed, ...expanded];
        logger.info(
            `依赖扩展相关代码块: seed=${seed.length}, expanded=${expanded.length}, total=${all.length}, files=${visited.size}`
        );
        return all;
    }

    /**
     * 兼容旧 API
     */
    async findRelevantFilesByPRD(
        prd: PRDContent,
        index: ProjectChunkIndex,
        options?: { apiKey?: string; baseURL?: string; model?: string }
    ): Promise<RelevantChunk[]> {
        return this.findRelevantChunksByPRD(prd, index, options);
    }

    /**
     * 根据选中的 chunk，拼接 contextualizedText 作为代码库上下文
     */
    buildContextFromRelevantChunks(
        index: ProjectChunkIndex,
        relevant: RelevantChunk[]
    ): string {
        if (!index.chunks.length) {
            return '项目中暂无代码文件，将从零开始生成。';
        }

        const idToChunk = new Map(index.chunks.map(c => [c.id, c]));

        let context: string;
        let chosen: IndexedChunk[];

        if (relevant.length > 0) {
            chosen = relevant
                .map(r => idToChunk.get(r.chunkId))
                .filter((c): c is IndexedChunk => !!c);
            context = `现有代码库结构（向量检索 Top-${TOP_K_CHUNKS} 相关代码块）:\n\n`;
            context += `相关代码块:\n${chosen.map(c => `- ${c.relativePath} [${c.chunkIndex}]`).join('\n')}\n\n`;
        } else {
            const pageFirst = [...index.chunks].sort((a, b) => {
                const order = { page: 0, router: 1, component: 2, other: 3 };
                return order[a.typeHint] - order[b.typeHint];
            });
            chosen = pageFirst.slice(0, TOP_K_CHUNKS);
            context = `现有代码库结构（未配置 API Key，使用默认顺序前 ${chosen.length} 个代码块）:\n\n`;
            context += `代码块列表:\n${chosen.map(c => `- ${c.relativePath} [${c.chunkIndex}]`).join('\n')}\n\n`;
        }

        let total = context.length;
        const parts: string[] = [];

        for (const c of chosen) {
            const block = `// --- ${c.relativePath} [chunk ${c.chunkIndex}] ---\n${c.contextualizedText}`;
            if (total + block.length > MAX_CONTEXT_SIZE) break;
            parts.push(block);
            total += block.length;
        }

        context += `主要代码内容:\n\n${parts.join('\n\n---\n\n')}`;
        const beforeTruncate = context;
        if (context.length > MAX_CONTEXT_SIZE) {
            context = context.slice(0, MAX_CONTEXT_SIZE) + '\n\n... (上下文已截断)';
            logBeforeAfter(
                '第3层: 上下文截断',
                beforeTruncate,
                context,
                `已截断 (限制: ${MAX_CONTEXT_SIZE} 字符)`
            );
        } else {
            logBeforeAfter(
                '第3层: 上下文构建',
                beforeTruncate,
                context,
                '未截断'
            );
        }
        return context;
    }

    /**
     * 兼容旧 API
     */
    buildContextFromRelevantFiles(
        index: ProjectChunkIndex,
        relevant: RelevantChunk[]
    ): string {
        return this.buildContextFromRelevantChunks(index, relevant);
    }
}
