/**
 * 文本大小计算工具
 */
import { Logger } from './logger';

const logger = Logger.getInstance().module('TextSize');

/**
 * 估算 token 数量（粗略：中文 1 字 ≈ 1 token，英文 1 词 ≈ 1 token）
 */
export function estimateTokens(text: string): number {
    // 简单估算：中文字符数 + 英文单词数
    const chineseChars = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
    const englishWords = (text.match(/[a-zA-Z]+/g) || []).length;
    // 其他字符（标点、数字等）按 0.5 倍计算
    const otherChars = text.length - chineseChars - (text.match(/[a-zA-Z\s]/g) || []).length;
    return Math.ceil(chineseChars + englishWords + otherChars * 0.5);
}

/**
 * 格式化大小（字符数、token 估算）
 */
export function formatSize(text: string): string {
    const chars = text.length;
    const tokens = estimateTokens(text);
    return `${chars} 字符 / ~${tokens} tokens`;
}

/**
 * 打印 AI 调用日志
 */
export function logAICall(
    type: 'embedding' | 'llm',
    model: string,
    inputText: string,
    compressed: boolean = false,
    compressedText?: string
) {
    const prefix = type === 'embedding' ? '[Embedding]' : '[LLM]';
    const inputSize = inputText.length;
    const inputTokens = estimateTokens(inputText);
    
    if (compressed && compressedText) {
        const compressedSize = compressedText.length;
        const compressedTokens = estimateTokens(compressedText);
        const compressionRatio = ((1 - compressedSize / inputSize) * 100).toFixed(1);
        logger.info(`${prefix} 模型: ${model}`);
        logger.info(`   压缩前: ${formatSize(inputText)} (${inputSize} 字符 / ~${inputTokens} tokens)`);
        logger.info(`   压缩后: ${formatSize(compressedText)} (${compressedSize} 字符 / ~${compressedTokens} tokens)`);
        logger.info(`   已压缩，压缩率: ${compressionRatio}%`);
    } else {
        logger.info(`${prefix} 模型: ${model}`);
        logger.info(`   输入大小: ${formatSize(inputText)} (${inputSize} 字符 / ~${inputTokens} tokens)`);
        logger.info(`   未压缩`);
    }
}

/**
 * 打印「处理前 / 处理后」大小日志
 */
export function logBeforeAfter(
    label: string,
    beforeText: string,
    afterText: string,
    extra?: string
) {
    const beforeChars = beforeText.length;
    const beforeTokens = estimateTokens(beforeText);
    const afterChars = afterText.length;
    const afterTokens = estimateTokens(afterText);
    const ratio = beforeChars > 0 ? ((1 - afterChars / beforeChars) * 100).toFixed(1) : '0';
    logger.info(`[${label}]`);
    logger.info(`   处理前: ${beforeChars} 字符 / ~${beforeTokens} tokens`);
    logger.info(`   处理后: ${afterChars} 字符 / ~${afterTokens} tokens`);
    if (beforeChars !== afterChars) {
        logger.info(`   变化: ${ratio}% ${afterChars < beforeChars ? '减少' : '增加'}`);
    }
    if (extra) logger.info(`   ${extra}`);
}
