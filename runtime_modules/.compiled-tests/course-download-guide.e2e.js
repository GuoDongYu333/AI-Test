console.log('[DEBUG] Script started');
console.log('[DEBUG] About to require @midscene/android...');
"use strict";
/**
 * Midscene Android 控制脚本（由插件生成，使用插件内部的依赖）
 *
 * 此脚本已保存到插件临时目录，不会污染用户项目
 * 执行方式：由 VS Code 插件直接运行（无需手动操作）
 *
 * 运行前准备：
 * 1. 确保 adb 已安装并连接设备:
 *    - 安装 adb: 通过 Android Studio 或命令行工具
 *    - 连接手机: 设置 -> 开发者选项 -> 启用 USB 调试
 *    - 验证连接: adb devices -l
 *
 * 2. 配置环境变量（在 .env 或终端中）:
 *    export MIDSCENE_MODEL_BASE_URL="https://你的模型服务地址/v1"
 *    export MIDSCENE_MODEL_API_KEY="你的 API Key"
 *    export MIDSCENE_MODEL_NAME="你的模型名称（如 GLM-4.7）"
 *    export MIDSCENE_MODEL_FAMILY="你的模型系列（如 qwen）"
 *
 * 更多信息: https://midscenejs.com/zh/android-getting-started.html
 */
Object.defineProperty(exports, "__esModule", { value: true });
const android_1 = require("@midscene/android");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function run() {
    // 1. 初始化设备与 Agent
    const devices = await (0, android_1.getConnectedDevices)();
    if (devices.length === 0)
        throw new Error('No android device connected');
    const device = new android_1.AndroidDevice(devices[0].udid);
    await device.connect();
    const agent = new android_1.AndroidAgent(device, {
        aiActionContext: `
      1. 如果有位置、通知、权限申请、用户隐私协议弹窗，请优先点击“允许”、“同意”或“接受”。
      2. 当前测试目标是“好课课程”小程序。
      3. 重点关注页面底部的下载引导悬浮窗，文案为“下载好课在线APP”。
    `,
    });
    try {
        // 场景 1: 进入小程序并验证引导位显示
        await device.home();
        await sleep(1000);
        await agent.aiAct('打开微信应用');
        await sleep(3000);
        // 搜索并进入小程序
        await agent.aiAct('在微信搜索框输入 "好课课程"，并点击进入该小程序');
        await sleep(5000);
        // 验证引导位是否存在
        await agent.aiAssert('页面上显示文案为 "下载好课在线APP" 的悬浮引导窗');
        await agent.aiAssert('悬浮窗内包含一个 "复制链接" 的按钮');
        // 场景 2: 验证复制功能与 Toast 提示
        await agent.aiAct('点击 "复制链接" 按钮');
        // 验证 Toast 提示内容（PRD 要求：已复制 请到聊天窗口或浏览器下载APP）
        await agent.aiAssert('页面弹出 Toast 提示，包含 "已复制" 和 "下载APP" 字样');
        // 场景 3: 验证防抖逻辑（3秒内重复点击不触发新提示）
        await agent.aiAct('在 1 秒内连续点击两次 "复制链接" 按钮');
        // 这里通过 aiQuery 确认是否只有一个 Toast 实例或没有重叠（根据具体视觉表现）
        const toastCount = await agent.aiQuery('number, 当前屏幕上显示的 Toast 提示数量');
        if (toastCount > 1) {
            throw new Error('防抖失效：检测到多个 Toast 提示重叠');
        }
        // 场景 4: 验证关闭功能
        await agent.aiAct('点击悬浮窗右上角的关闭图标（通常是 X 形状）');
        await sleep(1000);
        await agent.aiAssert('文案为 "下载好课在线APP" 的悬浮引导窗已从页面消失');
        // 场景 5: 验证持久化（重新进入后不显示）
        await agent.aiAct('点击返回键退出小程序，再次搜索 "好课课程" 并进入');
        await sleep(3000);
        await agent.aiAssert('页面上不再显示下载引导悬浮窗');
    }
    catch (error) {
        console.error('E2E Test Failed:', error);
        throw error;
    }
}
run().catch((error) => {
    process.exit(1);
});
