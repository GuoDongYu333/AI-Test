<template>
  <div class="workflow-dialog-overlay" @click.self="$emit('close')">
    <div class="workflow-dialog">
      <div class="dialog-header">
        <h2>AI TDD 工作流</h2>
        <button class="close-btn" @click="$emit('close')">×</button>
      </div>

      <div class="dialog-body">
        <div class="form-group">
          <label>PRD (产品需求文档)</label>
          <textarea 
            v-model="prd" 
            placeholder="请输入产品需求文档...

示例:
功能: 用户登录
描述: 实现用户登录功能，支持邮箱和密码登录
需求:
1. 用户可以输入邮箱和密码
2. 点击登录按钮后验证信息
3. 登录成功后跳转到首页
4. 登录失败显示错误提示"
            rows="15"
          ></textarea>
        </div>

        <div class="workflow-steps">
          <h3>工作流步骤:</h3>
          <ol>
            <li>解析 PRD</li>
            <li>分析代码库</li>
            <li>生成 Vitest 单元测试</li>
            <li>运行单元测试（请手动编写代码后运行）</li>
          </ol>
          <div class="workflow-note">
            <p><strong>[提示] 提示：</strong></p>
            <p>1. 工作流会生成测试文件，请根据测试用例手动编写实现代码</p>
            <p>2. 运行测试通过后，可在聊天中发送 "生成 E2E 测试" 来生成 Midscene E2E 测试</p>
          </div>
        </div>
      </div>

      <div class="dialog-footer">
        <button class="btn btn-secondary" @click="$emit('close')">取消</button>
        <button 
          class="btn btn-primary" 
          @click="handleStart"
          :disabled="!prd.trim()"
        >
          开始工作流
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue';

const emit = defineEmits(['close', 'start']);

const prd = ref('');

function handleStart() {
  if (prd.value.trim()) {
    emit('start', prd.value);
    emit('close');
  }
}
</script>

<style scoped>
.workflow-dialog-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.workflow-dialog {
  background: var(--vscode-editor-background);
  border: 1px solid var(--vscode-panel-border);
  border-radius: 16px;
  width: 90%;
  max-width: 720px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2);
}

.dialog-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 20px 24px;
  border-bottom: 1px solid var(--vscode-panel-border);
  background: linear-gradient(135deg, rgba(102, 126, 234, 0.1) 0%, rgba(118, 75, 162, 0.1) 100%);
  border-radius: 16px 16px 0 0;
}

.dialog-header h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: var(--vscode-foreground);
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

.close-btn {
  background: none;
  border: none;
  font-size: 28px;
  color: var(--vscode-foreground);
  cursor: pointer;
  padding: 0;
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  transition: all 0.2s ease;
  opacity: 0.7;
}

.close-btn:hover {
  background: var(--vscode-toolbar-hoverBackground);
  opacity: 1;
  transform: rotate(90deg);
}

.dialog-body {
  padding: 24px;
  overflow-y: auto;
  flex: 1;
}

.form-group {
  margin-bottom: 24px;
}

.form-group label {
  display: block;
  margin-bottom: 10px;
  font-weight: 600;
  font-size: 14px;
  color: var(--vscode-foreground);
}

.form-group textarea {
  width: 100%;
  padding: 14px 16px;
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border: 2px solid var(--vscode-input-border);
  border-radius: 10px;
  font-family: var(--vscode-font-family);
  font-size: 13px;
  resize: vertical;
  transition: all 0.2s ease;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.form-group textarea:focus {
  outline: none;
  border-color: var(--vscode-focusBorder);
  box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
}

.workflow-steps {
  background: var(--vscode-textCodeBlock-background);
  padding: 20px;
  border-radius: 12px;
  border: 1px solid var(--vscode-panel-border);
}

.workflow-steps h3 {
  margin: 0 0 16px 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--vscode-foreground);
}

.workflow-steps ol {
  margin: 0;
  padding-left: 24px;
}

.workflow-steps li {
  margin: 8px 0;
  color: var(--vscode-descriptionForeground);
  line-height: 1.6;
}

.workflow-note {
  margin-top: 16px;
  padding: 12px;
  background: var(--vscode-textBlockQuote-background);
  border-left: 3px solid var(--vscode-textBlockQuote-border);
  border-radius: 4px;
}

.workflow-note p {
  margin: 6px 0;
  font-size: 12px;
  color: var(--vscode-descriptionForeground);
  line-height: 1.5;
}

.workflow-note p:first-child {
  margin-top: 0;
  font-weight: 600;
  color: var(--vscode-foreground);
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  padding: 16px 20px;
  border-top: 1px solid var(--vscode-panel-border);
}

.btn {
  padding: 10px 20px;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  font-size: 14px;
  font-weight: 600;
  font-family: var(--vscode-font-family);
  transition: all 0.2s ease;
}

.btn-secondary {
  background: var(--vscode-button-secondaryBackground);
  color: var(--vscode-button-secondaryForeground);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

.btn-secondary:hover {
  background: var(--vscode-button-secondaryHoverBackground);
  transform: translateY(-1px);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15);
}

.btn-primary {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  box-shadow: 0 2px 8px rgba(102, 126, 234, 0.3);
}

.btn-primary:hover {
  background: linear-gradient(135deg, #5568d3 0%, #63408a 100%);
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4);
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
