<template>
  <div v-if="show" class="modal-overlay" @click="$emit('close')">
    <div class="modal-content" @click.stop>
      <div class="modal-header">
        <h3 class="modal-title">设置</h3>
        <button @click="$emit('close')" class="btn-close">×</button>
      </div>

      <!-- 主标签页 -->
      <div class="main-tabs">
        <button 
          :class="['main-tab', { active: activeTab === 'models' }]"
          @click="activeTab = 'models'"
        >
          模型配置
        </button>
        <button 
          :class="['main-tab', { active: activeTab === 'tools' }]"
          @click="activeTab = 'tools'"
        >
          MCP 工具
        </button>
      </div>
      
      <div class="modal-body">
        <!-- 模型配置标签页 -->
        <div v-show="activeTab === 'models'" class="tab-content">
          <!-- 模型配置选择 -->
          <div class="config-tabs">
            <button
              v-for="(config, index) in localConfigs"
              :key="index"
              :class="['config-tab', { active: selectedIndex === index }]"
              @click="selectedIndex = index"
            >
              {{ config.name }}
            </button>
            <button class="config-tab add-tab" @click="handleAddConfig">
              + 添加
            </button>
          </div>

          <!-- 当前配置编辑 -->
          <div v-if="currentConfig" class="config-editor">
            <div class="setting-group">
              <label class="setting-label">
                <span>配置名称</span>
              </label>
              <input 
                v-model="currentConfig.name" 
                type="text"
                class="setting-input"
                placeholder="例如：GPT-4 模型"
              />
            </div>

            <div class="setting-group">
              <label class="setting-label">
                <span>API Key</span>
              </label>
              <input 
                v-model="currentConfig.apiKey" 
                type="password"
                class="setting-input"
                placeholder="输入你的 API Key"
              />
            </div>

            <div class="setting-group">
              <label class="setting-label">
                <span>Base URL</span>
              </label>
              <input 
                v-model="currentConfig.baseURL" 
                type="text"
                class="setting-input"
                placeholder="https://api.openai.com/v1"
              />
            </div>

            <div class="setting-group">
              <label class="setting-label">
                <span>模型名称</span>
              </label>
              <input 
                v-model="currentConfig.model" 
                type="text"
                class="setting-input"
                placeholder="例如：gpt-4, gpt-3.5-turbo"
              />
            </div>

            <div class="setting-group">
              <label class="setting-label">
                <span>系统提示词（可选）</span>
              </label>
              <textarea 
                v-model="currentConfig.prompt" 
                class="setting-textarea"
                placeholder="留空则不使用系统提示词"
                rows="5"
              ></textarea>
            </div>

            <!-- Midscene 配置（折叠区域） -->
            <div class="midscene-section">
              <div class="section-header" @click="midsceneExpanded = !midsceneExpanded">
                <span class="section-title">Midscene E2E 测试模型配置</span>
                <span class="section-toggle">{{ midsceneExpanded ? '▼' : '▶' }}</span>
              </div>
              
              <div v-show="midsceneExpanded" class="midscene-config">
                <!-- 确保 midscene 对象存在 -->
                <div v-if="!currentConfig.midscene" style="color: var(--vscode-errorForeground); padding: 10px;">
                  配置结构异常，请重新创建配置
                </div>
                
                <div v-else>
                  <!-- 默认模型（视觉模型，用于元素定位） -->
                  <div class="midscene-model-group">
                    <h4 class="model-group-title">📱 默认模型（视觉模型，用于元素定位）</h4>
                    <div class="setting-group">
                      <label class="setting-label">Base URL</label>
                      <input 
                        v-model="currentConfig.midscene.defaultModel.baseURL" 
                        type="text"
                        class="setting-input"
                        placeholder="https://dashscope.aliyuncs.com/compatible-mode/v1"
                      />
                    </div>
                    <div class="setting-group">
                      <label class="setting-label">API Key</label>
                      <input 
                        v-model="currentConfig.midscene.defaultModel.apiKey" 
                        type="password"
                        class="setting-input"
                        placeholder="输入 API Key"
                      />
                    </div>
                    <div class="setting-group">
                      <label class="setting-label">模型名称</label>
                      <input 
                        v-model="currentConfig.midscene.defaultModel.modelName" 
                        type="text"
                        class="setting-input"
                        placeholder="例如：qwen3-vl-plus"
                      />
                    </div>
                    <div class="setting-group">
                      <label class="setting-label">模型系列</label>
                      <input 
                        v-model="currentConfig.midscene.defaultModel.modelFamily" 
                        type="text"
                        class="setting-input"
                        placeholder="例如：qwen3-vl"
                      />
                    </div>
                  </div>

                  <!-- Planning 模型（可选） -->
                  <div class="midscene-model-group">
                    <h4 class="model-group-title">🧠 Planning 模型（可选，用于任务规划）</h4>
                    <div class="setting-group">
                      <label class="setting-label">Base URL</label>
                      <input 
                        v-model="currentConfig.midscene.planningModel.baseURL" 
                        type="text"
                        class="setting-input"
                        placeholder="留空则使用默认模型"
                      />
                    </div>
                    <div class="setting-group">
                      <label class="setting-label">API Key</label>
                      <input 
                        v-model="currentConfig.midscene.planningModel.apiKey" 
                        type="password"
                        class="setting-input"
                        placeholder="留空则使用默认模型的 API Key"
                      />
                    </div>
                    <div class="setting-group">
                      <label class="setting-label">模型名称</label>
                      <input 
                        v-model="currentConfig.midscene.planningModel.modelName" 
                        type="text"
                        class="setting-input"
                        placeholder="例如：gpt-4o"
                      />
                    </div>
                    <div class="setting-group">
                      <label class="setting-label">模型系列</label>
                      <input 
                        v-model="currentConfig.midscene.planningModel.modelFamily" 
                        type="text"
                        class="setting-input"
                        placeholder="例如：openai"
                      />
                    </div>
                  </div>

                  <!-- Insight 模型（可选） -->
                  <div class="midscene-model-group">
                    <h4 class="model-group-title">Insight 模型（可选，用于数据提取和断言）</h4>
                    <div class="setting-group">
                      <label class="setting-label">Base URL</label>
                      <input 
                        v-model="currentConfig.midscene.insightModel.baseURL" 
                        type="text"
                        class="setting-input"
                        placeholder="留空则使用默认模型"
                      />
                    </div>
                    <div class="setting-group">
                      <label class="setting-label">API Key</label>
                      <input 
                        v-model="currentConfig.midscene.insightModel.apiKey" 
                        type="password"
                        class="setting-input"
                        placeholder="留空则使用默认模型的 API Key"
                      />
                    </div>
                    <div class="setting-group">
                      <label class="setting-label">模型名称</label>
                      <input 
                        v-model="currentConfig.midscene.insightModel.modelName" 
                        type="text"
                        class="setting-input"
                        placeholder="例如：gpt-4o"
                      />
                    </div>
                    <div class="setting-group">
                      <label class="setting-label">模型系列</label>
                      <input 
                        v-model="currentConfig.midscene.insightModel.modelFamily" 
                        type="text"
                        class="setting-input"
                        placeholder="例如：openai"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- 删除按钮 -->
            <div v-if="localConfigs.length > 1" class="delete-section">
              <button @click="handleDeleteConfig" class="btn-delete">
                删除此配置
              </button>
            </div>
          </div>
        </div>

        <!-- MCP 工具标签页 -->
        <div v-show="activeTab === 'tools'" class="tab-content">
          <MCPToolsPanel
            :tools="localTools"
            @add-tool="handleAddTool"
            @remove-tool="handleRemoveTool"
            @add-parameter="handleAddParameter"
            @remove-parameter="handleRemoveParameter"
            @update-param-name="handleUpdateParamName"
            @toggle-required="handleToggleRequired"
          />
        </div>
      </div>

      <div class="modal-footer">
        <button @click="$emit('close')" class="btn-secondary">取消</button>
        <button @click="handleSave" class="btn-primary">保存</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import MCPToolsPanel from './MCPToolsPanel.vue';

const props = defineProps({
  show: {
    type: Boolean,
    required: true
  },
  configs: {
    type: Array,
    required: true
  },
  selectedConfigIndex: {
    type: Number,
    default: 0
  },
  tools: {
    type: Array,
    default: () => []
  }
});

const emit = defineEmits(['close', 'save', 'update:configs', 'update:selectedConfigIndex', 'update:tools']);

const activeTab = ref('models');
const midsceneExpanded = ref(false);
const localConfigs = ref(JSON.parse(JSON.stringify(props.configs)));
const selectedIndex = ref(props.selectedConfigIndex);
const localTools = ref(JSON.parse(JSON.stringify(props.tools)));

const currentConfig = computed(() => {
  return localConfigs.value[selectedIndex.value];
});

watch(() => props.configs, (val) => {
  localConfigs.value = JSON.parse(JSON.stringify(val));
}, { deep: true });

watch(() => props.selectedConfigIndex, (val) => {
  selectedIndex.value = val;
});

watch(() => props.tools, (val) => {
  localTools.value = JSON.parse(JSON.stringify(val));
}, { deep: true });

function handleAddConfig() {
  localConfigs.value.push({
    name: `模型 ${localConfigs.value.length + 1}`,
    apiKey: '',
    baseURL: 'https://api.openai.com/v1',
    model: 'gpt-4',
    prompt: '',
    midscene: {
      defaultModel: {
        baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        apiKey: '',
        modelName: 'qwen3-vl-plus',
        modelFamily: 'qwen3-vl'
      },
      planningModel: {
        baseURL: '',
        apiKey: '',
        modelName: '',
        modelFamily: ''
      },
      insightModel: {
        baseURL: '',
        apiKey: '',
        modelName: '',
        modelFamily: ''
      }
    }
  });
  selectedIndex.value = localConfigs.value.length - 1;
}

function handleDeleteConfig() {
  if (localConfigs.value.length > 1) {
    localConfigs.value.splice(selectedIndex.value, 1);
    if (selectedIndex.value >= localConfigs.value.length) {
      selectedIndex.value = 0;
    }
  }
}

function handleAddTool() {
  localTools.value.push({
    name: '',
    description: '',
    parameters: {
      type: 'object',
      properties: {},
      required: []
    }
  });
}

function handleRemoveTool(index) {
  localTools.value.splice(index, 1);
}

function handleAddParameter(toolIndex) {
  const tool = localTools.value[toolIndex];
  const paramName = `param${Object.keys(tool.parameters.properties).length + 1}`;
  tool.parameters.properties[paramName] = {
    type: 'string',
    description: ''
  };
}

function handleRemoveParameter(toolIndex, paramName) {
  const tool = localTools.value[toolIndex];
  delete tool.parameters.properties[paramName];
  const reqIndex = tool.parameters.required.indexOf(paramName);
  if (reqIndex > -1) {
    tool.parameters.required.splice(reqIndex, 1);
  }
}

function handleUpdateParamName({ toolIndex, oldName, newName }) {
  if (oldName === newName || !newName) return;
  
  const tool = localTools.value[toolIndex];
  const paramValue = tool.parameters.properties[oldName];
  
  // 删除旧的
  delete tool.parameters.properties[oldName];
  // 添加新的
  tool.parameters.properties[newName] = paramValue;
  
  // 更新 required 数组
  const reqIndex = tool.parameters.required.indexOf(oldName);
  if (reqIndex > -1) {
    tool.parameters.required[reqIndex] = newName;
  }
}

function handleToggleRequired({ toolIndex, paramName, isRequired }) {
  const tool = localTools.value[toolIndex];
  if (!tool.parameters.required) {
    tool.parameters.required = [];
  }
  
  const index = tool.parameters.required.indexOf(paramName);
  if (isRequired && index === -1) {
    tool.parameters.required.push(paramName);
  } else if (!isRequired && index > -1) {
    tool.parameters.required.splice(index, 1);
  }
}

function handleSave() {
  emit('update:configs', localConfigs.value);
  emit('update:selectedConfigIndex', selectedIndex.value);
  emit('update:tools', localTools.value);
  emit('save', {
    configs: localConfigs.value,
    selectedIndex: selectedIndex.value,
    tools: localTools.value
  });
}
</script>

<style scoped>
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  animation: fadeIn 0.2s ease-out;
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.modal-content {
  background: var(--vscode-editor-background);
  border: 1px solid var(--vscode-panel-border);
  border-radius: 12px;
  width: 90%;
  max-width: 600px;
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  animation: slideUp 0.3s ease-out;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
}

@keyframes slideUp {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 20px 0 20px;
}

.main-tabs {
  display: flex;
  gap: 4px;
  padding: 0 20px;
  border-bottom: 1px solid var(--vscode-panel-border);
}

.main-tab {
  padding: 12px 20px;
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  color: var(--vscode-foreground);
  cursor: pointer;
  font-size: 13px;
  font-weight: 500;
  transition: all 0.2s;
  opacity: 0.7;
}

.main-tab:hover {
  opacity: 1;
  background: var(--vscode-toolbar-hoverBackground);
}

.main-tab.active {
  opacity: 1;
  border-bottom-color: var(--vscode-button-background);
}

.tab-content {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.modal-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--vscode-foreground);
}

.btn-close {
  background: none;
  border: none;
  color: var(--vscode-foreground);
  font-size: 24px;
  cursor: pointer;
  padding: 0;
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  transition: background-color 0.2s;
}

.btn-close:hover {
  background: var(--vscode-toolbar-hoverBackground);
}

.modal-body {
  padding: 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  padding: 16px 20px;
  border-top: 1px solid var(--vscode-panel-border);
}

.config-tabs {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--vscode-panel-border);
}

.config-tab {
  padding: 8px 16px;
  background: var(--vscode-button-secondaryBackground);
  color: var(--vscode-button-secondaryForeground);
  border: 1px solid var(--vscode-panel-border);
  border-radius: 6px;
  cursor: pointer;
  font-size: 13px;
  font-weight: 500;
  transition: all 0.2s;
}

.config-tab:hover {
  background: var(--vscode-button-secondaryHoverBackground);
}

.config-tab.active {
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
  border-color: var(--vscode-button-background);
}

.config-tab.add-tab {
  background: transparent;
  border-style: dashed;
}

.config-editor {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.setting-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.setting-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  font-size: 13px;
  color: var(--vscode-foreground);
}

.label-icon {
  font-size: 16px;
}

.setting-input,
.setting-textarea {
  width: 100%;
  padding: 10px 12px;
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border: 1px solid var(--vscode-input-border);
  border-radius: 6px;
  font-family: inherit;
  font-size: 13px;
  transition: border-color 0.2s;
}

.setting-input:focus,
.setting-textarea:focus {
  outline: none;
  border-color: var(--vscode-focusBorder);
}

.setting-textarea {
  resize: vertical;
  min-height: 100px;
  line-height: 1.5;
}

.midscene-section {
  margin-top: 20px;
  padding-top: 20px;
  border-top: 1px solid var(--vscode-panel-border);
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  cursor: pointer;
  padding: 8px 0;
  user-select: none;
}

.section-title {
  font-weight: 600;
  color: var(--vscode-foreground);
  font-size: 14px;
}

.section-toggle {
  color: var(--vscode-descriptionForeground);
  font-size: 12px;
}

.midscene-config {
  margin-top: 12px;
  padding-left: 12px;
  border-left: 2px solid var(--vscode-panel-border);
}

.midscene-model-group {
  margin-bottom: 24px;
  padding: 16px;
  background: var(--vscode-input-background);
  border-radius: 8px;
  border: 1px solid var(--vscode-panel-border);
}

.model-group-title {
  margin: 0 0 16px 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--vscode-foreground);
}

.delete-section {
  padding-top: 12px;
  border-top: 1px solid var(--vscode-panel-border);
}

.btn-delete {
  padding: 8px 16px;
  background: var(--vscode-errorForeground);
  color: white;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-size: 13px;
  font-weight: 600;
  transition: opacity 0.2s;
}

.btn-delete:hover {
  opacity: 0.8;
}

.btn-primary,
.btn-secondary {
  padding: 10px 20px;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-weight: 600;
  font-size: 13px;
  display: flex;
  align-items: center;
  gap: 6px;
  transition: background-color 0.2s;
}

.btn-primary {
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
}

.btn-primary:hover {
  background: var(--vscode-button-hoverBackground);
}

.btn-secondary {
  background: var(--vscode-button-secondaryBackground);
  color: var(--vscode-button-secondaryForeground);
}

.btn-secondary:hover {
  background: var(--vscode-button-secondaryHoverBackground);
}
</style>
