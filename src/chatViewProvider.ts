import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';
import { AIService } from './services/aiService';
import { ConfigService } from './services/configService';
import { WorkflowService } from './services/workflowService';
import { MidsceneRunner } from './services/midsceneRunner';
import { ChatMessage } from './types/chat';
import { WorkflowProgress } from './types/workflow';
import { Logger } from './core/utils/logger';

const logger = Logger.getInstance().module('ChatViewProvider');

export class ChatViewProvider implements vscode.WebviewViewProvider {
    public static readonly viewType = 'code-analyzer.chatView';
    private _view?: vscode.WebviewView;
    private aiService: AIService;
    private workflowService: WorkflowService;
    private midsceneRunner: MidsceneRunner;
    private chatHistory: ChatMessage[] = [];
    private clarificationResolvers: Map<string, (answers: Record<string, string>) => void> = new Map();

    constructor(private readonly _extensionUri: vscode.Uri, midsceneRunner: MidsceneRunner) {
        this.aiService = new AIService();
        this.midsceneRunner = midsceneRunner;
        this.workflowService = new WorkflowService(midsceneRunner);
        
        // 设置工作流进度回调
        this.workflowService.setProgressCallback((progress) => {
            this._sendWorkflowProgress(progress);
        });
    }

    public resolveWebviewView(
        webviewView: vscode.WebviewView,
        _context: vscode.WebviewViewResolveContext,
        _token: vscode.CancellationToken
    ) {
        this._view = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [
                vscode.Uri.joinPath(this._extensionUri, 'dist', 'webview')
            ]
        };

        webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

        // 处理来自 Webview 的消息
        webviewView.webview.onDidReceiveMessage(async data => {
            switch (data.type) {
                case 'getCurrentCode':
                    this._sendCurrentCode();
                    break;
                case 'sendMessage':
                    await this._handleMessage(data.message, data.model, data.prompt, data.apiKey, data.baseURL, data.tools);
                    break;
                case 'getConfig':
                    this._sendConfig();
                    break;
                case 'setConfig':
                    await this._saveConfig(data.config);
                    break;
                case 'startWorkflow':
                    await this._handleWorkflow(data.prd, data.apiKey, data.baseURL, data.model);
                    break;
                case 'generateE2ETests':
                    await this._handleGenerateE2ETests(data.prd, data.apiKey, data.baseURL, data.model);
                    break;
                case 'runMidsceneScript':
                    await this._handleRunMidsceneScript(data.path, data.framework, data.midsceneConfig);
                    break;
                case 'prdClarificationAnswer':
                    // 处理单个澄清问题的回答（对话形式）- 仅用于日志，实际由 webview 自动继续
                    logger.info(`收到澄清问题回答: ${data.questionId}`);
                    break;
                case 'prdClarificationComplete':
                    // 所有问题回答完成，提交所有答案
                    const resolverIdForComplete = data.resolverId || 'default';
                    const resolverForComplete = this.clarificationResolvers.get(resolverIdForComplete);
                    if (resolverForComplete) {
                        resolverForComplete(data.answers || {});
                        this.clarificationResolvers.delete(resolverIdForComplete);
                        logger.info('PRD 澄清完成，收到所有答案');
                    } else {
                        logger.warn(`未找到澄清 resolver: ${resolverIdForComplete}`);
                    }
                    break;
            }
        });
    }

    private _sendCurrentCode() {
        const editor = vscode.window.activeTextEditor;
        if (editor) {
            const code = editor.document.getText();
            const language = editor.document.languageId;
            const fileName = editor.document.fileName;
            
            this._view?.webview.postMessage({
                type: 'currentCode',
                code: code,
                language: language,
                fileName: fileName
            });
        }
    }

    private async _handleMessage(message: string, model: string, prompt: string, apiKey?: string, baseURL?: string, tools?: any[]) {
        try {
            logger.info('收到消息', { message, model, hasApiKey: !!apiKey, hasBaseURL: !!baseURL, toolsCount: tools?.length || 0 });
            
            // 检查是否提供了 API Key（从 webview 或配置）
            const finalApiKey = apiKey || ConfigService.getApiKey();
            const finalBaseURL = baseURL || ConfigService.getBaseURL();
            
            logger.info('使用配置', { 
                hasApiKey: !!finalApiKey, 
                baseURL: finalBaseURL,
                model: model 
            });
            
            if (!finalApiKey) {
                this._view?.webview.postMessage({
                    type: 'response',
                    message: '请先配置 API Key\n\n请在设置中配置 API Key 和 Base URL。'
                });
                return;
            }

            // 显示加载状态
            this._view?.webview.postMessage({
                type: 'loading',
                isLoading: true
            });

            // 通知开始流式响应
            this._view?.webview.postMessage({
                type: 'streamStart'
            });

            logger.info('开始流式调用 AI 服务...');
            
            let fullResponse = '';
            
            // 调用流式 AI 服务
            let chunkCount = 0;
            await this.aiService.chatStream(
                {
                    message,
                    model,
                    prompt,
                    history: this.chatHistory,
                    apiKey: finalApiKey,
                    baseURL: finalBaseURL,
                    tools: tools
                },
                (chunk: string) => {
                    // 每次收到数据块，发送给 webview
                    chunkCount++;
                    logger.debug(`收到第 ${chunkCount} 个数据块:`, chunk.substring(0, 20));
                    fullResponse += chunk;
                    this._view?.webview.postMessage({
                        type: 'streamChunk',
                        chunk: chunk
                    });
                }
            );

            logger.info('流式响应完成', { 
                messageLength: fullResponse.length,
                chunkCount: chunkCount
            });

            // 更新聊天历史
            this.chatHistory.push(
                { role: 'user', content: message },
                { role: 'assistant', content: fullResponse }
            );

            // 限制历史记录长度（保留最近 10 轮对话）
            if (this.chatHistory.length > 20) {
                this.chatHistory = this.chatHistory.slice(-20);
            }

            // 通知流式响应结束
            this._view?.webview.postMessage({
                type: 'streamEnd'
            });

        } catch (error: any) {
            logger.error('Handle message error', error);
            
            let errorMessage = error.message || '未知错误';
            if (error.status === 401) {
                errorMessage = 'API Key 无效，请检查配置';
            } else if (error.status === 429) {
                errorMessage = 'API 调用频率超限，请稍后再试';
            } else if (error.code === 'ENOTFOUND' || error.code === 'ECONNREFUSED') {
                errorMessage = '网络连接失败，请检查 Base URL 配置';
            }
            
            this._view?.webview.postMessage({
                type: 'streamError',
                error: errorMessage
            });
        } finally {
            // 隐藏加载状态
            this._view?.webview.postMessage({
                type: 'loading',
                isLoading: false
            });
        }
    }

    private _sendConfig() {
        this._view?.webview.postMessage({
            type: 'config',
            config: {
                apiKey: ConfigService.getApiKey(),
                baseURL: ConfigService.getBaseURL(),
                defaultModel: ConfigService.getDefaultModel()
            }
        });
    }

    private async _saveConfig(config: any) {
        try {
            if (config.apiKey) {
                await ConfigService.setApiKey(config.apiKey);
            }
            if (config.baseURL) {
                await ConfigService.setBaseURL(config.baseURL);
            }
            this._view?.webview.postMessage({
                type: 'configSaved',
                success: true
            });
        } catch (error: any) {
            this._view?.webview.postMessage({
                type: 'configSaved',
                success: false,
                error: error.message
            });
        }
    }

    /**
     * 处理 AI TDD 工作流
     */
    private async _handleWorkflow(prd: string, apiKey: string, baseURL: string, model: string) {
        try {
            logger.info('启动 AI TDD 工作流...');

            // 获取工作区路径
            const workspaceFolders = vscode.workspace.workspaceFolders;
            if (!workspaceFolders || workspaceFolders.length === 0) {
                throw new Error('请先打开一个工作区');
            }

            const projectPath = workspaceFolders[0].uri.fsPath;

            // 设置 PRD 澄清回调函数（改为逐个提问的对话形式）
            const resolverId = `clarification-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
            this.workflowService.setPrdClarificationHandler(async (questions) => {
                logger.info(`设置澄清回调，问题数量: ${questions.length}`);
                return new Promise((resolve) => {
                    // 发送澄清问题到 webview，逐个提问
                    logger.info(`发送澄清问题到 webview，resolverId: ${resolverId}, 问题数量: ${questions.length}`);
                    const message = {
                        type: 'prdClarificationStart',
                        questions,
                        resolverId
                    };
                    logger.info(`发送消息内容:`, JSON.stringify(message, null, 2).substring(0, 500));
                    this._view?.webview.postMessage(message);

                    // 存储 resolver 和问题列表
                    this.clarificationResolvers.set(resolverId, resolve);
                    logger.info(`已存储 resolver，当前 resolver 数量: ${this.clarificationResolvers.size}`);
                });
            });

            // 通知开始
            this._view?.webview.postMessage({
                type: 'workflowStart'
            });

            // 执行工作流
            const result = await this.workflowService.executeWorkflow({
                prd,
                projectPath,
                framework: 'vitest',
                e2eFramework: 'playwright',
                apiKey,
                baseURL,
                model
            });

            // 如果成功，写入测试文件
            if (result.success) {
                // 只写入测试文件（不再写入实现文件）
                for (const testFile of result.testFiles) {
                    await this._writeFile(testFile.path, testFile.content);
                }
            }

            // 通知完成
            this._view?.webview.postMessage({
                type: 'workflowComplete',
                result
            });

        } catch (error: any) {
            logger.error('工作流执行失败', error);
            this._view?.webview.postMessage({
                type: 'workflowError',
                error: error.message
            });
        }
    }

    /**
     * 发送工作流进度
     */
    private _sendWorkflowProgress(progress: WorkflowProgress) {
        this._view?.webview.postMessage({
            type: 'workflowProgress',
            progress
        });
    }

    /**
     * 处理生成 E2E 测试（测试通过后手动触发）
     */
    private async _handleGenerateE2ETests(prd: string, apiKey: string, baseURL: string, model: string) {
        try {
            logger.info('生成 E2E 测试...');

            const workspaceFolders = vscode.workspace.workspaceFolders;
            if (!workspaceFolders || workspaceFolders.length === 0) {
                throw new Error('请先打开一个工作区');
            }

            const projectPath = workspaceFolders[0].uri.fsPath;

            // 先解析 PRD
            const prdContent = await this.workflowService.parsePRD(
                prd,
                apiKey,
                baseURL,
                model
            );

            // 生成 E2E 测试（保存到插件临时目录，无需污染用户项目）
            const e2eFiles = await this.workflowService.generateE2ETestsAfterTestsPass(
                prdContent,
                projectPath,
                apiKey,
                baseURL,
                model
            );

            // 分类文件（已保存到插件临时目录）
            const androidFiles: string[] = [];
            const webFiles: string[] = [];
            
            for (const e2eFile of e2eFiles) {
                if (e2eFile.framework === 'android') {
                    androidFiles.push(e2eFile.path);
                } else {
                    webFiles.push(e2eFile.path);
                }
            }

            // 输出运行指南
            if (androidFiles.length > 0) {
                logger.info('[Android Midscene 脚本已生成]');
                logger.info(`文件: ${androidFiles.map(f => path.basename(f)).join(', ')}`);
                logger.info('脚本已保存到插件临时目录（不污染用户项目）');
                logger.info('依赖已自动安装（插件内部）');
                
                // 检查 adb 连接
                try {
                    const adbOutput = execSync('adb devices -l', { encoding: 'utf8', timeout: 3000 });
                    const lines = adbOutput.split('\n').filter(l => l.trim() && !l.includes('List of devices'));
                    const devices = lines
                        .filter(l => l.includes('device'))
                        .map(l => {
                            const match = l.match(/^(\S+)\s+device/);
                            return match ? match[1] : null;
                        })
                        .filter((d): d is string => d !== null);
                    
                    if (devices.length > 0) {
                        logger.info(`Android 设备已连接: ${devices.join(', ')}`);
                        logger.info('已可以运行 Midscene 脚本');
                    } else {
                        logger.warn('未检测到已连接的 Android 设备');
                        logger.info('请确保:');
                        logger.info('   1. 手机已通过 USB 连接电脑');
                        logger.info('   2. 已启用 USB 调试（设置 -> 开发者选项）');
                        logger.info('   3. 已安装 adb（通过 Android Studio 或命令行工具）');
                    }
                } catch (e) {
                    logger.warn('无法检查 adb 连接（可能未安装 adb）');
                    logger.info('请先安装 adb: https://developer.android.com/tools/adb');
                }
            }
            if (webFiles.length > 0) {
                logger.info('[Web Midscene 脚本已生成]');
                logger.info(`文件: ${webFiles.map(f => path.basename(f)).join(', ')}`);
                logger.info('脚本已保存到插件临时目录（不污染用户项目）');
                logger.info('依赖已自动安装（插件内部）');
                logger.info('可直接运行脚本');
            }

            this._view?.webview.postMessage({
                type: 'e2eTestsGenerated',
                e2eFiles: e2eFiles.map(f => ({
                    path: path.basename(f.path),
                    content: f.content,
                    framework: f.framework
                })),
                androidFiles: androidFiles.map(f => path.basename(f)),
                webFiles: webFiles.map(f => path.basename(f)),
                actualPaths: {
                    android: androidFiles,
                    web: webFiles
                }
            });

        } catch (error: any) {
            logger.error('E2E 测试生成失败', error);
            this._view?.webview.postMessage({
                type: 'e2eTestsError',
                error: error.message
            });
        }
    }

    /**
     * 从 device-task-executor.log 内容中解析 planResult 的 "log" 字段（中文步骤描述）
     */
    private _extractPlanLogsFromDeviceTaskExecutor(content: string): string[] {
        const logs: string[] = [];
        const blocks = content.split(/\]\s*planResult\s*\{/);
        for (let i = 1; i < blocks.length; i++) {
            const m = blocks[i].match(/"log":\s*"((?:[^"\\]|\\.)*)"/);
            if (m && m[1]) {
                logs.push(m[1].replace(/\\"/g, '"'));
            }
        }
        return logs;
    }

    /**
     * 在插件内一键运行 Midscene 脚本（不依赖用户在本机执行命令）
     */
    private async _handleRunMidsceneScript(
        scriptPath: string,
        framework: 'android' | 'playwright',
        midsceneConfig?: any
    ) {
        try {
            const isAndroid = framework === 'android';
            const name = scriptPath.split(/[/\\]/).pop() || scriptPath;
            
            this._view?.webview.postMessage({
                type: 'midsceneRunStart',
                path: scriptPath,
                name,
                message: framework === 'playwright' 
                    ? '首次运行 Playwright 可能需要下载浏览器（约 200MB），请耐心等待...'
                    : '正在运行脚本，将展示手机画面与中文步骤…'
            });
            
            logger.info(`开始执行脚本: ${scriptPath}, 框架: ${framework}`);
            
            let logPollerHandle: ReturnType<typeof setInterval> | null = null;
            let lastScreenshotTime = 0;
            let lastProcessedLogCount = 0;
            
            if (isAndroid) {
                const runDir = path.join(this.midsceneRunner.midsceneModulesPath, '.midscene-run');
                const reportDir = path.join(runDir, 'report');
                const logPath = path.join(runDir, 'log', 'device-task-executor.log');
                
                // 轮询 device-task-executor.log 与 report：中文步骤 + 手机截图
                logPollerHandle = setInterval(() => {
                    try {
                        if (fs.existsSync(logPath)) {
                            const content = fs.readFileSync(logPath, 'utf8');
                            const logs = this._extractPlanLogsFromDeviceTaskExecutor(content);
                            for (let i = lastProcessedLogCount; i < logs.length; i++) {
                                const step = `▶ ${logs[i]}`;
                                this._view?.webview.postMessage({
                                    type: 'midsceneRunProgress',
                                    path: scriptPath,
                                    message: step
                                });
                            }
                            lastProcessedLogCount = logs.length;
                        }
                        const now = Date.now();
                        if (now - lastScreenshotTime >= 1000 && fs.existsSync(reportDir)) {
                            const files = fs.readdirSync(reportDir)
                                .filter((f) => f.endsWith('.html'))
                                .map((f) => ({ name: f, mtime: fs.statSync(path.join(reportDir, f)).mtimeMs }))
                                .sort((a, b) => b.mtime - a.mtime);
                            if (files.length > 0) {
                                const reportPath = path.join(reportDir, files[0].name);
                                const reportContent = fs.readFileSync(reportPath, 'utf8');
                                const screenshotMatch = reportContent.match(/data:image\/(png|jpeg|jpg);base64,[A-Za-z0-9+/=]+/g);
                                if (screenshotMatch && screenshotMatch.length > 0) {
                                    lastScreenshotTime = now;
                                    this._view?.webview.postMessage({
                                        type: 'midsceneScreenshot',
                                        path: scriptPath,
                                        screenshot: screenshotMatch[screenshotMatch.length - 1]
                                    });
                                }
                            }
                        }
                    } catch (e) {
                        logger.debug(`轮询 planResult/报告失败: ${e}`);
                    }
                }, 1500);
                logger.info('已启动 planResult 日志与报告轮询');
            }
            
            const midsceneRunnerConfig = midsceneConfig ? {
                defaultModel: {
                    baseURL: midsceneConfig.defaultModel?.baseURL || '',
                    apiKey: midsceneConfig.defaultModel?.apiKey || '',
                    modelName: midsceneConfig.defaultModel?.modelName || '',
                    modelFamily: midsceneConfig.defaultModel?.modelFamily || ''
                },
                planningModel: midsceneConfig.planningModel?.baseURL ? {
                    baseURL: midsceneConfig.planningModel.baseURL,
                    apiKey: midsceneConfig.planningModel.apiKey || '',
                    modelName: midsceneConfig.planningModel.modelName || '',
                    modelFamily: midsceneConfig.planningModel.modelFamily || ''
                } : undefined,
                insightModel: midsceneConfig.insightModel?.baseURL ? {
                    baseURL: midsceneConfig.insightModel.baseURL,
                    apiKey: midsceneConfig.insightModel.apiKey || '',
                    modelName: midsceneConfig.insightModel.modelName || '',
                    modelFamily: midsceneConfig.insightModel.modelFamily || ''
                } : undefined
            } : undefined;

            let result: { stdout: string; stderr: string; code: number };
            try {
                result = await this.midsceneRunner.runScript(
                    scriptPath, 
                    isAndroid, 
                    true,
                    (progressMessage: string) => {
                        this._view?.webview.postMessage({
                            type: 'midsceneRunProgress',
                            path: scriptPath,
                            message: progressMessage
                        });
                    },
                    midsceneRunnerConfig,
                    isAndroid ? { suppressScriptOutputProgress: true } : undefined
                ) as { stdout: string; stderr: string; code: number };
            } finally {
                if (logPollerHandle) {
                    clearInterval(logPollerHandle);
                    logPollerHandle = null;
                    logger.info('已停止 planResult 日志与报告轮询');
                }
            }
            
            logger.success(`脚本执行完成: ${name}, 退出码: ${result.code}`);
            logger.info(`输出长度: stdout=${result.stdout.length}, stderr=${result.stderr.length}`);
            
            this._view?.webview.postMessage({
                type: 'midsceneRunResult',
                path: scriptPath,
                name,
                success: result.code === 0,
                stdout: result.stdout,
                stderr: result.stderr,
                code: result.code
            });
        } catch (error: any) {
            logger.error(`脚本执行失败: ${scriptPath}`, error);
            this._view?.webview.postMessage({
                type: 'midsceneRunError',
                path: scriptPath,
                error: error.message || '未知错误'
            });
        }
    }

    /**
     * 写入文件
     */
    private async _writeFile(filePath: string, content: string) {
        try {
            const dir = filePath.substring(0, filePath.lastIndexOf('/'));
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
            fs.writeFileSync(filePath, content, 'utf8');
            logger.success(`文件已写入: ${filePath}`);
        } catch (error) {
            logger.error(`文件写入失败: ${filePath}`, error);
            throw error;
        }
    }

    private _getHtmlForWebview(webview: vscode.Webview) {
        const distPath = vscode.Uri.joinPath(this._extensionUri, 'dist', 'webview');
        const htmlPath = vscode.Uri.joinPath(distPath, 'index.html');
        
        try {
            let html = fs.readFileSync(htmlPath.fsPath, 'utf8');
            
            // 替换资源路径为 webview URI
            html = html.replace(
                /(href|src)="\/assets\//g,
                (_match, attr) => {
                    const assetsUri = webview.asWebviewUri(
                        vscode.Uri.joinPath(distPath, 'assets')
                    );
                    return `${attr}="${assetsUri}/`;
                }
            );
            
            return html;
        } catch (error) {
            // 如果 Vue 构建文件不存在，返回提示信息
            return `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <style>
        body {
            display: flex;
            align-items: center;
            justify-content: center;
            height: 100vh;
            font-family: var(--vscode-font-family);
            color: var(--vscode-foreground);
            text-align: center;
            padding: 20px;
        }
        .error {
            max-width: 400px;
        }
        code {
            background: var(--vscode-textCodeBlock-background);
            padding: 2px 6px;
            border-radius: 3px;
        }
    </style>
</head>
<body>
    <div class="error">
        <h2>Webview 未构建</h2>
        <p>请先构建 Vue 应用：</p>
        <p><code>cd webview && npm install && npm run build</code></p>
    </div>
</body>
</html>`;
        }
    }
}
