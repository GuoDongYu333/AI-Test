/**
 * Midscene 脚本运行器：使用插件内部的依赖，非侵入式运行
 * 改进：使用统一的 runtime_modules 目录，基于 BaseExecutor
 */
import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { execSync } from 'child_process';
import { BaseExecutor } from './executors/baseExecutor';
import { Logger } from '../core/utils/logger';

const logger = Logger.getInstance().module('MidsceneRunner');

/**
 * Midscene 模型配置接口
 */
export interface MidsceneModelConfig {
    baseURL?: string;
    apiKey?: string;
    modelName?: string;
    modelFamily?: string;
}

/**
 * Midscene 完整配置接口
 */
export interface MidsceneConfig {
    defaultModel: MidsceneModelConfig;
    planningModel?: MidsceneModelConfig;
    insightModel?: MidsceneModelConfig;
}

export class MidsceneRunner extends BaseExecutor {
    private adbPath: string | null = null;

    constructor(extensionPath: string) {
        super(extensionPath);
        // 保持向后兼容：midsceneModulesPath 指向 runtime_modules
        this.adbPath = this.findAdb();
    }

    /**
     * 获取 midsceneModulesPath（向后兼容）
     */
    get midsceneModulesPath(): string {
        return this.runtimeModulesPath;
    }

    /**
     * 尝试找到 adb 可执行文件
     */
    private findAdb(): string | null {
        const commonLocations = [
            // macOS
            path.join(os.homedir(), 'android-sdk', 'platform-tools', 'adb'),
            path.join(os.homedir(), 'Library', 'Android', 'sdk', 'platform-tools', 'adb'),
            '/usr/local/bin/adb',
            '/opt/homebrew/bin/adb',
            // Windows
            path.join(os.homedir(), 'AppData', 'Local', 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
            path.join(os.homedir(), 'AppData', 'Local', 'Android', 'Sdk', 'platform-tools', 'adb'),
            // Linux
            '/usr/bin/adb',
            path.join(os.homedir(), 'android-sdk', 'platform-tools', 'adb'),
        ];

        for (const location of commonLocations) {
            if (fs.existsSync(location)) {
                logger.success(`找到 adb: ${location}`);
                return location;
            }
        }

        // 尝试在 PATH 中查找
        try {
            const result = execSync('which adb', { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
            if (result) {
                logger.success(`找到 adb: ${result}`);
                return result;
            }
        } catch (e) {
            // which 命令可能不可用（Windows）
        }

        return null;
    }

    /**
     * 确保 Midscene 依赖已安装（使用基类方法）
     */
    async ensureDependencies(): Promise<boolean> {
        const installed = await this.initRuntimeModules({
            '@midscene/android': 'latest',
            '@midscene/web': 'latest',
            'tsx': '^4.7.0'
        });

        if (installed) {
            // 检查具体包是否安装成功
            const androidInstalled = this.checkDependencyInstalled('@midscene/android');
            const webInstalled = this.checkDependencyInstalled('@midscene/web');
            return androidInstalled && webInstalled;
        }

        return false;
    }

    /**
     * 获取依赖安装状态（向后兼容）
     */
    async getDependencyStatus(): Promise<{ android: boolean; web: boolean }> {
        const installed = await this.ensureDependencies();
        return {
            android: this.checkDependencyInstalled('@midscene/android'),
            web: this.checkDependencyInstalled('@midscene/web')
        };
    }

    /**
     * 生成可运行的脚本（使用插件内部的依赖）
     */
    generateRunnableScript(
        originalContent: string,
        scriptPath: string,
        isAndroid: boolean
    ): string {
        // 获取脚本的绝对路径
        const scriptDir = path.dirname(scriptPath);
        const scriptName = path.basename(scriptPath, path.extname(scriptPath));

        // 创建运行器脚本，使用插件的 node_modules
        const runnerContent = `/**
 * Midscene 脚本运行器（使用插件内部依赖，无需修改项目 package.json）
 * 
 * 运行方式: npx tsx ${path.basename(scriptPath)}
 */

// 设置 NODE_PATH 指向插件的 node_modules
const extensionPath = '${this.midsceneModulesPath.replace(/\\/g, '/')}';
process.env.NODE_PATH = extensionPath + '/node_modules' + (process.env.NODE_PATH ? ':' + process.env.NODE_PATH : '');
require('module').Module._initPaths();

// 导入原始脚本内容
${originalContent}
`;

        return runnerContent;
    }

    /**
     * 运行 Midscene 脚本（使用插件内部的依赖）
     * @param captureOutput 若为 true，收集 stdout/stderr 并返回，供插件内一键运行展示
     * @param midsceneConfig Midscene 模型配置（可选，不传则从环境变量读取）
     * @param opts.suppressScriptOutputProgress 为 true 时不把脚本 stdout/stderr 转发到 onProgress（用于 Android 时仅展示 log 解析出的中文步骤）
     */
    async runScript(
        scriptPath: string,
        isAndroid: boolean,
        captureOutput = false,
        onProgress?: (message: string) => void,
        midsceneConfig?: MidsceneConfig,
        opts?: { suppressScriptOutputProgress?: boolean }
    ): Promise<{ stdout: string; stderr: string; code: number } | void> {
        // 确保所有必需的依赖都已安装
        const requiredDeps: Record<string, string> = {
            '@midscene/android': 'latest',
            '@midscene/web': 'latest',
            'typescript': '^5.3.0'  // 使用 TypeScript 编译器，避免 tsx 的 IPC 权限问题
        };

        // 如果是 Web 脚本，还需要 playwright
        if (!isAndroid) {
            requiredDeps['@playwright/test'] = '^1.40.0';
        }

        // 检查并安装缺失的依赖
        const allInstalled = Object.keys(requiredDeps).every(dep => 
            this.checkDependencyInstalled(dep)
        );

        if (!allInstalled) {
            const installMsg = '检测到缺失的依赖，正在安装...';
            logger.info(installMsg);
            if (onProgress) {
                onProgress(installMsg);
            }
            
            const installed = await this.initRuntimeModules(requiredDeps, onProgress);
            if (!installed) {
                throw new Error('运行时依赖安装失败，请检查网络连接和 npm 配置');
            }
            
            // 如果是 Web 脚本且刚安装了 @playwright/test，确保浏览器已下载
            if (!isAndroid && this.checkDependencyInstalled('@playwright/test')) {
                // 检查浏览器是否已下载，如果没有则下载
                const browsersInstalled = await this.checkPlaywrightBrowsersInstalled();
                if (!browsersInstalled) {
                    const downloadMsg = '检测到 Playwright 浏览器未下载，正在下载...';
                    logger.info(downloadMsg);
                    if (onProgress) {
                        onProgress(downloadMsg);
                    }
                    await this.installPlaywrightBrowsers(onProgress);
                } else {
                    const readyMsg = 'Playwright 依赖和浏览器已就绪';
                    logger.success(readyMsg);
                    if (onProgress) {
                        onProgress(readyMsg);
                    }
                }
            }
        } else {
            // 即使依赖已安装，也要检查浏览器是否已下载（可能之前安装失败）
            if (!isAndroid && this.checkDependencyInstalled('@playwright/test')) {
                const browsersInstalled = await this.checkPlaywrightBrowsersInstalled();
                if (!browsersInstalled) {
                    const downloadMsg = '检测到 Playwright 浏览器未下载，正在下载...';
                    logger.info(downloadMsg);
                    if (onProgress) {
                        onProgress(downloadMsg);
                    }
                    await this.installPlaywrightBrowsers(onProgress);
                }
            }
        }

        const deps = await this.getDependencyStatus();
        if (isAndroid && !deps.android) {
            throw new Error('@midscene/android 依赖未安装');
        }
        if (!isAndroid && !deps.web) {
            throw new Error('@midscene/web 依赖未安装');
        }

        // 检查 adb（仅 Android）
        if (isAndroid) {
            if (!this.adbPath) {
                throw new Error(
                    'adb 命令未找到。请安装 Android SDK:\n\n' +
                    '【macOS】:\n' +
                    '  brew install android-platform-tools\n\n' +
                    '【或手动配置】:\n' +
                    '  1. 下载 Android SDK: https://developer.android.com/tools/releases/platform-tools\n' +
                    '  2. 解压到 ~/android-sdk\n' +
                    '  3. 在 ~/.zshrc 中添加: export PATH="$HOME/android-sdk/platform-tools:$PATH"\n' +
                    '  4. 运行: source ~/.zshrc\n' +
                    '  5. 验证: adb version'
                );
            }

            try {
                // 检查 adb 版本
                const adbVersion = execSync(`"${this.adbPath}" version`, { encoding: 'utf8', timeout: 3000 });
                logger.success(`adb 版本检查通过: ${adbVersion.split('\n')[0]}`);

                // 检查设备连接
                const adbOutput = execSync(`"${this.adbPath}" devices -l`, { encoding: 'utf8', timeout: 5000 });
                const lines = adbOutput
                    .split('\n')
                    .filter(l => l.trim() && !l.includes('List of devices') && !l.includes('daemon'));
                
                // 分析设备状态
                const authorizedDevices: string[] = [];
                const unauthorizedDevices: string[] = [];
                const offlineDevices: string[] = [];
                
                for (const line of lines) {
                    if (line.includes('device') && !line.includes('unauthorized') && !line.includes('offline')) {
                        const match = line.match(/^(\S+)\s+device/);
                        if (match && match[1]) {
                            authorizedDevices.push(match[1]);
                        }
                    } else if (line.includes('unauthorized')) {
                        const match = line.match(/^(\S+)\s+unauthorized/);
                        if (match && match[1]) {
                            unauthorizedDevices.push(match[1]);
                        }
                    } else if (line.includes('offline')) {
                        const match = line.match(/^(\S+)\s+offline/);
                        if (match && match[1]) {
                            offlineDevices.push(match[1]);
                        }
                    }
                }
                
                // 根据设备状态给出不同的错误提示
                if (authorizedDevices.length > 0) {
                    logger.success(`检测到已授权的 Android 设备: ${authorizedDevices.join(', ')}`);
                } else if (unauthorizedDevices.length > 0) {
                    throw new Error(
                        'Android 设备未授权！\n\n' +
                        '检测到设备但需要授权:\n' +
                        `   ${unauthorizedDevices.join(', ')}\n\n` +
                        '请在手机上操作:\n' +
                        '   1. 查看手机屏幕，应该会显示"允许 USB 调试"的提示\n' +
                        '   2. 勾选"始终允许这台计算机"复选框\n' +
                        '   3. 点击"确定"或"允许"\n\n' +
                        '如果没有弹出提示，请:\n' +
                        '   - 拔掉 USB 线重新连接\n' +
                        '   - 或者运行: adb kill-server && adb start-server\n' +
                        '   - 然后重新连接手机'
                    );
                } else if (offlineDevices.length > 0) {
                    throw new Error(
                        'Android 设备处于离线状态！\n\n' +
                        '检测到设备但无法连接:\n' +
                        `   ${offlineDevices.join(', ')}\n\n` +
                        '请尝试:\n' +
                        '   1. 拔掉 USB 线，等待 3 秒后重新连接\n' +
                        '   2. 在手机上关闭并重新启用"USB 调试"\n' +
                        '   3. 运行命令: adb kill-server && adb start-server\n' +
                        '   4. 重新连接手机'
                    );
                } else {
                    // 完全没有设备连接
                    throw new Error(
                        '没有检测到已连接的 Android 手机！\n\n' +
                        '请按以下步骤连接手机:\n\n' +
                        '1. 物理连接:\n' +
                        '   - 用 USB 数据线将手机连接到电脑\n' +
                        '   - 确保使用原装或质量好的数据线（某些充电线不支持数据传输）\n\n' +
                        '2. 启用开发者选项:\n' +
                        '   - 打开手机"设置"\n' +
                        '   - 进入"关于手机"（或"关于设备"）\n' +
                        '   - 连续快速点击"版本号"7 次\n' +
                        '   - 系统会提示"您已成为开发者"\n\n' +
                        '3. 启用 USB 调试:\n' +
                        '   - 返回"设置"主界面\n' +
                        '   - 进入"开发者选项"（通常在"系统"或"更多设置"中）\n' +
                        '   - 找到并开启"USB 调试"开关\n\n' +
                        '4. 授权计算机:\n' +
                        '   - 连接手机后，手机屏幕会弹出"允许 USB 调试"提示\n' +
                        '   - 勾选"始终允许这台计算机"复选框\n' +
                        '   - 点击"确定"或"允许"\n\n' +
                        '5. 验证连接:\n' +
                        `   - 运行命令: "${this.adbPath}" devices -l\n` +
                        '   - 应该看到类似: "ABC123XYZ    device usb:..." 的输出\n\n' +
                        '如果仍然无法连接:\n' +
                        '   - 尝试更换 USB 端口\n' +
                        '   - 尝试更换 USB 数据线\n' +
                        '   - 检查手机是否处于"仅充电"模式，改为"文件传输"模式'
                    );
                }
            } catch (e: any) {
                // 如果错误信息已经是我们自定义的详细错误，直接抛出
                if (e.message.includes('未授权') || e.message.includes('离线') || e.message.includes('没有检测到')) {
                    throw e;
                }
                // 否则是 adb 命令执行失败
                throw new Error(
                    `adb 命令执行失败: ${e.message}\n\n` +
                    `请检查:\n` +
                    `   1. adb 路径是否正确: ${this.adbPath}\n` +
                    `   2. 是否有执行权限\n` +
                    `   3. 尝试手动运行: "${this.adbPath}" devices -l`
                );
            }
        }

        // 确保 scriptPath 是绝对路径
        let absoluteScriptPath: string;
        if (path.isAbsolute(scriptPath)) {
            absoluteScriptPath = scriptPath;
        } else {
            // 如果是相对路径，先尝试从当前工作目录解析
            absoluteScriptPath = path.resolve(scriptPath);
            
            // 如果文件不存在，尝试从插件临时目录查找
            if (!fs.existsSync(absoluteScriptPath)) {
                const tempDir = path.join(this.runtimeModulesPath, '.generated-tests');
                const tempPath = path.join(tempDir, scriptPath);
                if (fs.existsSync(tempPath)) {
                    absoluteScriptPath = tempPath;
                    logger.info(`从临时目录找到脚本: ${absoluteScriptPath}`);
                }
            }
        }
        
        // 验证文件是否存在
        if (!fs.existsSync(absoluteScriptPath)) {
            throw new Error(
                `脚本文件不存在: ${absoluteScriptPath}\n\n` +
                `请检查:\n` +
                `   1. 文件路径是否正确\n` +
                `   2. 文件是否已被删除\n` +
                `   3. 尝试重新生成 E2E 测试`
            );
        }

        const scriptDir = path.dirname(absoluteScriptPath);
        const scriptRelativePath = path.relative(scriptDir, absoluteScriptPath);

        // 不再使用模块解析器，直接通过 NODE_PATH 设置模块搜索路径

        // 设置 Midscene 环境变量（优先使用传入的配置，其次环境变量，最后默认值）
        const getConfigValue = (configValue: string | undefined, envKey: string, defaultValue: string): string => {
            if (configValue) return configValue;
            return process.env[envKey] || defaultValue;
        };

        const defaultModel = midsceneConfig?.defaultModel || {};
        const planningModel = midsceneConfig?.planningModel || {};
        const insightModel = midsceneConfig?.insightModel || {};

        // 默认模型配置
        const midsceneBaseURL = getConfigValue(
            defaultModel.baseURL,
            'MIDSCENE_MODEL_BASE_URL',
            'https://dashscope.aliyuncs.com/compatible-mode/v1'
        );
        const midsceneApiKey = getConfigValue(
            defaultModel.apiKey,
            'MIDSCENE_MODEL_API_KEY',
            ''
        );
        const midsceneModelName = getConfigValue(
            defaultModel.modelName,
            'MIDSCENE_MODEL_NAME',
            'qwen3-vl-plus'
        );
        const midsceneModelFamily = getConfigValue(
            defaultModel.modelFamily,
            'MIDSCENE_MODEL_FAMILY',
            'qwen3-vl'
        );

        // Planning 模型配置（可选，如果未配置则使用默认模型）
        const planningBaseURL = planningModel.baseURL || midsceneBaseURL;
        const planningApiKey = planningModel.apiKey || midsceneApiKey;
        const planningModelName = planningModel.modelName || midsceneModelName;
        const planningModelFamily = planningModel.modelFamily || midsceneModelFamily;

        // Insight 模型配置（可选，如果未配置则使用默认模型）
        const insightBaseURL = insightModel.baseURL || midsceneBaseURL;
        const insightApiKey = insightModel.apiKey || midsceneApiKey;
        const insightModelName = insightModel.modelName || midsceneModelName;
        const insightModelFamily = insightModel.modelFamily || midsceneModelFamily;
        
        // 检查 Midscene 环境变量（Android 脚本需要）
        if (isAndroid && (!midsceneBaseURL || !midsceneApiKey)) {
            const errorMsg = 'Midscene 环境变量未配置！\n\n' +
                'Android 测试需要配置以下环境变量：\n' +
                '  - MIDSCENE_MODEL_BASE_URL: 模型服务地址（如 https://api.example.com/v1）\n' +
                '  - MIDSCENE_MODEL_API_KEY: API Key\n' +
                '  - MIDSCENE_MODEL_NAME: 模型名称（可选，如 GLM-4.7）\n' +
                '  - MIDSCENE_MODEL_FAMILY: 模型系列（可选，如 qwen）\n\n' +
                '[提示] 配置方法：\n' +
                '  1. 在 VS Code 设置中配置（如果支持）\n' +
                '  2. 或在终端中运行：\n' +
                '     export MIDSCENE_MODEL_BASE_URL="https://你的模型服务地址/v1"\n' +
                '     export MIDSCENE_MODEL_API_KEY="你的 API Key"\n' +
                '     export MIDSCENE_MODEL_NAME="你的模型名称"\n' +
                '     export MIDSCENE_MODEL_FAMILY="你的模型系列"\n' +
                '  3. 然后重启 VS Code 扩展主机';
            
            logger.error(errorMsg);
            if (onProgress) {
                onProgress(errorMsg);
            }
            throw new Error(errorMsg);
        }
        
        // 设置 Midscene 运行目录（用于日志等），避免权限问题
        const midsceneRunDir = path.join(this.runtimeModulesPath, '.midscene-run');
        if (!fs.existsSync(midsceneRunDir)) {
            try {
                fs.mkdirSync(midsceneRunDir, { recursive: true });
            } catch (e) {
                // 如果创建失败，使用系统临时目录
                logger.warn(`无法创建 Midscene 运行目录 ${midsceneRunDir}，将使用系统临时目录`);
            }
        }
        
        // 检测并设置 Android SDK 环境变量（Android 脚本需要）
        let androidSdkRoot = process.env.ANDROID_SDK_ROOT || process.env.ANDROID_HOME;
        if (isAndroid && !androidSdkRoot) {
            // 尝试从 adb 路径推断 Android SDK 路径
            try {
                const { execSync } = require('child_process');
                const adbPath = execSync('which adb', { encoding: 'utf8' }).trim();
                if (adbPath) {
                    // adb 通常在 platform-tools 目录下，SDK 根目录是 platform-tools 的父目录
                    const platformToolsDir = path.dirname(adbPath);
                    const possibleSdkRoot = path.dirname(platformToolsDir);
                    if (fs.existsSync(possibleSdkRoot) && fs.existsSync(path.join(possibleSdkRoot, 'platform-tools'))) {
                        androidSdkRoot = possibleSdkRoot;
                        logger.info(`自动检测到 Android SDK: ${androidSdkRoot}`);
                    }
                }
            } catch (e: any) {
                logger.warn(`无法自动检测 Android SDK 路径: ${e?.message || String(e)}`);
            }
        }
        
        const env: NodeJS.ProcessEnv = {
            ...process.env,
            // 默认模型（视觉模型，用于元素定位）
            MIDSCENE_MODEL_BASE_URL: midsceneBaseURL,
            MIDSCENE_MODEL_API_KEY: midsceneApiKey,
            MIDSCENE_MODEL_NAME: midsceneModelName,
            MIDSCENE_MODEL_FAMILY: midsceneModelFamily,
            // Planning 模型（如果配置了独立模型）
            ...(planningModel.baseURL && planningModel.baseURL !== midsceneBaseURL ? {
                MIDSCENE_PLANNING_MODEL_BASE_URL: planningBaseURL,
                MIDSCENE_PLANNING_MODEL_API_KEY: planningApiKey,
                MIDSCENE_PLANNING_MODEL_NAME: planningModelName,
                MIDSCENE_PLANNING_MODEL_FAMILY: planningModelFamily
            } : {}),
            // Insight 模型（如果配置了独立模型）
            ...(insightModel.baseURL && insightModel.baseURL !== midsceneBaseURL ? {
                MIDSCENE_INSIGHT_MODEL_BASE_URL: insightBaseURL,
                MIDSCENE_INSIGHT_MODEL_API_KEY: insightApiKey,
                MIDSCENE_INSIGHT_MODEL_NAME: insightModelName,
                MIDSCENE_INSIGHT_MODEL_FAMILY: insightModelFamily
            } : {}),
            MIDSCENE_RUN_DIR: midsceneRunDir, // 设置运行目录，避免日志目录创建问题
            // 禁用 debug 输出，避免模块加载时的阻塞
            DEBUG: '',
            // 确保 NODE_PATH 包含插件依赖路径
            NODE_PATH: path.join(this.runtimeModulesPath, 'node_modules')
        };
        
        // 如果检测到 Android SDK，设置环境变量
        if (isAndroid && androidSdkRoot) {
            env.ANDROID_SDK_ROOT = androidSdkRoot;
            env.ANDROID_HOME = androidSdkRoot;
            logger.info(`已设置 Android SDK 环境变量: ANDROID_SDK_ROOT=${androidSdkRoot}`);
        } else if (isAndroid && !androidSdkRoot) {
            logger.warn(`未设置 ANDROID_SDK_ROOT 或 ANDROID_HOME，Android 脚本可能无法正常工作`);
        }
        
        // 输出环境变量配置状态（用于调试，但不输出敏感信息）
        if (isAndroid) {
            logger.info(`Midscene 环境变量配置:`);
            logger.info(`   默认模型:`);
            logger.info(`     - BASE_URL: ${midsceneBaseURL ? '已设置' : '未设置'}`);
            logger.info(`     - API_KEY: ${midsceneApiKey ? '已设置' : '未设置'}`);
            logger.info(`     - MODEL_NAME: ${midsceneModelName || '（未设置）'}`);
            logger.info(`     - MODEL_FAMILY: ${midsceneModelFamily || '（未设置）'}`);
            if (planningModel.baseURL && planningModel.baseURL !== midsceneBaseURL) {
                logger.info(`   Planning 模型:`);
                logger.info(`     - BASE_URL: ${planningBaseURL}`);
                logger.info(`     - MODEL_NAME: ${planningModelName}`);
            }
            if (insightModel.baseURL && insightModel.baseURL !== midsceneBaseURL) {
                logger.info(`   Insight 模型:`);
                logger.info(`     - BASE_URL: ${insightBaseURL}`);
                logger.info(`     - MODEL_NAME: ${insightModelName}`);
            }
        }

        logger.info(`运行脚本: ${absoluteScriptPath}`);
        logger.info(`工作目录: ${scriptDir}`);
        logger.info(`使用插件内部的依赖: ${this.runtimeModulesPath}`);
        logger.info(`直接通过 NODE_PATH 设置模块搜索路径（不使用模块解析器）`);

        try {
            // 方案：先编译 TypeScript 为 JavaScript，然后运行
            // 这样可以避免 tsx 的 IPC 权限问题
            const nodeModulesPath = path.join(this.runtimeModulesPath, 'node_modules');
            const tscPath = path.join(nodeModulesPath, '.bin', 'tsc');
            
            // 创建临时编译目录
            const compileDir = path.join(this.runtimeModulesPath, '.compiled-tests');
            if (!fs.existsSync(compileDir)) {
                fs.mkdirSync(compileDir, { recursive: true });
            }
            
            // 编译后的 JS 文件路径
            const compiledScriptPath = path.join(compileDir, path.basename(scriptPath, '.ts') + '.js');
            const compiledScriptRelativePath = path.relative(scriptDir, compiledScriptPath);
            
            logger.info(`准备编译并运行脚本:`);
            logger.info(`   - TypeScript 文件: ${scriptRelativePath}`);
            logger.info(`   - 编译输出: ${compiledScriptRelativePath}`);
            logger.info(`   - 工作目录: ${scriptDir}`);
            
            const { spawn, execSync } = require('child_process');
            const stdio: any = captureOutput ? ['pipe', 'pipe', 'pipe'] : 'inherit';
            
            // 先编译 TypeScript
            try {
                logger.info(`正在编译 TypeScript...`);
                // 使用 tsc 编译单个文件
                // 注意：即使有类型错误，TypeScript 也会生成 JS 文件（除非使用 --noEmitOnError）
                // 我们允许类型错误，因为运行时模块解析器会正确处理模块加载
                const compileCommand = `"${tscPath}" "${absoluteScriptPath}" --outDir "${compileDir}" --module commonjs --target ES2020 --esModuleInterop --skipLibCheck --moduleResolution node --resolveJsonModule`;
                
                let compileOutput = '';
                let compileErrorOutput = '';
                let compileExitCode = 0;
                
                try {
                    const result = execSync(compileCommand, {
                        cwd: scriptDir,
                        env: {
                            ...env,
                            NODE_PATH: path.join(this.runtimeModulesPath, 'node_modules')
                        },
                        stdio: captureOutput ? 'pipe' : 'inherit',
                        encoding: 'utf8'
                    });
                    if (captureOutput && result) {
                        compileOutput = result.toString();
                    }
                } catch (compileError: any) {
                    compileExitCode = compileError.status || 1;
                    if (captureOutput) {
                        compileOutput = compileError.stdout?.toString() || '';
                        compileErrorOutput = compileError.stderr?.toString() || '';
                    } else {
                        compileErrorOutput = compileError.message || '';
                    }
                    
                    // 即使有类型错误，也检查是否生成了 JS 文件
                    // TypeScript 默认会在有错误时也生成文件（除非使用 --noEmitOnError）
                    if (!fs.existsSync(compiledScriptPath)) {
                        // 如果文件不存在，说明编译真的失败了
                        logger.error(`TypeScript 编译失败，未生成文件`, undefined, compileOutput, compileErrorOutput);
                        throw new Error(`TypeScript 编译失败: ${compileErrorOutput || compileError.message}`);
                    } else {
                        // 文件已生成，即使有类型错误也继续
                        logger.warn(`TypeScript 编译有类型警告，但已生成 JavaScript 文件`);
                        if (compileErrorOutput && compileErrorOutput.length < 1000) {
                            logger.debug(`类型警告: ${compileErrorOutput.substring(0, 500)}`);
                        }
                    }
                }
                
                // 验证编译后的文件是否存在
                if (!fs.existsSync(compiledScriptPath)) {
                    throw new Error(`编译后的文件不存在: ${compiledScriptPath}`);
                }
                
                // 在编译后的 JS 文件开头添加调试输出
                let compiledContent = fs.readFileSync(compiledScriptPath, 'utf8');
                if (!compiledContent.includes('[DEBUG] Script started')) {
                    const debugHeader = `console.log('[DEBUG] Script started');\nconsole.log('[DEBUG] About to require @midscene/android...');\n`;
                    compiledContent = debugHeader + compiledContent;
                    fs.writeFileSync(compiledScriptPath, compiledContent, 'utf8');
                    logger.success(`已添加调试输出到编译后的文件`);
                }
                
                logger.success(`TypeScript 编译完成: ${compiledScriptPath}`);
            } catch (compileError: any) {
                logger.error(`TypeScript 编译失败`, compileError);
                throw new Error(`TypeScript 编译失败: ${compileError.message}`);
            }
            
            return new Promise((resolve, reject) => {
                // 设置超时（10分钟）
                const timeout = setTimeout(() => {
                    logger.error('脚本执行超时，正在终止进程...');
                    child.kill('SIGTERM');
                    reject(new Error('脚本执行超时（10分钟）。'));
                }, 600000); // 10 分钟

                logger.info(`正在启动子进程...`);
                logger.info(`   执行命令: node ${compiledScriptRelativePath}`);
                logger.info(`   工作目录: ${scriptDir}`);
                logger.info(`   编译后的脚本: ${compiledScriptPath}`);
                logger.info(`   脚本是否存在: ${fs.existsSync(compiledScriptPath)}`);
                
                // 使用 node 直接运行编译后的 JavaScript
                // 不使用模块解析器，直接通过 NODE_PATH 设置模块搜索路径
                const nodeArgs = [
                    '--trace-warnings',
                    '--trace-uncaught',
                    compiledScriptRelativePath
                ];
                logger.info(`Node.js 参数: ${nodeArgs.join(' ')}`);
                logger.info(`不使用模块解析器，直接通过 NODE_PATH 设置模块搜索路径`);
                const child = spawn('node', nodeArgs, {
                    cwd: scriptDir,
                    env,
                    stdio,
                    shell: true
                });
                
                logger.success(`子进程已启动，PID: ${child.pid}`);
                
                // 立即检查进程是否还在运行
                setTimeout(() => {
                    try {
                        process.kill(child.pid!, 0);
                        logger.success(`进程 ${child.pid} 仍在运行`);
                    } catch (e) {
                        logger.error(`进程 ${child.pid} 已退出`);
                    }
                }, 1000);
                
                // 监听进程启动错误
                child.once('spawn', () => {
                    logger.success(`子进程 spawn 成功，PID: ${child.pid}`);
                    // 立即检查进程是否还在运行
                    setTimeout(() => {
                        try {
                            process.kill(child.pid!, 0); // 信号 0 只检查进程是否存在
                            logger.success(`进程 ${child.pid} 仍在运行`);
                        } catch (e) {
                            logger.error(`进程 ${child.pid} 已不存在`);
                        }
                    }, 1000);
                });
                
                // 监听进程的标准输入/输出/错误流的状态
                if (child.stdin) {
                    child.stdin.on('error', (err: Error) => {
                        logger.error(`stdin 错误`, err);
                    });
                }
                
                if (child.stdout) {
                    child.stdout.on('error', (err: Error) => {
                        logger.error(`stdout 流错误`, err);
                    });
                }
                
                if (child.stderr) {
                    child.stderr.on('error', (err: Error) => {
                        logger.error(`stderr 流错误`, err);
                    });
                }

                let stdout = '';
                let stderr = '';
                let lastOutputTime = Date.now();
                let outputCount = 0;
                let errorCount = 0;
                
                if (captureOutput && child.stdout && child.stderr) {
                    child.stdout.setEncoding('utf8');
                    child.stderr.setEncoding('utf8');
                    
                    logger.info(`已设置输出监听器（stdout/stderr）`);
                    
                    // 处理输出数据，实时传递给 UI
                    const processOutput = (data: string, isStderr: boolean) => {
                        const output = data.toString();
                        if (isStderr) {
                            stderr += output;
                            errorCount++;
                        } else {
                            stdout += output;
                            outputCount++;
                        }
                        lastOutputTime = Date.now();
                        
                        // 详细日志：输出所有内容（包括小片段）
                        logger.debug(`[Script ${isStderr ? 'Error' : 'Output'}] (${isStderr ? errorCount : outputCount})`, output);
                        
                        // 清理输出：移除 ANSI 转义码和进度条噪音
                        let cleanOutput = output
                            // 移除 ANSI 转义码（颜色、光标移动等）
                            .replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '')
                            // 移除进度条（Playwright 下载时的进度条）
                            .replace(/\|.*?\|.*?of.*?MiB/g, '')
                            .replace(/\|.*?\|.*?%/g, '')
                            .trim();

                        // 过滤掉对用户无意义的底层 ADB 调试日志，只保留对话/步骤信息
                        const noisyPatterns = [
                            /ADB Running/i,
                            /running 'adb/i,
                            /daemon not running/i,
                            /daemon started successfully/i,
                            /Performing adb/i
                        ];
                        if (noisyPatterns.some(re => re.test(cleanOutput) || re.test(output))) {
                            return;
                        }
                        // Android 时若启用 suppressScriptOutputProgress，不转发脚本输出，仅通过 log 解析展示中文步骤
                        if (opts?.suppressScriptOutputProgress) {
                            return;
                        }
                        if (cleanOutput && cleanOutput.length > 0) {
                            if (onProgress) {
                                onProgress(cleanOutput);
                            }
                        } else if (output.trim().length > 0) {
                            if (onProgress) {
                                onProgress(output);
                            }
                        }
                    };
                    
                    child.stdout.on('data', (d: string) => {
                        logger.debug(`收到 stdout 数据，长度: ${d.length}`);
                        processOutput(d, false);
                    });
                    
                    child.stderr.on('data', (d: string) => {
                        logger.debug(`收到 stderr 数据，长度: ${d.length}`);
                        processOutput(d, true);
                    });
                    
                    // 监听流结束
                    child.stdout.on('end', () => {
                        logger.info(`stdout 流已结束，共收到 ${outputCount} 条输出`);
                    });
                    
                    child.stderr.on('end', () => {
                        logger.info(`stderr 流已结束，共收到 ${errorCount} 条错误输出`);
                    });
                } else {
                    logger.warn(`未设置输出捕获（captureOutput=${captureOutput}, stdout=${!!child.stdout}, stderr=${!!child.stderr}）`);
                }
                
                // 添加心跳检测：如果 2 分钟没有任何输出，提示用户
                const startTime = Date.now();
                const heartbeatInterval = setInterval(() => {
                    const timeSinceLastOutput = Date.now() - lastOutputTime;
                    const totalTime = Date.now() - startTime;
                    logger.debug(`心跳检测 - 距离上次输出: ${Math.round(timeSinceLastOutput / 1000)} 秒, 总执行时间: ${Math.round(totalTime / 1000)} 秒`);
                    logger.debug(`输出统计: stdout=${outputCount} 条, stderr=${errorCount} 条, stdout长度=${stdout.length} 字符, stderr长度=${stderr.length} 字符`);
                    
                    // 检查进程是否还在运行
                    try {
                        if (child.pid) {
                            process.kill(child.pid, 0); // 信号 0 只检查进程是否存在
                            logger.debug(`进程状态: 进程 ${child.pid} 仍在运行`);
                        } else {
                            logger.warn(`进程状态: PID 未知`);
                        }
                    } catch (e: any) {
                        logger.warn(`进程状态: 进程可能已退出 (${e.message})`);
                    }
                    
                    // 如果超过 1 分钟没有任何输出，给出警告
                    if (timeSinceLastOutput > 60000 && timeSinceLastOutput <= 120000) {
                        logger.warn(`警告: 已超过 1 分钟没有任何输出`);
                    }
                    
                    // 如果超过 2 分钟没有任何输出，给出更详细的提示
                    if (timeSinceLastOutput > 120000) {
                        const heartbeatMsg = `脚本执行中，已等待 ${Math.round(timeSinceLastOutput / 1000)} 秒，但没有任何输出...\n\n` +
                            `可能的原因：\n` +
                            `1. 脚本正在等待用户交互（但 Android 脚本应该自动执行）\n` +
                            `2. 模块加载失败（但错误应该被捕获）\n` +
                            `3. 脚本卡在某个异步操作中（如 getConnectedDevices()）\n` +
                            `4. Midscene 正在初始化但未输出日志\n` +
                            `5. tsx 执行脚本时遇到问题但未输出错误`;
                        logger.warn(heartbeatMsg);
                        if (onProgress) {
                            onProgress(heartbeatMsg);
                        }
                    }
                }, 30000); // 每 30 秒检查一次（更频繁）

                child.on('close', (code: number | null, signal: string | null) => {
                    clearTimeout(timeout);
                    clearInterval(heartbeatInterval);
                    
                    logger.progress(`脚本执行完成 - 退出码: ${code}, 信号: ${signal || '无'}`);
                    logger.info(`标准输出: ${stdout.length} 字符, ${outputCount} 条`);
                    logger.info(`错误输出: ${stderr.length} 字符, ${errorCount} 条`);
                    
                    // 输出完整内容（用于调试）
                    if (stdout && stdout.trim().length > 0) {
                        logger.debug(`完整标准输出:\n${stdout}`);
                    } else {
                        logger.debug(`标准输出为空`);
                    }
                    
                    if (stderr && stderr.trim().length > 0) {
                        logger.error(`完整错误输出`, undefined, stderr);
                        if (onProgress) {
                            onProgress(`脚本执行时出现错误:\n${stderr.substring(0, 1000)}`);
                        }
                    } else {
                        logger.debug(`错误输出为空`);
                    }
                    
                    if (captureOutput) {
                        resolve({ stdout, stderr, code: code ?? -1 });
                    } else if (code === 0) {
                        resolve();
                    } else {
                        // 构建详细的错误信息
                        let errorMsg = `脚本执行失败，退出码: ${code}`;
                        if (signal) {
                            errorMsg += `, 信号: ${signal}`;
                        }
                        if (stdout && stdout.trim().length > 0) {
                            errorMsg += `\n\n标准输出:\n${stdout}`;
                        } else {
                            errorMsg += `\n\n标准输出: （无输出）`;
                        }
                        if (stderr && stderr.trim().length > 0) {
                            errorMsg += `\n\n错误输出:\n${stderr}`;
                        } else {
                            errorMsg += `\n\n错误输出: （无输出）`;
                        }
                        // 如果没有输出，可能是环境变量问题
                        if (!stdout && !stderr) {
                            errorMsg += '\n\n[提示] 脚本可能因为以下原因无法启动：';
                            errorMsg += '\n   1. 缺少 Midscene 环境变量（但已设置默认值）';
                            errorMsg += '\n   2. 模块解析失败';
                            errorMsg += '\n   3. 脚本语法错误';
                            errorMsg += '\n   4. 依赖未正确安装';
                        }
                        reject(new Error(errorMsg));
                    }
                });

                child.on('error', (err: any) => {
                    clearTimeout(timeout);
                    clearInterval(heartbeatInterval);
                    logger.error(`子进程启动失败`, err, `TypeScript 编译器路径: ${tscPath}`, `脚本路径: ${scriptRelativePath}`, `工作目录: ${scriptDir}`);
                    
                    const errorMsg = `无法启动脚本: ${err.message}\n\n可能的原因：\n1. TypeScript 编译器未正确安装或路径错误\n2. 模块解析脚本路径错误\n3. 脚本文件不存在或无法访问\n4. Node.js 版本不兼容`;
                    logger.error(errorMsg);
                    if (onProgress) {
                        onProgress(errorMsg);
                    }
                    reject(new Error(errorMsg));
                });
                
                // 添加进程退出监听（即使没有输出）
                child.on('exit', (code: number | null, signal: string | null) => {
                    logger.debug(`子进程 exit 事件触发，退出码: ${code}, 信号: ${signal}`);
                });
                
                // 监听进程断开连接
                child.on('disconnect', () => {
                    logger.debug(`子进程 disconnect 事件触发`);
                });
            });
        } catch (error) {
            throw error;
        }
    }

    /**
     * 检查 Playwright 浏览器是否已下载
     */
    private async checkPlaywrightBrowsersInstalled(): Promise<boolean> {
        const playwrightPath = path.join(this.runtimeModulesPath, 'node_modules', '@playwright', 'test');
        if (!fs.existsSync(playwrightPath)) {
            return false;
        }

        const platform = os.platform();
        const browsersPath1 = path.join(playwrightPath, '.local-browsers');
        const browsersPath2 = path.join(this.runtimeModulesPath, 'node_modules', '@playwright', 'test', '.local-browsers');
        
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

        return checkBrowsersInstalled(browsersPath1) || checkBrowsersInstalled(browsersPath2);
    }

    /**
     * 获取运行命令（用于在终端中显示）
     */
    getRunCommand(scriptPath: string, isAndroid: boolean): string {
        const scriptName = path.basename(scriptPath);
        const extensionModules = this.runtimeModulesPath.replace(/\\/g, '/');
        return `npx --prefix "${extensionModules}" tsx ${scriptName}`;
    }
}
