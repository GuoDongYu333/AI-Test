# AI TDD 工作流程图

## 1. 生成测试用例流程

```mermaid
flowchart TD
    Start([用户启动 AI TDD 工作流]) --> Step1[步骤1: 解析 PRD]
    
    Step1 --> ParsePRD[调用 LLM 解析 PRD<br/>提取功能点、需求、边界条件]
    ParsePRD --> PRDResult{解析成功?}
    
    PRDResult -->|失败| Error1[返回错误]
    PRDResult -->|成功| Step1_5[步骤1.5: PRD 澄清分析]
    
    Step1_5 --> AnalyzeClarification[调用 LLM 分析 PRD<br/>识别需要澄清的问题]
    AnalyzeClarification --> HasQuestions{有澄清问题?}
    
    HasQuestions -->|否| Step2[步骤2: 分析代码库]
    HasQuestions -->|是| AskUser[向用户提问<br/>一问一答形式]
    
    AskUser --> CollectAnswers[收集用户回答]
    CollectAnswers --> MergeAnswers[合并澄清信息到 PRD]
    MergeAnswers --> Step2
    
    Step2 --> SemanticSearch[语义检索<br/>使用 embedding 查找相关代码块]
    SemanticSearch --> ImpactAnalysis[影响分析<br/>LLM 精确定位要修改的位置]
    ImpactAnalysis --> ExpandDeps[依赖扩展<br/>基于影响点扩展依赖图]
    ExpandDeps --> BuildContext[构建代码库上下文<br/>拼接相关代码块]
    
    BuildContext --> Step3[步骤3: 生成 Vitest 测试]
    
    Step3 --> BuildPrompt[构建测试生成 Prompt<br/>包含 PRD + 代码上下文]
    BuildPrompt --> CallLLM1[调用 LLM 生成测试代码]
    CallLLM1 --> ExtractJSON1[提取 JSON<br/>解析测试文件]
    ExtractJSON1 --> SaveTests[保存测试文件到项目]
    
    SaveTests --> Step4[步骤4: 运行单元测试]
    
    Step4 --> RunVitest[使用 VitestExecutor<br/>运行生成的测试]
    RunVitest --> TestResult{测试结果}
    
    TestResult -->|通过| Success[工作流完成<br/>返回测试文件和结果]
    TestResult -->|失败| WaitUser[等待用户手动编写实现代码]
    
    WaitUser --> UserCode[用户编写代码]
    UserCode --> RunAgain[再次运行测试]
    RunAgain --> TestResult
    
    Error1 --> End([结束])
    Success --> End
    
    style Start fill:#e1f5ff
    style End fill:#ffe1f5
    style Step1 fill:#fff4e1
    style Step1_5 fill:#fff4e1
    style Step2 fill:#fff4e1
    style Step3 fill:#fff4e1
    style Step4 fill:#fff4e1
    style AskUser fill:#e8f5e9
    style Error1 fill:#ffebee
    style Success fill:#e8f5e9
```

## 2. 生成 E2E 测试流程

```mermaid
flowchart TD
    Start([用户触发生成 E2E 测试]) --> CheckPRD{PRD 已解析?}
    
    CheckPRD -->|否| ParsePRD[解析 PRD<br/>调用 parsePRD]
    CheckPRD -->|是| Step1[步骤1: 分析代码库]
    ParsePRD --> Step1
    
    Step1 --> SemanticSearch[语义检索<br/>使用 embedding 查找相关代码块]
    SemanticSearch --> ImpactAnalysis[影响分析<br/>LLM 精确定位要修改的位置]
    ImpactAnalysis --> ExpandDeps[依赖扩展<br/>基于影响点扩展依赖图]
    ExpandDeps --> BuildContext[构建代码库上下文<br/>拼接相关代码块]
    
    BuildContext --> Step2[步骤2: 收集测试上下文]
    
    Step2 --> ScanTestFiles[扫描项目测试文件<br/>提取 describe/it/test 标题]
    ScanTestFiles --> CollectTitles[收集测试用例大纲]
    
    CollectTitles --> Step3[步骤3: 构建动态上下文]
    
    Step3 --> ExtractInfo[从代码库上下文提取<br/>- 受影响的页面/视图<br/>- 受影响的路由配置<br/>- 组件/服务信息]
    ExtractInfo --> BuildDynamic[构建动态上下文提要<br/>包含项目真实信息]
    
    BuildDynamic --> Step4[步骤4: 生成 E2E 测试]
    
    Step4 --> BuildE2EPrompt[构建 E2E Prompt<br/>包含:<br/>- PRD JSON<br/>- 代码库上下文<br/>- 测试上下文<br/>- 动态上下文提要]
    BuildE2EPrompt --> CallLLM[调用 LLM 生成 E2E 脚本]
    CallLLM --> ExtractJSON[提取 JSON<br/>解析 E2E 测试文件]
    
    ExtractJSON --> ClassifyFiles[分类文件<br/>Android / Web]
    
    ClassifyFiles --> AndroidFiles{有 Android 文件?}
    AndroidFiles -->|是| CheckAdb[检查 ADB 连接]
    AndroidFiles -->|否| SaveFiles
    
    CheckAdb --> AdbConnected{设备已连接?}
    AdbConnected -->|否| WarnAdb[警告: 需要连接设备]
    AdbConnected -->|是| SaveFiles
    
    SaveFiles[保存 E2E 文件到<br/>runtime_modules/.generated-tests]
    
    SaveFiles --> Step5[步骤5: 返回文件列表]
    
    Step5 --> End([结束<br/>用户可在 UI 中一键运行])
    
    WarnAdb --> SaveFiles
    
    style Start fill:#e1f5ff
    style End fill:#ffe1f5
    style Step1 fill:#fff4e1
    style Step2 fill:#fff4e1
    style Step3 fill:#fff4e1
    style Step4 fill:#fff4e1
    style Step5 fill:#fff4e1
    style CheckAdb fill:#e8f5e9
    style WarnAdb fill:#fff3e0
    style SaveFiles fill:#e8f5e9
```

## 详细说明

### 生成测试用例流程关键步骤

1. **解析 PRD**: 使用 LLM 将自然语言 PRD 转换为结构化 JSON
2. **PRD 澄清**: 如果 PRD 存在歧义，AI 会提问，用户逐一回答
3. **代码库分析**:
   - **语义检索**: 使用向量 embedding 找到与 PRD 相关的代码块
   - **影响分析**: LLM 精确定位需要修改的函数/类/模块
   - **依赖扩展**: 从影响点出发，扩展依赖图，找到所有受影响模块
4. **生成测试**: 基于 PRD + 代码上下文生成 Vitest 测试文件
5. **运行测试**: 使用插件内部的 Vitest 运行测试

### 生成 E2E 测试流程关键步骤

1. **分析代码库**: 与测试用例流程相同，获取代码上下文
2. **收集测试上下文**: 扫描现有测试文件，提取测试用例标题
3. **构建动态上下文**: 从代码中提取页面、路由、组件等真实信息
4. **生成 E2E 脚本**: 
   - 优先生成 Android 测试（使用 @midscene/android）
   - 纯 Web 项目才使用 Playwright
   - 基于影响面生成，覆盖相关页面/流程
5. **保存文件**: 保存到插件临时目录，用户可在 UI 中一键运行
