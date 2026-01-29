/**
 * 聊天功能组合式函数
 */
import { ref, nextTick } from 'vue';
import { getCurrentTime } from '../utils/time';
import { Typewriter } from '../utils/typewriter';
import { md, updateDOMNode } from '../utils/markdown';

export function useChat() {
  const messages = ref([
    {
      role: 'assistant',
      content: '你好！我是 AI 代码分析助手。点击"读取当前代码"按钮开始分析，或直接向我提问。',
      time: getCurrentTime(),
      streaming: false
    }
  ]);
  const chatArea = ref(null);
  const isLoading = ref(false);
  const currentTypewriter = ref(null);
  const streamingText = ref('');
  const currentMessageIndex = ref(-1);

  /**
   * 添加消息
   */
  function addMessage(role, content, streaming = false) {
    const message = {
      role,
      content,
      time: getCurrentTime(),
      streaming
    };
    messages.value.push(message);
    
    // 滚动到底部
    nextTick(() => {
      scrollToBottom();
    });

    return messages.value.length - 1;
  }

  /**
   * 滚动到底部
   */
  function scrollToBottom() {
    if (chatArea.value?.chatContainer) {
      chatArea.value.chatContainer.scrollTop = chatArea.value.chatContainer.scrollHeight;
    }
  }

  /**
   * 设置加载状态
   */
  function setLoading(loading) {
    isLoading.value = loading;
  }

  /**
   * 处理接收到的代码信息
   */
  function handleCodeReceived(data, autoAnalyze = false) {
    const codeInfo = `文件: ${data.fileName}\n语言: ${data.language}\n代码长度: ${data.code.length} 字符`;
    
    addMessage('assistant', `[成功] 已读取代码文件\n${codeInfo}`);
    
    // 返回代码数据，供外部使用
    return {
      code: data.code,
      fileName: data.fileName,
      language: data.language
    };
  }

  /**
   * 开始流式响应
   */
  function startStreamResponse() {
    console.log('[Webview] 开始流式响应');
    
    // 清理之前的打字机
    if (currentTypewriter.value) {
      currentTypewriter.value.clear();
    }

    // 添加一个空的 AI 消息用于流式更新
    currentMessageIndex.value = addMessage('assistant', '', true);
    console.log('[Webview] 创建消息索引:', currentMessageIndex.value);
    
    streamingText.value = '';

    // 创建新的打字机
    currentTypewriter.value = new Typewriter(
      (char) => {
        // 每次添加一个字符
        streamingText.value += char;
        
        // 更新 DOM
        const messageIndex = currentMessageIndex.value;
        if (chatArea.value?.markdownRefs?.[messageIndex]) {
          const tmpDiv = document.createElement('div');
          tmpDiv.innerHTML = md.render(streamingText.value);
          updateDOMNode(chatArea.value.markdownRefs[messageIndex], tmpDiv);
          scrollToBottom();
        }
      },
      () => {
        // 打字完成回调
        console.log('[Webview] 打字完成');
        if (currentMessageIndex.value >= 0) {
          messages.value[currentMessageIndex.value].streaming = false;
          messages.value[currentMessageIndex.value].content = streamingText.value;
        }
        setLoading(false);
      }
    );

    console.log('[Webview] 启动打字机');
    currentTypewriter.value.start();
    return currentTypewriter.value;
  }

  /**
   * 处理流式数据块
   */
  function handleStreamChunk(data) {
      console.log('[Webview] 收到数据块:', data.chunk?.substring(0, 20));
    if (data.chunk && currentTypewriter.value) {
      currentTypewriter.value.add(data.chunk);
      console.log('[Webview] 已添加到打字机队列, 队列长度:', currentTypewriter.value.queue.length);
    }
  }

  /**
   * 结束流式响应
   */
  function endStreamResponse() {
    if (currentTypewriter.value) {
      currentTypewriter.value.done();
    }
  }

  /**
   * 处理接收到的响应（非流式，兼容旧版）
   */
  function handleResponse(data) {
    addMessage('assistant', data.message);
  }

  /**
   * 处理加载状态
   */
  function handleLoading(data) {
    setLoading(data.isLoading);
  }

  /**
   * 处理流式响应错误
   */
  function handleStreamError(data) {
    if (currentMessageIndex.value >= 0) {
      messages.value[currentMessageIndex.value].streaming = false;
      messages.value[currentMessageIndex.value].content = data.error || '发生错误';
    }
    if (currentTypewriter.value) {
      currentTypewriter.value.clear();
    }
    setLoading(false);
  }

  return {
    messages,
    chatArea,
    isLoading,
    addMessage,
    setLoading,
    handleCodeReceived,
    handleResponse,
    handleLoading,
    startStreamResponse,
    handleStreamChunk,
    endStreamResponse,
    handleStreamError,
    scrollToBottom
  };
}
