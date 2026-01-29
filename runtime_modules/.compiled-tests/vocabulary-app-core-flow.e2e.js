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
    const devices = await (0, android_1.getConnectedDevices)();
    if (devices.length === 0)
        throw new Error('No devices connected');
    const device = new android_1.AndroidDevice(devices[0].udid);
    await device.connect();
    const agent = new android_1.AndroidAgent(device, {
        aiActionContext: '这是一个单词学习小程序。如果看到微信授权、位置权限、版本更新弹窗、权益变动弹窗，请优先点击确定/允许/关闭以继续主流程。',
    });
    // 1. 启动流程：通过微信进入小程序
    await device.home();
    await sleep(1000);
    await agent.aiAct('在桌面上找到并打开微信');
    await sleep(3000);
    await agent.aiAct('在微信首页下拉，或者点击搜索框搜索 "单词学习小程序" 并进入');
    await sleep(5000);
    // 2. 场景：新用户年级选择与新手引导 (映射自 grade.test.ts)
    // 验证 PRD: 新用户完成年级选择后应跳转至优化后的选择词书页
    const isFirstLogin = await agent.aiQuery('boolean, 页面是否显示年级选择（如七年级、八年级等）');
    if (isFirstLogin) {
        await agent.aiAct('点击选择 "七年级"');
        await agent.aiAct('点击确定提交年级信息');
        await sleep(2000);
        await agent.aiAssert('当前页面应跳转至词书选择页，且能看到词书列表');
    }
    // 3. 场景：词书管理逻辑 (映射自 word-book.test.ts)
    // 验证 PRD: 新添加的教材必须出现在词书列表的第一位
    await agent.aiAct('点击添加新教材或更换教材按钮');
    await agent.aiAct('搜索并选择一本新的教材，点击确定添加');
    await sleep(2000);
    await agent.aiAssert('刚才添加的新教材应该出现在词书列表的首位');
    // 4. 场景：单词编辑与实时校验 (映射自 word-validator.test.ts)
    // 验证 PRD: 编辑单词信息实时校验（空格、换行符）
    await agent.aiAct('进入某个单词的编辑页面');
    await agent.aiAct('在单词输入框中输入带有空格的内容，例如 "hello world"');
    await agent.aiAssert('页面应显示校验错误提示，或者输入框自动过滤了空格');
    // 5. 场景：扫码预览功能 (PRD 核心 Feature)
    // 验证 PRD: 后台扫码后，C端小程序能正确进入对应单词组的学习预览页
    // 模拟从外部链接/扫码进入 (通过微信扫一扫)
    await device.back();
    await agent.aiAct('在微信中点击扫一扫，模拟扫描包含 qrT, qrData 等参数的二维码');
    await sleep(3000);
    await agent.aiAssert('页面应成功跳转至单词预览页或教材学习页');
    // 6. 场景：版本更新与权益变动 (映射自 updateManager 及 PRD)
    // 验证 PRD: 当小程序有新版本发布时，用户进入时应能收到升级弹窗提示
    await device.home();
    await agent.aiAct('再次从微信进入小程序');
    await sleep(2000);
    const hasUpdatePopup = await agent.aiQuery('boolean, 页面是否出现了版本更新强升弹窗');
    if (hasUpdatePopup) {
        await agent.aiAct('点击立即更新');
    }
    // 7. 回归场景：设置与注销流程 (映射自 setList.vue)
    await agent.aiAct('点击底部导航的 "我的" 或进入 "设置" 页面');
    await agent.aiAct('点击 "注销账户"');
    await agent.aiAssert('页面弹出提示框，内容包含 "请联系客服注销账户"');
    await agent.aiAct('点击取消关闭弹窗');
    console.log('E2E Test Flow Completed');
}
run().catch((error) => {
    console.error('Test failed:', error);
    process.exit(1);
});
