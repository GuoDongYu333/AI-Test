<template>
  <div class="mcp-tools-panel">
    <div class="panel-header">
      <h4>🔧 MCP 工具配置</h4>
      <button @click="$emit('add-tool')" class="btn-add-tool">➕ 添加工具</button>
    </div>

    <div v-if="tools.length === 0" class="empty-state">
      <p>暂无工具配置</p>
      <p class="hint">点击"添加工具"创建第一个 MCP 工具</p>
    </div>

    <div v-else class="tools-list">
      <div 
        v-for="(tool, toolIndex) in tools" 
        :key="toolIndex"
        class="tool-card"
      >
        <div class="tool-header">
          <span class="tool-number">工具 {{ toolIndex + 1 }}</span>
          <button @click="$emit('remove-tool', toolIndex)" class="btn-remove">✕</button>
        </div>

        <div class="tool-body">
          <div class="form-group">
            <label>工具名称</label>
            <input 
              v-model="tool.name" 
              type="text"
              class="form-input"
              placeholder="例如：get_weather"
            />
          </div>

          <div class="form-group">
            <label>工具描述</label>
            <textarea 
              v-model="tool.description" 
              class="form-textarea"
              placeholder="描述这个工具的功能，AI 会根据描述决定是否调用"
              rows="2"
            ></textarea>
          </div>

          <div class="parameters-section">
            <div class="section-header">
              <label>参数配置</label>
              <button @click="$emit('add-parameter', toolIndex)" class="btn-add-param">
                ➕ 添加参数
              </button>
            </div>

            <div 
              v-for="(param, paramName) in tool.parameters.properties" 
              :key="paramName"
              class="parameter-item"
            >
              <div class="param-header">
                <input 
                  :value="paramName"
                  @input="updateParamName(toolIndex, paramName, $event.target.value)"
                  type="text"
                  class="param-name-input"
                  placeholder="参数名"
                />
                <button @click="$emit('remove-parameter', toolIndex, paramName)" class="btn-remove-param">
                  ✕
                </button>
              </div>

              <div class="param-body">
                <div class="param-row">
                  <label>类型</label>
                  <select v-model="param.type" class="param-select">
                    <option value="string">字符串</option>
                    <option value="number">数字</option>
                    <option value="boolean">布尔值</option>
                    <option value="array">数组</option>
                    <option value="object">对象</option>
                  </select>
                </div>

                <div class="param-row">
                  <label>描述</label>
                  <input 
                    v-model="param.description" 
                    type="text"
                    class="param-input"
                    placeholder="参数说明"
                  />
                </div>

                <div class="param-row">
                  <label class="checkbox-label">
                    <input 
                      type="checkbox"
                      :checked="tool.parameters.required?.includes(paramName)"
                      @change="toggleRequired(toolIndex, paramName, $event.target.checked)"
                    />
                    <span>必填参数</span>
                  </label>
                </div>
              </div>
            </div>

            <div v-if="Object.keys(tool.parameters.properties).length === 0" class="empty-params">
              暂无参数
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
defineProps({
  tools: {
    type: Array,
    required: true
  }
});

const emit = defineEmits([
  'add-tool', 
  'remove-tool', 
  'add-parameter', 
  'remove-parameter',
  'update-param-name',
  'toggle-required'
]);

function updateParamName(toolIndex, oldName, newName) {
  emit('update-param-name', { toolIndex, oldName, newName });
}

function toggleRequired(toolIndex, paramName, isRequired) {
  emit('toggle-required', { toolIndex, paramName, isRequired });
}
</script>

<style scoped>
.mcp-tools-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--vscode-panel-border);
}

.panel-header h4 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.btn-add-tool {
  padding: 6px 12px;
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
  border: none;
  border-radius: 4px;
  cursor: pointer;
  font-size: 12px;
  transition: background-color 0.2s;
}

.btn-add-tool:hover {
  background: var(--vscode-button-hoverBackground);
}

.empty-state {
  text-align: center;
  padding: 32px;
  color: var(--vscode-descriptionForeground);
}

.empty-state p {
  margin: 4px 0;
}

.hint {
  font-size: 12px;
  opacity: 0.8;
}

.tools-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.tool-card {
  border: 1px solid var(--vscode-panel-border);
  border-radius: 8px;
  overflow: hidden;
}

.tool-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px;
  background: var(--vscode-sideBar-background);
  border-bottom: 1px solid var(--vscode-panel-border);
}

.tool-number {
  font-weight: 600;
  font-size: 13px;
}

.btn-remove {
  background: none;
  border: none;
  color: var(--vscode-errorForeground);
  cursor: pointer;
  font-size: 16px;
  padding: 4px;
  border-radius: 4px;
  transition: background-color 0.2s;
}

.btn-remove:hover {
  background: var(--vscode-toolbar-hoverBackground);
}

.tool-body {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-group label {
  font-size: 12px;
  font-weight: 600;
  color: var(--vscode-foreground);
}

.form-input,
.form-textarea {
  padding: 8px;
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border: 1px solid var(--vscode-input-border);
  border-radius: 4px;
  font-family: inherit;
  font-size: 13px;
}

.form-input:focus,
.form-textarea:focus {
  outline: none;
  border-color: var(--vscode-focusBorder);
}

.form-textarea {
  resize: vertical;
  min-height: 60px;
}

.parameters-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.section-header label {
  font-size: 12px;
  font-weight: 600;
}

.btn-add-param {
  padding: 4px 8px;
  background: transparent;
  color: var(--vscode-button-foreground);
  border: 1px dashed var(--vscode-button-background);
  border-radius: 4px;
  cursor: pointer;
  font-size: 11px;
  transition: all 0.2s;
}

.btn-add-param:hover {
  background: var(--vscode-button-background);
  border-style: solid;
}

.parameter-item {
  padding: 12px;
  background: var(--vscode-editor-background);
  border: 1px solid var(--vscode-panel-border);
  border-radius: 6px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.param-header {
  display: flex;
  gap: 8px;
  align-items: center;
}

.param-name-input {
  flex: 1;
  padding: 6px 8px;
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border: 1px solid var(--vscode-input-border);
  border-radius: 4px;
  font-family: 'Courier New', monospace;
  font-size: 12px;
  font-weight: 600;
}

.btn-remove-param {
  background: none;
  border: none;
  color: var(--vscode-errorForeground);
  cursor: pointer;
  font-size: 14px;
  padding: 4px 8px;
  border-radius: 4px;
  transition: background-color 0.2s;
}

.btn-remove-param:hover {
  background: var(--vscode-toolbar-hoverBackground);
}

.param-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.param-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.param-row label {
  font-size: 11px;
  min-width: 50px;
  color: var(--vscode-descriptionForeground);
}

.param-select,
.param-input {
  flex: 1;
  padding: 4px 8px;
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border: 1px solid var(--vscode-input-border);
  border-radius: 4px;
  font-size: 12px;
}

.checkbox-label {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  font-size: 12px;
}

.checkbox-label input[type="checkbox"] {
  cursor: pointer;
}

.empty-params {
  text-align: center;
  padding: 16px;
  color: var(--vscode-descriptionForeground);
  font-size: 12px;
}
</style>
