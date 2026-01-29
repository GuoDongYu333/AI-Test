/**
 * MCP 工具接入桥接：将 MCP 工具转换为 LLM 可用的 tools 格式
 * 当前为占位实现，后续可接入真实 MCP 服务
 */
import type { MCPTool } from '../../types/mcp';

export interface MCPBridgeOptions {
    /** MCP 服务地址或配置，预留 */
    endpoint?: string;
}

/**
 * 将 MCP 工具定义转换为 OpenAI/LangChain 兼容的 tools 数组
 */
function toLlmTools(mcpTools: MCPTool[]): unknown[] {
    return mcpTools.map(t => ({
        type: 'function' as const,
        function: {
            name: t.name,
            description: t.description,
            parameters: t.parameters
        }
    }));
}

export class MCPBridge {
    private options: MCPBridgeOptions;
    private _tools: MCPTool[] = [];

    constructor(options: MCPBridgeOptions = {}) {
        this.options = options;
    }

    /**
     * 注册 MCP 工具（后续可从 MCP 服务动态发现）
     */
    registerTools(tools: MCPTool[]): void {
        this._tools = tools;
    }

    /**
     * 获取当前已注册工具，转为 LLM 可用的格式
     */
    getLlmTools(): unknown[] {
        return toLlmTools(this._tools);
    }

    /**
     * 执行 MCP 工具调用（占位，后续对接 MCP 运行时）
     */
    async executeToolCall(_name: string, _args: string): Promise<string> {
        return JSON.stringify({ error: 'MCP 工具执行未实现' });
    }
}
