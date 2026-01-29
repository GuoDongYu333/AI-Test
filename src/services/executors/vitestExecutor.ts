/**
 * Vitest 执行器：使用插件内部的 Vitest 运行测试
 */
import * as path from 'path';
import * as fs from 'fs';
import { BaseExecutor, SpawnResult } from './baseExecutor';
import { TestResult } from '../../types/workflow';
import { Logger } from '../../core/utils/logger';

const logger = Logger.getInstance().module('VitestExecutor');

export class VitestExecutor extends BaseExecutor {
    /**
     * 确保 Vitest 依赖已安装
     */
    async ensureDependencies(): Promise<boolean> {
        return await this.initRuntimeModules({
            'vitest': '^1.0.0',
            'tsx': '^4.7.0'
        });
    }

    /**
     * 运行 Vitest 测试
     */
    async runTests(
        projectPath: string,
        testFiles?: string[],
        options?: {
            watch?: boolean;
            coverage?: boolean;
            config?: string;
        }
    ): Promise<TestResult> {
        // 确保依赖已安装
        const installed = await this.ensureDependencies();
        if (!installed) {
            throw new Error('Vitest 依赖安装失败');
        }

        // 构建 vitest 命令参数
        const args: string[] = ['run'];
        
        if (options?.config) {
            args.push('--config', options.config);
        } else {
            // 检查用户项目是否有 vitest.config.ts
            const userConfig = path.join(projectPath, 'vitest.config.ts');
            if (fs.existsSync(userConfig)) {
                args.push('--config', userConfig);
            }
        }

        if (options?.coverage) {
            args.push('--coverage');
        }

        // 使用 JSON reporter 以便解析结果
        args.push('--reporter=json', '--reporter=verbose');

        // 如果指定了测试文件，添加文件路径
        if (testFiles && testFiles.length > 0) {
            args.push(...testFiles);
        }

        logger.info(`运行 Vitest 测试: ${projectPath}`);
        logger.info(`使用插件内部的 Vitest: ${this.runtimeModulesPath}`);

        try {
            const result = await this.spawnWithRuntime('vitest', args, {
                cwd: projectPath,
                captureOutput: true
            }) as SpawnResult;

            // 解析 JSON 输出
            return this.parseVitestOutput(result.stdout, result.stderr, result.code);
        } catch (error: any) {
            logger.error('Vitest 执行失败', error);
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
     * 解析 Vitest JSON 输出
     */
    private parseVitestOutput(stdout: string, stderr: string, code: number): TestResult {
        // Vitest 的 JSON reporter 输出在最后
        // 格式: {...JSON...}\n
        try {
            // 尝试从输出中提取 JSON
            const jsonMatch = stdout.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                const jsonOutput = JSON.parse(jsonMatch[0]);
                
                // 解析测试结果
                const numTotalTests = jsonOutput.numTotalTests || 0;
                const numPassedTests = jsonOutput.numPassedTests || 0;
                const numFailedTests = jsonOutput.numFailedTests || 0;

                return {
                    passed: code === 0 && numFailedTests === 0,
                    total: numTotalTests,
                    passed_count: numPassedTests,
                    failed_count: numFailedTests,
                    output: stdout + stderr
                };
            }
        } catch (e) {
            logger.warn('无法解析 Vitest JSON 输出，使用默认解析', e);
        }

        // 降级：从文本输出中解析
        const passed = code === 0;
        const passedMatch = stdout.match(/(\d+)\s+passed/);
        const failedMatch = stdout.match(/(\d+)\s+failed/);
        const totalMatch = stdout.match(/(\d+)\s+total/);

        return {
            passed,
            total: totalMatch ? parseInt(totalMatch[1]) : 0,
            passed_count: passedMatch ? parseInt(passedMatch[1]) : 0,
            failed_count: failedMatch ? parseInt(failedMatch[1]) : 0,
            output: stdout + stderr
        };
    } 
}
