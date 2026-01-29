# Code Analyzer - AI 代码分析助手

这是一个 VS Code 插件的基础架子，提供了以下功能框架：

## 功能

- ✅ Webview 侧边栏界面
- ✅ 读取当前编辑器中的代码
- ✅ 自定义 prompt 输入
- ✅ 模型选择器（GPT-4, GPT-3.5, Claude 3）
- ✅ 对话界面布局

## 开发指南

### 安装依赖

```bash
npm install
```

### 编译

```bash
npm run compile
```

### 运行插件

1. 按 F5 或在调试面板选择"运行插件"
2. 在新打开的 VS Code 窗口中，点击左侧活动栏的代码分析图标
3. 在侧边栏中即可看到插件界面

### 项目结构

```
.
├── src/
│   ├── extension.ts          # 插件入口
│   └── chatViewProvider.ts   # Webview 提供者
├── resources/
│   └── icon.svg              # 插件图标
├── package.json              # 插件配置
└── tsconfig.json             # TypeScript 配置
```

## 待实现功能

目前这只是一个基础架子，以下功能需要你自己实现：

1. **AI 模型集成**: 在 `chatViewProvider.ts` 的 `_handleMessage` 方法中集成实际的 AI API
2. **代码分析逻辑**: 实现具体的代码分析功能
3. **错误处理**: 添加完善的错误处理机制
4. **配置管理**: 添加 API Key 等配置项
5. **历史记录**: 保存对话历史

## 使用说明

1. 打开任意代码文件
2. 点击左侧活动栏的"代码分析"图标
3. 选择 AI 模型
4. 自定义提示词（可选）
5. 点击"读取当前代码"按钮
6. 在输入框中输入问题并发送

# AI-Test
