/**
 * Midscene E2E 测试生成 Prompt
 *
 * 目标：基于 PRD + 代码上下文 +（可选）现有 test 文件，大纲式地生成 Midscene 控制脚本
 *      支持 Web（Playwright）和 Android（@midscene/android），后续可扩展到 iOS。
 */
export function buildE2ePrompt(vars: {
    prdJson: string;
    codebaseContext?: string;
    testContext?: string;
    dynamicContext?: string;
}): { system: string; user: string } {
    const { prdJson, codebaseContext, testContext, dynamicContext } = vars;
    return {
        system:
            '你是一个专业的 E2E 测试专家，精通 Midscene.js，在 Web (Playwright) 与 Android (AndroidAgent) 上做端到端自动化。只返回严格的 JSON。',
        user: `你是一个 E2E 测试专家。请基于「PRD + 代码库上下文 + 现有测试文件大纲」，生成 Midscene.js 控制脚本（TypeScript 文件）。

【PRD】（结构化 JSON）:
${prdJson}

【动态上下文提要】（由插件从当前代码/测试/PRD中提取；可能为空。必须优先使用这里的信息来落地脚本，不要编造）:
${dynamicContext || '（无）'}

【代码库上下文】（已压缩的代码 + 相关文件片段，可以为空）:
${codebaseContext || '（无）'}

【现有测试文件大纲】（describe / it / test 标题列表，可为空）:
${testContext || '（无测试文件）'}

整体要求:
1. 使用 Midscene.js 的自然语言 API（如 aiAct / aiAction、aiQuery、aiAssert 等）
2. **脚本内容必须“对齐当前项目真实信息”**：优先从「动态上下文提要 / 代码库上下文 / 现有测试大纲」中提取页面名、路由、按钮文案、URL、包名/入口等信息来写操作与断言；缺信息时才写更泛化的自然语言操作
3. **重要：基于影响面生成 E2E 测试，而不仅仅是改动点本身**
   - 代码库上下文已包含：直接相关的代码块 + 依赖扩展后的受影响模块（页面/组件/服务/路由等）
   - 必须覆盖受影响的关键页面/路由/流程，确保改动不会破坏端到端用户流程
   - 优先覆盖：动态上下文提要中列出的"受影响的页面/视图"、"受影响的路由配置"
   - 不仅要测试当前 feature 的主流程，还要测试相关页面的回归场景
4. 覆盖完整的核心用户流程（登录 / 搜索 / 下单 / 提交表单等），结合 PRD 中的关键场景
5. 优先复用现有单元测试/集成测试的大纲（如果有），让 Midscene 脚本与这些测试场景对应（例如把 it/test 标题映射为 e2e 的步骤/场景）
6. 生成可直接放在项目 \`tests/e2e\` 目录下的 TypeScript 文件
7. **重要：优先使用 @midscene/android 生成 Android 测试脚本。** 只有在明确是纯 Web 项目（浏览器、H5、小程序 Web 容器等）且没有 Android 端时，才使用 Playwright + Web Agent。

Midscene Web + Playwright 示例（依赖将自动解析到插件内部）:
\`\`\`typescript
import { test } from '@playwright/test';
import { PlaywrightAgent } from '@midscene/web/playwright';

test('登录并查看欢迎信息', async ({ page }) => {
  const agent = new PlaywrightAgent(page, {
    aiActionContext: '如果有登录弹窗、协议弹窗，请优先同意或关闭，保证主流程可以继续。'
  });

  await page.goto('https://example.com');
  await agent.aiAction('点击登录按钮');
  await agent.aiAction('输入用户名 test_user 和密码 123456，并提交登录表单');
  await agent.aiAssert('页面展示欢迎文案，包含 \"欢迎\" 字样');
  const username = await agent.aiQuery('string, 当前页面展示的用户名');
  // 用户名已获取
});
\`\`\`

Midscene Android 示例（原生 App）:
\`\`\typescript
import {
  AndroidAgent,
  AndroidDevice,
  getConnectedDevices,
} from '@midscene/android';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function run() {
  const devices = await getConnectedDevices();
  const device = new AndroidDevice(devices[0].udid);
  await device.connect();

  const agent = new AndroidAgent(device, {
    aiActionContext:
      '如果有位置/通知/权限/用户协议弹窗，优先点击同意/允许/接受，保证主流程可以继续。',
  });

  await agent.aiAct('打开 App 首页');
  await sleep(3000);
  await agent.aiAct('在搜索框中输入 \"Midscene\" 并执行搜索');
  await agent.aiAssert('搜索结果列表中至少有一条结果');
}

run().catch((error) => {
  // 错误处理
});
\`\`\`

Midscene Android 小程序测试示例（微信小程序）:
\`\`\typescript
import {
  AndroidAgent,
  AndroidDevice,
  getConnectedDevices,
} from '@midscene/android';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function run() {
  const devices = await getConnectedDevices();
  const device = new AndroidDevice(devices[0].udid);
  await device.connect();

  const agent = new AndroidAgent(device, {
    aiActionContext:
      '如果有位置/通知/权限/用户协议弹窗，优先点击同意/允许/接受，保证主流程可以继续。',
  });

  // 小程序测试必须遵循以下流程：
  // 1. 先返回桌面（按Home键）
  await device.home();
  await sleep(1000);
  
  // 2. 打开宿主应用（微信、支付宝等）
  await agent.aiAct('打开微信应用');
  await sleep(3000);
  
  // 3. 进入小程序（通过搜索小程序名称或从最近使用进入）
  await agent.aiAct('在微信中搜索小程序名称，或从最近使用的小程序中进入');
  await sleep(3000);
  
  // 4. 开始测试小程序功能
  await agent.aiAct('在小程序中执行某个操作');
  await agent.aiAssert('验证操作结果');
}

run().catch((error) => {
  // 错误处理
});
\`\`\`

生成规则:
1. 可以根据 PRD 和上下文，输出 1 个或多个 E2E 脚本文件（例如按功能、场景拆分）
2. 文件名应简洁、语义化，例如 \`login.e2e.ts\`、\`course-download.e2e.ts\`
3. **优先生成 Android 测试脚本（@midscene/android），除非明确是纯 Web 项目**
4. **重要：如果测试的是小程序（微信小程序、支付宝小程序等），必须遵循正确的启动流程：**
   - 第一步：返回桌面（使用 \`device.home()\` 或 \`agent.aiAct('按Home键返回桌面')\`）
   - 第二步：打开宿主应用（微信、支付宝等，使用 \`agent.aiAct('打开微信应用')\` 或类似操作）
   - 第三步：进入小程序（通过搜索小程序名称、从最近使用进入等方式）
   - 第四步：开始测试小程序内的功能
   - **禁止直接使用 \`aiAct('启动小程序')\` 或类似操作，必须通过宿主应用进入**
   - **注意：AndroidDevice 的正确方法名是 \`device.home()\`（返回桌面）和 \`device.back()\`（返回上一页），不要使用 \`pressHome()\` 或 \`pressBack()\`**
5. 生成的脚本将由插件直接在内部运行，无需放入用户项目

请严格按照下面的 JSON 结构返回结果（不要任何注释、不要 Markdown 代码块标记）:
{
  "files": [
    {
      "filename": "feature.e2e.ts",
      "content": "E2E 测试 TypeScript 源码"
    }
  ]
}

重要:
- 只返回一个 JSON 对象，不要包含任何其他文本、注释或 Markdown 代码块标记
- \`content\` 字段中写完整的 TypeScript 代码，可直接保存为 .ts 文件并运行。`
    };
}
