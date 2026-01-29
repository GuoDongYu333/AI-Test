/**
 * 代码库语义检索（选文件） Prompt
 */
export function buildCodebaseSearchPrompt(vars: {
    prdText: string;
    filesDescription: string;
    maxRelevant: number;
}): { system: string; user: string } {
    const { prdText, filesDescription, maxRelevant } = vars;
    return {
        system: '你是一个严谨的代码检索助手，只返回严格的 JSON。',
        user: `你是一个前端架构师，负责在一个现有项目中定位最相关的页面/组件/模块文件。

下面是本次 PRD 的关键信息：
${prdText}

下面是项目中扫描到的代码文件列表（相对路径 + 简要摘要 + 类型）：
${filesDescription}

请你基于 PRD 和文件摘要，选出「最有可能需要修改或新增逻辑」的文件（最多 ${maxRelevant} 个）。

选择规则（必须严格遵守）：
1. 如果摘要中包含 TYPE: page，且路径或目录名称与 PRD 中提到的页面名称/业务高度相关，则优先选择这些文件
2. 如果 PRD 中提到了"页面"、"详情页"、"列表页"、"课程页面"等词语，优先选择 PATH 中带有相似词的页面文件（如 course、detail、list、page 等）
3. 只有在没有合适页面文件时，才选择 TYPE: component 或其他类型的文件
4. 避免选择明显是工具、类型或与 PRD 无关的文件（例如 utils、types、config 等），除非 PRD 明确是改这些文件
5. 按相关性从高到低排序返回文件

请严格按照下面的 JSON 结构返回结果：
{
  "files": [
    {
      "path": "src/pages/CourseDetail/index.vue",
      "reason": "文件名和摘要都表明这是课程详情页，最符合 PRD 中的"课程页面""
    }
  ]
}

要求：
- 只返回 JSON，不要任何解释、不要代码块标记
- path 必须使用上面列表中的 relativePath 原样返回
- 最多返回 ${maxRelevant} 个文件；如果判断不出，就返回一个空数组 []`
    };
}
