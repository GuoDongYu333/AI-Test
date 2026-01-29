/**
 * VS Code API 通信层
 */
class VscodeAPI {
  constructor() {
    this.vscode = window.acquireVsCodeApi ? window.acquireVsCodeApi() : null;
    this.messageHandlers = new Map();
  }

  /**
   * 将数据转换为可结构化克隆的普通对象，避免 DataCloneError
   */
  safeClone(data) {
    if (data === undefined) return undefined;
    if (data === null) return null;
    try {
      if (typeof structuredClone === 'function') {
        return structuredClone(data);
      }
    } catch (e) {
      // ignore
    }
    try {
      return JSON.parse(JSON.stringify(data));
    } catch (e) {
      // 最后兜底：不要把不可克隆对象传过去
      return null;
    }
  }

  /**
   * 发送消息到扩展
   */
  postMessage(type, data = {}) {
    if (this.vscode) {
      this.vscode.postMessage(this.safeClone({ type, ...data }));
    } else {
      console.warn('[Dev Mode] postMessage:', type, data);
    }
  }

  /**
   * 监听来自扩展的消息
   */
  onMessage(type, handler) {
    if (!this.messageHandlers.has(type)) {
      this.messageHandlers.set(type, []);
    }
    this.messageHandlers.get(type).push(handler);
  }

  /**
   * 初始化消息监听
   */
  initMessageListener() {
    if (window.addEventListener) {
      window.addEventListener('message', (event) => {
        const message = event.data;
        const handlers = this.messageHandlers.get(message.type);
        if (handlers) {
          handlers.forEach(handler => handler(message));
        }
      });
    }
  }

  /**
   * 获取当前代码
   */
  getCurrentCode() {
    this.postMessage('getCurrentCode');
  }

  /**
   * 发送聊天消息
   */
  sendChatMessage(message, model, prompt, apiKey, baseURL, tools) {
    this.postMessage('sendMessage', { message, model, prompt, apiKey, baseURL, tools });
  }

  /**
   * 启动 AI TDD 工作流
   */
  startWorkflow(prd, apiKey, baseURL, model) {
    this.postMessage('startWorkflow', { prd, apiKey, baseURL, model });
  }

  /**
   * 发送通用消息
   */
  sendMessage(type, data = {}) {
    this.postMessage(type, data);
  }

  /**
   * 在插件内一键运行 Midscene E2E 脚本（不依赖用户在本机执行命令）
   */
  runMidsceneScript(path, framework, midsceneConfig) {
    this.postMessage('runMidsceneScript', {
      path,
      framework,
      midsceneConfig: this.safeClone(midsceneConfig)
    });
  }
}

export const vscodeAPI = new VscodeAPI();
