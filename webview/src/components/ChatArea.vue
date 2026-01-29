<template>
  <div class="chat-area" ref="chatContainer">
    <div 
      v-for="(message, index) in messages" 
      :key="index"
      :class="['message', message.role]"
    >
      <div class="message-header">
        <span class="message-avatar">{{ message.role === 'user' ? '👤' : '🤖' }}</span>
        <span class="message-sender">{{ message.role === 'user' ? '你' : 'AI 助手' }}</span>
        <span class="message-time">{{ message.time }}</span>
      </div>
      <div 
        v-if="message.role === 'assistant' && message.streaming"
        class="message-content markdown-body"
        :ref="el => { if (el) markdownRefs[index] = el }"
      ></div>
      <div 
        v-else-if="message.role === 'assistant'"
        class="message-content markdown-body"
        v-html="renderMarkdown(message.content)"
      ></div>
      <div v-else class="message-content">{{ message.content }}</div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { md } from '../utils/markdown';

defineProps({
  messages: {
    type: Array,
    required: true
  }
});

const chatContainer = ref(null);
const markdownRefs = ref({});

function renderMarkdown(content) {
  if (!content) return '';
  return md.render(content);
}

defineExpose({
  chatContainer,
  markdownRefs
});
</script>

<style scoped>
.chat-area {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 20px;
  background: var(--vscode-editor-background);
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}

.message {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-width: 80%;
  animation: slideIn 0.3s ease-out;
}

@keyframes slideIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.message.user {
  align-self: flex-end;
}

.message.assistant {
  align-self: flex-start;
}

.message-header {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--vscode-descriptionForeground);
  margin-bottom: 4px;
}

.message-avatar {
  font-size: 20px;
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--vscode-badge-background);
}

.message-sender {
  font-weight: 600;
  color: var(--vscode-foreground);
}

.message-time {
  margin-left: auto;
  opacity: 0.6;
  font-size: 11px;
}

.message-content {
  padding: 14px 18px;
  border-radius: 16px;
  line-height: 1.7;
  word-wrap: break-word;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

.message.user .message-content {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  border-bottom-right-radius: 6px;
}

.message.assistant .message-content {
  background: var(--vscode-sideBar-background);
  border: 1px solid var(--vscode-panel-border);
  border-bottom-left-radius: 6px;
  color: var(--vscode-foreground);
}

/* Markdown 样式 */
.markdown-body {
  font-size: 14px;
  line-height: 1.6;
}

.markdown-body :deep(pre) {
  background: var(--vscode-textCodeBlock-background);
  padding: 12px;
  border-radius: 6px;
  overflow-x: auto;
  margin: 8px 0;
}

.markdown-body :deep(code) {
  font-family: 'Courier New', Courier, monospace;
  font-size: 13px;
}

.markdown-body :deep(p) {
  margin: 8px 0;
}

.markdown-body :deep(ul),
.markdown-body :deep(ol) {
  margin: 8px 0;
  padding-left: 24px;
}

.markdown-body :deep(h1),
.markdown-body :deep(h2),
.markdown-body :deep(h3),
.markdown-body :deep(h4),
.markdown-body :deep(h5),
.markdown-body :deep(h6) {
  margin: 12px 0 8px 0;
  font-weight: 600;
}

.markdown-body :deep(blockquote) {
  border-left: 3px solid var(--vscode-textBlockQuote-border);
  padding-left: 12px;
  margin: 8px 0;
  color: var(--vscode-textBlockQuote-foreground);
}

.markdown-body :deep(table) {
  border-collapse: collapse;
  margin: 8px 0;
  width: 100%;
}

.markdown-body :deep(table th),
.markdown-body :deep(table td) {
  border: 1px solid var(--vscode-panel-border);
  padding: 6px 12px;
}

.markdown-body :deep(table th) {
  background: var(--vscode-editor-background);
  font-weight: 600;
}
</style>
