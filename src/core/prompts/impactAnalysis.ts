/**
 * 影响分析 Prompt：精确定位 PRD 要改的具体位置
 */
export function buildImpactAnalysisPrompt(vars: {
    prdJson: string;
    seedCodeContext: string;
}): { system: string; user: string } {
    const { prdJson, seedCodeContext } = vars;
    return {
        system: '你是一个专业的代码影响分析专家。基于 PRD 和可能相关的代码文件，精确定位需要修改的具体函数/类/模块。只返回严格的 JSON。',
        user: `你是一个代码影响分析专家。请基于以下 PRD 和可能相关的代码文件，精确定位 PRD 要改的具体位置。

【PRD】（结构化 JSON）:
${prdJson}

【可能相关的代码】（由语义检索找到的 Top-K 相关代码块）:
${seedCodeContext}

请分析并回答：
1. PRD 要改的具体是哪些函数/类/模块？
2. 这些函数/类的完整文件路径和名称是什么？
3. 为什么要改这些位置（简要说明）？

要求：
- 只返回需要修改的位置，不要包含无关的代码
- 如果某个文件中有多个需要修改的位置，请分别列出
- 优先定位核心业务逻辑、API 接口、状态管理、路由配置等关键位置
- 如果无法精确定位到具体函数/类，可以定位到整个文件（type 设为 'module'）

请严格按照下面的 JSON 结构返回结果（不要任何注释、不要 Markdown 代码块标记）:
{
  "impactPoints": [
    {
      "filePath": "src/services/userService.ts",
      "target": "updateUserProfile",
      "type": "function",
      "reason": "需要修改用户资料更新逻辑以支持新字段"
    },
    {
      "filePath": "src/pages/UserProfile.vue",
      "target": "UserProfile",
      "type": "component",
      "reason": "需要更新 UI 以展示新的用户字段"
    }
  ]
}

重要:
- 只返回一个 JSON 对象，不要包含任何其他文本、注释或 Markdown 代码块标记
- filePath 使用相对路径（相对于项目根目录），例如 "src/services/userService.ts"
- target 是函数名/类名/导出名，如果定位到整个文件，target 可以是文件名（不含扩展名）
- type 必须是以下之一：function, class, interface, type, module, component
- reason 简要说明为什么要改这个位置（1-2 句话）`
    };
}
