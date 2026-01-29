/**
 * TDD 实现代码生成 Prompt
 */
export function buildImplementationPrompt(vars: {
    testFilePath: string;
    testContent: string;
    codebaseContext: string;
}): { system: string; user: string } {
    const { testFilePath, testContent, codebaseContext } = vars;
    return {
        system: '你是一个专业的开发工程师，精通 TypeScript 和 TDD。只返回 JSON，不要其他内容。',
        user: `你是一个专业的开发工程师。根据测试用例和现有代码库，使用 TDD 方法编写代码。

测试文件 (${testFilePath}):
\`\`\`typescript
${testContent}
\`\`\`

现有代码库:
${codebaseContext}

要求:
1. 代码必须通过所有测试
2. 遵循 SOLID 原则
3. 代码简洁、可读
4. 使用 TypeScript
5. 添加必要的注释和类型定义
6. 保持与现有代码风格一致
7. 如果现有代码中已有相关功能，在其基础上扩展
8. 如果是新功能，遵循现有的项目结构

请返回 JSON 格式:
{
  "filename": "component.ts",
  "content": "实现代码内容"
}

重要: 只返回 JSON 对象，不要包含任何其他文本或代码块标记。filename 使用相对路径如 src/xxx.ts，不要使用绝对路径。`
    };
}
