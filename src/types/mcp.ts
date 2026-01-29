/**
 * MCP 工具相关类型定义
 */

export interface MCPTool {
    name: string;
    description: string;
    parameters: {
        type: 'object';
        properties: Record<string, {
            type: string;
            description: string;
            enum?: string[];
        }>;
        required?: string[];
    };
}

export interface MCPToolCall {
    id: string;
    type: 'function';
    function: {
        name: string;
        arguments: string;
    };
}

export interface MCPToolResult {
    tool_call_id: string;
    role: 'tool';
    name: string;
    content: string;
}
