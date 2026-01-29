<template>
  <div class="toolbar">
    <button @click="$emit('load-code')" class="btn-toolbar">
      读取当前代码
    </button>
    <button @click="$emit('start-workflow')" class="btn-toolbar btn-workflow">
      AI TDD 工作流
    </button>
    <button @click="$emit('open-settings')" class="btn-toolbar">
      设置
    </button>
    <div class="model-indicator">
      <span class="indicator-text">{{ modelName }}</span>
    </div>
  </div>
</template>

<script setup>
defineProps({
  modelName: {
    type: String,
    required: true
  }
});

defineEmits(['load-code', 'open-settings', 'start-workflow']);
</script>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  background: var(--vscode-sideBar-background);
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.btn-toolbar {
  padding: 10px 18px;
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
  border: none;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 600;
  font-size: 13px;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: all 0.2s ease;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

.btn-toolbar:hover {
  background: var(--vscode-button-hoverBackground);
  transform: translateY(-1px);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15);
}

.btn-workflow {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  box-shadow: 0 2px 8px rgba(102, 126, 234, 0.3);
}

.btn-workflow:hover {
  background: linear-gradient(135deg, #5568d3 0%, #63408a 100%);
  box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4);
}

.model-indicator {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  background: var(--vscode-badge-background);
  color: var(--vscode-badge-foreground);
  border-radius: 20px;
  font-size: 12px;
  font-weight: 600;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

.indicator-icon {
  font-size: 14px;
}

.btn-icon {
  font-size: 16px;
}
</style>
