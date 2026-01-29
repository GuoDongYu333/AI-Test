/**
 * 消息格式化工具
 */

/**
 * 格式化消息内容（保留换行）
 */
export function formatMessage(content) {
  return content.replace(/\n/g, '<br>');
}

/**
 * 转义 HTML
 */
export function escapeHtml(text) {
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return text.replace(/[&<>"']/g, m => map[m]);
}
