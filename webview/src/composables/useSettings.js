/**
 * 设置功能组合式函数
 */
import { ref } from 'vue';

export function useSettings() {
  // 模型配置列表
  const modelConfigs = ref([]);
  
  // 当前选中的模型配置索引
  const selectedConfigIndex = ref(0);
  
  // MCP 工具列表
  const mcpTools = ref([]);
  
  const showSettingsModal = ref(false);

  /**
   * 打开设置弹窗
   */
  function openSettings() {
    showSettingsModal.value = true;
  }

  /**
   * 关闭设置弹窗
   */
  function closeSettings() {
    showSettingsModal.value = false;
  }

  /**
   * 保存设置
   */
  function saveSettings() {
    persistSettings();
    closeSettings();
    return {
      configs: modelConfigs.value,
      selectedIndex: selectedConfigIndex.value,
      tools: mcpTools.value
    };
  }

  /**
   * 从本地存储加载设置
   */
  function loadSettings() {
    try {
      const saved = localStorage.getItem('ai-model-configs');
      if (saved) {
        const data = JSON.parse(saved);
        if (data.configs && Array.isArray(data.configs)) {
          modelConfigs.value = data.configs;
        }
        if (data.selectedIndex !== undefined) {
          selectedConfigIndex.value = data.selectedIndex;
        }
        if (data.tools && Array.isArray(data.tools)) {
          mcpTools.value = data.tools;
        }
      }
      
      // 如果没有配置，添加一个默认配置
      if (modelConfigs.value.length === 0) {
        modelConfigs.value.push({
          name: '默认模型',
          apiKey: '',
          baseURL: 'https://api.openai.com/v1',
          model: 'gpt-4',
          prompt: '',
          // Midscene 配置（可选）
          midscene: {
            // 默认模型（视觉模型，用于元素定位）
            defaultModel: {
              baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
              apiKey: '',
              modelName: 'qwen3-vl-plus',
              modelFamily: 'qwen3-vl'
            },
            // Planning 模型（可选，用于任务规划）
            planningModel: {
              baseURL: '',
              apiKey: '',
              modelName: '',
              modelFamily: ''
            },
            // Insight 模型（可选，用于数据提取和断言）
            insightModel: {
              baseURL: '',
              apiKey: '',
              modelName: '',
              modelFamily: ''
            }
          }
        });
      } else {
        // 兼容旧配置：如果没有 midscene 字段，添加默认值
        modelConfigs.value.forEach(config => {
          if (!config.midscene) {
            config.midscene = {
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
            };
          }
        });
      }
    } catch (error) {
      console.error('加载设置失败:', error);
    }
  }

  /**
   * 保存设置到本地存储
   */
  function persistSettings() {
    try {
      const data = {
        configs: modelConfigs.value,
        selectedIndex: selectedConfigIndex.value,
        tools: mcpTools.value
      };
      localStorage.setItem('ai-model-configs', JSON.stringify(data));
    } catch (error) {
      console.error('保存设置失败:', error);
    }
  }

  /**
   * 添加新的模型配置
   */
  function addModelConfig() {
    modelConfigs.value.push({
      name: `模型 ${modelConfigs.value.length + 1}`,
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
  }

  /**
   * 删除模型配置
   */
  function removeModelConfig(index) {
    if (modelConfigs.value.length > 1) {
      modelConfigs.value.splice(index, 1);
      // 如果删除的是当前选中的，切换到第一个
      if (selectedConfigIndex.value >= modelConfigs.value.length) {
        selectedConfigIndex.value = 0;
      }
    }
  }

  /**
   * 获取当前选中的模型配置
   */
  function getCurrentConfig() {
    return modelConfigs.value[selectedConfigIndex.value] || modelConfigs.value[0];
  }

  /**
   * 添加 MCP 工具
   */
  function addMCPTool() {
    mcpTools.value.push({
      name: '',
      description: '',
      parameters: {
        type: 'object',
        properties: {},
        required: []
      }
    });
  }

  /**
   * 删除 MCP 工具
   */
  function removeMCPTool(index) {
    mcpTools.value.splice(index, 1);
  }

  /**
   * 添加工具参数
   */
  function addToolParameter(toolIndex) {
    const tool = mcpTools.value[toolIndex];
    const paramName = `param${Object.keys(tool.parameters.properties).length + 1}`;
    tool.parameters.properties[paramName] = {
      type: 'string',
      description: ''
    };
  }

  /**
   * 删除工具参数
   */
  function removeToolParameter(toolIndex, paramName) {
    const tool = mcpTools.value[toolIndex];
    delete tool.parameters.properties[paramName];
    // 从 required 中移除
    const reqIndex = tool.parameters.required.indexOf(paramName);
    if (reqIndex > -1) {
      tool.parameters.required.splice(reqIndex, 1);
    }
  }

  return {
    modelConfigs,
    selectedConfigIndex,
    mcpTools,
    showSettingsModal,
    openSettings,
    closeSettings,
    saveSettings,
    loadSettings,
    persistSettings,
    addModelConfig,
    removeModelConfig,
    getCurrentConfig,
    addMCPTool,
    removeMCPTool,
    addToolParameter,
    removeToolParameter
  };
}
