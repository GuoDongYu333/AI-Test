/**
 * Playwright 执行器：使用插件内部的 Playwright 运行 E2E 测试
 */
import * as path from 'path';
import { BaseExecutor, SpawnResult } from './baseExecutor';
import { TestResult } from '../../types/workflow';
import { Logger } from '../../core/utils/logger';

const logger = Logger.getInstance().module('PlaywrightExecutor');

export class PlaywrightExecutor extends BaseExecutor {
    /**
     * 确保 Playwright 依赖已安装
     */
    async ensureDependencies(): Promise<boolean> {
        return await this.initRuntimeModules({
            '@playwright/test': '^1.40.0',
            'tsx': '^4.7.0'
        });
    }

    /**
     * 运行 Playwright 测试
     */
    async runTests(
        projectPath: string,
        testFiles?: string[],
        options?: {
            headed?: boolean;
            workers?: number;
            timeout?: number;
        }
    ): Promise<TestResult> {
        // 确保依赖已安装
        const installed = await this.ensureDependencies();
        if (!installed) {
            throw new Error('Playwright 依赖安装失败');
        }

        // 设置 Playwright 浏览器路径（指向插件目录）
        const browsersPath = path.join(
            this.runtimeModulesPath,
            'node_modules',
            '@playwright',
            'test',
            '.local-browsers'
        );

        // 构建 playwright 命令参数
        const args: string[] = ['test'];
        
        if (options?.headed) {
            args.push('--headed');
        }

        if (options?.workers) {
            args.push('--workers', options.workers.toString());
        }

        if (options?.timeout) {
            args.push('--timeout', options.timeout.toString());
        }

        // 使用 JSON reporter
        args.push('--reporter=json', '--reporter=list');

        // 如果指定了测试文件，添加文件路径
        if (testFiles && testFiles.length > 0) {
            args.push(...testFiles);
        }

        logger.info(`运行 Playwright 测试: ${projectPath}`);
        logger.info(`使用插件内部的 Playwright: ${this.runtimeModulesPath}`);

        const env = {
            ...process.env,
            // Playwright 浏览器路径
            PLAYWRIGHT_BROWSERS_PATH: browsersPath,
            // 确保 Playwright 能找到依赖
            NODE_PATH: path.join(this.runtimeModulesPath, 'node_modules')
        };

        try {
            const result = await this.spawnWithRuntime('playwright', args, {
                cwd: projectPath,
                env,
                captureOutput: true
            }) as SpawnResult;

            // 解析 JSON 输出
            return this.parsePlaywrightOutput(result.stdout, result.stderr, result.code);
        } catch (error: any) {
            logger.error('Playwright 执行失败', error);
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
     * 解析 Playwright JSON 输出
     */
    private parsePlaywrightOutput(stdout: string, stderr: string, code: number): TestResult {
        try {
            // Playwright 的 JSON reporter 输出在最后
            const jsonMatch = stdout.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                const jsonOutput = JSON.parse(jsonMatch[0]);
                
                const numTotalTests = jsonOutput.stats?.total || 0;
                const numPassedTests = jsonOutput.stats?.passed || 0;
                const numFailedTests = jsonOutput.stats?.failed || 0;

                return {
                    passed: code === 0 && numFailedTests === 0,
                    total: numTotalTests,
                    passed_count: numPassedTests,
                    failed_count: numFailedTests,
                    output: stdout + stderr
                };
            }
        } catch (e) {
            logger.warn('无法解析 Playwright JSON 输出，使用默认解析', e);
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
