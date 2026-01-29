/**
 * 配置管理服务
 */
import * as vscode from 'vscode';

export class ConfigService {
    private static readonly CONFIG_SECTION = 'codeAnalyzer';

    /**
     * 获取 API Key
     */
    static getApiKey(): string {
        const config = vscode.workspace.getConfiguration(this.CONFIG_SECTION);
        return config.get<string>('apiKey', '');
    }

    /**
     * 设置 API Key
     */
    static async setApiKey(apiKey: string): Promise<void> {
        const config = vscode.workspace.getConfiguration(this.CONFIG_SECTION);
        await config.update('apiKey', apiKey, vscode.ConfigurationTarget.Global);
    }

    /**
     * 获取 Base URL
     */
    static getBaseURL(): string {
        const config = vscode.workspace.getConfiguration(this.CONFIG_SECTION);
        return config.get<string>('baseURL', 'https://api.openai.com/v1');
    }

    /**
     * 设置 Base URL
     */
    static async setBaseURL(baseURL: string): Promise<void> {
        const config = vscode.workspace.getConfiguration(this.CONFIG_SECTION);
        await config.update('baseURL', baseURL, vscode.ConfigurationTarget.Global);
    }

    /**
     * 获取默认模型
     */
    static getDefaultModel(): string {
        const config = vscode.workspace.getConfiguration(this.CONFIG_SECTION);
        return config.get<string>('defaultModel', 'gpt-4');
    }

    /**
     * 检查配置是否完整
     */
    static isConfigured(): boolean {
        return this.getApiKey().length > 0;
    }
}
