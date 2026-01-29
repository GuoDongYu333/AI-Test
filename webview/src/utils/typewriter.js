/**
 * 打字机队列 - 实现流式文本的打字机效果
 */
export class Typewriter {
  constructor(onConsume, callback) {
    this.queue = [];
    this.consuming = false;
    this.timer = null;
    this.doneTimer = null;
    this.onConsume = onConsume;
    this.callback = callback;
  }

  /**
   * 输出速度动态控制
   */
  adjustSpeed() {
    const TIME_ELAPSED = 2000;
    const MAX_SPEED = 200;
    const speed = TIME_ELAPSED / this.queue.length;
    if (speed > MAX_SPEED) {
      return MAX_SPEED;
    } else {
      return speed;
    }
  }

  /**
   * 添加字符串到队列
   */
  add(str) {
    if (!str) return;
    str = str.replaceAll('\\n', '\n');
    this.queue.push(...str.split(''));
  }

  /**
   * 消费
   */
  consume() {
    if (this.queue.length > 0) {
      const str = this.queue.shift();
      str && this.onConsume(str);
    }
  }

  /**
   * 消费下一个
   */
  next() {
    this.consume();
    // 根据队列中字符的数量来设置消耗每一帧的速度，用定时器消耗
    this.timer = setTimeout(() => {
      this.consume();
      if (this.consuming) {
        this.next();
      }
    }, this.adjustSpeed());
  }

  /**
   * 开始消费队列
   */
  start() {
    this.consuming = true;
    this.next();
  }

  /**
   * 自动等打印完再结束消费队列，且有传回调函数的话执行回调函数
   */
  done() {
    if (this.queue.length === 0) {
      clearTimeout(this.doneTimer);
      clearTimeout(this.timer);
      this.consuming = false;
      this.callback?.();
    } else {
      this.doneTimer = setTimeout(() => {
        this.done();
      }, 1000);
    }
  }

  /**
   * 清空队列
   */
  clear() {
    this.queue = [];
    clearTimeout(this.doneTimer);
    clearTimeout(this.timer);
    this.consuming = false;
  }
}
