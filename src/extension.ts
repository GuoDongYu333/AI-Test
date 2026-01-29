import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';
import { ChatViewProvider } from './chatViewProvider';
import { MidsceneRunner } from './services/midsceneRunner';
import { Logger } from './core/utils/logger';

const logger = Logger.getInstance().module('Extension');

/**
 * 检查是否需要编译，如果需要则自动编译
 */
async function ensureCompiled(context: vscode.ExtensionContext): Promise<void> {
    const extensionPath = context.extensionPath;
    const outPath = path.join(extensionPath, 'out', 'extension.js');
    const srcPath = path.join(extensionPath, 'src', 'extension.ts');
    
    // 只在开发模式下检查
    if (context.extensionMode !== vscode.ExtensionMode.Development) {
        return;
    }
    
    // 检查编译后的文件是否存在
    let needsCompile = !fs.existsSync(outPath);
    
    // 如果编译文件存在，检查源文件是否更新
    if (!needsCompile && fs.existsSync(srcPath)) {
        try {
            const srcMtime = fs.statSync(srcPath).mtime;
            const outMtime = fs.statSync(outPath).mtime;
            needsCompile = srcMtime > outMtime;
        } catch (e) {
            // 如果无法读取文件时间，默认需要编译
            needsCompile = true;
        }
    }
    
    if (needsCompile) {
        logger.info('检测到代码未编译或已更新，正在自动编译...');
        try {
            // 执行编译
            execSync('npm run compile', {
                cwd: extensionPath,
                stdio: 'pipe',
                timeout: 30000 // 30秒超时
            });
            logger.success('自动编译完成');
        } catch (error: any) {
            logger.error('自动编译失败', error);
            // 不抛出错误，允许扩展继续运行（可能已经有旧的编译文件）
            // 显示提示信息
            vscode.window.showWarningMessage(
                '扩展代码编译失败，请手动运行 "npm run compile" 或按 F5 重新加载扩展。',
                '知道了'
            );
        }
    }
}

export async function activate(context: vscode.ExtensionContext) {
    // 确保代码已编译
    await ensureCompiled(context);
    
    logger.info('Code Analyzer 插件已激活');

    // 初始化 Midscene 运行器（非侵入式依赖管理）
    const midsceneRunner = new MidsceneRunner(context.extensionPath);
    
    // 异步安装运行时依赖（不阻塞插件启动）
    midsceneRunner.ensureDependencies().catch(err => {
        logger.warn('运行时依赖安装失败（将在首次使用时重试）', err);
    });

    // 注册 Webview 提供者
    const provider = new ChatViewProvider(context.extensionUri, midsceneRunner);
    
    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider(
            ChatViewProvider.viewType,
            provider
        )
    );

    if (context.extensionMode === vscode.ExtensionMode.Development) {
        setTimeout(() => {
            vscode.commands.executeCommand('workbench.action.webview.openDeveloperTools');
        }, 2000);
    }

    // 注册命令
    context.subscriptions.push(
        vscode.commands.registerCommand('code-analyzer.openPanel', () => {
            vscode.commands.executeCommand('workbench.view.extension.code-analyzer');
        }),
        // 运行 Midscene 脚本命令
        vscode.commands.registerCommand('code-analyzer.runMidsceneScript', async (uri: vscode.Uri) => {
            const scriptPath = uri.fsPath;
            const isAndroid = fs.readFileSync(scriptPath, 'utf8').includes('@midscene/android');
            
            try {
                await vscode.window.withProgress({
                    location: vscode.ProgressLocation.Notification,
                    title: `运行 Midscene ${isAndroid ? 'Android' : 'Web'} 脚本`,
                    cancellable: false
                }, async (progress) => {
                    progress.report({ increment: 0, message: '检查依赖...' });
                    const deps = await midsceneRunner.getDependencyStatus();
                    if (isAndroid && !deps.android) {
                        throw new Error('@midscene/android 依赖未安装');
                    }
                    if (!isAndroid && !deps.web) {
                        throw new Error('@midscene/web 依赖未安装');
                    }
                    
                    progress.report({ increment: 50, message: '运行脚本...' });
                    await midsceneRunner.runScript(scriptPath, isAndroid);
                    
                    progress.report({ increment: 100, message: '完成' });
                    vscode.window.showInformationMessage(`Midscene 脚本执行完成: ${path.basename(scriptPath)}`);
                });
            } catch (error: any) {
                vscode.window.showErrorMessage(`脚本执行失败: ${error.message}`);
            }
        })
    );
}

export function deactivate() {}
