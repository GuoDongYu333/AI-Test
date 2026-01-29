/**
 * AI TDD 工作流相关类型定义
 */

export interface PRDContent {
    title: string;
    description: string;
    features: string[];
    requirements: string[];
    acceptanceCriteria?: string[];
    /** 澄清后的补充信息（由用户回答的问题） */
    clarifications?: Record<string, string>;
}

/** PRD 澄清问题 */
export interface PRDClarificationQuestion {
    id: string;
    question: string;
    category: string;
    options?: string[] | null;
}

export interface PRDClarification {
    questions: PRDClarificationQuestion[];
}

export interface TestFile {
    path: string;
    content: string;
    framework: 'vitest' | 'jest';
}

export interface ImplementationFile {
    path: string;
    content: string;
    language: 'typescript' | 'javascript';
}

export interface TestResult {
    passed: boolean;
    total: number;
    passed_count: number;
    failed_count: number;
    failures?: TestFailure[];
    output: string;
}

export interface TestFailure {
    test: string;
    error: string;
    stack?: string;
}

export interface CodeVerification {
    passed: boolean;
    issues: string[];
    suggestions: string[];
    coverage: number;
}

export interface E2ETestFile {
    path: string;
    content: string;
    framework: 'playwright' | 'puppeteer' | 'android';
}

export interface WorkflowStep {
    step: number;
    name: string;
    status: 'pending' | 'running' | 'completed' | 'failed';
    result?: any;
    error?: string;
}

export interface WorkflowProgress {
    currentStep: number;
    totalSteps: number;
    steps: WorkflowStep[];
    completed: boolean;
}

export interface WorkflowRequest {
    prd: string;
    projectPath: string;
    framework?: 'vitest' | 'jest';
    e2eFramework?: 'playwright' | 'puppeteer';
    apiKey?: string;
    baseURL?: string;
    model?: string;
}

export interface WorkflowResult {
    success: boolean;
    testFiles: TestFile[];
    implementationFiles: ImplementationFile[];
    e2eFiles: E2ETestFile[];
    testResults: TestResult;
    verification: CodeVerification;
    error?: string;
}
