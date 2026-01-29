/**
 * 从 AI 文本响应中提取 JSON，兼容多种格式
 */
export function extractJSON(text: string): any {
    const t = String(text || '').trim();
    
    // 方法1: 直接解析
    try {
        return JSON.parse(t);
    } catch {
        // ignore
    }
    
    // 方法2: 提取 JSON 代码块
    try {
        const m = t.match(/```json\s*([\s\S]*?)\s*```/);
        if (m) return JSON.parse(m[1]);
    } catch {
        // ignore
    }
    
    // 方法3: 查找第一个 { 到最后一个 }
    try {
        const i = t.indexOf('{');
        const j = t.lastIndexOf('}');
        if (i !== -1 && j > i) {
            const jsonStr = t.slice(i, j + 1);
            return JSON.parse(jsonStr);
        }
    } catch {
        // ignore
    }
    
    // 方法4: 尝试修复常见的截断问题（如果最后一个 } 后面还有内容，可能是被截断了）
    try {
        const i = t.indexOf('{');
        if (i !== -1) {
            // 尝试找到最后一个完整的对象
            let depth = 0;
            let lastValidPos = -1;
            for (let pos = i; pos < t.length; pos++) {
                if (t[pos] === '{') depth++;
                if (t[pos] === '}') {
                    depth--;
                    if (depth === 0) {
                        lastValidPos = pos;
                    }
                }
            }
            if (lastValidPos > i) {
                const jsonStr = t.slice(i, lastValidPos + 1);
                return JSON.parse(jsonStr);
            }
        }
    } catch {
        // ignore
    }
    
    // 方法5: 数组格式
    try {
        const i = t.indexOf('[');
        const j = t.lastIndexOf(']');
        if (i !== -1 && j > i) return JSON.parse(t.slice(i, j + 1));
    } catch {
        // ignore
    }
    
    // 方法6: 作为 JS 对象字面量解析（兼容单引号、尾逗号等）
    try {
        const i = t.indexOf('{');
        const j = t.lastIndexOf('}');
        if (i !== -1 && j > i) {
            const objLiteral = t.slice(i, j + 1);
            // 使用 Function 而不是 eval，稍微安全一些
            // eslint-disable-next-line no-new-func
            const fn = new Function('return (' + objLiteral + ');');
            return fn();
        }
    } catch {
        // ignore
    }
    
    throw new Error('无法从响应中提取有效的 JSON');
}
