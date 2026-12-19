# 工作生活专属 APP（第一版）

只供个人使用的本地桌面浏览器应用：把 **平台消息聚合** 和 **游戏代肝订单 / 价目表** 集中到一个本地工作台。数据只保存在当前电脑浏览器的 localStorage 中，不上传云端，不需要登录。

详细需求见 [PRD.md](./PRD.md)，开发执行细节见 [开发计划.md](./开发计划.md)，验收结果见 [docs/验收记录.md](./docs/验收记录.md)。

## 运行环境

- Windows 10/11（也兼容 macOS / Linux）
- Node.js 20 及以上（开发与验证使用 Node 24.19.0）
- 桌面版 Chrome 或 Edge（建议窗口宽度 ≥ 1280）

## 启动

首次使用先安装依赖（已执行过可跳过）：

```powershell
npm install
```

> 如果 PowerShell 提示「无法加载 npm.ps1，因为在此系统上禁止运行脚本」，把命令里的 `npm` 换成 `npm.cmd` 即可（启动脚本内部已使用 `npm.cmd`，直接双击 `启动应用.bat` 不受影响）。

之后任选一种方式启动：

1. 双击项目根目录的 **`启动应用.bat`**
2. 在项目目录执行：

```powershell
npm start
```

启动脚本会自动检查并按需构建 `dist/`，然后在 `http://127.0.0.1:5178` 启动本地服务并打开默认浏览器；端口被占用时会自动尝试 5178–5188。按 `Ctrl+C` 关闭服务。

开发调试：

```powershell
npm run dev
```

（Vite 开发服务器默认 `http://localhost:5173`。）

## 使用说明

- **首页**：左上为后台消息查看区（未读或待处理，按时间倒序），右侧为待完成代肝任务区。
- **消息聚合**：在「管理平台」中添加 / 编辑 / 停用 B站、闲鱼、小黑盒或自定义平台；既可以打开平台网页版自行查看，也可以用「自动读取通知」汇总通知，读不到时随时可用「手动录入消息」或粘贴识别记录。
  - **自动读取通知（本地读取窗口）**：点击「消息聚合 → 自动读取通知」。首次使用先点某平台的「打开登录窗口」，在弹出来的独立 Chrome / Edge 窗口中登录一次（登录状态只保存在本机用户目录的 `reader-profile`）；之后点「读取通知」，本地服务会读取该平台通知页并提取标题、内容、链接、时间，以 `来源类型=网页读取` 写入收件箱，重复通知会自动跳过。预设平台默认使用通用识别；若平台改版，可在「管理平台 → 自动读取通知 → 提取规则」填写通知条目 / 标题 / 内容 / 链接 / 时间 CSS 选择器。读取需要先通过 `npm start` 或 `启动应用.bat` 启动本地服务；纯 `npm run dev` 需同时运行 `npm run serve`。
  - 内嵌网页面板为实底不透明、独立滚动；平台禁止嵌入或加载超时时会提示改用浏览器打开，不影响主应用。
- **代肝订单**：新建订单 → 选择游戏分类 → 选择代肝项目（可多选）→ 填数量 / 实际单价 / 小计 / 加急费 / 折扣 / 手动总价 → 保存为待完成。保存时写入价格快照，之后改价目表不影响历史订单。
- **价目表管理**：按游戏分类维护独立的分组和价目项目；停用项不进入新建订单，历史订单保留快照；删除需二次确认。
- **数据备份**：导出 / 导入 JSON 备份文件；导入会先校验并提示覆盖当前数据，失败不会破坏现有数据。

> 首次启动会创建 B站 / 闲鱼 / 小黑盒平台预设，以及「终末地」价目结构（托管、地图收集、任务、常驻活动、基建）。**PRD 引用的报价图片未随仓库提供，种子里金额暂为 0 占位**，请在「价目表管理」中按报价图片补录真实价格、子区域和包含内容说明，详见 [docs/终末地价目录入清单.md](./docs/终末地价目录入清单.md)。

## 数据与备份

- 存储位置：当前浏览器的 localStorage，键名 `gongzuo-shenghuo-app:v1`，刷新 / 关闭浏览器 / 重启后仍在。
- 清理浏览器数据、更换浏览器或重装系统会丢失数据，请先在「数据备份」页导出。
- 备份文件格式：`{ app: 'work-life-app', schemaVersion: 1, exportedAt, data: { platforms, messages, games, groups, items, orders, meta } }`。

## 测试

```powershell
npm run typecheck   # TypeScript 严格类型检查
npm test            # Vitest 单元测试（74 项）
npm run test:e2e    # 构建后用 Playwright 跑真实 Chrome 端到端测试（22 项）
```

E2E 默认使用本机已安装的 Chrome（`channel: 'chrome'`）。如需用 Playwright 自带 Chromium：

```powershell
npx playwright install chromium
$env:PW_CHANNEL = 'chromium'
npm run test:e2e
```

E2E 会自动在 `http://127.0.0.1:4180` 启动 `scripts/serve.mjs`（复用 `dist/`，`npm run test:e2e` 会先构建）。测试使用独立浏览器上下文，不会影响日常使用的数据。

## 目录结构

```
PRD.md / 开发计划.md / README.md
启动应用.bat            # 双击启动
scripts/start.mjs       # 按需构建 + 启动本地服务 + 打开浏览器
scripts/serve.mjs       # 仅监听 127.0.0.1 的静态服务（支持端口递增）
src/
  main.tsx / App.tsx / router 相关
  data/                 # 类型、Zod 校验、种子数据、localStorage 读写
  domain/               # 金额、订单计算、价格快照、价目树、筛选、备份、读取接口
  store/                # Zustand 数据仓库（所有写操作同步保存）与 UI 状态
  components/           # 玻璃 UI 基础组件、布局、图标、Toast、确认框
  features/{home,messages,orders,price,backup}/  # 五大页面模块
  styles/               # 设计变量、基础、玻璃材质、布局、页面样式
tests/unit/             # Vitest 单元测试
tests/e2e/              # Playwright 端到端测试
docs/                   # 终末地价目录入清单、验收记录
```

## 第一版明确不做

登录 / 账号 / 多用户、云数据库 / 云同步 / 服务器部署、手机端布局、支付 / 自动对账 / 财务报表、复杂主题系统、苹果专有图标或素材、保证抓取所有平台后台消息。
