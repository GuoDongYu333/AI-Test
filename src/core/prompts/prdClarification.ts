/**
 * PRD 澄清 Prompt：分析 PRD 中的不确定点，生成问题列表
 */
export function buildPrdClarificationPrompt(prdJson: string): { system: string; user: string } {
    return {
        system: '你是一个专业的产品需求分析专家。分析 PRD 中的不确定、模糊或需要澄清的地方，生成问题列表。只返回严格的 JSON。',
        user: `你是一个产品需求分析专家。请仔细分析以下 PRD，识别其中不确定、模糊或需要澄清的地方。

【PRD】（结构化 JSON）:
${prdJson}

请分析并回答：
1. PRD 中哪些地方描述不够清晰或可能产生歧义？
2. 哪些技术细节、业务规则、边界条件没有明确说明？
3. 哪些地方需要用户确认才能准确生成测试？

要求：
- 只列出真正需要澄清的问题，不要列出可以从代码库中推断的信息
- 问题应该具体、可操作，便于用户回答
- 如果 PRD 已经很清晰，可以返回空的问题列表

请严格按照下面的 JSON 结构返回结果（不要任何注释、不要 Markdown 代码块标记）:
{
  "questions": [
    {
      "id": "q1",
      "question": "用户登录时，是否需要支持第三方登录（微信、QQ等）？",
      "category": "功能范围",
      "options": ["仅支持账号密码登录", "支持第三方登录", "两者都支持"]
    },
    {
      "id": "q2",
      "question": "订单支付失败时，是否需要自动重试？如果需要，最多重试几次？",
      "category": "业务规则",
      "options": null
    }
  ]
}

重要:
- 只返回一个 JSON 对象，不要包含任何其他文本、注释或 Markdown 代码块标记
- questions 数组可以为空（如果 PRD 已经很清晰）
- question 字段是问题的完整描述
- category 字段是问题分类（如：功能范围、业务规则、技术细节、边界条件等）
- options 字段是可选的选项列表（如果问题可以用选项回答），如果不需要选项则为 null`
    };
}
