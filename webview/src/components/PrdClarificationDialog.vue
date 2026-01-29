<template>
  <div class="clarification-dialog-overlay" @click.self="handleCancel">
    <div class="clarification-dialog">
      <div class="dialog-header">
        <h2>❓ PRD 澄清</h2>
        <button class="close-btn" @click="handleCancel">×</button>
      </div>

      <div class="dialog-body">
        <p class="clarification-intro">
          在生成测试前，需要澄清以下问题以确保测试的准确性：
        </p>

        <div 
          v-for="question in questions" 
          :key="question.id"
          class="question-item"
        >
          <div class="question-header">
            <span class="question-category">{{ question.category }}</span>
            <span class="question-id">#{{ question.id }}</span>
          </div>
          <div class="question-text">{{ question.question }}</div>
          
          <div v-if="question.options && question.options.length > 0" class="question-options">
            <label
              v-for="option in question.options"
              :key="option"
              class="option-label"
            >
              <input
                type="radio"
                :name="question.id"
                :value="option"
                v-model="answers[question.id]"
              />
              <span>{{ option }}</span>
            </label>
          </div>
          
          <div v-else class="question-input">
            <textarea
              v-model="answers[question.id]"
              :placeholder="`请回答：${question.question}`"
              rows="3"
            ></textarea>
          </div>
        </div>
      </div>

      <div class="dialog-footer">
        <button class="btn btn-secondary" @click="handleCancel">跳过（使用默认值）</button>
        <button 
          class="btn btn-primary" 
          @click="handleSubmit"
          :disabled="!canSubmit"
        >
          确认并继续
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';

const props = defineProps({
  questions: {
    type: Array,
    default: () => []
  }
});

const emit = defineEmits(['submit', 'cancel']);

const answers = ref({});

// 检查是否可以提交（所有必填问题都已回答）
const canSubmit = computed(() => {
  return props.questions.every(q => {
    const answer = answers.value[q.id];
    return answer && answer.trim().length > 0;
  });
});

// 初始化答案（如果有选项，默认选择第一个）
watch(() => props.questions, (newQuestions) => {
  if (newQuestions && newQuestions.length > 0) {
    newQuestions.forEach(q => {
      if (q.options && q.options.length > 0 && !answers.value[q.id]) {
        answers.value[q.id] = q.options[0];
      }
    });
  }
}, { immediate: true });

function handleSubmit() {
  emit('submit', { ...answers.value });
}

function handleCancel() {
  // 如果取消，返回空答案（工作流会跳过澄清）
  emit('cancel');
}
</script>

<style scoped>
.clarification-dialog-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 3000; /* 确保高于工作流进度窗口 */
}

.clarification-dialog {
  background: var(--vscode-editor-background);
  border: 1px solid var(--vscode-panel-border);
  border-radius: 8px;
  width: 90%;
  max-width: 700px;
  max-height: 80vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
}

.dialog-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid var(--vscode-panel-border);
}

.dialog-header h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--vscode-foreground);
}

.close-btn {
  background: none;
  border: none;
  font-size: 24px;
  color: var(--vscode-foreground);
  cursor: pointer;
  padding: 0;
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
}

.close-btn:hover {
  background: var(--vscode-list-hoverBackground);
}

.dialog-body {
  padding: 20px;
  overflow-y: auto;
  flex: 1;
}

.clarification-intro {
  margin: 0 0 20px 0;
  color: var(--vscode-descriptionForeground);
  font-size: 14px;
}

.question-item {
  margin-bottom: 24px;
  padding: 16px;
  background: var(--vscode-sideBar-background);
  border-radius: 6px;
  border: 1px solid var(--vscode-panel-border);
}

.question-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.question-category {
  font-size: 12px;
  color: var(--vscode-textLink-foreground);
  font-weight: 500;
  background: var(--vscode-textLink-foreground);
  color: var(--vscode-editor-background);
  padding: 2px 8px;
  border-radius: 4px;
}

.question-id {
  font-size: 12px;
  color: var(--vscode-descriptionForeground);
}

.question-text {
  font-size: 14px;
  color: var(--vscode-foreground);
  margin-bottom: 12px;
  font-weight: 500;
}

.question-options {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.option-label {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  padding: 8px;
  border-radius: 4px;
  transition: background 0.2s;
}

.option-label:hover {
  background: var(--vscode-list-hoverBackground);
}

.option-label input[type="radio"] {
  cursor: pointer;
}

.option-label span {
  font-size: 14px;
  color: var(--vscode-foreground);
}

.question-input textarea {
  width: 100%;
  padding: 8px;
  border: 1px solid var(--vscode-input-border);
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border-radius: 4px;
  font-size: 14px;
  font-family: inherit;
  resize: vertical;
}

.question-input textarea:focus {
  outline: none;
  border-color: var(--vscode-focusBorder);
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  padding: 16px 20px;
  border-top: 1px solid var(--vscode-panel-border);
}

.btn {
  padding: 8px 16px;
  border: none;
  border-radius: 4px;
  font-size: 14px;
  cursor: pointer;
  transition: opacity 0.2s;
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-secondary {
  background: var(--vscode-button-secondaryBackground);
  color: var(--vscode-button-secondaryForeground);
}

.btn-secondary:hover:not(:disabled) {
  background: var(--vscode-button-secondaryHoverBackground);
}

.btn-primary {
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
}

.btn-primary:hover:not(:disabled) {
  background: var(--vscode-button-hoverBackground);
}
</style>
