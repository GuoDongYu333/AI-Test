<template>
  <div class="input-area">
    <textarea
      v-model="message"
      @keydown.enter.exact.prevent="handleSend"
      class="message-input"
      placeholder="输入消息... (Enter 发送, Shift+Enter 换行)"
      rows="1"
      :disabled="disabled"
    ></textarea>
    <button @click="handleSend" class="btn-send" :disabled="!message.trim() || disabled">
      {{ disabled ? '发送中...' : '发送' }}
    </button>
  </div>
</template>

<script setup>
import { ref } from 'vue';

defineProps({
  disabled: {
    type: Boolean,
    default: false
  }
});

const emit = defineEmits(['send']);
const message = ref('');

function handleSend() {
  const text = message.value.trim();
  if (!text) return;
  
  emit('send', text);
  message.value = '';
}
</script>

<style scoped>
.input-area {
  display: flex;
  gap: 8px;
  align-items: flex-end;
}

.message-input {
  flex: 1;
  padding: 14px 18px;
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border: 2px solid var(--vscode-input-border);
  border-radius: 12px;
  font-family: inherit;
  font-size: 14px;
  resize: none;
  max-height: 120px;
  transition: all 0.2s ease;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.message-input:focus {
  outline: none;
  border-color: var(--vscode-focusBorder);
  box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
}

.btn-send {
  padding: 14px 20px;
  min-width: 64px;
  justify-content: center;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  border: none;
  border-radius: 12px;
  cursor: pointer;
  font-weight: 600;
  font-size: 14px;
  display: flex;
  align-items: center;
  gap: 6px;
  transition: all 0.2s ease;
  box-shadow: 0 2px 6px rgba(102, 126, 234, 0.3);
}

.btn-send:hover:not(:disabled) {
  background: linear-gradient(135deg, #5568d3 0%, #63408a 100%);
  transform: translateY(-1px);
  box-shadow: 0 4px 8px rgba(102, 126, 234, 0.4);
}

.btn-send:active:not(:disabled) {
  transform: translateY(0);
}

.btn-send:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.send-icon {
  font-size: 16px;
}
</style>
