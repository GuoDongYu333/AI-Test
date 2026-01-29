/**
 * 执行器基类：统一管理运行时依赖和执行逻辑
 */
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { spawn, SpawnOptions } from 'child_process';
import { execSync } from 'child_process';
import { Logger } from '../../core/utils/logger';

const logger = Logger.getInstance().module('BaseExecutor');

export interface SpawnResult {
    stdout: string;
    stderr: string;
    code: number;
}

export abstract class BaseExecutor {
    protected extensionPath: string;
    protected runtimeModulesPath: string;

    constructor(extensionPath: string) {
        this.extensionPath = extensionPath;
        this.runtimeModulesPath = path.join(extensionPath, 'runtime_modules');
    }

    /**
     * 确保依赖已安装
     */
    abstract ensureDependencies(): Promise<boolean>;

    /**
     * 使用 npx --prefix 模式执行命令（更可靠的方式）
     */
    protected async spawnWithRuntime(
        command: string,
        args: string[],
        options: SpawnOptions & { captureOutput?: boolean } = {}
    ): Promise<SpawnResult | void> {
        const { captureOutput = false, ...spawnOptions } = options;

        const child = spawn('npx', [
            '--prefix', this.runtimeModulesPath,
            command,
            ...args
        ], {
            ...spawnOptions,
            stdio: captureOutput ? ['pipe', 'pipe', 'pipe'] : 'inherit',
            shell: true
        });

        if (captureOutput) {
            let stdout = '';
            let stderr = '';

            if (child.stdout && child.stderr) {
                child.stdout.setEncoding('utf8');
                child.stderr.setEncoding('utf8');
                child.stdout.on('data', (d: string) => { stdout += d; });
                child.stderr.on('data', (d: string) => { stderr += d; });
            }

            return new Promise((resolve, reject) => {
                child.on('close', (code) => {
                    resolve({ stdout, stderr, code: code ?? -1 });
                });

                child.on('error', (err) => {
                    reject(new Error(`执行失败: ${err.message}`));
                });
            });
        } else {
            return new Promise((resolve, reject) => {
                child.on('close', (code) => {
                    if (code === 0) {
                        resolve();
                    } else {
                        reject(new Error(`执行失败，退出码: ${code}`));
                    }
                });

                child.on('error', (err) => {
                    reject(new Error(`无法启动进程: ${err.message}`));
                });
            });
        }
    }

    /**
     * 检查依赖是否已安装
     */
    protected checkDependencyInstalled(packageName: string): boolean {
        const packagePath = path.join(this.runtimeModulesPath, 'node_modules', packageName);
        return fs.existsSync(packagePath);
    }

    /**
     * 初始化运行时依赖目录
     * @param onProgress 进度回调函数，用于实时显示安装/下载进度
     */
    protected async initRuntimeModules(
        dependencies: Record<string, string>,
        onProgress?: (message: string) => void
    ): Promise<boolean> {
        const packageJsonPath = path.join(this.runtimeModulesPath, 'package.json');
        const nodeModulesPath = path.join(this.runtimeModulesPath, 'node_modules');

        // 检查是否已安装
        const allInstalled = Object.keys(dependencies).every(dep => 
            this.checkDependencyInstalled(dep)
        );

        if (allInstalled) {
            logger.success('运行时依赖已安装');
            return true;
        }

        // 创建目录
        if (!fs.existsSync(this.runtimeModulesPath)) {
            fs.mkdirSync(this.runtimeModulesPath, { recursive: true });
        }

        // 读取现有的 package.json（如果存在），合并依赖
        let existingDependencies: Record<string, string> = {};
        if (fs.existsSync(packageJsonPath)) {
            try {
                const existing = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
                existingDependencies = existing.dependencies || {};
            } catch (e) {
                logger.warn('读取现有 package.json 失败，将创建新的', e);
            }
        }

        // 合并依赖（新依赖优先）
        const mergedDependencies = {
            ...existingDependencies,
            ...dependencies
        };

        // 创建或更新 package.json
        const packageJson = {
            name: 'code-analyzer-runtime-deps',
            version: '1.0.0',
            private: true,
            dependencies: mergedDependencies
        };

        fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2));

        // 安装依赖（使用国内镜像源加速）
        logger.info('正在安装运行时依赖（插件内部，不影响项目）...');
        const npmRegistry = this.getNpmRegistry();
        if (npmRegistry) {
            logger.info(`使用镜像源: ${npmRegistry}`);
        }
        
        try {
            const npmArgs = ['install', '--production=false', '--silent'];
            if (npmRegistry) {
                npmArgs.push('--registry', npmRegistry);
            }
            
            execSync(`npm ${npmArgs.join(' ')}`, {
                cwd: this.runtimeModulesPath,
                stdio: 'pipe',
                timeout: 300000 // 5 分钟超时
            });
            const installCompleteMsg = '运行时依赖安装完成';
            logger.success(installCompleteMsg);
            if (onProgress) {
                onProgress(installCompleteMsg);
            }
            
            // 如果安装了 @playwright/test，主动下载浏览器
            if (mergedDependencies['@playwright/test']) {
                await this.installPlaywrightBrowsers(onProgress);
            }
            
            return true;
        } catch (e: any) {
            logger.error('依赖安装失败', e);
            // 尝试使用 --legacy-peer-deps
            try {
                logger.info('尝试使用 --legacy-peer-deps 重新安装...');
                const npmArgs = ['install', '--production=false', '--legacy-peer-deps', '--silent'];
                if (npmRegistry) {
                    npmArgs.push('--registry', npmRegistry);
                }
                
                execSync(`npm ${npmArgs.join(' ')}`, {
                    cwd: this.runtimeModulesPath,
                    stdio: 'pipe',
                    timeout: 300000
                });
                const installCompleteMsg2 = '运行时依赖安装完成';
                logger.success(installCompleteMsg2);
                if (onProgress) {
                    onProgress(installCompleteMsg2);
                }
                
                // 如果安装了 @playwright/test，主动下载浏览器
                if (mergedDependencies['@playwright/test']) {
                    await this.installPlaywrightBrowsers(onProgress);
                }
                
                return true;
            } catch (e2: any) {
                logger.error('依赖安装最终失败', e2);
                return false;
            }
        }
    }

    /**
     * 获取运行时模块路径（用于外部引用）
     */
    getRuntimeModulesPath(): string {
        return this.runtimeModulesPath;
    }

    /**
     * 安装 Playwright 浏览器（在依赖安装完成后主动下载）
     * 会根据当前平台和架构自动下载对应的浏览器
     * @param onProgress 进度回调函数，用于实时显示下载进度
     */
    protected async installPlaywrightBrowsers(onProgress?: (message: string) => void): Promise<void> {
        const playwrightPath = path.join(this.runtimeModulesPath, 'node_modules', '@playwright', 'test');
        
        // 检查是否已安装
        if (!fs.existsSync(playwrightPath)) {
            logger.warn('@playwright/test 未找到，跳过浏览器下载');
            return;
        }

        // 检测当前平台和架构
        const platform = os.platform(); // 'darwin', 'win32', 'linux'
        const arch = os.arch(); // 'x64', 'arm64', 'ia32'
        const platformInfo = this.getPlatformInfo(platform, arch);
        
        logger.info(`检测到平台: ${platformInfo.name} (${platformInfo.arch})`);

        // 检查浏览器是否已下载（检查多个可能的路径）
        const browsersPath1 = path.join(playwrightPath, '.local-browsers');
        const browsersPath2 = path.join(this.runtimeModulesPath, 'node_modules', '@playwright', 'test', '.local-browsers');
        
        // 检查是否有对应平台的浏览器文件
        const checkBrowsersInstalled = (browsersPath: string): boolean => {
            if (!fs.existsSync(browsersPath)) return false;
            try {
                const entries = fs.readdirSync(browsersPath);
                // 检查是否有浏览器目录
                // Playwright 的浏览器目录格式：chromium-{version}、firefox-{version}、webkit-{version}
                // 下载到本地的就是对应平台的版本，不需要检查目录名中的平台信息
                return entries.some(entry => {
                    const fullPath = path.join(browsersPath, entry);
                    const stat = fs.statSync(fullPath);
                    if (!stat.isDirectory()) return false;
                    
                    // 检查是否包含 chromium/firefox/webkit（主要检查 chromium）
                    // 目录名格式：chromium-1208, chromium_headless_shell-1208, ffmpeg-1011
                    const hasBrowser = entry.startsWith('chromium') || 
                                      entry.startsWith('firefox') || 
                                      entry.startsWith('webkit');
                    
                    return hasBrowser;
                });
            } catch (e) {
                logger.warn('检查浏览器目录时出错', e);
                return false;
            }
        };

        if (checkBrowsersInstalled(browsersPath1) || checkBrowsersInstalled(browsersPath2)) {
            logger.success(`Playwright 浏览器已存在（${platformInfo.name}），跳过下载`);
            return;
        }

        const progressMessage = `正在下载 Playwright 浏览器（${platformInfo.name} ${platformInfo.arch}，约 200MB）...`;
        logger.info(progressMessage);
        if (onProgress) {
            onProgress(progressMessage);
        }
        
        try {
            // 使用 playwright install 下载浏览器
            // Playwright 会自动检测平台并下载对应的浏览器
            const nodeModulesPath = path.join(this.runtimeModulesPath, 'node_modules');
            const playwrightBin = path.join(nodeModulesPath, '.bin', platform === 'win32' ? 'playwright.cmd' : 'playwright');
            
            // 获取 Playwright 下载镜像（国内加速）
            const playwrightMirror = this.getPlaywrightMirror();
            if (playwrightMirror) {
                const mirrorMsg = `使用 Playwright 镜像源加速下载: ${playwrightMirror}`;
                logger.info(mirrorMsg);
                if (onProgress) {
                    onProgress(mirrorMsg);
                }
            }
            
            // 设置环境变量，让浏览器下载到插件目录，并使用镜像源
            const env: NodeJS.ProcessEnv = {
                ...process.env,
                PLAYWRIGHT_BROWSERS_PATH: browsersPath1
            };
            
            // 如果配置了镜像源，设置下载主机
            // Playwright 支持多种环境变量配置镜像
            if (playwrightMirror) {
                // 确保 URL 格式正确（必须有协议）
                let mirrorUrl = playwrightMirror;
                if (!mirrorUrl.startsWith('http://') && !mirrorUrl.startsWith('https://')) {
                    mirrorUrl = `https://${mirrorUrl}`;
                }
                
                // 使用 PLAYWRIGHT_DOWNLOAD_BASE_URL（推荐）
                env.PLAYWRIGHT_DOWNLOAD_BASE_URL = mirrorUrl;
                
                // 也设置 PLAYWRIGHT_DOWNLOAD_HOST（提取域名）
                try {
                    const url = new URL(mirrorUrl);
                    env.PLAYWRIGHT_DOWNLOAD_HOST = url.hostname;
                } catch (e) {
                    logger.warn('镜像 URL 格式错误，跳过镜像配置', e);
                }
            }
            
            // 使用 spawn 而不是 execSync，以便实时捕获输出并显示进度
            const { spawn } = require('child_process');
            return new Promise<void>((resolve, reject) => {
                // 直接执行 playwright 命令（playwrightBin 已经是可执行脚本）
                // 在 Windows 上使用 playwright.cmd，在 Unix 上使用 playwright
                const isWindows = platform === 'win32';
                const command = isWindows ? playwrightBin : playwrightBin;
                const args = ['install', 'chromium'];
                
                const child = spawn(command, args, {
                    cwd: this.runtimeModulesPath,
                    env: {
                        ...env,
                        // 确保输出不被缓冲
                        NODE_NO_WARNINGS: '1',
                        FORCE_COLOR: '0' // 禁用颜色代码，避免输出混乱
                    },
                    stdio: ['pipe', 'pipe', 'pipe'],
                    shell: !isWindows // Windows 上需要 shell
                });

                let stdout = '';
                let stderr = '';
                let buffer = '';

                // 实时输出进度（处理可能的分块输出）
                const processOutput = (data: string, isStderr: boolean) => {
                    buffer += data;
                    const lines = buffer.split('\n');
                    // 保留最后一行（可能不完整）
                    buffer = lines.pop() || '';
                    
                    for (const line of lines) {
                        const trimmedLine = line.trim();
                        if (!trimmedLine) continue;
                        
                        if (isStderr) {
                            stderr += line + '\n';
                        } else {
                            stdout += line + '\n';
                        }
                        
                        logger.debug(trimmedLine);
                        
                        // 解析进度信息并发送到 webview
                        if (onProgress) {
                            // 检查是否是进度相关的输出
                            const lowerLine = trimmedLine.toLowerCase();
                            if (lowerLine.includes('chromium') || 
                                lowerLine.includes('downloading') ||
                                lowerLine.includes('installing') ||
                                lowerLine.includes('extracting') ||
                                lowerLine.includes('installed') ||
                                /\d+%/.test(trimmedLine) || // 包含百分比
                                /\[\d+\/\d+\]/.test(trimmedLine)) { // 包含 [1/10] 格式
                                onProgress(`[进度] ${trimmedLine.substring(0, 200)}`);
                            } else if (trimmedLine.length > 10 && 
                                      !trimmedLine.startsWith('[') && 
                                      !trimmedLine.startsWith('{') &&
                                      !trimmedLine.startsWith('npm') &&
                                      !trimmedLine.includes('WARN') &&
                                      !trimmedLine.includes('ERROR')) {
                                // 其他有意义的输出（排除 JSON、日志格式和警告）
                                onProgress(`[进度] ${trimmedLine.substring(0, 200)}`);
                            }
                        }
                    }
                };

                child.stdout?.on('data', (data: Buffer) => {
                    processOutput(data.toString(), false);
                });

                child.stderr?.on('data', (data: Buffer) => {
                    processOutput(data.toString(), true);
                });
                
                // 处理剩余缓冲区
                child.stdout?.on('end', () => {
                    if (buffer.trim() && onProgress) {
                        onProgress(`[进度] ${buffer.trim().substring(0, 200)}`);
                    }
                });

                child.on('close', (code: number | null) => {
                    if (code === 0) {
                        // 验证浏览器是否真的下载成功
                        const browsersInstalled = checkBrowsersInstalled(browsersPath1) || checkBrowsersInstalled(browsersPath2);
                        if (browsersInstalled) {
                            const successMsg = `Playwright 浏览器下载完成（${platformInfo.name} ${platformInfo.arch}）`;
                            logger.success(successMsg);
                            if (onProgress) {
                                onProgress(successMsg);
                            }
                            resolve();
                        } else {
                            const errorMsg = `Playwright 浏览器下载失败：退出码为 0，但浏览器文件不存在。可能是下载不完整或镜像源配置错误。\n\n建议：\n1. 检查网络连接\n2. 如果使用镜像源，尝试取消镜像源配置\n3. 可以手动运行: npx playwright install chromium`;
                            logger.error(errorMsg);
                            if (onProgress) {
                                onProgress(errorMsg);
                            }
                            // 不抛出错误，允许在运行时重试
                            resolve();
                        }
                    } else {
                        const errorDetails = (stderr || stdout || '').substring(0, 1000);
                        const errorMsg = `Playwright 浏览器下载失败（退出码: ${code}）\n\n错误详情:\n${errorDetails}\n\n[提示] 提示：\n1. 检查网络连接\n2. 如果使用镜像源，尝试取消镜像源配置（当前镜像源可能不可用）\n3. 可以手动运行: npx playwright install chromium`;
                        logger.error(errorMsg);
                        if (onProgress) {
                            onProgress(errorMsg);
                        }
                        // 不抛出错误，允许在运行时重试
                        // 但记录错误，让用户知道下载失败了
                        resolve();
                    }
                });

                child.on('error', (err: any) => {
                    const errorMsg = `Playwright 浏览器下载失败: ${err.message}`;
                    logger.warn(errorMsg, err);
                    if (onProgress) {
                        onProgress(errorMsg);
                    }
                    // 不抛出错误，允许在运行时下载
                    resolve();
                });
            });
        } catch (e: any) {
            const errorMsg = `Playwright 浏览器下载失败（将在首次运行时自动下载）: ${e.message}`;
            logger.warn(errorMsg, e);
            if (onProgress) {
                onProgress(errorMsg);
            }
            // 不抛出错误，允许在运行时下载
        }
    }

    /**
     * 获取平台信息
     */
    private getPlatformInfo(platform: string, arch: string): { name: string; arch: string } {
        let name = '';
        let archName = '';
        
        switch (platform) {
            case 'darwin':
                name = 'macOS';
                archName = arch === 'arm64' ? 'ARM64 (Apple Silicon)' : 'x64 (Intel)';
                break;
            case 'win32':
                name = 'Windows';
                archName = arch === 'x64' ? 'x64' : arch === 'arm64' ? 'ARM64' : 'x86';
                break;
            case 'linux':
                name = 'Linux';
                archName = arch === 'x64' ? 'x64' : arch === 'arm64' ? 'ARM64' : arch;
                break;
            default:
                name = platform;
                archName = arch;
        }
        
        return { name, arch: archName };
    }

    /**
     * 获取 npm 镜像源（国内加速）
     */
    private getNpmRegistry(): string | null {
        // 优先使用环境变量
        if (process.env.NPM_REGISTRY) {
            return process.env.NPM_REGISTRY;
        }
        
        // 检查是否已配置国内镜像
        try {
            const result = execSync('npm config get registry', { encoding: 'utf8', stdio: 'pipe' }).trim();
            if (result && !result.includes('registry.npmjs.org')) {
                return result;
            }
        } catch {
            // 忽略错误
        }
        
        // 默认使用淘宝镜像（国内用户）
        // 可以通过环境变量 NPM_REGISTRY 覆盖
        return 'https://registry.npmmirror.com';
    }

    /**
     * 获取 Playwright 下载镜像（国内加速）
     */
    private getPlaywrightMirror(): string | null {
        // 优先使用环境变量
        if (process.env.PLAYWRIGHT_DOWNLOAD_BASE_URL) {
            return process.env.PLAYWRIGHT_DOWNLOAD_BASE_URL;
        }
        if (process.env.PLAYWRIGHT_DOWNLOAD_HOST) {
            // 如果只有 HOST，需要添加协议
            const host = process.env.PLAYWRIGHT_DOWNLOAD_HOST;
            if (host.startsWith('http://') || host.startsWith('https://')) {
                return host;
            }
            return `https://${host}`;
        }
        
        // 不使用镜像源，让 Playwright 使用默认源
        // npmmirror 的 Playwright 镜像可能不稳定，暂时禁用
        // 如果需要，可以通过环境变量手动设置
        return null;
    }
}
