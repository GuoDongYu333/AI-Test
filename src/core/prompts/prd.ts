/**
 * PRD 解析 Prompt
 */
export function buildPrdPrompt(prdText: string): { system: string; user: string } {
    return {
        system: '你是一个专业的产品需求分析专家。只返回 JSON，不要其他内容。',
        user: `你是一个产品需求分析专家。请分析以下 PRD 文档，提取关键信息。

PRD 内容:
${prdText}

请以 JSON 格式返回，包含以下字段:
{
  "title": "功能标题",
  "description": "功能描述",
  "features": ["功能点1", "功能点2"],
  "requirements": ["需求1", "需求2"],
  "acceptanceCriteria": ["验收标准1", "验收标准2"]
}

重要: 只返回 JSON 对象，不要包含任何其他文本、解释或代码块标记。`
    };
}
