<template>
  <div class="chat-view">
    <Toolbar 
      :model-name="currentConfig?.name || '未配置'"
      @load-code="handleLoadCode"
      @open-settings="openSettings"
      @start-workflow="showWorkflowDialog = true"
    />

    <ChatArea 
      ref="chatArea"
      :messages="messages"
    />

    <div v-if="lastE2eFiles.length > 0" class="e2e-panel">
      <div class="e2e-panel-header">
        <span class="e2e-panel-title">已生成 E2E 脚本</span>
        <span class="e2e-panel-hint">在插件内一键运行，无需在项目中执行命令</span>
      </div>
      <div class="e2e-files">
        <div
          v-for="f in lastE2eFiles"
          :key="f.path"
          class="e2e-file"
        >
          <span class="e2e-file-name">{{ f.name }}</span>
          <span class="e2e-file-tag" :class="f.framework">{{ f.framework === 'android' ? 'Android' : 'Web' }}</span>
          <button
            class="e2e-run-btn"
            :disabled="e2eRunLoading === f.path"
            @click="handleRunE2e(f)"
          >
            {{ e2eRunLoading === f.path ? '运行中…' : '▶ 一键运行' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Android E2E 运行时：手机画面 + 当前步骤（纯中文） -->
    <div
      v-if="e2eRunLoading && midsceneScreenshotPath === e2eRunLoading && midsceneScreenshot"
      class="e2e-phone-panel"
    >
      <div class="e2e-phone-header">
        <span class="e2e-phone-title">手机画面</span>
        <span class="e2e-phone-step">{{ midsceneLastStep || '—' }}</span>
      </div>
      <div class="e2e-phone-screen">
        <img :src="midsceneScreenshot" alt="手机截图" />
      </div>
    </div>

    <MessageInput 
      @send="handleSendMessage" 
      :disabled="isLoading"
    />

    <SettingsModal
      v-model:configs="modelConfigs"
      v-model:selectedConfigIndex="selectedConfigIndex"
      v-model:tools="mcpTools"
      :show="showSettingsModal"
      @close="closeSettings"
      @save="handleSaveSettings"
    />

    <WorkflowDialog
      v-if="showWorkflowDialog"
      @close="showWorkflowDialog = false"
      @start="handleStartWorkflow"
    />

    <!-- 移除弹窗形式的澄清对话框，改为对话形式 -->
    <!-- <PrdClarificationDialog
      v-if="showPrdClarification"
      :questions="prdClarificationQuestions"
      @submit="handlePrdClarificationSubmit"
      @cancel="handlePrdClarificationCancel"
    /> -->
  </div>
</template>

<script setup>
import { onMounted, computed, ref } from 'vue';
import Toolbar from '../components/Toolbar.vue';
import ChatArea from '../components/ChatArea.vue';
import MessageInput from '../components/MessageInput.vue';
import SettingsModal from '../components/SettingsModal.vue';
import WorkflowDialog from '../components/WorkflowDialog.vue';
// import WorkflowProgress from '../components/WorkflowProgress.vue'; // 不再使用大窗口
// import PrdClarificationDialog from '../components/PrdClarificationDialog.vue'; // 不再使用弹窗，改为对话形式
import { useChat } from '../composables/useChat';
import { useSettings } from '../composables/useSettings';
import { vscodeAPI } from '../api/vscode';

// 聊天功能
const { 
  messages, 
  chatArea, 
  isLoading, 
  addMessage, 
  handleCodeReceived, 
  handleResponse, 
  handleLoading,
  startStreamResponse,
  handleStreamChunk,
  endStreamResponse,
  handleStreamError
} = useChat();

// 设置功能
const { 
  modelConfigs,
  selectedConfigIndex,
  mcpTools,
  showSettingsModal, 
  openSettings, 
  closeSettings,
  loadSettings,
  persistSettings,
  getCurrentConfig
} = useSettings();

// 工作流状态
const showWorkflowDialog = ref(false);
const workflowRunning = ref(false);
const workflowProgress = ref({
  currentStep: 0,
  totalSteps: 4,
  steps: [],
  completed: false
});
const lastWorkflowPRD = ref(''); // 保存最后一次工作流的 PRD

// PRD 澄清状态（对话形式）
const prdClarificationActive = ref(false);
const prdClarificationQuestions = ref([]);
const prdClarificationCurrentIndex = ref(0);
const prdClarificationAnswers = ref({});
const currentResolverId = ref('');

// E2E 脚本列表与运行状态（插件内一键运行）
const lastE2eFiles = ref([]); // { path, name, framework }[]
const e2eRunLoading = ref('');

// Android E2E 运行时的手机画面与当前步骤（纯中文）
const midsceneScreenshot = ref(null);
const midsceneScreenshotPath = ref('');
const midsceneLastStep = ref('');

// 当前配置
const currentConfig = computed(() => getCurrentConfig());

/**
 * 加载当前代码
 */
function handleLoadCode() {
  vscodeAPI.getCurrentCode();
  addMessage('user', '读取当前代码');
}

/**
 * 处理代码接收并自动分析
 */
function handleCodeReceivedAndAnalyze(data) {
  const codeData = handleCodeReceived(data);
  
  // 自动发送分析请求
  const analysisPrompt = `请分析以下代码：

\`\`\`${codeData.language}
${codeData.code}
\`\`\`

请从以下几个方面进行分析：
1. 代码的主要功能和作用
2. 代码结构和设计模式
3. 潜在的问题或改进建议
4. 代码质量评估`;

  // 添加用户消息
  addMessage('user', '请分析这段代码');
  
  // 发送给 AI
  const config = currentConfig.value;
  
  if (!config || !config.apiKey) {
    addMessage('assistant', '[警告] 请先在设置中配置 API Key');
    return;
  }
  
  // 转换 MCP 工具格式
  const tools = mcpTools.value.filter(t => t.name && t.description).map(tool => ({
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters
    }
  }));
  
  vscodeAPI.sendChatMessage(
    analysisPrompt,
    config.model, 
    config.prompt || '', 
    config.apiKey, 
    config.baseURL,
    tools.length > 0 ? tools : undefined
  );
}

/**
 * 发送消息
 */
function handleSendMessage(message) {
  const config = currentConfig.value;
  
  if (!config || !config.apiKey) {
    addMessage('assistant', '[警告] 请先在设置中配置 API Key');
    return;
  }
  
  // 如果正在进行 PRD 澄清，将消息作为澄清答案
  if (prdClarificationActive.value && prdClarificationCurrentIndex.value < prdClarificationQuestions.value.length) {
    const currentQuestion = prdClarificationQuestions.value[prdClarificationCurrentIndex.value];
    prdClarificationAnswers.value[currentQuestion.id] = message.trim();
    
    addMessage('user', message);
    addMessage('assistant', '[已记录] 已记录你的回答。');
    
    // 继续下一个问题
    prdClarificationCurrentIndex.value++;
    
    // 通知 extension host 当前问题已回答
    vscodeAPI.sendMessage('prdClarificationAnswer', {
      resolverId: currentResolverId.value,
      questionId: currentQuestion.id,
      answer: message.trim()
    });
    
    // 延迟一下再问下一个问题，让用户看到确认消息
    setTimeout(() => {
      askNextClarificationQuestion();
    }, 500);
    
    return;
  }
  
  // 检查是否是生成 E2E 测试的指令
  if (message.trim().toLowerCase().includes('生成 e2e 测试') || 
      message.trim().toLowerCase().includes('生成e2e测试') ||
      message.trim().toLowerCase() === 'e2e') {
    if (!lastWorkflowPRD.value) {
      addMessage('assistant', '[警告] 请先运行一次 AI TDD 工作流，或提供 PRD 内容。');
      return;
    }
    
    addMessage('user', message);
    addMessage('assistant', '[进行中] 正在生成 Midscene E2E 测试...');
    
    vscodeAPI.sendMessage('generateE2ETests', {
      prd: lastWorkflowPRD.value,
      apiKey: config.apiKey,
      baseURL: config.baseURL,
      model: config.model
    });
    return;
  }
  
  addMessage('user', message);
  
  // 转换 MCP 工具格式
  const tools = mcpTools.value.filter(t => t.name && t.description).map(tool => ({
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters
    }
  }));
  
  vscodeAPI.sendChatMessage(
    message, 
    config.model, 
    config.prompt || '', 
    config.apiKey, 
    config.baseURL,
    tools.length > 0 ? tools : undefined
  );
}

/**
 * 保存设置
 */
function handleSaveSettings() {
  persistSettings();
  closeSettings();
  const config = currentConfig.value;
  addMessage('assistant', `[成功] 设置已保存\n当前配置: ${config.name}\n模型: ${config.model}\nBase URL: ${config.baseURL}`);
}

/**
 * 提问下一个澄清问题
 */
function askNextClarificationQuestion() {
  console.log('提问下一个问题，当前索引:', prdClarificationCurrentIndex.value, '总问题数:', prdClarificationQuestions.value.length);
  if (prdClarificationCurrentIndex.value >= prdClarificationQuestions.value.length) {
    // 所有问题已回答，提交答案
    submitAllClarificationAnswers();
    return;
  }
  
  const question = prdClarificationQuestions.value[prdClarificationCurrentIndex.value];
  console.log('当前问题:', question);
  const questionText = `**问题 ${prdClarificationCurrentIndex.value + 1}/${prdClarificationQuestions.value.length}**\n\n**${question.category}**\n\n${question.question}\n\n[提示] 请在下方输入框回答，然后按回车提交。`;
  addMessage('assistant', questionText);
}

/**
 * 提交所有澄清答案
 */
function submitAllClarificationAnswers() {
  prdClarificationActive.value = false;
  vscodeAPI.sendMessage('prdClarificationComplete', {
    answers: prdClarificationAnswers.value,
    resolverId: currentResolverId.value
  });
  addMessage('assistant', `[成功] 已收集所有澄清信息（${Object.keys(prdClarificationAnswers.value).length} 个回答），继续生成测试...`);
}

/**
 * 处理 PRD 澄清提交（已废弃，改为对话形式）
 */
function handlePrdClarificationSubmit(answers) {
  // 不再使用
}

/**
 * 处理 PRD 澄清取消（已废弃，改为对话形式）
 */
function handlePrdClarificationCancel() {
  // 不再使用，用户可以直接跳过不回答
  prdClarificationActive.value = false;
  vscodeAPI.sendMessage('prdClarificationComplete', {
    answers: {},
    resolverId: currentResolverId.value
  });
  addMessage('assistant', '已跳过 PRD 澄清，使用默认值继续生成测试');
}

/**
 * 启动工作流
 */
function handleStartWorkflow(prd) {
  const config = currentConfig.value;
  
  if (!config || !config.apiKey) {
    addMessage('assistant', '[警告] 请先在设置中配置 API Key');
    return;
  }
  
  lastWorkflowPRD.value = prd; // 保存 PRD 用于后续生成 E2E 测试
  addMessage('user', `启动 AI TDD 工作流\n\nPRD:\n${prd.substring(0, 200)}...`);
  addMessage('assistant', '[进行中] 正在启动 AI TDD 工作流...');
  
  workflowRunning.value = true;
  
  vscodeAPI.startWorkflow(prd, config.apiKey, config.baseURL, config.model);
}

/**
 * 处理工作流进度更新
 */
const workflowProgressMessageIndex = ref(null);
function handleWorkflowProgress(data) {
  workflowProgress.value = data.progress;
  
  // 在聊天中显示进度消息，而不是用大窗口
  const currentStep = data.progress.steps.find(s => s.status === 'running');
  if (currentStep) {
    const stepIndex = data.progress.steps.findIndex(s => s.status === 'running');
    const progressMsg = `[进行中] **${currentStep.name}** (${stepIndex + 1}/${data.progress.totalSteps})`;
    
    // 更新或添加进度消息
    if (workflowProgressMessageIndex.value !== null) {
      messages.value[workflowProgressMessageIndex.value].content = progressMsg;
    } else {
      const index = addMessage('assistant', progressMsg);
      workflowProgressMessageIndex.value = index;
    }
  }
  
  // 如果步骤完成，更新消息
  const completedSteps = data.progress.steps.filter(s => s.status === 'completed');
  if (completedSteps.length > 0) {
    const lastCompleted = completedSteps[completedSteps.length - 1];
    const completedMsg = `[完成] **${lastCompleted.name}** 完成`;
    
    if (workflowProgressMessageIndex.value !== null) {
      messages.value[workflowProgressMessageIndex.value].content = completedMsg;
    }
  }
}

/**
 * 处理工作流完成
 */
function handleWorkflowComplete(data) {
  workflowRunning.value = false;
  workflowProgressMessageIndex.value = null; // 重置进度消息索引
  
  if (data.result && data.result.success) {
    const testPassed = data.result.testResults?.passed;
    const testCount = data.result.testResults?.total || 0;
    const passedCount = data.result.testResults?.passed_count || 0;
    const testFilesCount = data.result.testFiles?.length || 0;
    
    let message = `[成功] AI TDD 工作流完成！

生成的文件:
- 测试文件: ${testFilesCount} 个

测试结果: ${testPassed ? '[成功] 全部通过' : `[警告] ${passedCount}/${testCount} 通过`}

${testPassed 
  ? '[提示] 测试已通过！你可以发送 "生成 E2E 测试" 来生成 Midscene E2E 测试。'
  : '[提示] 请根据测试用例编写实现代码，然后运行测试。测试通过后，可发送 "生成 E2E 测试" 来生成 E2E 测试。'
}

所有测试文件已写入项目目录。`;
    
    addMessage('assistant', message);
  } else {
    const errorMsg = data.result?.error || data.error || '未知错误';
    addMessage('assistant', `[错误] 工作流执行失败: ${errorMsg}\n\n请检查控制台日志获取更多信息。`);
  }
}

/**
 * 处理工作流错误
 */
function handleWorkflowError(data) {
  workflowRunning.value = false;
  workflowProgressMessageIndex.value = null; // 重置进度消息索引
  addMessage('assistant', `[错误] 工作流执行失败: ${data.error}`);
}

/**
 * 在插件内一键运行 E2E 脚本
 */
function handleRunE2e(f) {
  e2eRunLoading.value = f.path;
  const config = currentConfig.value;
  // 避免传递 Vue Proxy，并做兜底：若 Midscene 默认模型未填 key/baseURL，则复用当前配置的 key/baseURL
  const midsceneConfig = config?.midscene ? JSON.parse(JSON.stringify(config.midscene)) : undefined;
  if (midsceneConfig?.defaultModel) {
    if (!midsceneConfig.defaultModel.apiKey) midsceneConfig.defaultModel.apiKey = config?.apiKey || '';
    if (!midsceneConfig.defaultModel.baseURL) midsceneConfig.defaultModel.baseURL = config?.baseURL || '';
  }

  // Android 运行必须有 Midscene 默认模型 API Key
  if (f.framework === 'android' && !midsceneConfig?.defaultModel?.apiKey) {
    e2eRunLoading.value = '';
    addMessage('assistant', '[警告] 运行 Android E2E 需要配置 Midscene 默认模型的 API Key（设置 → Midscene E2E 测试模型配置）。');
    return;
  }

  vscodeAPI.runMidsceneScript(f.path, f.framework, midsceneConfig);
}

/**
 * 处理 E2E 运行结果
 */
function handleMidsceneRunResult(data) {
  e2eRunLoading.value = '';
  const name = data.name || data.path?.split(/[/\\]/).pop() || '脚本';
  if (data.success) {
    const out = [data.stdout, data.stderr].filter(Boolean).join('\n').trim() || '（无输出）';
    addMessage('assistant', `[成功] **${name}** 运行完成\n\n\`\`\`\n${out}\n\`\`\``);
  } else {
    const err = [data.stderr, data.stdout].filter(Boolean).join('\n').trim() || `退出码: ${data.code}`;
    addMessage('assistant', `[错误] **${name}** 运行失败\n\n\`\`\`\n${err}\n\`\`\``);
  }
}

/**
 * 处理 E2E 运行错误
 */
function handleMidsceneRunError(data) {
  e2eRunLoading.value = '';
  const name = data.path?.split(/[/\\]/).pop() || '脚本';
  addMessage('assistant', `[错误] **${name}** 运行失败\n\n${data.error}`);
}

/**
 * 初始化
 */
onMounted(() => {
  // 加载保存的设置
  loadSettings();
  
  // 初始化消息监听
  vscodeAPI.initMessageListener();
  
  // 注册消息处理器
  vscodeAPI.onMessage('currentCode', handleCodeReceivedAndAnalyze);
  vscodeAPI.onMessage('response', handleResponse);
  vscodeAPI.onMessage('loading', handleLoading);
  
  // 注册流式响应处理器
  vscodeAPI.onMessage('streamStart', () => {
    startStreamResponse();
  });
  vscodeAPI.onMessage('streamChunk', handleStreamChunk);
  vscodeAPI.onMessage('streamEnd', () => {
    endStreamResponse();
  });
  vscodeAPI.onMessage('streamError', handleStreamError);
  
  // 注册工作流处理器
  vscodeAPI.onMessage('workflowProgress', handleWorkflowProgress);
  vscodeAPI.onMessage('workflowComplete', handleWorkflowComplete);
  vscodeAPI.onMessage('workflowError', handleWorkflowError);
  
  // 注册 PRD 澄清处理器（对话形式）
  vscodeAPI.onMessage('prdClarificationStart', (data) => {
    console.log('收到澄清问题:', data);
    currentResolverId.value = data.resolverId || '';
    prdClarificationQuestions.value = data.questions || [];
    prdClarificationCurrentIndex.value = 0;
    prdClarificationAnswers.value = {};
    prdClarificationActive.value = true;
    
    // 关闭工作流进度显示
    workflowRunning.value = false;
    
    // 开始第一个问题
    if (prdClarificationQuestions.value.length > 0) {
      addMessage('assistant', `[问题] **需要澄清 ${prdClarificationQuestions.value.length} 个问题**\n\n为了生成更准确的测试，请回答以下问题：\n`);
      askNextClarificationQuestion();
    } else {
      // 没有问题，直接完成
      submitAllClarificationAnswers();
    }
  });
  
  /**
   * 提问下一个澄清问题
   */
  function askNextClarificationQuestion() {
    console.log('提问下一个问题，当前索引:', prdClarificationCurrentIndex.value, '总问题数:', prdClarificationQuestions.value.length);
    if (prdClarificationCurrentIndex.value >= prdClarificationQuestions.value.length) {
      // 所有问题已回答，提交答案
      submitAllClarificationAnswers();
      return;
    }
    
    const question = prdClarificationQuestions.value[prdClarificationCurrentIndex.value];
    console.log('当前问题:', question);
    const questionText = `**问题 ${prdClarificationCurrentIndex.value + 1}/${prdClarificationQuestions.value.length}**\n\n**${question.category}**\n\n${question.question}\n\n[提示] 请在下方输入框回答，然后按回车提交。`;
    addMessage('assistant', questionText);
  }
  
  /**
   * 提交所有澄清答案
   */
  function submitAllClarificationAnswers() {
    prdClarificationActive.value = false;
    vscodeAPI.sendMessage('prdClarificationComplete', {
      answers: prdClarificationAnswers.value,
      resolverId: currentResolverId.value
    });
    addMessage('assistant', `[成功] 已收集所有澄清信息（${Object.keys(prdClarificationAnswers.value).length} 个回答），继续生成测试...`);
  }

  // 注册 E2E 测试生成处理器
  vscodeAPI.onMessage('e2eTestsGenerated', (data) => {
    addMessage('assistant', `[成功] E2E 测试生成完成！\n\n生成的文件: ${data.e2eFiles.length} 个\n\n可在下方 **已生成 E2E 脚本** 面板中点击 **一键运行**，在插件内直接运行，无需在项目中执行任何命令。`);
    lastE2eFiles.value = (data.e2eFiles || []).map((f) => ({
      path: f.path,
      name: (f.path || '').split(/[/\\]/).pop() || 'unknown',
      framework: f.framework === 'android' ? 'android' : 'playwright'
    }));
  });
  
  vscodeAPI.onMessage('e2eTestsError', (data) => {
    addMessage('assistant', `[错误] E2E 测试生成失败: ${data.error}`);
  });

  // 存储进度消息的索引（webview 使用 JS，避免 TS 泛型语法导致构建失败）
  const progressMessageIndex = ref({});
  
  vscodeAPI.onMessage('midsceneRunStart', (data) => {
    e2eRunLoading.value = data.path;
    midsceneScreenshot.value = null;
    midsceneScreenshotPath.value = '';
    midsceneLastStep.value = '';
    if (data.message) {
      const msgIndex = addMessage('assistant', `[进行中] 开始运行 **${data.name}**\n\n${data.message}`);
      progressMessageIndex.value[data.path] = msgIndex;
    }
  });

  vscodeAPI.onMessage('midsceneScreenshot', (data) => {
    if (data.path && data.screenshot) {
      midsceneScreenshot.value = data.screenshot;
      midsceneScreenshotPath.value = data.path;
    }
  });
  
  vscodeAPI.onMessage('midsceneRunProgress', (data) => {
    if (data.path === e2eRunLoading.value) {
      midsceneLastStep.value = data.message || '';
    }
    const index = progressMessageIndex.value[data.path];
    if (index !== undefined) {
      const currentMsg = messages.value[index];
      if (currentMsg) {
        currentMsg.content += `\n\n${data.message}`;
        scrollToBottom();
      }
    } else {
      const msgIndex = addMessage('assistant', `[进度] ${data.message}`);
      progressMessageIndex.value[data.path] = msgIndex;
    }
  });
  
  vscodeAPI.onMessage('midsceneRunResult', (data) => {
    delete progressMessageIndex.value[data.path];
    if (data.path === midsceneScreenshotPath.value) {
      midsceneScreenshot.value = null;
      midsceneScreenshotPath.value = '';
      midsceneLastStep.value = '';
    }
    handleMidsceneRunResult(data);
  });
  vscodeAPI.onMessage('midsceneRunError', (data) => {
    delete progressMessageIndex.value[data.path];
    if (data.path === midsceneScreenshotPath.value) {
      midsceneScreenshot.value = null;
      midsceneScreenshotPath.value = '';
      midsceneLastStep.value = '';
    }
    handleMidsceneRunError(data);
  });
});
</script>

<style scoped>
.chat-view {
  display: flex;
  flex-direction: column;
  height: 100vh;
  padding: 20px;
  gap: 16px;
  background: var(--vscode-editor-background);
}

.e2e-panel {
  padding: 14px 18px;
  background: var(--vscode-sideBar-background);
  border: 1px solid var(--vscode-panel-border);
  border-radius: 12px;
  flex-shrink: 0;
}

.e2e-panel-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}

.e2e-panel-title {
  font-weight: 600;
  font-size: 14px;
  color: var(--vscode-foreground);
}

.e2e-panel-hint {
  font-size: 12px;
  color: var(--vscode-descriptionForeground);
}

.e2e-files {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.e2e-file {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  background: var(--vscode-editor-background);
  border-radius: 8px;
  border: 1px solid var(--vscode-panel-border);
}

.e2e-file-name {
  flex: 1;
  font-size: 13px;
  font-family: var(--vscode-font-family);
  color: var(--vscode-foreground);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.e2e-file-tag {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 6px;
  font-weight: 500;
}

.e2e-file-tag.android {
  background: rgba(76, 175, 80, 0.2);
  color: #4caf50;
}

.e2e-file-tag.playwright {
  background: rgba(33, 150, 243, 0.2);
  color: #2196f3;
}

.e2e-phone-panel {
  padding: 12px 16px;
  background: var(--vscode-sideBar-background);
  border: 1px solid var(--vscode-panel-border);
  border-radius: 12px;
  flex-shrink: 0;
}

.e2e-phone-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
}

.e2e-phone-title {
  font-weight: 600;
  font-size: 13px;
  color: var(--vscode-foreground);
}

.e2e-phone-step {
  font-size: 12px;
  color: var(--vscode-descriptionForeground);
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.e2e-phone-screen {
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid var(--vscode-panel-border);
  max-height: 320px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #111;
}

.e2e-phone-screen img {
  max-width: 100%;
  max-height: 320px;
  object-fit: contain;
  display: block;
}

.e2e-run-btn {
  padding: 6px 14px;
  font-size: 13px;
  font-weight: 600;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  transition: opacity 0.2s;
}

.e2e-run-btn:hover:not(:disabled) {
  opacity: 0.9;
}

.e2e-run-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
</style>
