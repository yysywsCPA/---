# 交接：daigan-mini → 微信原生小程序（WXML / WXSS）

> 给写代码的模型看：照这份把设计稿做成真页面。设计稿就是源码——每屏一个 HTML，样式在 tokens.css 等样式表里；元素上的行内 `style="…"` 多半是用户在工作台里手调的，值以它为准（做成组件时并进组件的样式）。先读源文件（现在的，别照你之前写过的内容），截图只用来对照，别凭截图猜数值。

## 做什么

- 设计目录：`D:\ai\聚合消息软件\design\daigan-mini`（7 屏，miniprogram 375×812）
- 做到：`D:\ai\聚合消息软件`（现有项目 game-boosting-personal-backend：React + Vite，TypeScript，包管理 npm）
- 框架：微信原生小程序（WXML / WXSS）
- 生成时间：2026-12-19 21:04（UTC+8）

## 小程序要点

- 尺寸换成 rpx：设计稿 1px = 2rpx（整屏宽 750rpx）。
- 设计稿顶上画的状态栏不用做，微信自带；右上角的胶囊也是微信画的。导航栏用 app.json / 页面 json 里的默认导航栏，或 `navigationStyle: custom` 自己画——自己画时状态栏高用 `wx.getWindowInfo().statusBarHeight`、导航栏高度和右边让开的宽度按 `wx.getMenuButtonBoundingClientRect()` 算（设计稿的 44 / 88 / 101px 只是预览手机的）。顶栏是深色的（预览里胶囊是白的），页面配置写 `navigationBarTextStyle: white`。
- 底部标签栏写进 `app.json` 的 `tabBar`（样式特殊就用自定义 tabBar），底部留出安全区 `env(safe-area-inset-bottom)`。
- 目标目录 `D:\ai\聚合消息软件` 是 React + Vite 项目，不是 微信原生小程序（WXML / WXSS）：按下面第 1 步在里面另建一个子项目，下面说的路径都相对那个子项目。

## 做成原生小程序

- 页面：每屏一个目录 `pages/<名字>/`，四个文件 `<名字>.wxml / .wxss / .js / .json`，在 `app.json` 的 `pages` 里登记（第一项是首页）；公共样式写 `app.wxss`。下面表里的「页面路径」就是要登记的。
- 这里还没有小程序：先手搭最小骨架——`app.json`、`app.js`（`App({})`）、`app.wxss`、`sitemap.json`，`project.config.json` 里写 `"compileType": "miniprogram"`、`appid` 用户有就填，没有先写 `touristappid`（游客模式）。别找 npm 脚手架。
- HTML 换成 WXML：`div` → `view`，文字 → `text`，`img` → `image`（照设计的裁切写 `mode`），点击 `bindtap`，列表 `wx:for`，条件 `wx:if`；跳转 `wx.navigateTo`（标签页 `wx.switchTab`）；页面数据放 `Page({ data })`，用 `this.setData` 改。设计稿里的脚本照这个改写。
- 设计变量写在 `app.wxss` 的 `page { … }` 上（WXSS 没有 `:root`），各页用 `var(--…)`。
- WXSS 只用常见的选择器（class、id、标签、后代 / 子代、`::before` / `::after`）；`*` 通配、属性选择器、`:hover` 别用——按下的样式用组件的 `hover-class`。

## 屏幕和页面

| 屏 | 设计文件 | 页面路径 | 截图（handoff/shots/） | 跳到 |
| --- | --- | --- | --- | --- |
| 首页 · 代肝台 | home.html | `pages/index/index` | home-1.jpg、home-2.jpg | orders、messages、order-detail、price、me |
| 消息聚合 · 代肝台 | messages.html | `pages/messages/messages` | messages-1.jpg、messages-2.jpg | home、orders、price、me |
| 代肝订单 · 代肝台 | orders.html | `pages/orders/orders` | orders-1.jpg、orders-2.jpg | order-new、order-detail、home、messages、price、me |
| 价目表 · 代肝台 | price.html | `pages/price/price` | price-1.jpg、price-2.jpg、price-3.jpg | home、messages、orders、me |
| 我的 · 代肝台 | me.html | `pages/me/me` | me-1.jpg、me-2.jpg | home、messages、orders、price |
| 订单详情 · 代肝台 | order-detail.html | `pages/order-detail/order-detail` | order-detail-1.jpg、order-detail-2.jpg | orders |
| 新建订单 · 代肝台 | order-new.html | `pages/order-new/order-new` | order-new-1.jpg、order-new-2.jpg | orders |

## 设计变量

`tokens.css` 里 51 个变量（颜色 22 个：`--color-bg: #0D0F13`、`--color-surface: #151A21`、`--color-surface-2: #1E252F`、`--color-surface-3: #27313F`、`--color-text: #F1F4F9`、`--color-text-2: #C4CCDA`、`--color-muted: #9AA4B7`、`--color-line: #2A3341`、`--color-line-subtle: oklch(100% 0 0 / 0.07)`、`--color-primary: #D7F65C` …）。

- 把 tokens.css 里的变量搬进 `app.wxss`的 `page { … }`（小程序没有 `:root`）；组件样式里一律用 `var(--…)`，别写死色值、字号。
- 别的样式表：`app.css`（公共样式，拆进对应组件或全局样式）

## 几屏共用的部分（做成组件）

- `.mp-nav`：导航栏：纯色底就用默认导航栏（标题、颜色写进页面配置）；渐变、图片、搜索框这种才做自定义导航组件
- `.mp-page`：7 屏都有（home、messages、orders、price、me、order-detail、order-new）→ `MpPage` 组件
- `.mp-status`：预览手机的状态栏，不做（微信自带）
- `.mp-top`：状态栏 + 导航栏的外壳：照上面「小程序要点」用默认导航栏，或自己画导航
- `.toast`：7 屏都有（home、messages、orders、price、me、order-detail、order-new）→ `Toast` 组件
- `.wrap`：7 屏都有（home、messages、orders、price、me、order-detail、order-new）→ `Wrap` 组件
- `.btn`：5 屏都有（messages、orders、me、order-detail、order-new）→ `Btn` 组件
- `.mp-tab`：5 屏都有（home、messages、orders、price、me）→ `MpTab` 组件
- `.mp-tabbar`：底部标签栏：写进 `app.json` 的 `tabBar`（样式特殊才做自定义 tabBar）
- `.card`：4 屏都有（home、me、order-detail、order-new）→ `Card` 组件
- `.grow`：4 屏都有（orders、price、me、order-new）→ `Grow` 组件
- `.is-active`：4 屏都有（messages、orders、price、order-new）→ `IsActive` 组件
- `.icon-btn`：3 屏都有（price、me、order-new）→ `IconBtn` 组件
- `.chip`：2 屏都有（messages、order-new）→ `Chip` 组件
- `icons.svg`：26 个图标（<symbol id>）→ 小程序的模板里不能直接写 `<svg>`，本地 .svg 文件用 `<image>` 显示也不是每个版本都稳：导出成 PNG（3 倍图）用 `<image>`，或者把 SVG 写成 `data:image/svg+xml` 放进 `background-image`（要换颜色就改里面的 fill），或做成图标字体

## 组件

- 每个组件实现为一个代码文件，多个路由引用同一个组件文件，别每屏复制。

### MpStatus

- 设计文件 `components/mp-status.html` → 小程序 component 入口 `components/mp-status/mp-status.js`
- 参数 无
- 插槽 无
- `data-status` 无
- `data-variant` 无
- 用在 `home.html`、`messages.html`、`orders.html`、`price.html`、`me.html`、`order-detail.html`、`order-new.html`
- 读取 mock 字段 无

### MpTabbar

- 设计文件 `components/mp-tabbar.html` → 小程序 component 入口 `components/mp-tabbar/mp-tabbar.js`
- 参数 `active`（选填，默认 `"home"`）
- 插槽 无
- `data-status` 无
- `data-variant` 无
- 用在 `home.html`、`messages.html`、`orders.html`、`price.html`、`me.html`
- 读取 mock 字段 无

## 交互和状态

- home.html：1 段脚本（改成框架里的状态和事件）
- messages.html：1 段脚本（改成框架里的状态和事件）；1 个输入控件（做成受控组件、加校验和出错状态）
- orders.html：1 段脚本（改成框架里的状态和事件）
- price.html：1 段脚本（改成框架里的状态和事件）；23 个输入控件（做成受控组件、加校验和出错状态）
- me.html：1 段脚本（改成框架里的状态和事件）
- order-detail.html：1 段脚本（改成框架里的状态和事件）
- order-new.html：1 段脚本（改成框架里的状态和事件）；4 个输入控件（做成受控组件、加校验和出错状态）
- 写了 `data-back` 的返回按钮：做成「返回上一页」（router.back() / navigation.goBack()），没有上一页时才去它写的 href。
- 悬停 / 聚焦 / 按下的样式 27 处：照搬，别丢。

## 图片和字体

- 没有单独的图片、字体文件（图形都写在 HTML / SVG 里）。
- 小程序主包不能超过 2MB：大图放服务器用网址；字体文件要用 `wx.loadFontFace` 从网址加载，加载不了就用系统字体。

## 做法和验收

1. 搭骨架：这个目录是 React + Vite 项目，不是 微信原生小程序（WXML / WXSS）：别往里面硬加——在里面另建一个子目录（比如 `miniprogram/`），照上面「做成原生小程序」搭骨架，现有代码别动；tokens.css 里的变量搬进全局样式的 `page { }`，公共样式表也拆进去。
2. 一屏一个页面，照上面的表登记页面路径；先抽几屏共用的组件（做成自定义组件，放 `components/`），再拼页面。
3. 结构、文案、数字、图标照设计稿的 HTML 搬（标签换成 WXML 的组件）；class 名可以改成项目的习惯，样式值（间距、字号、颜色、圆角、阴影）一律用设计变量，尺寸按上面换成 rpx。
4. 每做完一屏：原生小程序在浏览器里跑不起来，`compare_design` 比不了——让用户用微信开发者工具「导入项目」打开这个目录（没有 AppID 就用测试号 / 游客模式）看这一屏，截图发回来，和 handoff/shots/ 里的截图对照着改。
5. 全部做完：告诉用户做了哪些页面、在微信开发者工具里导入哪个目录、还有哪里和设计稿不一样。

别做：改设计（配色、文案、布局）、加设计稿里没有的功能、引入新的 UI 组件库（项目已经在用的除外）。
