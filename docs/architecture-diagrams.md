# 项目架构图和数据流图

## 1. 系统架构图

```mermaid
graph TB
    subgraph "VS Code 扩展环境"
        subgraph "前端层 (Webview)"
            WV[Webview UI<br/>Vue 3 应用]
            CA[ChatArea<br/>聊天界面]
            WD[WorkflowDialog<br/>工作流对话框]
            SM[SettingsModal<br/>设置面板]
            MP[MCPToolsPanel<br/>工具面板]
        end
        
        subgraph "扩展主进程"
            EXT[extension.ts<br/>扩展入口]
            CVP[ChatViewProvider<br/>Webview 提供者]
        end
        
        subgraph "服务层"
            AS[AIService<br/>AI 服务封装]
            WS[WorkflowService<br/>工作流编排]
            PA[ProjectAnalyzer<br/>代码分析器]
            MR[MidsceneRunner<br/>脚本运行器]
            CS[ConfigService<br/>配置服务]
        end
        
        subgraph "核心模块"
            LLM[LangChainLlmClient<br/>LLM 客户端]
            VS[MemoryVectorStore<br/>向量存储]
            MCP[MCPBridge<br/>MCP 桥接]
            PROMPTS[Prompts<br/>提示词模板]
        end
        
        subgraph "执行器"
            VE[VitestExecutor<br/>单元测试执行器]
            PE[PlaywrightExecutor<br/>E2E 测试执行器]
            BE[BaseExecutor<br/>基础执行器]
        end
        
        subgraph "工具层"
            LOG[Logger<br/>日志工具]
            JE[JSONExtractor<br/>JSON 提取器]
            TS[TextSize<br/>文本大小工具]
        end
    end
    
    subgraph "外部服务"
        AI_API[AI API<br/>LLM 服务]
        ADB[ADB<br/>Android 调试桥]
        NPM[NPM<br/>包管理器]
    end
    
    subgraph "运行时模块"
        RT[runtime_modules<br/>运行时依赖]
        MIDSCENE[@midscene/android<br/>@midscene/web]
        PLAYWRIGHT[@playwright/test]
        VITEST[vitest]
    end
    
    WV --> CVP
    CA --> CVP
    WD --> CVP
    SM --> CVP
    MP --> CVP
    
    CVP --> AS
    CVP --> WS
    CVP --> MR
    CVP --> CS
    
    AS --> LLM
    WS --> AS
    WS --> PA
    WS --> VE
    WS --> PE
    WS --> PROMPTS
    
    PA --> AS
    PA --> VS
    
    MR --> BE
    VE --> BE
    PE --> BE
    
    BE --> RT
    MR --> MIDSCENE
    PE --> PLAYWRIGHT
    VE --> VITEST
    
    LLM --> AI_API
    MR --> ADB
    BE --> NPM
    
    AS --> LOG
    WS --> LOG
    PA --> LOG
    MR --> LOG
    
    WS --> JE
    AS --> TS
```

## 2. 数据流图 - AI TDD 工作流

```mermaid
sequenceDiagram
    participant User as 用户
    participant WV as Webview UI
    participant CVP as ChatViewProvider
    participant WS as WorkflowService
    participant PA as ProjectAnalyzer
    participant AS as AIService
    participant LLM as LLM Client
    participant VS as VectorStore
    participant VE as VitestExecutor
    participant MR as MidsceneRunner

    User->>WV: 输入 PRD 并启动工作流
    WV->>CVP: startWorkflow(prd, apiKey, baseURL, model)
    
    CVP->>WS: executeWorkflow(request)
    
    Note over WS: 步骤 1: 解析 PRD
    WS->>AS: parsePRD(prdText)
    AS->>LLM: chat(prdPrompt)
    LLM-->>AS: PRDContent JSON
    AS-->>WS: PRDContent
    
    Note over WS: 步骤 1.5: PRD 澄清
    WS->>AS: analyzePrdClarification(prdContent)
    AS->>LLM: chat(clarificationPrompt)
    LLM-->>AS: Questions[]
    AS-->>WS: Questions[]
    WS->>WV: prdClarificationStart(questions)
    WV->>User: 显示澄清对话框
    User->>WV: 回答澄清问题
    WV->>WS: prdClarificationComplete(answers)
    
    Note over WS: 步骤 2: 分析代码库
    WS->>PA: analyzeCodebase(projectPath, prd)
    
    Note over PA: 2.1 建立代码块索引
    PA->>PA: buildChunkIndex(projectPath)
    Note over PA: 使用 code-chunk 分块
    
    Note over PA: 2.2 向量检索 Top-K
    PA->>VS: build(docs)
    PA->>VS: search(prdText, TOP_K)
    VS-->>PA: RelevantChunks[]
    
    Note over PA: 2.3 影响分析
    PA->>AS: analyzeImpactScope(prd, seedChunks)
    AS->>LLM: chat(impactAnalysisPrompt)
    LLM-->>AS: ImpactScope JSON
    AS-->>PA: ImpactScope
    
    Note over PA: 2.4 依赖扩展
    PA->>PA: expandRelevantChunksByImpactScope(impactScope)
    PA-->>WS: codebaseContext
    
    Note over WS: 步骤 3: 生成 Vitest 测试
    WS->>AS: generateVitestTests(prd, codebaseContext)
    AS->>LLM: chat(vitestPrompt)
    LLM-->>AS: TestFiles JSON
    AS-->>WS: TestFile[]
    WS->>CVP: 写入测试文件
    CVP->>WV: workflowProgress(step3 completed)
    
    Note over WS: 步骤 4: 运行单元测试
    WS->>VE: runTests(projectPath)
    VE-->>WS: TestResult
    WS->>CVP: workflowProgress(step4 completed)
    
    Note over WS: 步骤 5: 生成 E2E 测试（手动触发）
    User->>WV: 点击"生成 E2E 测试"
    WV->>CVP: generateE2ETests(prd)
    CVP->>WS: generateE2ETestsAfterTestsPass(prd)
    WS->>PA: analyzeCodebase(projectPath, prd)
    PA-->>WS: codebaseContext
    WS->>PA: collectTestContext(projectPath)
    PA-->>WS: testContext
    WS->>AS: chat(e2ePrompt)
    AS->>LLM: chat(e2ePrompt)
    LLM-->>AS: E2ETestFiles JSON
    AS-->>WS: E2ETestFile[]
    WS->>MR: 保存到临时目录
    MR-->>WS: E2ETestFile[]
    WS-->>CVP: e2eTestsGenerated(e2eFiles)
    CVP->>WV: 显示 E2E 测试文件列表
    
    Note over WS: 步骤 6: 运行 Midscene 脚本（可选）
    User->>WV: 点击"运行脚本"
    WV->>CVP: runMidsceneScript(path, framework)
    CVP->>MR: runScript(scriptPath, isAndroid)
    MR->>MR: 编译 TypeScript
    MR->>MR: 运行 JavaScript
    MR-->>CVP: {stdout, stderr, code}
    CVP->>WV: midsceneRunResult(result)
```

## 3. 代码分析流程详细图

```mermaid
flowchart TD
    Start([开始分析代码库]) --> BuildIndex[建立代码块索引]
    
    BuildIndex --> ScanFiles[扫描项目文件<br/>src/ 目录]
    ScanFiles --> FilterFiles[过滤文件<br/>.ts/.tsx/.js/.jsx/.vue]
    FilterFiles --> ChunkFiles[使用 code-chunk 分块<br/>按函数/类分割]
    ChunkFiles --> BuildDeps[构建文件依赖图<br/>解析 import/require]
    BuildDeps --> IndexDone[索引完成<br/>chunks + fileDeps]
    
    IndexDone --> VectorSearch{是否配置<br/>API Key?}
    
    VectorSearch -->|是| EmbedChunks[向量化代码块<br/>生成 embedding]
    EmbedChunks --> SearchTopK[向量检索 Top-K<br/>基于 PRD 语义相似度]
    SearchTopK --> SeedChunks[获得 Seed Chunks<br/>粗粒度相关代码块]
    
    VectorSearch -->|否| DefaultChunks[使用默认顺序<br/>页面优先]
    DefaultChunks --> SeedChunks
    
    SeedChunks --> ImpactAnalysis[影响分析<br/>精确定位要改的位置]
    ImpactAnalysis --> LLMCall1[调用 LLM<br/>分析影响范围]
    LLMCall1 --> ImpactPoints[获得 Impact Points<br/>文件路径 + 函数名]
    
    ImpactPoints --> ExpandDeps{影响分析<br/>是否成功?}
    
    ExpandDeps -->|是| ExpandByImpact[基于影响范围扩展<br/>只扩展精确定位的位置]
    ExpandDeps -->|否| ExpandBySeed[基于 Seed 扩展<br/>沿依赖图扩散]
    
    ExpandByImpact --> BuildContext[构建上下文<br/>拼接代码块内容]
    ExpandBySeed --> BuildContext
    
    BuildContext --> Truncate{上下文是否<br/>超过限制?}
    Truncate -->|是| TruncateContext[截断上下文<br/>保留前 N 个代码块]
    Truncate -->|否| FinalContext[最终上下文]
    TruncateContext --> FinalContext
    
    FinalContext --> End([返回代码库上下文])
    
    style Start fill:#e1f5ff
    style End fill:#c8e6c9
    style ImpactAnalysis fill:#fff9c4
    style LLMCall1 fill:#fff9c4
    style VectorSearch fill:#ffe0b2
    style ExpandDeps fill:#ffe0b2
```

## 4. 组件交互图

```mermaid
graph LR
    subgraph "Webview 组件"
        App[App.vue<br/>根组件]
        ChatView[ChatView.vue<br/>聊天视图]
        ChatArea[ChatArea.vue<br/>聊天区域]
        MessageInput[MessageInput.vue<br/>消息输入]
        Toolbar[Toolbar.vue<br/>工具栏]
        WorkflowDialog[WorkflowDialog.vue<br/>工作流对话框]
        WorkflowProgress[WorkflowProgress.vue<br/>进度显示]
        SettingsModal[SettingsModal.vue<br/>设置模态框]
        PrdClarificationDialog[PrdClarificationDialog.vue<br/>PRD 澄清对话框]
    end
    
    subgraph "Composables"
        UseChat[useChat.js<br/>聊天逻辑]
        UseSettings[useSettings.js<br/>设置逻辑]
    end
    
    subgraph "API 层"
        VSCodeAPI[vscode.js<br/>VS Code API 桥接]
    end
    
    App --> ChatView
    ChatView --> ChatArea
    ChatView --> MessageInput
    ChatView --> Toolbar
    ChatView --> WorkflowDialog
    ChatView --> WorkflowProgress
    ChatView --> SettingsModal
    ChatView --> PrdClarificationDialog
    
    ChatArea --> UseChat
    MessageInput --> UseChat
    WorkflowDialog --> UseChat
    SettingsModal --> UseSettings
    
    UseChat --> VSCodeAPI
    UseSettings --> VSCodeAPI
    
    VSCodeAPI -.->|postMessage| ChatViewProvider
    ChatViewProvider -.->|postMessage| VSCodeAPI
```

## 5. 执行器架构图

```mermaid
classDiagram
    class BaseExecutor {
        +extensionPath: string
        +runtimeModulesPath: string
        +initRuntimeModules(deps): Promise~boolean~
        +checkDependencyInstalled(name): boolean
        +checkPlaywrightBrowsersInstalled(): Promise~boolean~
        +installPlaywrightBrowsers(): Promise~void~
    }
    
    class MidsceneRunner {
        +adbPath: string | null
        +ensureDependencies(): Promise~boolean~
        +runScript(path, isAndroid, captureOutput): Promise~Result~
        +getRunCommand(path, isAndroid): string
    }
    
    class VitestExecutor {
        +runTests(projectPath): Promise~TestResult~
    }
    
    class PlaywrightExecutor {
        +runTests(projectPath): Promise~TestResult~
    }
    
    BaseExecutor <|-- MidsceneRunner
    BaseExecutor <|-- VitestExecutor
    BaseExecutor <|-- PlaywrightExecutor
    
    note for BaseExecutor "统一管理运行时依赖\n非侵入式安装到 runtime_modules"
    note for MidsceneRunner "运行 Midscene E2E 脚本\n支持 Android 和 Web"
    note for VitestExecutor "运行 Vitest 单元测试\n使用插件内部的 Vitest"
    note for PlaywrightExecutor "运行 Playwright E2E 测试\n使用插件内部的 Playwright"
```

## 6. 数据流 - 聊天对话流程

```mermaid
sequenceDiagram
    participant User as 用户
    participant WV as Webview
    participant CVP as ChatViewProvider
    participant AS as AIService
    participant LLM as LangChainLlmClient
    participant API as AI API

    User->>WV: 输入消息
    WV->>CVP: sendMessage(message, model, prompt, apiKey, baseURL, tools)
    
    CVP->>CVP: 检查 API Key
    CVP->>WV: loading(true)
    CVP->>WV: streamStart()
    
    CVP->>AS: chatStream(request, onChunk)
    AS->>LLM: chatStream(req, onChunk)
    
    loop 流式响应
        LLM->>API: 请求流式响应
        API-->>LLM: 返回数据块
        LLM-->>AS: chunk(content)
        AS-->>CVP: onChunk(chunk)
        CVP->>WV: streamChunk(chunk)
        WV->>User: 实时显示内容
    end
    
    LLM-->>AS: 流式响应完成
    AS-->>CVP: 完成
    CVP->>WV: streamEnd()
    CVP->>WV: loading(false)
    CVP->>CVP: 更新聊天历史
```

## 7. 模块依赖关系图

```mermaid
graph TD
    subgraph "类型定义"
        Types[types/<br/>类型定义]
    end
    
    subgraph "核心模块 (core/)"
        LLM_CORE[core/llm/<br/>LLM 客户端]
        VECTOR_CORE[core/vector/<br/>向量存储]
        MCP_CORE[core/mcp/<br/>MCP 桥接]
        PROMPTS_CORE[core/prompts/<br/>提示词]
        UTILS_CORE[core/utils/<br/>工具函数]
    end
    
    subgraph "服务层 (services/)"
        AI_SERVICE[services/aiService.ts]
        WORKFLOW_SERVICE[services/workflowService.ts]
        PROJECT_ANALYZER[services/projectAnalyzer.ts]
        MIDSCENE_RUNNER[services/midsceneRunner.ts]
        CONFIG_SERVICE[services/configService.ts]
        EXECUTORS[services/executors/]
    end
    
    subgraph "扩展层"
        EXTENSION[extension.ts]
        CHAT_VIEW[chatViewProvider.ts]
    end
    
    Types --> LLM_CORE
    Types --> VECTOR_CORE
    Types --> MCP_CORE
    Types --> WORKFLOW_SERVICE
    Types --> CHAT_VIEW
    
    LLM_CORE --> UTILS_CORE
    VECTOR_CORE --> UTILS_CORE
    MCP_CORE --> Types
    
    AI_SERVICE --> LLM_CORE
    AI_SERVICE --> Types
    
    WORKFLOW_SERVICE --> AI_SERVICE
    WORKFLOW_SERVICE --> PROJECT_ANALYZER
    WORKFLOW_SERVICE --> PROMPTS_CORE
    WORKFLOW_SERVICE --> EXECUTORS
    WORKFLOW_SERVICE --> MIDSCENE_RUNNER
    WORKFLOW_SERVICE --> Types
    
    PROJECT_ANALYZER --> AI_SERVICE
    PROJECT_ANALYZER --> VECTOR_CORE
    PROJECT_ANALYZER --> PROMPTS_CORE
    PROJECT_ANALYZER --> UTILS_CORE
    
    MIDSCENE_RUNNER --> EXECUTORS
    MIDSCENE_RUNNER --> UTILS_CORE
    
    EXECUTORS --> UTILS_CORE
    
    CHAT_VIEW --> AI_SERVICE
    CHAT_VIEW --> WORKFLOW_SERVICE
    CHAT_VIEW --> MIDSCENE_RUNNER
    CHAT_VIEW --> CONFIG_SERVICE
    CHAT_VIEW --> Types
    
    EXTENSION --> CHAT_VIEW
    EXTENSION --> MIDSCENE_RUNNER
    EXTENSION --> UTILS_CORE
```

## 8. 工作流状态机

```mermaid
stateDiagram-v2
    [*] --> Pending: 初始化
    
    Pending --> ParsingPRD: 开始工作流
    ParsingPRD --> PRDParsed: PRD 解析完成
    
    PRDParsed --> ClarifyingPRD: 需要澄清?
    ClarifyingPRD --> PRDClarified: 澄清完成
    PRDParsed --> AnalyzingCodebase: 无需澄清
    
    PRDClarified --> AnalyzingCodebase: 继续
    
    AnalyzingCodebase --> CodebaseAnalyzed: 代码分析完成
    
    CodebaseAnalyzed --> GeneratingTests: 生成测试
    GeneratingTests --> TestsGenerated: 测试生成完成
    
    TestsGenerated --> RunningTests: 运行测试
    RunningTests --> TestsPassed: 测试通过
    RunningTests --> TestsFailed: 测试失败
    
    TestsPassed --> GeneratingE2E: 生成 E2E 测试
    GeneratingE2E --> E2EGenerated: E2E 生成完成
    
    E2EGenerated --> RunningMidscene: 运行 Midscene 脚本
    RunningMidscene --> MidsceneCompleted: 脚本执行完成
    
    TestsFailed --> [*]: 工作流失败
    MidsceneCompleted --> [*]: 工作流完成
    
    note right of ClarifyingPRD
        用户交互状态
        等待用户回答澄清问题
    end note
    
    note right of RunningMidscene
        可选步骤
        用户可以手动触发
    end note
```
