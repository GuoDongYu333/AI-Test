/**
 * AI TDD 工作流服务：编排 LLM、Prompt、代码分析，不包含具体 prompt 与模型实现
 */
import { AIService } from './aiService';
import { ProjectAnalyzer, ProjectIndex, RelevantFile, RelevantChunk } from './projectAnalyzer';
import { ConfigService } from './configService';
import {
    buildPrdPrompt,
    buildVitestPrompt,
    buildImplementationPrompt,
    buildVerifyPrompt,
    buildE2ePrompt,
    buildPrdClarificationPrompt
} from '../core/prompts';
import { extractJSON } from '../core/utils/jsonExtractor';
import {
    PRDContent,
    TestFile,
    ImplementationFile,
    TestResult,
    CodeVerification,
    E2ETestFile,
    WorkflowProgress,
    WorkflowStep,
    WorkflowRequest,
    WorkflowResult,
    PRDClarification,
    PRDClarificationQuestion
} from '../types/workflow';
import * as path from 'path';
import * as fs from 'fs';
import { execSync } from 'child_process';
import { MidsceneRunner } from './midsceneRunner';
import { VitestExecutor } from './executors/vitestExecutor';
import { PlaywrightExecutor } from './executors/playwrightExecutor';
import { Logger } from '../core/utils/logger';

const logger = Logger.getInstance().module('WorkflowService');

export class WorkflowService {
    private aiService: AIService;
    private projectAnalyzer: ProjectAnalyzer;
    private midsceneRunner: MidsceneRunner;
    private vitestExecutor: VitestExecutor;
    private playwrightExecutor: PlaywrightExecutor;
    private progress: WorkflowProgress;
    private onProgressUpdate?: (progress: WorkflowProgress) => void;
    /** 回调函数：当需要用户澄清 PRD 时调用 */
    private onPrdClarificationNeeded?: (questions: PRDClarificationQuestion[]) => Promise<Record<string, string>>;

    constructor(midsceneRunner: MidsceneRunner) {
        this.aiService = new AIService();
        this.midsceneRunner = midsceneRunner;
        this.projectAnalyzer = new ProjectAnalyzer(this.aiService);
        // 初始化执行器（使用相同的 extensionPath）
        const extensionPath = midsceneRunner.getRuntimeModulesPath().replace(/\/runtime_modules$/, '');
        this.vitestExecutor = new VitestExecutor(extensionPath);
        this.playwrightExecutor = new PlaywrightExecutor(extensionPath);
        this.progress = {
            currentStep: 0,
            totalSteps: 4,
            steps: [
                { step: 1, name: '解析 PRD', status: 'pending' },
                { step: 2, name: '分析代码库', status: 'pending' },
                { step: 3, name: '生成 Vitest 测试', status: 'pending' },
                { step: 4, name: '运行单元测试', status: 'pending' }
            ],
            completed: false
        };
    }

    /**
     * 检查 adb 连接状态（用于 Android Midscene 脚本）
     */
    private checkAdbConnection(): { connected: boolean; devices: string[] } {
        try {
            const output = execSync('adb devices -l', { encoding: 'utf8', timeout: 3000 });
            const lines = output.split('\n').filter(l => l.trim() && !l.includes('List of devices'));
            const devices = lines
                .filter(l => l.includes('device'))
                .map(l => {
                    const match = l.match(/^(\S+)\s+device/);
                    return match ? match[1] : null;
                })
                .filter((d): d is string => d !== null);
            return { connected: devices.length > 0, devices };
        } catch (e) {
            // adb 未安装或命令失败
            return { connected: false, devices: [] };
        }
    }

    /**
     * 收集现有测试文件的大纲信息（describe / it / test 标题），用于辅助生成 Midscene 脚本
     */
    private collectTestContext(projectPath: string): string {
        const testSummaries: string[] = [];
        const SKIP_DIRS = ['node_modules', '.git', 'dist', 'build', 'out'];
        const TEST_EXTS = ['.test.ts', '.test.tsx', '.spec.ts', '.spec.tsx', '.test.js', '.spec.js'];

        const walk = (dir: string, depth: number = 0) => {
            if (depth > 4) return; // 防止过深递归
            if (!fs.existsSync(dir)) return;

            const entries = fs.readdirSync(dir);
            for (const entry of entries) {
                const fullPath = path.join(dir, entry);
                const stat = fs.statSync(fullPath);

                if (stat.isDirectory()) {
                    if (SKIP_DIRS.includes(entry)) continue;
                    walk(fullPath, depth + 1);
                    continue;
                }

                if (!stat.isFile()) continue;

                const ext = path.extname(entry);
                const rel = path.relative(projectPath, fullPath).replace(/\\/g, '/');

                const looksLikeTestFile =
                    TEST_EXTS.includes(ext) ||
                    rel.includes('/tests/') ||
                    rel.includes('/__tests__/') ||
                    rel.toLowerCase().includes('.spec.') ||
                    rel.toLowerCase().includes('.test.');

                if (!looksLikeTestFile) continue;

                try {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    const titles: string[] = [];

                    const collect = (regex: RegExp) => {
                        let m: RegExpExecArray | null;
                        while ((m = regex.exec(content)) !== null) {
                            if (m[1]) titles.push(m[1]);
                        }
                    };

                    collect(/describe\s*\(\s*['"`](.+?)['"`]/g);
                    collect(/it\s*\(\s*['"`](.+?)['"`]/g);
                    collect(/test\s*\(\s*['"`](.+?)['"`]/g);

                    if (titles.length) {
                        const header = `FILE: ${rel}`;
                        const body = titles
                            .slice(0, 30)
                            .map(t => `- ${t}`)
                            .join('\n');
                        testSummaries.push(`${header}\n${body}`);
                    }
                } catch (e) {
                    // 读取测试文件失败，静默处理
                }
            }
        };

        // 优先扫描常见测试目录
        const candidates = [
            path.join(projectPath, 'tests'),
            path.join(projectPath, 'test'),
            path.join(projectPath, 'src', 'tests'),
            path.join(projectPath, 'src', '__tests__'),
            projectPath
        ];

        const visited = new Set<string>();
        for (const dir of candidates) {
            if (!visited.has(dir) && fs.existsSync(dir)) {
                visited.add(dir);
                walk(dir, 0);
            }
        }

        if (!testSummaries.length) {
            logger.info('未发现测试文件大纲，将仅根据 PRD + 代码库上下文生成 Midscene 脚本。');
            return '';
        }

        let context = testSummaries.join('\n\n');
        const MAX_LEN = 8000;
        if (context.length > MAX_LEN) {
            context = context.slice(0, MAX_LEN) + '\n...\n(测试大纲过长，已截断)';
        }
        logger.info(`已收集测试文件大纲，文件数: ${testSummaries.length}`);
        return context;
    }

    /**
     * 设置进度更新回调
     */
    setProgressCallback(callback: (progress: WorkflowProgress) => void) {
        this.onProgressUpdate = callback;
    }

    /**
     * 更新步骤状态
     */
    private updateStep(step: number, status: WorkflowStep['status'], result?: any, error?: string) {
        this.progress.steps[step - 1].status = status;
        if (result) {
            this.progress.steps[step - 1].result = result;
        }
        if (error) {
            this.progress.steps[step - 1].error = error;
        }
        this.progress.currentStep = step;
        
        if (this.onProgressUpdate) {
            this.onProgressUpdate(this.progress);
        }
    }

    /**
     * 执行完整的 TDD 工作流
     */
    async executeWorkflow(request: WorkflowRequest): Promise<WorkflowResult> {
        logger.info('开始执行 AI TDD 工作流...');

        try {
            // 步骤 1: 解析 PRD
            this.updateStep(1, 'running');
            const prdContent = await this.parsePRD(
                request.prd,
                request.apiKey || '',
                request.baseURL || '',
                request.model || 'GLM-4.7'
            );
            this.updateStep(1, 'completed', prdContent);

            // 步骤 1.5: PRD 澄清（如果有需要澄清的问题）
            const questions = await this.analyzePrdClarification(
                prdContent,
                request.apiKey || '',
                request.baseURL || '',
                request.model || 'GLM-4.7'
            );

            let clarifiedPrd = prdContent;
            if (questions.length > 0 && this.onPrdClarificationNeeded) {
                logger.info(`发现 ${questions.length} 个需要澄清的问题，等待用户回答...`);
                const answers = await this.onPrdClarificationNeeded(questions);
                
                // 将用户的回答合并到 PRD 中
                clarifiedPrd = {
                    ...prdContent,
                    clarifications: answers
                };
                
                // 将澄清信息追加到 description 中，供后续生成使用
                const clarificationText = Object.entries(answers)
                    .map(([qId, answer]) => {
                        const question = questions.find(q => q.id === qId);
                        return question ? `Q: ${question.question}\nA: ${answer}` : '';
                    })
                    .filter(Boolean)
                    .join('\n\n');
                
                if (clarificationText) {
                    clarifiedPrd.description = `${clarifiedPrd.description}\n\n【澄清信息】\n${clarificationText}`;
                }
                
                logger.info('PRD 澄清完成，继续工作流');
            }

            // 步骤 2: 分析现有代码库
            this.updateStep(2, 'running');
            const codebaseContext = await this.analyzeCodebase(
                request.projectPath,
                clarifiedPrd,
                request.apiKey,
                request.baseURL,
                request.model
            );
            logger.info('代码库分析完成', codebaseContext);
            this.updateStep(2, 'completed', { codebaseContext });

            // 步骤 3: 生成 Vitest 测试（基于现有代码）
            this.updateStep(3, 'running');
            const testFiles = await this.generateVitestTests(
                clarifiedPrd,
                request.projectPath,
                request.apiKey || '',
                request.baseURL || '',
                request.model || 'GLM-4.7',
                codebaseContext
            );
            
            // 如果测试文件为空，说明生成失败
            if (!testFiles || testFiles.length === 0) {
                throw new Error('未能生成任何测试文件，请检查 AI 响应');
            }
            
            this.updateStep(3, 'completed', testFiles);

            // 步骤 4: 运行单元测试（等待用户手动写代码后）
            this.updateStep(4, 'running');
            const testResults = await this.runTests(request.projectPath);
            this.updateStep(4, 'completed', testResults);

            this.progress.completed = true;

            return {
                success: true,
                testFiles,
                implementationFiles: [], // 不再生成实现代码
                e2eFiles: [], // E2E 测试需要等测试通过后手动触发
                testResults,
                verification: { passed: true, issues: [], suggestions: [], coverage: 0 }
            };

        } catch (error: any) {
            logger.error('工作流执行失败', error);
            const currentStep = this.progress.currentStep;
            this.updateStep(currentStep, 'failed', undefined, error.message);
            
            return {
                success: false,
                testFiles: [],
                implementationFiles: [],
                e2eFiles: [],
                testResults: { passed: false, total: 0, passed_count: 0, failed_count: 0, output: '' },
                verification: { passed: false, issues: [], suggestions: [], coverage: 0 },
                error: error.message
            };
        }
    }

    /**
     * 在测试通过后生成 E2E 测试（手动触发）
     */
    async generateE2ETestsAfterTestsPass(
        prd: PRDContent,
        projectPath: string,
        apiKey: string,
        baseURL: string,
        model: string
    ): Promise<E2ETestFile[]> {
        logger.info('生成 Midscene E2E 测试（测试通过后）...');
        
        // 1) 基于 PRD + 代码库上下文 + 现有测试大纲生成 Midscene 控制脚本
        const codebaseContext = await this.analyzeCodebase(
            projectPath,
            prd,
            apiKey,
            baseURL,
            model
        );
        const testContext = this.collectTestContext(projectPath);
        const dynamicContext = this.buildE2eDynamicContext(prd, codebaseContext, testContext);

        const { system, user } = buildE2ePrompt({
            prdJson: JSON.stringify(prd, null, 2),
            codebaseContext,
            testContext,
            dynamicContext
        });
        const response = await this.aiService.chat({
            message: user,
            model,
            prompt: system,
            apiKey,
            baseURL
        });
        try {
            const result = extractJSON(response.message);
            if (!result.files || !Array.isArray(result.files)) {
                throw new Error('JSON 格式不正确：缺少 files 数组');
            }
            
            // 确保依赖已安装
            await this.midsceneRunner.getDependencyStatus();
            
            // 生成文件到插件的临时目录（而不是用户项目）
            const tempDir = path.join(this.midsceneRunner.getRuntimeModulesPath(), '.generated-tests');
            if (!fs.existsSync(tempDir)) {
                fs.mkdirSync(tempDir, { recursive: true });
            }
            
            return result.files.map((file: any) => {
                const content = file.content || '';
                const isAndroid = content.includes('@midscene/android') || 
                                 content.includes('AndroidAgent') || 
                                 content.includes('AndroidDevice');
                const isWeb = content.includes('@midscene/web') || 
                             content.includes('PlaywrightAgent');
                
                // 获取插件模块路径（用于非侵入式依赖加载）
                const extensionModulesPath = this.midsceneRunner.midsceneModulesPath.replace(/\\/g, '/');
                const nodeModulesPath = `${extensionModulesPath}/node_modules`;
                
                // 生成可运行的脚本（使用插件内部的依赖）
                let finalContent = '';
                
                if (isAndroid) {
                    // 不需要修改 import 路径，包装脚本会自动处理模块解析
                    // 保持原始的 import 语句，让包装脚本在运行时解析
                    finalContent = `/**
 * Midscene Android 控制脚本（由插件生成，使用插件内部的依赖）
 * 
 * 此脚本已保存到插件临时目录，不会污染用户项目
 * 执行方式：由 VS Code 插件直接运行（无需手动操作）
 * 
 * 运行前准备：
 * 1. 确保 adb 已安装并连接设备:
 *    - 安装 adb: 通过 Android Studio 或命令行工具
 *    - 连接手机: 设置 -> 开发者选项 -> 启用 USB 调试
 *    - 验证连接: adb devices -l
 * 
 * 2. 配置环境变量（在 .env 或终端中）:
 *    export MIDSCENE_MODEL_BASE_URL="https://你的模型服务地址/v1"
 *    export MIDSCENE_MODEL_API_KEY="你的 API Key"
 *    export MIDSCENE_MODEL_NAME="你的模型名称（如 GLM-4.7）"
 *    export MIDSCENE_MODEL_FAMILY="你的模型系列（如 qwen）"
 * 
 * 更多信息: https://midscenejs.com/zh/android-getting-started.html
 */

${content}`;
                } else if (isWeb) {
                    // 不需要修改 import 路径，包装脚本会自动处理模块解析
                    // 保持原始的 import 语句，让包装脚本在运行时解析
                    finalContent = `/**
 * Midscene Web 控制脚本（由插件生成，使用插件内部的依赖）
 * 
 * 此脚本已保存到插件临时目录，不会污染用户项目
 * 执行方式：由 VS Code 插件直接运行（无需手动操作）
 * 
 * 2. 配置环境变量（在 .env 或终端中）:
 *    export MIDSCENE_MODEL_BASE_URL="https://你的模型服务地址/v1"
 *    export MIDSCENE_MODEL_API_KEY="你的 API Key"
 *    export MIDSCENE_MODEL_NAME="你的模型名称"
 *    export MIDSCENE_MODEL_FAMILY="你的模型系列"
 * 
 * 更多信息: https://midscenejs.com/
 */

${content}`;
                } else {
                    finalContent = content;
                }
                
                // 保存到插件临时目录，不是用户项目
                const tempFilePath = path.join(tempDir, file.filename);
                fs.mkdirSync(path.dirname(tempFilePath), { recursive: true });
                fs.writeFileSync(tempFilePath, finalContent);
                
                return {
                    path: tempFilePath,  // 返回插件临时目录中的路径
                    content: finalContent,
                    framework: (isAndroid ? 'android' : 'playwright') as 'playwright' | 'android'
                };
            });
        } catch (error) {
            logger.error('E2E 测试生成失败', error, 'AI 响应:', response.message.substring(0, 500) + '...');
            return [];
        }
    }

    /**
     * 步骤 1.5: 分析现有代码库（code-chunk + 向量检索 + 影响分析 + 依赖扩展）
     */
    private async analyzeCodebase(
        projectPath: string,
        prd: PRDContent,
        apiKey?: string,
        baseURL?: string,
        model?: string
    ): Promise<string> {
        logger.info('分析现有代码库（code-chunk + 向量检索 + 影响分析 + 依赖扩展）...');

        try {
            // 1) 用 code-chunk 建立 chunk 索引（含依赖图）
            const index = await this.projectAnalyzer.buildChunkIndex(projectPath);
            logger.info(`已建立 chunk 索引，代码块数: ${index.chunks.length}`);
            if (index.fileDeps) {
                const depCount = Object.keys(index.fileDeps).length;
                logger.info(`已构建依赖图，涉及文件: ${depCount} 个`);
            }

            if (!index.chunks.length) {
                return '项目中暂无代码文件，将从零开始生成。';
            }

            const finalApiKey = apiKey || ConfigService.getApiKey();
            const finalBaseURL = baseURL || ConfigService.getBaseURL();

            // 未配置 API Key：跳过向量检索，按页面优先取前 K 个 chunk
            if (!finalApiKey) {
                logger.warn('未配置 API Key，跳过向量检索，使用默认 chunk 顺序。');
                return this.projectAnalyzer.buildContextFromRelevantChunks(index, []);
            }

            // 2) 用 embedding 检索 Top-K 相关 chunk（seed，粗粒度）
            const seed = await this.projectAnalyzer.findRelevantChunksByPRD(prd, index, {
                apiKey: finalApiKey,
                baseURL: finalBaseURL
            });

            logger.info(`向量检索结果（seed）: ${seed.length} 个相关代码块`);

            // 3) 【新增】影响分析：精确定位 PRD 要改的具体位置
            const impactScope = await this.projectAnalyzer.analyzeImpactScope(
                prd,
                seed,
                index,
                {
                    apiKey: finalApiKey,
                    baseURL: finalBaseURL,
                    model: model || 'qwen-turbo' // 影响分析可以用小模型
                }
            );

            let expanded: RelevantChunk[];

            if (impactScope.impactPoints.length > 0) {
                // 4a) 基于精确定位扩展依赖（推荐路径）
                logger.info(`影响分析成功：定位到 ${impactScope.impactPoints.length} 个精确位置`);
                expanded = this.projectAnalyzer.expandRelevantChunksByImpactScope(index, impactScope, {
                    maxDepth: 2,
                    maxFiles: 50 // 降低 maxFiles，因为起点更精确
                });
                logger.info(`基于影响范围扩展后: ${expanded.length} 个相关代码块`);
            } else {
                // 4b) 容错：如果影响分析失败，回退到基于 seed 扩展
                logger.warn('影响分析未找到精确位置，回退到基于 seed 扩展依赖');
                expanded = this.projectAnalyzer.expandRelevantChunksByDependency(index, seed, {
                    maxDepth: 2,
                    maxFiles: 80
                });
                logger.info(`依赖扩展后: ${expanded.length} 个相关代码块（seed=${seed.length}, expanded=${expanded.length - seed.length}）`);
            }

            // 5) 拼接扩展后的 chunk 的 contextualizedText
            const context = this.projectAnalyzer.buildContextFromRelevantChunks(index, expanded);
            return context;
        } catch (error) {
            logger.error('代码库分析失败', error);
            return '无法分析代码库，将从零开始生成。';
        }
    }

    /**
     * 设置 PRD 澄清回调函数
     */
    setPrdClarificationHandler(handler: (questions: PRDClarificationQuestion[]) => Promise<Record<string, string>>) {
        this.onPrdClarificationNeeded = handler;
    }

    /**
     * 步骤 0.5: 分析 PRD 并生成澄清问题
     */
    async analyzePrdClarification(
        prd: PRDContent,
        apiKey: string,
        baseURL: string,
        model: string
    ): Promise<PRDClarificationQuestion[]> {
        logger.info('分析 PRD 澄清问题...');
        const prdJson = JSON.stringify(prd, null, 2);
        const { system, user } = buildPrdClarificationPrompt(prdJson);
        
        try {
            const response = await this.aiService.chat({
                message: user,
                model,
                prompt: system,
                apiKey,
                baseURL
            });

            const result = extractJSON(response.message);
            if (!result.questions || !Array.isArray(result.questions)) {
                logger.warn('PRD 澄清分析返回格式不正确，跳过澄清环节');
                return [];
            }

            const questions: PRDClarificationQuestion[] = result.questions.map((q: any) => ({
                id: q.id || '',
                question: q.question || '',
                category: q.category || '其他',
                options: q.options || null
            })).filter((q: PRDClarificationQuestion) => q.id && q.question);

            logger.info(`PRD 澄清分析完成：发现 ${questions.length} 个需要澄清的问题`);
            return questions;
        } catch (error) {
            logger.error('PRD 澄清分析失败', error);
            return [];
        }
    }

    /**
     * 步骤 1: 解析 PRD
     */
    async parsePRD(prdText: string, apiKey: string, baseURL: string, model: string): Promise<PRDContent> {
        logger.info('解析 PRD...');
        const { system, user } = buildPrdPrompt(prdText);
        const response = await this.aiService.chat({
            message: user,
            model,
            prompt: system,
            apiKey,
            baseURL
        });
        try {
            return extractJSON(response.message);
        } catch (error) {
            logger.error('PRD 解析失败', error, 'AI 响应:', response.message);
            return {
                title: '未命名功能',
                description: prdText,
                features: [],
                requirements: [],
                acceptanceCriteria: []
            };
        }
    }

    /**
     * 步骤 2: 生成 Vitest 测试（基于现有代码）
     */
    private async generateVitestTests(
        prd: PRDContent,
        projectPath: string,
        apiKey: string,
        baseURL: string,
        model: string,
        codebaseContext: string
    ): Promise<TestFile[]> {
        logger.info('生成 Vitest 测试...');
        const { system, user } = buildVitestPrompt({
            title: prd.title,
            description: prd.description,
            features: prd.features || [],
            requirements: prd.requirements || [],
            codebaseContext
        });
        const response = await this.aiService.chat({
            message: user,
            model,
            prompt: system,
            apiKey,
            baseURL
        });
        try {
            const result = extractJSON(response.message);
            
            if (!result.files || !Array.isArray(result.files)) {
                throw new Error('JSON 格式不正确：缺少 files 数组');
            }

            if (result.files.length === 0) {
                throw new Error('生成的测试文件列表为空');
            }

            return result.files.map((file: any) => ({
                // 兼容模型返回绝对路径或包含 src 前缀的相对路径
                path: (() => {
                    const filename: string = file.filename;
                    if (!filename) {
                        throw new Error('测试文件缺少 filename 字段');
                    }
                    if (path.isAbsolute(filename)) {
                        return filename;
                    }
                    if (filename.startsWith('src/')) {
                        return path.join(projectPath, filename);
                    }
                    return path.join(projectPath, 'src', filename);
                })(),
                content: file.content,
                framework: 'vitest' as const
            }));
        } catch (error) {
            const fullResponse = response.message;
            logger.error('测试生成失败', error, 'AI 完整响应长度:', fullResponse.length, 'AI 响应前 1000 字符:', fullResponse.substring(0, 1000));
            // 如果响应很长，也打印后 500 字符
            if (fullResponse.length > 1000) {
                logger.debug('AI 响应后 500 字符:', fullResponse.substring(fullResponse.length - 500));
            }
            // 抛出错误，让工作流失败
            throw new Error(`测试生成失败: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    /**
     * 步骤 3: TDD 编写代码（基于现有代码）
     */
    private async generateImplementation(
        testFiles: TestFile[], 
        projectPath: string, 
        apiKey: string, 
        baseURL: string, 
        model: string,
        codebaseContext: string
    ): Promise<ImplementationFile[]> {
        logger.info('TDD 编写代码...');

        const implementations: ImplementationFile[] = [];

        for (const testFile of testFiles) {
            const { system, user } = buildImplementationPrompt({
                testFilePath: testFile.path,
                testContent: testFile.content,
                codebaseContext
            });
            const response = await this.aiService.chat({
                message: user,
                model,
                prompt: system,
                apiKey,
                baseURL
            });
            try {
                const result = extractJSON(response.message);
                
                if (!result.filename || !result.content) {
                    throw new Error('JSON 格式不正确：缺少 filename 或 content');
                }

                implementations.push({
                    // 兼容模型返回绝对路径或包含 src 前缀的相对路径
                    path: (() => {
                        const filename: string = result.filename;
                        if (path.isAbsolute(filename)) {
                            return filename;
                        }
                        if (filename.startsWith('src/')) {
                            return path.join(projectPath, filename);
                        }
                        return path.join(projectPath, 'src', filename);
                    })(),
                    content: result.content,
                    language: 'typescript'
                });
            } catch (error) {
                logger.error('代码生成失败', error, 'AI 响应:', response.message.substring(0, 500) + '...');
            }
        }

        return implementations;
    }

    /**
     * 步骤 4: 运行测试（使用插件内部的 Vitest）
     */
    private async runTests(projectPath: string): Promise<TestResult> {
        logger.info('运行单元测试（使用插件内部的 Vitest）...');
        
        try {
            // 使用 VitestExecutor 运行测试
            const result = await this.vitestExecutor.runTests(projectPath);
            return result;
        } catch (error: any) {
            logger.error('测试执行失败', error);
            return {
                passed: false,
                total: 0,
                passed_count: 0,
                failed_count: 0,
                output: error.message || '测试执行失败'
            };
        }
    }

    /**
     * 修复失败的测试
     */
    private async fixFailedTests(
        testFiles: TestFile[],
        implementationFiles: ImplementationFile[],
        testResults: TestResult
    ): Promise<ImplementationFile[]> {
        logger.info('修复失败的测试...');

        // TODO: 实现测试修复逻辑
        return implementationFiles;
    }

    /**
     * 步骤 5: 代码验证
     */
    private async verifyCode(
        prd: PRDContent,
        testFiles: TestFile[],
        implementationFiles: ImplementationFile[],
        apiKey: string,
        baseURL: string,
        model: string
    ): Promise<CodeVerification> {
        logger.info('验证代码...');
        const { system, user } = buildVerifyPrompt({
            prdJson: JSON.stringify(prd, null, 2),
            implementationText: implementationFiles.map(f => `${f.path}:\n${f.content}`).join('\n\n')
        });
        const response = await this.aiService.chat({
            message: user,
            model,
            prompt: system,
            apiKey,
            baseURL
        });
        try {
            return extractJSON(response.message);
        } catch (error) {
            logger.error('验证结果解析失败', error, 'AI 响应:', response.message.substring(0, 500) + '...');
            return {
                passed: true,
                issues: [],
                suggestions: [],
                coverage: 0
            };
        }
    }

    /**
     * 步骤 6: 生成 Midscene E2E 测试
     */
    private async generateE2ETests(
        prd: PRDContent,
        implementationFiles: ImplementationFile[],
        projectPath: string,
        apiKey: string,
        baseURL: string,
        model: string
    ): Promise<E2ETestFile[]> {
        logger.info('生成 Midscene E2E 测试...');
        // 兼容旧入口：也补齐“固定 + 动态”prompt（基于当前项目代码与测试）
        const codebaseContext = await this.analyzeCodebase(
            projectPath,
            prd,
            apiKey,
            baseURL,
            model
        );
        const testContext = this.collectTestContext(projectPath);
        const dynamicContext = this.buildE2eDynamicContext(prd, codebaseContext, testContext);
        const { system, user } = buildE2ePrompt({
            prdJson: JSON.stringify(prd, null, 2),
            codebaseContext,
            testContext,
            dynamicContext
        });
        const response = await this.aiService.chat({
            message: user,
            model,
            prompt: system,
            apiKey,
            baseURL
        });
        try {
            const result = extractJSON(response.message);
            
            if (!result.files || !Array.isArray(result.files)) {
                throw new Error('JSON 格式不正确：缺少 files 数组');
            }

            return result.files.map((file: any) => ({
                path: path.join(projectPath, 'tests', 'e2e', file.filename),
                content: file.content,
                framework: 'playwright' as const
            }));
        } catch (error) {
            logger.error('E2E 测试生成失败', error, 'AI 响应:', response.message.substring(0, 500) + '...');
            return [];
        }
    }

    /**
     * 从 PRD + codebaseContext + testContext 中提取“动态上下文提要”
     * 目的：让 E2E 生成更贴合当前项目真实信息（入口/路由/包名/URL/用例标题等）
     * 注意：codebaseContext 已包含依赖扩展后的受影响文件，这里提取影响面信息
     */
    private buildE2eDynamicContext(prd: PRDContent, codebaseContext: string, testContext: string): string {
        const blocks: string[] = [];

        // 提取受影响的文件路径（从 codebaseContext 的注释行中提取）
        const filePaths = Array.from(new Set(
            (codebaseContext.match(/\/\/ --- (src\/[^\s]+) \[chunk \d+\] ---/g) || [])
                .map(m => {
                    const match = m.match(/\/\/ --- (src\/[^\s]+) \[chunk \d+\] ---/);
                    return match ? match[1] : null;
                })
                .filter((p): p is string => !!p)
        )).slice(0, 30);
        
        if (filePaths.length) {
            // 分类：页面、组件、服务等
            const pages = filePaths.filter(p => /pages|views|page|screen/i.test(p));
            const components = filePaths.filter(p => /components|component/i.test(p));
            const services = filePaths.filter(p => /services|service|api/i.test(p));
            const routers = filePaths.filter(p => /router|route/i.test(p));
            
            if (pages.length) {
                blocks.push(`- 受影响的页面/视图（依赖扩展后）:\n${pages.map(p => `  - ${p}`).join('\n')}`);
            }
            if (routers.length) {
                blocks.push(`- 受影响的路由配置:\n${routers.map(r => `  - ${r}`).join('\n')}`);
            }
            if (components.length) {
                blocks.push(`- 受影响的组件（部分）:\n${components.slice(0, 10).map(c => `  - ${c}`).join('\n')}`);
            }
            if (services.length) {
                blocks.push(`- 受影响的服务/API:\n${services.slice(0, 10).map(s => `  - ${s}`).join('\n')}`);
            }
        }

        const urls = Array.from(new Set((codebaseContext.match(/https?:\/\/[^\s"'`<>]+/g) || []).slice(0, 20)));
        if (urls.length) {
            blocks.push(`- 可能的 URL/域名:\n${urls.map(u => `  - ${u}`).join('\n')}`);
        }

        // 尝试提取 Android 包名（粗略：至少 2 个点，且以小写字母开头更像包名）
        const pkgCandidates = codebaseContext.match(/\b[a-z][a-z0-9_]*(?:\.[a-z0-9_]+){2,}\b/g) || [];
        const androidPkgs = Array.from(new Set(pkgCandidates)).filter(s => !s.includes('node_modules')).slice(0, 20);
        if (androidPkgs.length) {
            blocks.push(`- 可能的 Android 包名/命名空间:\n${androidPkgs.map(p => `  - ${p}`).join('\n')}`);
        }

        // 小程序相关关键词（微信/支付宝）
        const mpHints: string[] = [];
        if (/mini\s*program|小程序|wechat|微信/i.test(prd.title + prd.description + codebaseContext)) {
            mpHints.push('PRD/代码上下文疑似包含“小程序”场景（如微信小程序）');
        }
        const wxAppIds = Array.from(new Set((codebaseContext.match(/\bwx[a-f0-9]{16}\b/gi) || []).slice(0, 10)));
        if (wxAppIds.length) {
            mpHints.push(`发现疑似微信 appId: ${wxAppIds.join(', ')}`);
        }
        if (mpHints.length) {
            blocks.push(`- 小程序线索:\n${mpHints.map(x => `  - ${x}`).join('\n')}`);
        }

        // 从测试大纲抽一些用例标题，帮助对齐场景
        const testTitles = (testContext || '')
            .split('\n')
            .map(l => l.trim())
            .filter(l => l.startsWith('- '))
            .map(l => l.slice(2).trim())
            .filter(Boolean)
            .slice(0, 20);
        if (testTitles.length) {
            blocks.push(`- 现有测试用例标题（用于映射 e2e 场景）:\n${testTitles.map(t => `  - ${t}`).join('\n')}`);
        }

        // PRD 关键信息再压缩一遍（避免模型忽略）
        const prdKey = [
            prd.title ? `标题: ${prd.title}` : '',
            prd.features?.length ? `功能点: ${prd.features.slice(0, 10).join(' / ')}` : '',
            prd.acceptanceCriteria?.length ? `验收标准: ${prd.acceptanceCriteria.slice(0, 10).join(' / ')}` : ''
        ].filter(Boolean);
        if (prdKey.length) {
            blocks.push(`- PRD 关键摘要:\n${prdKey.map(x => `  - ${x}`).join('\n')}`);
        }

        let out = blocks.join('\n\n');
        const MAX_LEN = 4000;
        if (out.length > MAX_LEN) {
            out = out.slice(0, MAX_LEN) + '\n...\n(动态上下文过长，已截断)';
        }
        return out;
    }

    /**
     * 获取当前进度
     */
    getProgress(): WorkflowProgress {
        return this.progress;
    }
}
