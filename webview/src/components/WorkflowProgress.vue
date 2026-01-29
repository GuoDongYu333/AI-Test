<template>
  <div class="workflow-progress-overlay">
    <div class="workflow-progress">
      <div class="progress-header">
        <h2>AI TDD 工作流执行中...</h2>
        <div class="progress-bar">
          <div 
            class="progress-fill" 
            :style="{ width: progressPercentage + '%' }"
          ></div>
        </div>
        <div class="progress-text">
          {{ progress.currentStep }} / {{ progress.totalSteps }} 步骤
        </div>
      </div>

      <div class="steps-list">
        <div 
          v-for="step in progress.steps" 
          :key="step.step"
          class="step-item"
          :class="stepClass(step)"
        >
          <div class="step-icon">
            <span v-if="step.status === 'completed'">[完成]</span>
            <span v-else-if="step.status === 'running'">[进行中]</span>
            <span v-else-if="step.status === 'failed'">[失败]</span>
            <span v-else>[等待]</span>
          </div>
          <div class="step-content">
            <div class="step-name">{{ step.name }}</div>
            <div v-if="step.status === 'running'" class="step-status">
              正在执行...
            </div>
            <div v-if="step.status === 'completed'" class="step-status success">
              完成
            </div>
            <div v-if="step.status === 'failed'" class="step-status error">
              失败: {{ step.error }}
            </div>
          </div>
        </div>
      </div>

      <div v-if="progress.completed" class="progress-footer">
        <button class="btn btn-primary" @click="$emit('close')">
          完成
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  progress: {
    type: Object,
    required: true
  }
});

const emit = defineEmits(['close']);

const progressPercentage = computed(() => {
  return (props.progress.currentStep / props.progress.totalSteps) * 100;
});

function stepClass(step) {
  return {
    'step-completed': step.status === 'completed',
    'step-running': step.status === 'running',
    'step-failed': step.status === 'failed',
    'step-pending': step.status === 'pending'
  };
}
</script>

<style scoped>
.workflow-progress-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2000;
}

.workflow-progress {
  background: var(--vscode-editor-background);
  border: 1px solid var(--vscode-panel-border);
  border-radius: 16px;
  width: 90%;
  max-width: 640px;
  max-height: 80vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2);
}

.progress-header {
  padding: 24px;
  border-bottom: 1px solid var(--vscode-panel-border);
  background: linear-gradient(135deg, rgba(102, 126, 234, 0.1) 0%, rgba(118, 75, 162, 0.1) 100%);
  border-radius: 16px 16px 0 0;
}

.progress-header h2 {
  margin: 0 0 20px 0;
  font-size: 20px;
  font-weight: 700;
  color: var(--vscode-foreground);
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

.progress-bar {
  width: 100%;
  height: 10px;
  background: var(--vscode-progressBar-background);
  border-radius: 10px;
  overflow: hidden;
  margin-bottom: 12px;
  box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.1);
}

.progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #667eea 0%, #764ba2 100%);
  transition: width 0.4s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 0 10px rgba(102, 126, 234, 0.5);
}

.progress-text {
  text-align: center;
  font-size: 13px;
  color: var(--vscode-descriptionForeground);
}

.steps-list {
  padding: 20px;
  overflow-y: auto;
  flex: 1;
}

.step-item {
  display: flex;
  gap: 14px;
  padding: 14px 16px;
  margin-bottom: 10px;
  border-radius: 10px;
  transition: all 0.2s ease;
  border: 1px solid transparent;
}

.step-item.step-running {
  background: var(--vscode-list-hoverBackground);
  border-color: var(--vscode-focusBorder);
  box-shadow: 0 2px 6px rgba(102, 126, 234, 0.2);
}

.step-item.step-completed {
  background: rgba(102, 126, 234, 0.05);
  border-color: rgba(102, 126, 234, 0.2);
}

.step-icon {
  font-size: 20px;
  flex-shrink: 0;
}

.step-content {
  flex: 1;
}

.step-name {
  font-weight: 500;
  color: var(--vscode-foreground);
  margin-bottom: 4px;
}

.step-status {
  font-size: 12px;
  color: var(--vscode-descriptionForeground);
}

.step-status.success {
  color: var(--vscode-testing-iconPassed);
}

.step-status.error {
  color: var(--vscode-testing-iconFailed);
}

.progress-footer {
  padding: 16px 20px;
  border-top: 1px solid var(--vscode-panel-border);
  display: flex;
  justify-content: center;
}

.btn {
  padding: 8px 24px;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  font-size: 13px;
  font-family: var(--vscode-font-family);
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
</style>
