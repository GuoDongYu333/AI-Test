/**
 * Vitest 测试生成 Prompt
 */
export function buildVitestPrompt(vars: {
    title: string;
    description: string;
    features: string[];
    requirements: string[];
    codebaseContext: string;
}): { system: string; user: string } {
    const { title, description, features, requirements, codebaseContext } = vars;
    return {
        system: '你是一个专业的测试工程师，精通 Vitest 和 TDD。只返回 JSON，不要其他内容。',
        user: `你是一个专业的测试工程师。根据 PRD 和现有代码库，生成完整的 Vitest 单元测试。

PRD 信息:
标题: ${title}
描述: ${description}
功能点: ${(features || []).join(', ')}
需求: ${(requirements || []).join(', ')}

现有代码库:
${codebaseContext}

要求:
1. 使用 Vitest 框架
2. 使用 TypeScript
3. **重要：基于影响面生成测试，而不仅仅是改动文件本身**
   - 代码库上下文已包含：直接相关的代码块 + 依赖扩展后的受影响模块（页面/组件/服务/路由等）
   - 必须为这些受影响的关键模块生成测试，确保改动不会破坏现有功能
   - 优先测试：页面/视图层、路由配置、核心服务/API、关键组件
4. 基于现有代码结构生成测试
5. 如果现有代码中已有相关功能，为其生成测试
6. 如果是新功能，生成符合现有代码风格的测试
7. 覆盖所有功能点
8. 包含边界条件和异常情况
9. 使用 describe/it/expect 结构
10. 测试应该是独立的、可重复的
11. **测试分层**：
    - Unit 测试：针对改动模块本身
    - Contract 测试：验证导出函数/返回结构/错误分支（防止破坏调用方）
    - Integration 测试：为关键的上游调用者（页面/服务）生成联动测试（mock 外部 IO）

请返回 JSON 格式:
{
  "files": [
    {
      "filename": "component.test.ts",
      "content": "测试代码内容"
    }
  ]
}

重要: 
- 只返回 JSON 对象，不要包含任何其他文本
- content 字段中的代码要正确转义特殊字符
- 不要使用代码块标记
- 测试文件名要与现有代码文件对应，filename 使用相对路径如 src/xxx.test.ts，不要使用绝对路径`
    };
}
