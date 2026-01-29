/**
 * 代码验证 Prompt
 */
export function buildVerifyPrompt(vars: {
    prdJson: string;
    implementationText: string;
}): { system: string; user: string } {
    const { prdJson, implementationText } = vars;
    return {
        system: '你是一个专业的代码审查专家。只返回 JSON，不要其他内容。',
        user: `你是一个代码审查专家。请验证以下代码是否符合 PRD 要求。

PRD:
${prdJson}

实现代码:
${implementationText}

请检查:
1. 是否实现了所有 PRD 要求的功能
2. 代码质量如何
3. 是否有潜在的 bug
4. 是否有改进空间

请返回 JSON 格式:
{
  "passed": true,
  "issues": ["问题1", "问题2"],
  "suggestions": ["建议1", "建议2"],
  "coverage": 95
}

重要: 只返回 JSON 对象，不要包含任何其他文本。`
    };
}
