import { test, expect, type Page } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 安卓小程序版（android-mini）把 7 屏界面打包进 assets/www 由 WebView 加载。
 * 这里直接起一个静态服务模拟 WebView 的 asset host，在 375×812 手机上验证 7 屏渲染与交互。
 */
const WWW = path.resolve(process.cwd(), 'android-mini', 'app', 'src', 'main', 'assets', 'www');
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};

let server: http.Server;
let base = '';
const jgyFolders = new Set<string>(['']);
const jgyFiles = new Map<string, string>();
let httpSyncBody = '';

function resetJgyState() {
  jgyFolders.clear();
  jgyFolders.add('');
  jgyFiles.clear();
  httpSyncBody = '';
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => resolve(''));
  });
}

/** 模拟坚果云 WebDAV：MKCOL 必须带 / 结尾且父目录存在；PUT/GET 父目录不存在返回 409 */
async function handleJgyDav(req: http.IncomingMessage, res: http.ServerResponse, rawPath: string) {
  const method = (req.method || 'GET').toUpperCase();
  const rel = decodeURIComponent(rawPath.replace(/^\/__jgy\/?/, ''));
  if (method === 'MKCOL') {
    if (!rel.endsWith('/')) {
      res.writeHead(409).end('Conflict');
      return;
    }
    const folder = rel.replace(/\/+$/, '');
    const parent = folder.split('/').slice(0, -1).join('/');
    if (parent && !jgyFolders.has(parent)) {
      res.writeHead(409).end('Conflict');
      return;
    }
    if (jgyFolders.has(folder)) {
      res.writeHead(405).end('Method Not Allowed');
      return;
    }
    jgyFolders.add(folder);
    res.writeHead(201).end('Created');
    return;
  }
  if (!rel) {
    res.writeHead(405).end('Method Not Allowed');
    return;
  }
  const parent = rel.split('/').slice(0, -1).join('/');
  if (parent && !jgyFolders.has(parent)) {
    res.writeHead(409).end('Conflict');
    return;
  }
  if (method === 'GET' || method === 'HEAD') {
    if (!jgyFiles.has(rel)) {
      res.writeHead(404).end('Not Found');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(method === 'HEAD' ? undefined : jgyFiles.get(rel));
    return;
  }
  if (method === 'PUT') {
    const body = await readBody(req);
    jgyFiles.set(rel, body);
    res.writeHead(201).end('Created');
    return;
  }
  res.writeHead(405).end('Method Not Allowed');
}

/** 自定义 HTTP 同步接口夹具：需 Authorization: Bearer http-token */
async function handleHttpSync(req: http.IncomingMessage, res: http.ServerResponse) {
  if ((req.headers.authorization || '') !== 'Bearer http-token') {
    res.writeHead(401).end('Unauthorized');
    return;
  }
  if (req.method === 'GET') {
    if (!httpSyncBody) {
      res.writeHead(404).end('Not Found');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }).end(httpSyncBody);
    return;
  }
  if (req.method === 'PUT') {
    httpSyncBody = await readBody(req);
    res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}');
    return;
  }
  res.writeHead(405).end('Method Not Allowed');
}

test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    if ((req.url || '').startsWith('/__jgy/')) {
      void handleJgyDav(req, res, (req.url || '/').split('?')[0]);
      return;
    }
    if ((req.url || '').split('?')[0] === '/__http/sync') {
      void handleHttpSync(req, res);
      return;
    }
    const url = decodeURIComponent((req.url || '/').split('?')[0]);
    const rel = url === '/' ? 'home.html' : url.replace(/^\//, '');
    const file = path.resolve(WWW, rel);
    if (!file.startsWith(WWW) || !fs.existsSync(file)) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  // Chrome 会拦截部分端口（ERR_UNSAFE_PORT，如 6667）；随机分配端口后若命中则重新分配
  const unsafePorts = new Set([2049, 3659, 4045, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6697, 10080]);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    if (port && !unsafePorts.has(port)) {
      base = `http://127.0.0.1:${port}/`;
      return;
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  throw new Error('无法为安卓端测试服务器分配可用端口');
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test.use({ viewport: { width: 375, height: 812 } });

async function open(page: Page, file: string) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + file);
  await expect(page.locator('.mp-nav')).toBeVisible();
  return errors;
}

test('android mini: all 6 screens render from the APK web assets with native nav, tab bar and no overflow', async ({ page }) => {
  const tabScreens: Array<[string, string, string]> = [
    ['home.html', '首页 · 代肝台', 'home'],
    ['orders.html', '代肝订单 · 代肝台', 'orders'],
    ['price.html', '价目表 · 代肝台', 'price'],
    ['me.html', '我的 · 代肝台', 'me'],
  ];
  for (const [file, title, active] of tabScreens) {
    const errors = await open(page, file);
    await expect(page).toHaveTitle(title);
    await expect(page.locator('c-mp-status, c-mp-tabbar')).toHaveCount(0);
    const tabbar = page.locator('.mp-tabbar');
    await expect(tabbar).toHaveAttribute('data-active', active);
    await expect(tabbar.locator('.mp-tab')).toHaveCount(4);
    await expect(tabbar.locator('.mp-tab-messages')).toHaveCount(0);
    await expect(tabbar.locator('.mp-tab-home')).toHaveAttribute('href', 'home.html');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    expect(overflow, file).toBe(false);
    expect(errors, file).toEqual([]);
  }
  for (const [file, title] of [
    ['order-detail.html', '订单详情 · 代肝台'],
    ['order-new.html', '新建订单 · 代肝台'],
  ] as Array<[string, string]>) {
    const errors = await open(page, file);
    await expect(page).toHaveTitle(title);
    await expect(page.locator('.mp-tabbar')).toHaveCount(0);
    await expect(page.locator('.mp-back')).toBeVisible();
    await expect(page.locator('.mp-actionbar')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    expect(overflow, file).toBe(false);
    expect(errors, file).toEqual([]);
  }
});

test('android mini: messages feature is removed (no page, tab, home cards or platform manager)', async ({ page }) => {
  expect(fs.existsSync(path.join(WWW, 'messages.html'))).toBe(false);

  await open(page, 'home.html');
  await expect(page.locator('.mp-tabbar .mp-tab')).toHaveCount(4);
  await expect(page.locator('.mp-tabbar')).not.toContainText('消息');
  await expect(page.locator('.quick')).toHaveCount(1);
  await expect(page.locator('.quick')).toContainText('待完成订单');
  await expect(page.locator('body')).not.toContainText('最新消息');
  await expect(page.locator('body')).not.toContainText('待处理消息');
  await expect(page.locator('a[href="messages.html"]')).toHaveCount(0);
  const cols = await page.evaluate(() => getComputedStyle(document.querySelector('.mp-tabbar')!).gridTemplateColumns.split(' ').length);
  expect(cols).toBe(4);

  await open(page, 'me.html');
  await expect(page.locator('body')).not.toContainText('平台管理');
  await expect(page.locator('a[href="messages.html"]')).toHaveCount(0);
  await expect(page.locator('.menu-card')).toContainText('每日收入');
});

test('android mini: home completion toast, tab navigation and order flows work', async ({ page }) => {
  await open(page, 'home.html');
  await page.locator('.mo-check').first().click();
  await expect(page.locator('.toast')).toHaveText('已完成「晚风」的订单，计入今日收入');

  await page.locator('.mp-tab-orders').click();
  await expect(page).toHaveURL(/orders\.html$/);
  await expect(page.locator('.mp-tabbar')).toHaveAttribute('data-active', 'orders');
  await expect(page.locator('.order-toolbar')).toContainText('共 4 单 · 1 单待完成 · 今日已完成 3 单');

  // game category filter + status filter
  await page.locator('.seg button[data-status="pending"]').click();
  await expect(page.locator('.order-card')).toHaveCount(1);
  await expect(page.locator('.order-card')).toContainText('小鹿');
  await page.locator('.order-card').first().getByRole('button', { name: '标记完成' }).click();
  await expect(page.locator('.toast')).toHaveText('已完成「小鹿」的订单，计入今日收入');
  await expect(page.locator('.order-toolbar')).toContainText('共 4 单 · 0 单待完成 · 今日已完成 4 单');
  await expect(page.locator('.order-empty')).toBeVisible();
  await page.locator('.seg button[data-status="done"]').click();
  await expect(page.locator('.order-card')).toHaveCount(4);
  await page.locator('.game-card', { hasText: '鸣潮' }).click();
  await expect(page.locator('.order-card')).toHaveCount(1);
  await expect(page.locator('.order-card')).toContainText('Kiko');
  await page.locator('.game-card', { hasText: '全部订单' }).click();
  await page.locator('.seg button[data-status="all"]').click();
  await expect(page.locator('.order-card')).toHaveCount(4);

  // detail page: finished order shows its own data with disabled finish button
  await page.locator('.order-card .oc-link').first().click();
  await expect(page).toHaveURL(/order-detail\.html\?id=/);
  await expect(page.locator('.mp-actionbar')).toBeVisible();
  await expect(page.locator('.od-customer')).toHaveText('晚风');
  await expect(page.locator('#od-status-tag')).toHaveText('已完成');
  await expect(page.locator('#finish-btn')).toBeDisabled();
  await page.locator('.mp-back').click();
  await expect(page).toHaveURL(/orders\.html$/);
});

test('android mini: a newly created order appears in 全部订单 and its game group, opens its detail and updates revenue', async ({ page }) => {
  await open(page, 'order-new.html');
  await expect(page.locator('#f-subtotal')).toHaveText('¥188.00');

  // 校验：客户名称为空时不能保存
  await page.locator('#customer').fill('   ');
  await page.locator('#save-btn').click();
  await expect(page.locator('.toast')).toHaveText('请填写客户名称');
  await expect(page).toHaveURL(/order-new\.html$/);

  // 客户名称 + 从价目表添加小地图子项
  await page.locator('#customer').fill('阿柚');
  await page.locator('#open-picker').click();
  await expect(page.locator('#picker-sheet')).toBeVisible();
  await page.locator('.pk-row[data-id="map-mine"] [data-step="1"]').click();
  await page.locator('.pk-row[data-id="map-factory"] [data-step="1"]').click();
  await expect(page.locator('.pk-parent[data-parent-id="sihaogudi"] [data-parent-sum]')).toHaveText('¥70.00');
  await expect(page.locator('#pk-total')).toHaveText('258.00');
  await page.locator('#pk-confirm').click();
  await expect(page.locator('#f-subtotal')).toHaveText('¥258.00');
  await expect(page.locator('#f-total')).toHaveText('258.00');

  // 加急费 / 优惠参与实收合计
  await page.locator('#f-fee').fill('12');
  await page.locator('#f-discount').fill('8');
  await expect(page.locator('#f-total')).toHaveText('262.00');

  // 保存后跳转订单列表
  await page.locator('#save-btn').click();
  await expect(page.locator('.toast')).toHaveText('订单已保存为待完成');
  await page.waitForURL(/orders\.html$/);
  await expect(page.locator('.order-toolbar')).toContainText('共 5 单 · 3 单待完成 · 今日已完成 2 单');
  await expect(page.locator('.game-card', { hasText: '全部订单' }).locator('.gc-meta')).toHaveText('5 单 · 3 待完成');
  await expect(page.locator('.game-card', { hasText: '终末地' }).locator('.gc-meta')).toHaveText('4 单 · 3 待完成');
  await expect(page.locator('.order-card')).toHaveCount(5);
  const newCard = page.locator('.order-card', { hasText: '阿柚' });
  await expect(newCard).toHaveCount(1);
  await expect(newCard).toContainText('四号谷地·主矿区');
  await expect(newCard).toContainText('262.00');

  // 在对应游戏分类中可以点开
  await page.locator('.game-card', { hasText: '终末地' }).click();
  await expect(page.locator('.game-card.is-active')).toContainText('终末地');
  await expect(page.locator('.order-card', { hasText: '阿柚' })).toHaveCount(1);
  await page.locator('.order-card', { hasText: '阿柚' }).locator('.oc-link').click();
  await expect(page).toHaveURL(/order-detail\.html\?id=/);
  await expect(page.locator('.od-customer')).toHaveText('阿柚');
  await expect(page.locator('#od-status-tag')).toHaveText('待完成');
  await expect(page.locator('.wrap')).toContainText('四号谷地·主矿区');
  await expect(page.locator('.wrap')).toContainText('精托');
  await expect(page.locator('.sum-row', { hasText: '明细合计' })).toContainText('¥258.00');
  await expect(page.locator('.sum-row', { hasText: '加急费' })).toContainText('¥12.00');
  await expect(page.locator('.sum-row', { hasText: '优惠' })).toContainText('-¥8.00');
  await expect(page.locator('.sum-row--total')).toContainText('262.00');
  await expect(page.locator('.od-note')).toHaveText('今晚 10 点前清完体力。');

  // 在详情页标记完成（二次确认），订单状态与首页收入同步更新
  await page.locator('#finish-btn').click();
  await expect(page.locator('#finish-sheet')).toBeVisible();
  await page.locator('#sheet-ok').click();
  await expect(page.locator('#od-status-tag')).toHaveText('已完成');
  await expect(page.locator('#finish-btn')).toBeDisabled();
  await expect(page.locator('.toast')).toHaveText('订单已完成，已计入今日收入，账号密码已自动清除');
  await page.locator('.mp-back').click();
  await expect(page).toHaveURL(/orders\.html$/);
  await expect(page.locator('.order-toolbar')).toContainText('共 5 单 · 2 单待完成 · 今日已完成 3 单');
  await page.goto(base + 'home.html');
  await expect(page.locator('.hero-amount')).toHaveText('¥452.00');
  await expect(page.locator('.home-hello p')).toContainText('今天已完成 3 单');
});

test('android mini: order counts, game groups and tab badge follow order data after clearing', async ({ page }) => {
  await open(page, 'orders.html');
  await expect(page.locator('.order-toolbar')).toContainText('共 4 单 · 2 单待完成 · 今日已完成 2 单');
  await expect(page.locator('.game-card', { hasText: '全部订单' }).locator('.gc-meta')).toHaveText('4 单 · 2 待完成');
  await expect(page.locator('.game-card', { hasText: '终末地' }).locator('.gc-meta')).toHaveText('3 单 · 2 待完成');
  await expect(page.locator('.game-card', { hasText: '鸣潮' }).locator('.gc-meta')).toHaveText('1 单 · 0 待完成');
  await expect(page.locator('.game-card', { hasText: '崩铁' }).locator('.gc-meta')).toHaveText('0 单 · 0 待完成');
  await expect(page.locator('.seg button[data-status="all"]')).toHaveText('全部 4');
  await expect(page.locator('.seg button[data-status="pending"]')).toHaveText('待完成 2');
  await expect(page.locator('.seg button[data-status="done"]')).toHaveText('已完成 2');
  await expect(page.locator('.mp-tab-orders .mp-tab-badge')).toHaveText('2');
  await expect(page.locator('.order-card')).toHaveCount(4);

  // 设置中删除订单数据后：全部计数、游戏分组数量、角标全部归零
  await page.goto(base + 'settings.html');
  await page.locator('[data-action="delete-orders"]').click();
  await page.locator('#confirm-ok').click();
  await expect(page.locator('.toast')).toHaveText('已删除订单数据');
  await page.goto(base + 'orders.html');
  await expect(page.locator('.order-toolbar')).toContainText('共 0 单 · 0 单待完成 · 今日已完成 0 单');
  await expect(page.locator('.game-card', { hasText: '全部订单' }).locator('.gc-meta')).toHaveText('0 单 · 0 待完成');
  await expect(page.locator('.game-card', { hasText: '终末地' }).locator('.gc-meta')).toHaveText('0 单 · 0 待完成');
  await expect(page.locator('.game-card', { hasText: '鸣潮' }).locator('.gc-meta')).toHaveText('0 单 · 0 待完成');
  await expect(page.locator('.game-card', { hasText: '崩铁' }).locator('.gc-meta')).toHaveText('0 单 · 0 待完成');
  await expect(page.locator('.seg button[data-status="all"]')).toHaveText('全部 0');
  await expect(page.locator('.seg button[data-status="pending"]')).toHaveText('待完成 0');
  await expect(page.locator('.seg button[data-status="done"]')).toHaveText('已完成 0');
  await expect(page.locator('.order-card')).toHaveCount(0);
  await expect(page.locator('.order-empty')).toHaveText('订单数据已清空，可在设置中重置恢复。');
  await expect(page.locator('.mp-tab-orders .mp-tab-badge')).toBeHidden();

  // 首页 / 我的页底栏角标同样不显示待完成数量
  await page.goto(base + 'home.html');
  await expect(page.locator('.quick[href="orders.html"] .quick-num')).toHaveText('0单');
  await expect(page.locator('.mp-tab-orders .mp-tab-badge')).toBeHidden();
  await page.goto(base + 'me.html');
  await expect(page.locator('.mp-tab-orders .mp-tab-badge')).toBeHidden();

  // 重置订单后恢复默认计数；完成一单后各项计数与角标同步减少
  await page.goto(base + 'settings.html');
  await page.locator('[data-action="reset-orders"]').click();
  await page.goto(base + 'orders.html');
  await expect(page.locator('.order-toolbar')).toContainText('共 4 单 · 2 单待完成 · 今日已完成 2 单');
  await expect(page.locator('.order-card')).toHaveCount(4);
  await expect(page.locator('.mp-tab-orders .mp-tab-badge')).toHaveText('2');
  await page.locator('.order-card', { hasText: '小鹿' }).getByRole('button', { name: '标记完成' }).click();
  await expect(page.locator('.order-toolbar')).toContainText('共 4 单 · 1 单待完成 · 今日已完成 3 单');
  await expect(page.locator('.game-card', { hasText: '终末地' }).locator('.gc-meta')).toHaveText('3 单 · 1 待完成');
  await expect(page.locator('.seg button[data-status="pending"]')).toHaveText('待完成 1');
  await expect(page.locator('.mp-tab-orders .mp-tab-badge')).toHaveText('1');
});

test('android mini: home revenue is derived from completed orders and follows order changes', async ({ page }) => {
  await open(page, 'home.html');
  // 种子：Kiko 120 + 阿彻 70 今日已完成 => 今日/本周/本月 190.00，今天已完成 2 单，待完成 2 单
  await expect(page.locator('.hero-amount')).toHaveText('¥190.00');
  await expect(page.locator('.hero-sub')).toContainText('本周 ¥190.00');
  await expect(page.locator('.hero-sub')).toContainText('本月 ¥190.00');
  await expect(page.locator('.home-hello p')).toContainText('今天已完成 2 单');
  await expect(page.locator('.quick[href="orders.html"] .quick-num')).toHaveText('2单');
  await expect(page.locator('[aria-label="待完成订单"] .mini-order')).toHaveCount(2);
  await expect(page.locator('.bars .bar-col')).toHaveCount(7);
  await expect(page.locator('.bars .bar--today')).toBeVisible();

  // 标记「晚风」完成（188）=> 今日收入 378.00、今日完成 3 单、待完成 1 单
  await page.locator('.mo-check').first().click();
  await expect(page.locator('.toast')).toHaveText('已完成「晚风」的订单，计入今日收入');
  await expect(page.locator('.hero-amount')).toHaveText('¥378.00');
  await expect(page.locator('.hero-sub')).toContainText('本周 ¥378.00');
  await expect(page.locator('.home-hello p')).toContainText('今天已完成 3 单');
  await expect(page.locator('.quick[href="orders.html"] .quick-num')).toHaveText('1单');
  await expect(page.locator('[aria-label="待完成订单"] .mini-order')).toHaveCount(1);
  await expect(page.locator('[aria-label="待完成订单"]')).not.toContainText('晚风');

  // 刷新后仍按已完成订单统计
  await page.reload();
  await expect(page.locator('.hero-amount')).toHaveText('¥378.00');
  await expect(page.locator('.home-hello p')).toContainText('今天已完成 3 单');

  // 设置中清除订单数据后收入归零
  await page.goto(base + 'settings.html');
  await page.locator('[data-action="delete-orders"]').click();
  await page.locator('#confirm-ok').click();
  await expect(page.locator('.toast')).toHaveText('已删除订单数据');
  await page.goto(base + 'home.html');
  await expect(page.locator('.hero-amount')).toHaveText('¥0.00');
  await expect(page.locator('.hero-sub')).toContainText('本周 ¥0.00');
  await expect(page.locator('.hero-sub')).toContainText('本月 ¥0.00');
  await expect(page.locator('.home-hello p')).toContainText('今天已完成 0 单');
  await expect(page.locator('.quick[href="orders.html"] .quick-num')).toHaveText('0单');
  await expect(page.locator('.bars .bar')).toHaveCount(0);
  await expect(page.locator('.bars .bar-placeholder')).toHaveCount(7);
  await expect(page.locator('[aria-label="待完成订单"]')).toContainText('订单数据已清空');

  // 重置订单后恢复默认收入 190.00
  await page.goto(base + 'settings.html');
  await page.locator('[data-action="reset-orders"]').click();
  await expect(page.locator('.toast')).toHaveText('已重置订单数据');
  await page.goto(base + 'home.html');
  await expect(page.locator('.hero-amount')).toHaveText('¥190.00');
  await expect(page.locator('.home-hello p')).toContainText('今天已完成 2 单');
});

test('android mini: a single order can be deleted with confirmation and counts / revenue stay in sync', async ({ page }) => {
  await open(page, 'orders.html');
  await expect(page.locator('.order-card')).toHaveCount(4);
  await expect(page.locator('.order-card .order-delete-btn')).toHaveCount(4);

  // 取消删除：订单保留
  await page.locator('.order-card', { hasText: '晚风' }).locator('[data-delete]').click();
  await expect(page.locator('#android-confirm-sheet')).toBeVisible();
  await expect(page.locator('#android-confirm-title')).toContainText('晚风');
  await page.locator('[data-confirm-cancel]').click();
  await expect(page.locator('#android-confirm-sheet')).toBeHidden();
  await expect(page.locator('.order-card')).toHaveCount(4);

  // 确认删除待完成订单「小鹿」
  await page.locator('.order-card', { hasText: '小鹿' }).locator('[data-delete]').click();
  await page.locator('[data-confirm-ok]').click();
  await expect(page.locator('.toast')).toHaveText('已删除订单「小鹿」');
  await expect(page.locator('.order-card')).toHaveCount(3);
  await expect(page.locator('.order-card', { hasText: '小鹿' })).toHaveCount(0);
  await expect(page.locator('.order-toolbar')).toContainText('共 3 单 · 1 单待完成 · 今日已完成 2 单');
  await expect(page.locator('.game-card', { hasText: '全部订单' }).locator('.gc-meta')).toHaveText('3 单 · 1 待完成');
  await expect(page.locator('.game-card', { hasText: '终末地' }).locator('.gc-meta')).toHaveText('2 单 · 1 待完成');
  await expect(page.locator('.seg button[data-status="pending"]')).toHaveText('待完成 1');
  await expect(page.locator('.mp-tab-orders .mp-tab-badge')).toHaveText('1');

  // 刷新后删除结果保留
  await page.reload();
  await expect(page.locator('.order-card')).toHaveCount(3);

  // 删除已完成订单「Kiko」后首页收入同步减少（190 - 120 = 70）
  await page.locator('.order-card', { hasText: 'Kiko' }).locator('[data-delete]').click();
  await page.locator('[data-confirm-ok]').click();
  await expect(page.locator('.order-card')).toHaveCount(2);
  await page.goto(base + 'home.html');
  await expect(page.locator('.hero-amount')).toHaveText('¥70.00');
  await expect(page.locator('.home-hello p')).toContainText('今天已完成 1 单');

  // 逐个删除全部订单后为空态；设置中重置订单恢复默认 4 单
  await page.goto(base + 'orders.html');
  for (const name of ['晚风', '阿彻']) {
    await page.locator('.order-card', { hasText: name }).locator('[data-delete]').click();
    await page.locator('[data-confirm-ok]').click();
  }
  await expect(page.locator('.order-card')).toHaveCount(0);
  await expect(page.locator('.order-empty')).toBeVisible();
  await expect(page.locator('.order-toolbar')).toContainText('共 0 单 · 0 单待完成 · 今日已完成 0 单');
  await page.goto(base + 'settings.html');
  await page.locator('[data-action="reset-orders"]').click();
  await page.goto(base + 'orders.html');
  await expect(page.locator('.order-card')).toHaveCount(4);
});

test('android mini: price list item and sub-item units are editable and persisted', async ({ page }) => {
  await open(page, 'price.html');

  // sub-item unit (地图收集默认展开): 四号谷地·主矿区 /张 -> 可编辑并保存
  const subUnit = page.locator('.sub-list .sub-item .sub-unit-input').first();
  await expect(subUnit).toHaveValue('张');
  await subUnit.fill('周');
  await subUnit.blur();
  await expect(page.locator('.toast')).toHaveText('单位已更新：/周');
  // 单位编辑不影响子项合计
  await expect(page.locator('.price-item--parent').first().locator('[data-sum]')).toHaveText('90');

  // 普通项目单位：展开「托管养护」，普托 /月 -> 可编辑
  await page.locator('.group-head', { hasText: '托管养护' }).click();
  const itemUnit = page.locator('.price-item:not(.price-item--parent) .unit-input').first();
  await expect(itemUnit).toHaveValue('月');
  await itemUnit.fill('季');
  await itemUnit.blur();
  await expect(page.locator('.toast')).toHaveText('单位已更新：/季');

  // 刷新后已保存的单位仍然保留
  await page.reload();
  await expect(page.locator('.sub-list .sub-item .sub-unit-input').first()).toHaveValue('周');
  await page.locator('.group-head', { hasText: '托管养护' }).click();
  await expect(page.locator('.price-item:not(.price-item--parent) .unit-input').first()).toHaveValue('季');

  // 新增子项同样带可编辑单位输入框
  await page.locator('.sub-list').first().locator('.add-sub').click();
  const added = page.locator('.sub-list').first().locator('.sub-item').last();
  const addedUnit = added.locator('.sub-unit-input');
  await expect(addedUnit).toHaveValue('张');
  await addedUnit.fill('次');
  await addedUnit.blur();
  await expect(page.locator('.toast')).toHaveText('单位已更新：/次');

  // 清空单位时允许自行删除单位（不再强制回退默认值）
  await addedUnit.fill('');
  await addedUnit.blur();
  await expect(addedUnit).toHaveValue('');
  await expect(page.locator('.toast')).toHaveText('单位已清除');
});

test('android mini: game categories stay switchable on orders and price pages even after data is cleared', async ({ page }) => {
  // 清除订单后，订单页的游戏分类仍可切换
  await page.goto(base + 'settings.html');
  await page.locator('[data-action="delete-orders"]').click();
  await page.locator('#confirm-ok').click();
  await page.goto(base + 'orders.html');
  await expect(page.locator('.game-card.is-active')).toContainText('全部订单');
  await expect(page.locator('.order-empty')).toHaveText('订单数据已清空，可在设置中重置恢复。');
  await page.locator('.game-card', { hasText: '终末地' }).click();
  await expect(page.locator('.game-card.is-active')).toContainText('终末地');
  await expect(page.locator('.game-card', { hasText: '终末地' })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.order-empty')).toBeVisible();
  await page.locator('.game-card', { hasText: '鸣潮' }).click();
  await expect(page.locator('.game-card.is-active')).toContainText('鸣潮');
  await page.locator('.game-card', { hasText: '全部订单' }).click();
  await expect(page.locator('.game-card.is-active')).toContainText('全部订单');
  await expect(page.locator('.order-card')).toHaveCount(0);

  // 价目表：默认即可点击切到后面的游戏分组（无数据时显示空态）
  await page.goto(base + 'price.html');
  await expect(page.locator('.price-head h1')).toHaveText('终末地');
  await expect(page.locator('.group')).toHaveCount(4);
  await expect(page.locator('.game-card', { hasText: '终末地' }).locator('.gc-meta')).toHaveText('4 组 · 20 项');
  await page.locator('.game-card', { hasText: '鸣潮' }).click();
  await expect(page.locator('.game-card.is-active')).toContainText('鸣潮');
  await expect(page.locator('.price-head h1')).toHaveText('鸣潮');
  await expect(page.locator('.group')).toHaveCount(0);
  await expect(page.locator('.android-empty-card')).toContainText('该游戏还没有价目分组');
  await expect(page.locator('.add-group')).toBeVisible();
  await page.locator('.game-card', { hasText: '崩铁' }).click();
  await expect(page.locator('.price-head h1')).toHaveText('崩铁');
  await expect(page.locator('.group')).toHaveCount(0);
  await page.locator('.game-card', { hasText: '终末地' }).click();
  await expect(page.locator('.price-head h1')).toHaveText('终末地');
  await expect(page.locator('.group')).toHaveCount(4);

  // 清除价目表后，仍可切换游戏分组，且「新增分组」入口保留
  await page.goto(base + 'settings.html');
  await page.locator('[data-action="delete-price"]').click();
  await page.locator('#confirm-ok').click();
  await page.goto(base + 'price.html');
  await expect(page.locator('.game-card', { hasText: '终末地' }).locator('.gc-meta')).toHaveText('0 组 · 0 项');
  await expect(page.locator('.group')).toHaveCount(0);
  await expect(page.locator('.android-empty-card')).toContainText('价目表数据已清空');
  await expect(page.locator('.add-group')).toBeVisible();
  await page.locator('.game-card', { hasText: '鸣潮' }).click();
  await expect(page.locator('.game-card.is-active')).toContainText('鸣潮');
  await expect(page.locator('.price-head h1')).toHaveText('鸣潮');
  await expect(page.locator('.android-empty-card')).toBeVisible();
  await page.locator('.game-card', { hasText: '终末地' }).click();
  await expect(page.locator('.price-head h1')).toHaveText('终末地');
  await expect(page.locator('.android-empty-card')).toContainText('价目表数据已清空');
});

test('android mini: price list can add groups and items after data is cleared', async ({ page }) => {
  // 清空价目表数据
  await page.goto(base + 'settings.html');
  await page.locator('[data-action="delete-price"]').click();
  await page.locator('#confirm-ok').click();
  await page.goto(base + 'price.html');
  await expect(page.locator('.group')).toHaveCount(0);
  await expect(page.locator('.android-empty-card')).toContainText('价目表数据已清空');
  await expect(page.locator('.add-group')).toBeVisible();

  // 新增分组
  await page.locator('.add-group').click();
  await expect(page.locator('#price-form-sheet')).toBeVisible();
  await expect(page.locator('#price-form-title')).toHaveText('新增价目分组');
  await page.locator('#pf-name').fill('自建分组');
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toHaveText('已新增分组「自建分组」');
  await expect(page.locator('#price-form-sheet')).toBeHidden();
  await expect(page.locator('.group')).toHaveCount(1);
  await expect(page.locator('.group-title')).toHaveText('自建分组');
  await expect(page.locator('.android-empty-card')).toHaveCount(0);
  await expect(page.locator('.price-head .sub')).toContainText('1 个分组 · 0 个项目');

  // 分组内新增项目：名称为空时提示且不关闭
  await page.locator('.group [data-role="add-item"]').click();
  await expect(page.locator('#price-form-sheet')).toBeVisible();
  await expect(page.locator('#price-form-title')).toHaveText('新增价目项目');
  await page.locator('#pf-name').fill('   ');
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('#pf-error')).toHaveText('请填写名称');
  await expect(page.locator('#price-form-sheet')).toBeVisible();

  // 填写名称 / 价格 / 单位 / 说明后保存
  await page.locator('#pf-name').fill('新项目');
  await page.locator('#pf-price').fill('88');
  await page.locator('#pf-unit').fill('次');
  await page.locator('#pf-meta').fill('自定义说明');
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toHaveText('已新增项目「新项目」');
  await expect(page.locator('#price-form-sheet')).toBeHidden();
  const row = page.locator('.price-item', { hasText: '新项目' });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('自定义说明');
  await expect(row).toContainText('88');
  await expect(row.locator('.unit-input')).toHaveValue('次');
  await expect(page.locator('.group-meta')).toHaveText('1 项');
  await expect(page.locator('.price-head .sub')).toContainText('1 个分组 · 1 个项目');
  await expect(page.locator('.game-card', { hasText: '终末地' }).locator('.gc-meta')).toHaveText('1 组 · 1 项');

  // 刷新后新增的数据保留，单位仍可编辑并持久化
  await page.reload();
  await expect(row).toHaveCount(1);
  await row.locator('.unit-input').fill('套');
  await row.locator('.unit-input').blur();
  await expect(page.locator('.toast')).toHaveText('单位已更新：/套');
  await page.reload();
  await expect(row.locator('.unit-input')).toHaveValue('套');
  await page.reload();
  await expect(page.locator('.price-item', { hasText: '新项目' }).locator('.unit-input')).toHaveValue('套');

  // 新增的项目可在新建订单的价目选择器中选择
  await page.goto(base + 'order-new.html');
  await page.locator('#open-picker').click();
  await expect(page.locator('#pk-body')).toContainText('自建分组');
  await expect(page.locator('#pk-body')).toContainText('新项目');
  await page.locator('.pk-row', { hasText: '新项目' }).locator('[data-step="1"]').click();
  // 价目表已清空重建，默认选中的种子项目不存在，因此只选中新增的「新项目」
  await expect(page.locator('#pk-count')).toHaveText('1');
  await expect(page.locator('#pk-total')).toHaveText('88.00');
  await page.locator('#pk-confirm').click();
  await expect(page.locator('#f-subtotal')).toHaveText('¥88.00');
});

test('android mini: hosting orders set days and start/end dates, show hosting progress and daily home reminder', async ({ page }) => {
  await open(page, 'home.html');
  // 种子订单「晚风」（精托·托管养护）为 30 天托管订单，今天第 1 天
  const reminders = page.locator('[data-testid="home-hosting-reminders"]');
  await expect(reminders).toBeVisible();
  await expect(reminders).toContainText('今日托管提醒');
  await expect(reminders).toContainText('晚风');
  await expect(reminders).toContainText('第 1 / 30 天');

  const today = await page.evaluate(() => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  });
  const addDays = (dateStr: string, n: number) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d + n);
    const p = (x: number) => String(x).padStart(2, '0');
    return dt.getFullYear() + '-' + p(dt.getMonth() + 1) + '-' + p(dt.getDate());
  };

  // 新建托管订单（默认已选精托 → 显示托管设置）
  await open(page, 'order-new.html');
  await expect(page.locator('#hosting-card')).toBeVisible();
  await expect(page.locator('#hosting-days')).toHaveValue('30');
  await expect(page.locator('#hosting-start')).toHaveValue(today);
  await expect(page.locator('#hosting-end')).toHaveValue(addDays(today, 30));

  // 修改托管天数 → 结束时间自动按开始时间 + 天数计算
  await page.locator('#hosting-days').fill('10');
  await expect(page.locator('#hosting-end')).toHaveValue(addDays(today, 10));
  // 修改开始时间 → 结束时间自动重算
  await page.locator('#hosting-start').fill(addDays(today, 1));
  await expect(page.locator('#hosting-end')).toHaveValue(addDays(today, 11));
  // 也可以手动编辑结束时间
  await page.locator('#hosting-end').fill(addDays(today, 13));
  // 开始时间改回今天后，手动保留自定义结束时间
  await page.locator('#hosting-start').fill(today);
  await page.locator('#hosting-end').fill(addDays(today, 13));
  await page.locator('#customer').fill('托管安卓');
  await page.locator('#save-btn').click();
  await page.waitForURL(/orders\.html$/);
  await page.locator('.order-card', { hasText: '托管安卓' }).locator('.oc-link').click();
  await expect(page).toHaveURL(/order-detail\.html\?id=/);

  // 详情页展示托管进度：第 1 / 10 天、剩余 9 天、进度条、开始 / 结束时间
  const progress = page.locator('[data-testid="hosting-progress"]');
  await expect(progress).toBeVisible();
  await expect(progress).toContainText('托管进度');
  await expect(progress).toContainText('第 1 / 10 天');
  await expect(progress).toContainText('剩余 9 天');
  await expect(progress.locator('.hosting-progress-fill')).toHaveAttribute('style', /width:\s*10%/);
  const endDisplay = await page.evaluate((dateStr) => {
    const [, m, d] = dateStr.split('-').map(Number);
    return `${m} 月 ${d} 日 00:00`;
  }, addDays(today, 13));
  await expect(progress).toContainText(endDisplay);
  await expect(progress.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '10');

  // 首页每日提醒同时显示两条进行中的托管订单
  await page.goto(base + 'home.html');
  await expect(reminders).toContainText('托管安卓');
  await expect(reminders).toContainText('晚风');

  // 非托管订单（取消默认托管项目，改选地图子项）不显示托管设置、详情无托管进度、首页提醒不包含
  await page.goto(base + 'order-new.html');
  await expect(page.locator('#hosting-card')).toBeVisible();
  await page.locator('#open-picker').click();
  await expect(page.locator('#picker-sheet')).toBeVisible();
  await page.locator('.pk-row[data-id="jingtu"] [data-step="-1"]').click();
  await page.locator('.pk-row[data-id="task-main-1"] [data-step="-1"]').click();
  await page.locator('.pk-row[data-id="task-main-2"] [data-step="-1"]').click();
  await page.locator('.pk-row[data-id="map-mine"] [data-step="1"]').click();
  await page.locator('#pk-confirm').click();
  await expect(page.locator('#hosting-card')).toBeHidden();
  await page.locator('#customer').fill('普通安卓');
  await page.locator('#save-btn').click();
  await page.waitForURL(/orders\.html$/);
  await page.locator('.order-card', { hasText: '普通安卓' }).locator('.oc-link').click();
  await expect(page.locator('[data-testid="hosting-progress"]')).toHaveCount(0);
  await page.goto(base + 'home.html');
  await expect(reminders).toContainText('托管安卓');
  await expect(reminders).not.toContainText('普通安卓');
});

test('android mini: order detail shows customer account and password (masked by default) and new orders can save them', async ({ page }) => {
  // 种子订单「晚风」带客户账号密码
  await page.goto(base + 'order-detail.html?id=wf');
  await expect(page.locator('.od-customer')).toHaveText('晚风');
  const cred = page.locator('[data-testid="order-credentials"]');
  await expect(cred).toBeVisible();
  await expect(cred).toContainText('客户账号信息');
  await expect(cred.locator('[data-testid="order-account-value"]')).toHaveText('wanfeng_01');
  const pw = cred.locator('[data-testid="order-password-value"]');
  await expect(pw).toHaveText('••••••');
  await expect(cred).not.toContainText('wf2026');

  // 显示 / 隐藏密码
  await cred.locator('[data-toggle-password]').click();
  await expect(pw).toHaveText('wf2026');
  await expect(cred.locator('[data-toggle-password]')).toHaveText('隐藏密码');
  await cred.locator('[data-toggle-password]').click();
  await expect(pw).toHaveText('••••••');
  await expect(cred).not.toContainText('wf2026');

  // 复制账号 / 密码
  await cred.locator('[data-copy-cred="account"]').click();
  await expect(page.locator('.toast')).toHaveText('已复制账号');
  await cred.locator('[data-copy-cred="password"]').click();
  await expect(page.locator('.toast')).toHaveText('已复制密码');

  // 新建订单时填写客户账号密码
  await page.goto(base + 'order-new.html');
  await expect(page.locator('#account')).toBeVisible();
  await expect(page.locator('#password')).toBeVisible();
  await page.locator('#customer').fill('账号安卓');
  await page.locator('#account').fill('acc_android');
  await page.locator('#password').fill('pwd_android');
  await page.locator('#save-btn').click();
  await page.waitForURL(/orders\.html$/);
  await page.locator('.order-card', { hasText: '账号安卓' }).locator('.oc-link').click();
  await expect(page.locator('.od-customer')).toHaveText('账号安卓');
  const cred2 = page.locator('[data-testid="order-credentials"]');
  await expect(cred2.locator('[data-testid="order-account-value"]')).toHaveText('acc_android');
  await expect(cred2).not.toContainText('pwd_android');
  await cred2.locator('[data-toggle-password]').click();
  await expect(cred2.locator('[data-testid="order-password-value"]')).toHaveText('pwd_android');

  // 刷新后保留，密码默认重新隐藏
  await page.reload();
  const credAfter = page.locator('[data-testid="order-credentials"]');
  await expect(credAfter.locator('[data-testid="order-account-value"]')).toHaveText('acc_android');
  await expect(credAfter).not.toContainText('pwd_android');

  // 标记完成后自动清除账号密码
  await page.locator('#finish-btn').click();
  await expect(page.locator('#finish-sheet')).toBeVisible();
  await expect(page.locator('#finish-sheet .sheet-desc')).toContainText('客户账号与密码会自动清除');
  await page.locator('#sheet-ok').click();
  await expect(page.locator('.toast')).toHaveText('订单已完成，已计入今日收入，账号密码已自动清除');
  // 完成后账号密码已清空，详情页不再展示客户账号信息卡片
  await expect(page.locator('[data-testid="order-credentials"]')).toHaveCount(0);
  await expect(page.locator('.wrap')).not.toContainText('pwd_android');
  await page.reload();
  await expect(page.locator('[data-testid="order-credentials"]')).toHaveCount(0);
  // 编辑页账号密码字段也已清空
  await page.locator('#edit-order-btn').click();
  await expect(page.locator('#account')).toHaveValue('');
  await expect(page.locator('#password')).toHaveValue('');
});

test('android mini: me page revenue and data counts stay in sync with home revenue and order data', async ({ page }) => {
  await open(page, 'home.html');
  await expect(page.locator('.hero-amount')).toHaveText('¥190.00');

  // 我的页收入概览与首页使用同一份已完成订单统计数据
  await page.goto(base + 'me.html');
  const stats = page.locator('.stats-row .stat');
  await expect(stats.nth(0)).toContainText('今日');
  await expect(stats.nth(0).locator('.val')).toHaveText('¥190.00');
  await expect(stats.nth(1)).toContainText('本周');
  await expect(stats.nth(1).locator('.val')).toHaveText('¥190.00');
  await expect(stats.nth(2)).toContainText('本月');
  await expect(stats.nth(2).locator('.val')).toHaveText('¥190.00');
  const dailyRow = page.locator('.menu-row', { hasText: '每日收入' });
  await expect(dailyRow.locator('.menu-sub')).toHaveText('近 7 天 ¥190.00 · 日均 ¥27.14');
  const cells = page.locator('.data-cell');
  await expect(cells.filter({ hasText: '订单' }).locator('.val')).toHaveText('4单');
  await expect(cells.filter({ hasText: '游戏分类' }).locator('.val')).toHaveText('3个');
  await expect(cells.filter({ hasText: '价目项目' }).locator('.val')).toHaveText('20项');

  // 首页标记「晚风」完成（+188）后，首页与我的页同步变为 378.00
  await page.goto(base + 'home.html');
  await page.locator('.mo-check').first().click();
  await expect(page.locator('.hero-amount')).toHaveText('¥378.00');
  await page.goto(base + 'me.html');
  await expect(stats.nth(0).locator('.val')).toHaveText('¥378.00');
  await expect(stats.nth(1).locator('.val')).toHaveText('¥378.00');
  await expect(stats.nth(2).locator('.val')).toHaveText('¥378.00');
  await expect(page.locator('.menu-row', { hasText: '每日收入' }).locator('.menu-sub')).toHaveText('近 7 天 ¥378.00 · 日均 ¥54.00');

  // 设置中清除订单后，我的页收入归零、订单数量归零，与首页一致
  await page.goto(base + 'settings.html');
  await page.locator('[data-action="delete-orders"]').click();
  await page.locator('#confirm-ok').click();
  await page.goto(base + 'me.html');
  await expect(stats.nth(0).locator('.val')).toHaveText('¥0.00');
  await expect(stats.nth(1).locator('.val')).toHaveText('¥0.00');
  await expect(stats.nth(2).locator('.val')).toHaveText('¥0.00');
  await expect(page.locator('.menu-row', { hasText: '每日收入' }).locator('.menu-sub')).toHaveText('近 7 天 ¥0.00 · 日均 ¥0.00');
  await expect(cells.filter({ hasText: '订单' }).locator('.val')).toHaveText('0单');
  await page.goto(base + 'home.html');
  await expect(page.locator('.hero-amount')).toHaveText('¥0.00');

  // 重置订单后两页同步恢复 190.00
  await page.goto(base + 'settings.html');
  await page.locator('[data-action="reset-orders"]').click();
  await page.goto(base + 'me.html');
  await expect(stats.nth(0).locator('.val')).toHaveText('¥190.00');
  await page.goto(base + 'home.html');
  await expect(page.locator('.hero-amount')).toHaveText('¥190.00');
});

test('android mini: WebDAV cloud sync auto-creates remote folders and syncs data across devices', async ({ page }) => {
  resetJgyState();
  const davUrl = base + '__jgy/';
  const remotePath = 'daigan-mini-device/sync.json';

  // 先修改本机用户名（产生本机数据修改时间）
  await open(page, 'settings.html');
  await page.locator('#username-input').fill('云端用户');
  await page.locator('#username-save').click();
  await expect(page.locator('.toast')).toContainText('用户名已更新');

  // 配置 WebDAV 云端同步
  await page.locator('#sync-url').fill(davUrl);
  await page.locator('#sync-username').fill('tester@example.com');
  await page.locator('#sync-password').fill('app-password');
  await page.locator('#sync-path').fill(remotePath);
  await page.locator('#sync-enabled').click();
  await expect(page.locator('#sync-enabled')).toHaveAttribute('aria-checked', 'true');
  await page.locator('#sync-save-config').click();
  await expect(page.locator('.toast')).toContainText('同步配置已保存');

  // 立即同步：云端父文件夹不存在（GET 409）→ 自动 MKCOL 创建 daigan-mini-device/ → PUT 上传
  await page.locator('#sync-now-btn').click();
  await expect(page.locator('.toast')).toContainText('已上传：本机数据较新');
  await expect(page.locator('#sync-status-text')).toContainText('已上传：本机数据较新');
  expect(jgyFolders.has('daigan-mini-device')).toBe(true);
  const remote = await page.evaluate(async (p) => {
    const res = await fetch(p);
    return res.ok ? await res.json() : null;
  }, davUrl + remotePath);
  expect(remote).not.toBeNull();
  expect(remote.format).toBe('daigan-mini-sync');
  expect(remote.data.username).toBe('云端用户');
  expect(remote.data).toBeTruthy();

  // 我的页显示真实同步状态
  await open(page, 'me.html');
  await expect(page.locator('#sync-switch')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#sync-sub')).toContainText('已同步');

  // 模拟全新设备（清空本机数据）：配置同一云端文件后立即同步 → 拉取云端数据
  await page.evaluate(() => localStorage.clear());
  await open(page, 'settings.html');
  await page.locator('#sync-url').fill(davUrl);
  await page.locator('#sync-username').fill('tester@example.com');
  await page.locator('#sync-password').fill('app-password');
  await page.locator('#sync-path').fill(remotePath);
  await page.locator('#sync-enabled').click();
  await page.locator('#sync-now-btn').click();
  await expect(page.locator('.toast')).toContainText('已下载：云端数据较新');
  await page.waitForTimeout(1200);
  await open(page, 'settings.html');
  await expect(page.locator('#username-input')).toHaveValue('云端用户');
  await open(page, 'me.html');
  await expect(page.locator('.p-name')).toHaveText('云端用户');
  await expect(page.locator('#sync-sub')).toContainText('已同步');

  // 再次同步：两端一致
  await open(page, 'settings.html');
  await page.locator('#sync-now-btn').click();
  await expect(page.locator('#sync-status-text')).toContainText('无需同步');
});

test('android mini: multiple sync methods work (manual sync code, custom HTTP endpoint, GitHub Gist fields)', async ({ page }) => {
  resetJgyState();
  await open(page, 'settings.html');
  await expect(page.locator('#sync-provider option')).toHaveCount(4);

  // 1) 手动同步码：生成 → 新设备粘贴导入恢复
  await page.locator('#username-input').fill('离线用户');
  await page.locator('#username-save').click();
  await expect(page.locator('.toast')).toContainText('用户名已更新');
  await page.locator('#sync-provider').selectOption('manual');
  await expect(page.locator('#sync-manual-box')).toBeVisible();
  await expect(page.locator('#sync-remote-actions')).toBeHidden();
  await page.locator('#sync-code-generate').click();
  const code = await page.locator('#sync-code-input').inputValue();
  expect(code).toContain('daigan-mini-sync');
  expect(code).toContain('离线用户');

  await page.evaluate(() => localStorage.clear());
  await open(page, 'settings.html');
  await expect(page.locator('#username-input')).toHaveValue('阿澈');
  await page.locator('#sync-provider').selectOption('manual');
  await page.locator('#sync-code-input').fill('invalid-code');
  await page.locator('#sync-code-import').click();
  await expect(page.locator('.toast')).toContainText('同步码格式不正确');
  await page.locator('#sync-code-input').fill(code);
  await page.locator('#sync-code-import').click();
  await expect(page.locator('.toast')).toContainText('已导入同步码数据');
  await page.waitForTimeout(1000);
  await open(page, 'settings.html');
  await expect(page.locator('#username-input')).toHaveValue('离线用户');

  // 2) 自定义 HTTP 接口：上传后新设备拉取
  await page.locator('#sync-provider').selectOption('http');
  await expect(page.locator('#sync-http-fields')).toBeVisible();
  await expect(page.locator('#sync-webdav-fields')).toBeHidden();
  await page.locator('#sync-http-url').fill(base + '__http/sync');
  await page.locator('#sync-http-token').fill('http-token');
  await page.locator('#sync-enabled').click();
  await page.locator('#sync-save-config').click();
  await expect(page.locator('.toast')).toContainText('同步配置已保存');
  await page.locator('#sync-now-btn').click();
  await expect(page.locator('#sync-status-text')).toContainText('已上传：本机数据较新');
  const remote = await page.evaluate(async () => {
    const res = await fetch('/__http/sync', { headers: { Authorization: 'Bearer http-token' } });
    return res.ok ? await res.json() : null;
  });
  expect(remote.format).toBe('daigan-mini-sync');
  expect(remote.data.username).toBe('离线用户');

  await page.evaluate(() => localStorage.clear());
  await open(page, 'settings.html');
  await page.locator('#sync-provider').selectOption('http');
  await page.locator('#sync-http-url').fill(base + '__http/sync');
  await page.locator('#sync-http-token').fill('http-token');
  await page.locator('#sync-enabled').click();
  await page.locator('#sync-now-btn').click();
  await expect(page.locator('.toast')).toContainText('已下载：云端数据较新');
  await page.waitForTimeout(1000);
  await open(page, 'settings.html');
  await expect(page.locator('#username-input')).toHaveValue('离线用户');

  // 3) GitHub Gist：Token 校验与字段持久化
  await page.locator('#sync-provider').selectOption('gist');
  await expect(page.locator('#sync-gist-fields')).toBeVisible();
  await page.locator('#sync-gist-token').fill('');
  await page.locator('#sync-save-config').click();
  await expect(page.locator('.toast')).toContainText('GitHub Token');
  await page.locator('#sync-gist-token').fill('ghp_android_token');
  await page.locator('#sync-gist-id').fill('gist-android-1');
  await page.locator('#sync-save-config').click();
  await expect(page.locator('.toast')).toContainText('同步配置已保存');
  await page.reload();
  await expect(page.locator('#sync-provider')).toHaveValue('gist');
  await expect(page.locator('#sync-gist-token')).toHaveValue('ghp_android_token');
  await expect(page.locator('#sync-gist-id')).toHaveValue('gist-android-1');
});

test('cross sync: browser and Android exchange data through manual sync codes', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const PC = 'http://127.0.0.1:4180';
  const pcCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
  const pc = await pcCtx.newPage();
  try {
    // 浏览器端（PC）新建一条订单并生成手动同步码
    await pc.goto(PC + '/#/home');
    await expect(pc.locator('.topbar-title')).toHaveText('首页');
    await pc.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
    await expect(pc.locator('#order-game')).not.toHaveValue('');
    await pc.locator('#order-customer').fill('跨端客户');
    await pc.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
    const picker = pc.locator('.modal-card');
    await expect(picker).toBeVisible();
    await picker.locator('.picker-item', { hasText: '基建毕业蓝图' }).locator('input[type=checkbox]').check();
    await picker.getByRole('button', { name: '添加所选项目' }).click();
    await expect(picker).toBeHidden();
    await pc.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
    await expect(pc.locator('.topbar-title')).toHaveText('订单详情');
    await pc.goto(PC + '/#/backup');
    await expect(pc.getByTestId('sync-panel')).toBeVisible();
    await pc.getByTestId('sync-provider').selectOption('manual');
    await pc.getByTestId('sync-code-generate').click();
    const pcCode = await pc.getByTestId('sync-code').inputValue();
    expect(pcCode).toContain('game-boosting-personal-backend-sync');
    expect(pcCode).toContain('跨端客户');

    // 安卓端导入浏览器同步码：订单替换为 PC 的订单，价目表转换为安卓分组
    await open(page, 'settings.html');
    await page.evaluate(() => localStorage.clear());
    await open(page, 'settings.html');
    await page.locator('#sync-provider').selectOption('manual');
    await page.locator('#sync-code-input').fill(pcCode);
    await page.locator('#sync-code-import').click();
    await expect(page.locator('.toast')).toContainText('已导入浏览器同步码数据');
    await page.waitForTimeout(1000);
    await open(page, 'orders.html');
    await expect(page.locator('.order-card')).toHaveCount(1);
    await expect(page.locator('.order-card')).toContainText('跨端客户');
    await expect(page.locator('.order-card')).toContainText('基建毕业蓝图');
    await open(page, 'price.html');
    await expect(page.locator('.group')).toHaveCount(5);
    await expect(page.locator('.group-title', { hasText: '托管' })).toBeVisible();
    await expect(page.locator('.group-title', { hasText: '地图收集' })).toBeVisible();
    await expect(page.locator('.group-title', { hasText: '常驻活动' })).toBeVisible();
    // 转换后的地图大区可展开看到子项（默认已展开，若处于收起状态则点击展开）
    const firstToggle = page.locator('.group', { hasText: '地图收集' }).locator('.price-item--parent').first().locator('.pi-toggle');
    if ((await firstToggle.getAttribute('aria-expanded')) === 'false') await firstToggle.click();
    await expect(page.locator('.sub-item').first()).toBeVisible();

    // 安卓端修改用户名后生成同步码，浏览器端导入
    await open(page, 'settings.html');
    await page.locator('#username-input').fill('安卓跨端');
    await page.locator('#username-save').click();
    await expect(page.locator('.toast')).toContainText('用户名已更新');
    await page.locator('#sync-provider').selectOption('manual');
    await page.locator('#sync-code-generate').click();
    const androidCode = await page.locator('#sync-code-input').inputValue();
    expect(androidCode).toContain('daigan-mini-sync');
    expect(androidCode).toContain('跨端客户');

    await pc.goto(PC + '/#/backup');
    await pc.getByTestId('sync-provider').selectOption('manual');
    await pc.getByTestId('sync-code').fill(androidCode);
    await pc.getByTestId('sync-code-import').click();
    await expect(pc.locator('.toast').filter({ hasText: '已导入安卓端同步码数据' }).last()).toBeVisible();
    await pc.goto(PC + '/#/orders');
    await expect(pc.locator('.order-row')).toHaveCount(1);
    await expect(pc.locator('.order-row')).toContainText('跨端客户');
    await expect(pc.locator('.order-row')).toContainText('待完成');
    await pc.goto(PC + '/#/price');
    await expect(pc.locator('.game-item')).toHaveCount(3);
    await expect(pc.locator('.game-item', { hasText: '鸣潮' })).toBeVisible();
    await expect(pc.locator('.group-card')).toHaveCount(5);
    await expect(pc.locator('.group-card', { hasText: '地图收集' })).toBeVisible();
  } finally {
    await pcCtx.close();
  }
});

test('android mini: existing price groups, items, parents and sub-items can be edited and deleted', async ({ page }) => {
  await open(page, 'price.html');
  // 1) 编辑分组名称
  const careGroup = page.locator('.group', { hasText: '托管养护' });
  await careGroup.locator('[data-role="edit-group"]').click();
  await expect(page.locator('#price-form-sheet')).toBeVisible();
  await expect(page.locator('#price-form-title')).toHaveText('编辑价目分组');
  await expect(page.locator('#pf-name')).toHaveValue('托管养护');
  await expect(page.locator('#pf-price-row')).toBeHidden();
  await page.locator('#pf-name').fill('托管服务');
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toContainText('已更新分组「托管服务」');
  await expect(page.locator('.group-title').first()).toHaveText('托管服务');
  await page.reload();
  await expect(page.locator('.group-title').first()).toHaveText('托管服务');

  // 2) 编辑已创建项目：名称 / 价格 / 单位 / 说明
  const careRow = page.locator('.group', { hasText: '托管服务' });
  await careRow.locator('.group-head').click();
  const putuo = careRow.locator('.price-item', { hasText: '普托' });
  await putuo.locator('[data-role="edit-item"]').click();
  await expect(page.locator('#price-form-title')).toHaveText('编辑价目项目');
  await expect(page.locator('#pf-name')).toHaveValue('普托');
  await expect(page.locator('#pf-price')).toHaveValue('68');
  await expect(page.locator('#pf-unit')).toHaveValue('月');
  await expect(page.locator('#pf-meta')).toHaveValue('按月 · 每日清体力');
  await page.locator('#pf-name').fill('普通托管');
  await page.locator('#pf-price').fill('88');
  await page.locator('#pf-unit').fill('周');
  await page.locator('#pf-meta').fill('按周托管');
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toContainText('已更新项目「普通托管」');
  const edited = page.locator('.price-item', { hasText: '普通托管' });
  await expect(edited).toContainText('按周托管');
  await expect(edited).toContainText('88');
  await expect(edited.locator('.unit-input')).toHaveValue('周');
  await page.reload();
  await page.locator('.group', { hasText: '托管服务' }).locator('.group-head').click();
  const editedAfterReload = page.locator('.price-item', { hasText: '普通托管' });
  await expect(editedAfterReload).toContainText('按周托管');
  await expect(editedAfterReload.locator('.unit-input')).toHaveValue('周');

  // 3) 编辑项目为免费项目
  const quantuo = page.locator('.price-item', { hasText: '全托' });
  await quantuo.locator('[data-role="edit-item"]').click();
  await expect(page.locator('#pf-free')).not.toBeChecked();
  await page.locator('#pf-free').check();
  await expect(page.locator('#pf-price-field')).toBeHidden();
  await page.locator('#pf-name').fill('全托免费体验');
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toContainText('已更新项目「全托免费体验」');
  await expect(page.locator('.price-item', { hasText: '全托免费体验' })).toContainText('免费');
  await page.reload();
  await page.locator('.group', { hasText: '托管服务' }).locator('.group-head').click();
  await expect(page.locator('.price-item', { hasText: '全托免费体验' })).toContainText('免费');

  // 4) 编辑地图组合项：名称与子项单位
  const mapGroup = page.locator('.group', { hasText: '地图收集' });
  await mapGroup.locator('.price-item--parent', { hasText: '四号谷地' }).locator('[data-role="edit-parent"]').click();
  await expect(page.locator('#price-form-title')).toHaveText('编辑组合项');
  await expect(page.locator('#pf-name')).toHaveValue('四号谷地');
  await expect(page.locator('#pf-price-field')).toBeHidden();
  await expect(page.locator('#pf-unit')).toHaveValue('张');
  await page.locator('#pf-name').fill('四号谷地（新）');
  await page.locator('#pf-unit').fill('区');
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toContainText('已更新组合项「四号谷地（新）」');
  await expect(page.locator('.price-item--parent', { hasText: '四号谷地（新）' })).toBeVisible();
  await page.reload();
  await expect(page.locator('.price-item--parent', { hasText: '四号谷地（新）' })).toBeVisible();

  // 5) 删除子项（已有能力回归）
  const firstSub = page.locator('.sub-list[data-parent-id="sihaogudi"] .sub-item').first();
  await firstSub.locator('[data-role="sub-del"]').click();
  await expect(page.locator('.toast')).toContainText('合计已更新');

  // 6) 删除普通项目：取消不生效，确认后删除并更新分组计数
  await page.locator('.group', { hasText: '托管服务' }).locator('.group-head').click();
  const delRow = page.locator('.price-item', { hasText: '普通托管' });
  await delRow.locator('[data-role="del-item"]').click();
  await expect(page.locator('#price-confirm-sheet')).toBeVisible();
  await expect(page.locator('#price-confirm-title')).toContainText('普通托管');
  await page.locator('[data-pc-cancel]').click();
  await expect(page.locator('#price-confirm-sheet')).toBeHidden();
  await expect(page.locator('.price-item', { hasText: '普通托管' })).toHaveCount(1);
  await delRow.locator('[data-role="del-item"]').click();
  await page.locator('[data-pc-ok]').click();
  await expect(page.locator('.toast')).toContainText('已删除项目「普通托管」');
  await expect(page.locator('.price-item', { hasText: '普通托管' })).toHaveCount(0);
  await expect(page.locator('.group', { hasText: '托管服务' }).locator('.group-meta')).toHaveText('2 项');

  // 7) 删除地图组合项 → 分组统计更新
  await page.locator('.price-item--parent', { hasText: '四号谷地（新）' }).locator('[data-role="del-parent"]').click();
  await page.locator('[data-pc-ok]').click();
  await expect(page.locator('.toast')).toContainText('已删除组合项「四号谷地（新）」');
  await expect(page.locator('.price-item--parent', { hasText: '四号谷地（新）' })).toHaveCount(0);
  await expect(page.locator('.group', { hasText: '地图收集' }).locator('.group-meta')).toHaveText('1 张大地图 · 2 个小地图');

  // 8) 删除分组（含确认）→ 分组数与头部统计更新并持久化
  await page.locator('.group', { hasText: '基建' }).locator('[data-role="del-group"]').click();
  await expect(page.locator('#price-confirm-title')).toContainText('基建');
  await page.locator('[data-pc-ok]').click();
  await expect(page.locator('.toast')).toContainText('已删除分组「基建」');
  await expect(page.locator('.group')).toHaveCount(3);
  await expect(page.locator('.price-head .sub')).toContainText('3 个分组');
  await page.reload();
  await expect(page.locator('.group')).toHaveCount(3);
});

test('android mini: existing orders can be edited (customer, items, fees, account, hosting, note) and keep status', async ({ page }) => {
  await open(page, 'orders.html');
  // 1) 编辑待完成的托管订单「晚风」
  await page.locator('.order-card', { hasText: '晚风' }).locator('.oc-link').click();
  await expect(page.locator('.od-customer')).toHaveText('晚风');
  await page.locator('#edit-order-btn').click();
  await expect(page).toHaveURL(/order-new\.html\?id=/);
  await expect(page.locator('.mp-nav-title')).toHaveText('编辑订单');
  await expect(page.locator('#customer')).toHaveValue('晚风');
  await expect(page.locator('#account')).toHaveValue('wanfeng_01');
  await expect(page.locator('#password')).toHaveValue('wf2026');
  await expect(page.locator('#note')).toHaveValue('今晚 10 点前清完体力，主线做到第二章开头。');
  await expect(page.locator('#hosting-card')).toBeVisible();
  await expect(page.locator('#hosting-days')).toHaveValue('30');
  await expect(page.locator('#save-btn')).toContainText('保存修改');
  // 匹配价目的「精托」按快照价显示；无法匹配的「主线任务」作为历史项目保留
  await expect(page.locator('.pick-list')).toContainText('精托');
  await expect(page.locator('.pick-list .pick-item--custom')).toContainText('主线任务');
  await expect(page.locator('.pick-list .pick-item--custom')).toContainText('历史项目');
  await expect(page.locator('#f-subtotal')).toHaveText('¥188.00');
  // 调整已有项目数量：+1 后 188 + 128 = 316，再减回 188
  const jingtuRow = page.locator('#pick-list .pick-item[data-id="jingtu"]');
  await jingtuRow.locator('[data-step="1"]').click();
  await expect(page.locator('#f-subtotal')).toHaveText('¥316.00');
  await jingtuRow.locator('[data-step="-1"]').click();
  await expect(page.locator('#f-subtotal')).toHaveText('¥188.00');

  await page.locator('#customer').fill('晚风改');
  await page.locator('#f-fee').fill('10');
  await page.locator('#f-discount').fill('8');
  await expect(page.locator('#f-total')).toHaveText('190.00');
  await page.locator('#note').fill('已更新备注');
  await page.locator('#account').fill('wanfeng_new');
  await page.locator('#password').fill('newpass');
  await page.locator('#hosting-days').fill('10');
  const today = await page.evaluate(() => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  });
  const expectedEnd = await page.evaluate((dateStr) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d + 10);
    const p = (x: number) => String(x).padStart(2, '0');
    return dt.getFullYear() + '-' + p(dt.getMonth() + 1) + '-' + p(dt.getDate());
  }, today);
  await expect(page.locator('#hosting-end')).toHaveValue(expectedEnd);
  await page.locator('#save-btn').click();
  await expect(page.locator('.toast')).toContainText('订单已更新');
  await page.waitForURL(/order-detail\.html\?id=/);
  await expect(page.locator('.od-customer')).toHaveText('晚风改');
  await expect(page.locator('.sum-row--total')).toContainText('¥190.00');
  await expect(page.locator('.od-note')).toHaveText('已更新备注');
  await expect(page.locator('[data-testid="order-account-value"]')).toHaveText('wanfeng_new');
  await expect(page.locator('[data-testid="hosting-progress"]')).toContainText('第 1 / 10 天');
  await page.goto(base + 'orders.html');
  await expect(page.locator('.order-card')).toHaveCount(4);
  await expect(page.locator('.order-card', { hasText: '晚风改' })).toContainText('190.00');

  // 2) 编辑订单「小鹿」：加入价目表中的新项目、移除历史项目并改名
  await page.locator('.order-card', { hasText: '小鹿' }).locator('.oc-link').click();
  await page.locator('#edit-order-btn').click();
  await expect(page.locator('#customer')).toHaveValue('小鹿');
  await expect(page.locator('#f-subtotal')).toHaveText('¥90.00');
  await expect(page.locator('.pick-item--custom')).toContainText('四号谷地全收集');
  await page.locator('#open-picker').click();
  await page.locator('.pk-row[data-id="map-mine"] [data-step="1"]').click();
  await page.locator('#pk-confirm').click();
  await expect(page.locator('#f-subtotal')).toHaveText('¥130.00');
  await page.locator('.pick-item--custom', { hasText: '四号谷地全收集' }).getByRole('button', { name: '移除' }).click();
  await expect(page.locator('#f-subtotal')).toHaveText('¥40.00');
  await page.locator('#customer').fill('小鹿改');
  await page.locator('#save-btn').click();
  await page.waitForURL(/order-detail\.html\?id=/);
  await expect(page.locator('.od-customer')).toHaveText('小鹿改');
  await expect(page.locator('.line-item')).toContainText('四号谷地·主矿区');
  await expect(page.locator('.line-item')).not.toContainText('四号谷地全收集');

  // 3) 编辑已完成订单「阿彻」：保留已完成状态与完成时间
  await page.goto(base + 'orders.html');
  await page.locator('.order-card', { hasText: '阿彻' }).locator('.oc-link').click();
  await expect(page.locator('#od-status-tag')).toHaveText('已完成');
  await page.locator('#edit-order-btn').click();
  await expect(page.locator('#customer')).toHaveValue('阿彻');
  await page.locator('#customer').fill('阿彻改');
  await page.locator('#save-btn').click();
  await page.waitForURL(/order-detail\.html\?id=/);
  await expect(page.locator('.od-customer')).toHaveText('阿彻改');
  await expect(page.locator('#od-status-tag')).toHaveText('已完成');
  await expect(page.locator('#finish-btn')).toBeDisabled();
  await expect(page.locator('#finish-btn')).toHaveText('已完成');
});

test('android mini: manual sync code can be exported as a file and imported from a file', async ({ page }, testInfo) => {
  await open(page, 'settings.html');
  await page.locator('#username-input').fill('文件导出用户');
  await page.locator('#username-save').click();
  await expect(page.locator('.toast')).toContainText('用户名已更新');
  await page.locator('#sync-provider').selectOption('manual');
  await expect(page.locator('#sync-manual-box')).toBeVisible();
  await expect(page.locator('#sync-code-export')).toBeVisible();
  await expect(page.locator('#sync-code-import-file')).toBeVisible();

  // 导出同步码文件（JSON 下载）
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#sync-code-export').click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^daigan-sync-code-\d{8}-\d{6}\.json$/);
  const filePath = testInfo.outputPath('android-sync-code.json');
  await download.saveAs(filePath);
  await expect(page.locator('.toast')).toContainText('已导出同步码文件');
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  expect(parsed.format).toBe('daigan-mini-sync');
  expect(parsed.data.username).toBe('文件导出用户');
  expect(parsed.data.orders).toHaveLength(4);
  expect(Array.isArray(parsed.data.priceData.endfield)).toBe(true);
  expect(await page.locator('#sync-code-input').inputValue()).toContain('文件导出用户');

  // 新设备清空数据：先导入无效文件提示错误，再导入同步码文件恢复数据
  await page.evaluate(() => localStorage.clear());
  await open(page, 'settings.html');
  await expect(page.locator('#username-input')).toHaveValue('阿澈');
  await page.locator('#sync-provider').selectOption('manual');
  const badPath = testInfo.outputPath('bad-sync-code.json');
  fs.writeFileSync(badPath, 'not-json-content', 'utf-8');
  await page.locator('#sync-code-file-input').setInputFiles(badPath);
  await expect(page.locator('.toast')).toContainText('同步码格式不正确');
  await page.locator('#sync-code-file-input').setInputFiles(filePath);
  await expect(page.locator('.toast')).toContainText('已导入同步码数据');
  await page.waitForTimeout(1000);
  await open(page, 'settings.html');
  await expect(page.locator('#username-input')).toHaveValue('文件导出用户');
  await open(page, 'orders.html');
  await expect(page.locator('.order-card')).toHaveCount(4);
});

test('android mini: order picker can select all children of a parent project at once', async ({ page }) => {
  await open(page, 'order-new.html');
  await page.locator('#open-picker').click();
  await expect(page.locator('#picker-sheet')).toBeVisible();
  const parent = page.locator('.pk-parent[data-parent-id="sihaogudi"]');
  const selectAll = parent.locator('.pk-select-all');
  await expect(selectAll).toHaveText('全选');
  // 默认选中精托 + 主线子项共 3 项，合计 188
  await expect(page.locator('#pk-count')).toHaveText('3');
  await expect(page.locator('#pk-total')).toHaveText('188.00');

  // 先手动选 1 个子项，再点击「全选」补齐该组合项下其余子项
  await parent.locator('.pk-row[data-id="map-mine"] [data-step="1"]').click();
  await expect(page.locator('#pk-count')).toHaveText('4');
  await selectAll.click();
  await expect(selectAll).toHaveText('取消全选');
  await expect(selectAll).toHaveAttribute('aria-pressed', 'true');
  await expect(parent.locator('.pk-row[data-id="map-mine"] .num')).toHaveText('1');
  await expect(parent.locator('.pk-row[data-id="map-factory"] .num')).toHaveText('1');
  await expect(parent.locator('.pk-row[data-id="map-forest"] .num')).toHaveText('1');
  await expect(parent.locator('[data-parent-sum]')).toHaveText('¥90.00');
  await expect(page.locator('#pk-count')).toHaveText('6');
  await expect(page.locator('#pk-total')).toHaveText('278.00');

  // 再次点击「取消全选」清空该组合项下全部子项
  await selectAll.click();
  await expect(selectAll).toHaveText('全选');
  await expect(parent.locator('.pk-row[data-id="map-mine"] .num')).toHaveText('0');
  await expect(parent.locator('.pk-row[data-id="map-factory"] .num')).toHaveText('0');
  await expect(parent.locator('[data-parent-sum]')).toHaveText('¥0.00');
  await expect(page.locator('#pk-count')).toHaveText('3');
  await expect(page.locator('#pk-total')).toHaveText('188.00');

  // 全选并确认加入订单：已选列表按组合项显示 3 个子项
  await selectAll.click();
  await expect(selectAll).toHaveText('取消全选');
  await page.locator('#pk-confirm').click();
  await expect(page.locator('#pick-list .pick-group[data-parent-id="sihaogudi"] .pick-item--child')).toHaveCount(3);
  await expect(page.locator('#pick-list')).toContainText('四号谷地');
  await expect(page.locator('#f-subtotal')).toHaveText('¥278.00');
});

test('android mini: price sub-items can be edited individually and their units can be deleted', async ({ page }) => {
  await open(page, 'price.html');
  const mapGroup = page.locator('.group', { hasText: '地图收集' });
  const parentRow = mapGroup.locator('.price-item--parent', { hasText: '四号谷地' });
  await expect(parentRow.locator('[data-sum]')).toHaveText('90');
  const subByName = (name: string) =>
    page
      .locator('.sub-list[data-parent-id="sihaogudi"] .sub-item')
      .filter({ has: page.locator(`.sub-name[value="${name}"]`) });
  const subList = page.locator('.sub-list[data-parent-id="sihaogudi"]');
  const subRow = subByName('四号谷地·主矿区');
  await expect(subRow.locator('.sub-unit-input')).toHaveValue('张');

  // 1) 通过编辑按钮单独编辑子项目：名称 / 价格 / 单位（清空单位）
  await expect(subRow.locator('[data-role="edit-child"]')).toBeVisible();
  await subRow.locator('[data-role="edit-child"]').click();
  await expect(page.locator('#price-form-sheet')).toBeVisible();
  await expect(page.locator('#price-form-title')).toHaveText('编辑子项目');
  await expect(page.locator('#pf-name')).toHaveValue('四号谷地·主矿区');
  await expect(page.locator('#pf-price')).toHaveValue('40');
  await expect(page.locator('#pf-unit')).toHaveValue('张');
  await expect(page.locator('#pf-free-field')).toBeHidden();
  await expect(page.locator('#pf-meta-field')).toBeHidden();
  await page.locator('#pf-name').fill('主矿区（新）');
  await page.locator('#pf-price').fill('45');
  await page.locator('#pf-unit').fill('');
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toContainText('已更新子项目「主矿区（新）」');
  const editedSub = subByName('主矿区（新）');
  await expect(editedSub).toHaveCount(1);
  await expect(editedSub.locator('.sub-name')).toHaveValue('主矿区（新）');
  await expect(editedSub.locator('.sub-price')).toHaveValue('45');
  await expect(editedSub.locator('.sub-unit-input')).toHaveValue('');
  // 父组合项自动合计：40 -> 45，合计 90 -> 95
  await expect(parentRow.locator('[data-sum]')).toHaveText('95');

  // 刷新后子项目编辑与空单位仍保留
  await page.reload();
  const editedAfterReload = subByName('主矿区（新）');
  await expect(editedAfterReload.locator('.sub-name')).toHaveValue('主矿区（新）');
  await expect(editedAfterReload.locator('.sub-price')).toHaveValue('45');
  await expect(editedAfterReload.locator('.sub-unit-input')).toHaveValue('');
  await expect(page.locator('.price-item--parent', { hasText: '四号谷地' }).locator('[data-sum]')).toHaveText('95');

  // 2) 行内清空另一个子项的单位：不强制回退默认值，提示“单位已清除”并持久化
  const factoryRow = subByName('四号谷地·旧厂区');
  const factoryUnit = factoryRow.locator('.sub-unit-input');
  await expect(factoryUnit).toHaveValue('张');
  await factoryUnit.fill('');
  await factoryUnit.blur();
  await expect(factoryUnit).toHaveValue('');
  await expect(page.locator('.toast')).toHaveText('单位已清除');
  await page.reload();
  await expect(subByName('四号谷地·旧厂区').locator('.sub-unit-input')).toHaveValue('');

  // 3) 编辑后改回单位也能正常保存
  const factoryAgain = subByName('四号谷地·旧厂区');
  await factoryAgain.locator('.sub-unit-input').fill('区');
  await factoryAgain.locator('.sub-unit-input').blur();
  await expect(page.locator('.toast')).toHaveText('单位已更新：/区');
  await page.reload();
  await expect(subByName('四号谷地·旧厂区').locator('.sub-unit-input')).toHaveValue('区');
  void subList;
});

test('android mini: order detail confirms item progress, daily hosting completion and stores proof images', async ({ page }, testInfo) => {
  const pngPath = testInfo.outputPath('android-proof.png');
  fs.writeFileSync(
    pngPath,
    Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'),
  );

  await page.goto(base + 'order-detail.html?id=wf');
  await expect(page.locator('.od-customer')).toHaveText('晚风');
  const progress = page.locator('[data-testid="order-progress"]');
  await expect(progress).toBeVisible();
  await expect(progress).toContainText('已完成 0 / 2 项');
  const item0 = progress.getByRole('checkbox', { name: '确认完成 精托' });
  const item1 = progress.getByRole('checkbox', { name: '确认完成 主线任务' });
  await expect(item0).toHaveAttribute('aria-checked', 'false');

  // 每个项目/子项单独确认完成
  await item0.click();
  await expect(item0).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.toast')).toHaveText('已确认完成「精托」');
  await expect(progress).toContainText('已完成 1 / 2 项');
  await expect(progress.getByRole('progressbar', { name: '任务完成进度' })).toHaveAttribute('aria-valuenow', '50');
  await expect(progress.locator('[data-testid="progress-item-0"]')).toContainText('已完成');
  await item1.click();
  await expect(progress).toContainText('已完成 2 / 2 项');
  await expect(progress.getByRole('progressbar', { name: '任务完成进度' })).toHaveAttribute('aria-valuenow', '100');
  await item1.click();
  await expect(page.locator('.toast')).toHaveText('已取消完成「主线任务」');
  await expect(progress).toContainText('已完成 1 / 2 项');

  // 导入图片作为完成证明
  const [itemChooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    progress.getByRole('button', { name: '添加凭证 精托' }).click(),
  ]);
  await itemChooser.setFiles(pngPath);
  await expect(page.locator('.toast')).toHaveText('已添加 1 张完成凭证');
  const proofImg = progress.locator('img[alt="精托 完成凭证 1"]');
  await expect(proofImg).toBeVisible();
  await expect(proofImg).toHaveAttribute('src', /^data:image\/(jpeg|png)/);

  // 每日托管确认 + 当日图片凭证
  const daily = page.locator('[data-testid="hosting-daily"]');
  await expect(daily).toBeVisible();
  await expect(daily).toContainText('已确认 0 天');
  await daily.locator('[data-hosting-confirm]').click();
  await expect(page.locator('.toast')).toHaveText('今日托管已完成确认');
  await expect(daily).toContainText('已确认 1 天');
  await expect(page.locator('[data-testid="hosting-today"]')).toContainText('已确认完成');
  await expect(daily.locator('[data-hosting-confirm]')).toHaveCount(0);
  const [hostingChooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    daily.getByRole('button', { name: '添加今日托管凭证' }).click(),
  ]);
  await hostingChooser.setFiles(pngPath);
  const hostProof = page.locator('img[alt="今日托管凭证 1"]');
  await expect(hostProof).toBeVisible();
  await expect(hostProof).toHaveAttribute('src', /^data:image\/(jpeg|png)/);

  // 刷新后进度、凭证与每日确认均保留
  await page.reload();
  await expect(page.locator('[data-testid="order-progress"]')).toContainText('已完成 1 / 2 项');
  await expect(page.getByRole('checkbox', { name: '确认完成 精托' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('checkbox', { name: '确认完成 主线任务' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('img[alt="精托 完成凭证 1"]')).toBeVisible();
  await expect(page.locator('[data-testid="hosting-today"]')).toContainText('已确认完成');
  await expect(page.locator('img[alt="今日托管凭证 1"]')).toBeVisible();

  // 编辑订单时保留完成进度、凭证图片与托管每日确认
  await page.locator('#edit-order-btn').click();
  await page.locator('#customer').fill('晚风进度');
  await page.locator('#save-btn').click();
  await page.waitForURL(/order-detail\.html\?id=/);
  await expect(page.locator('.od-customer')).toHaveText('晚风进度');
  await expect(page.locator('[data-testid="order-progress"]')).toContainText('已完成 1 / 2 项');
  await expect(page.locator('img[alt="精托 完成凭证 1"]')).toBeVisible();
  await expect(page.locator('[data-testid="hosting-today"]')).toContainText('已确认完成');
  await expect(page.locator('img[alt="今日托管凭证 1"]')).toBeVisible();

  // 删除凭证、取消今日托管确认
  await page.getByRole('button', { name: '删除托管凭证 1' }).click();
  await expect(page.locator('img[alt="今日托管凭证 1"]')).toHaveCount(0);
  await page.getByRole('button', { name: '取消今日托管确认' }).click();
  await expect(page.locator('.toast')).toContainText('已取消');
  await expect(page.locator('[data-testid="hosting-today"]')).not.toContainText('已确认完成');
  await expect(page.locator('[data-testid="hosting-daily"] [data-hosting-confirm]')).toBeVisible();
  await expect(page.locator('[data-testid="hosting-daily"]')).toContainText('已确认 0 天');

  // 本机存储中保存了完成状态与凭证图片
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('daigan.android.v1') || '{}'));
  const wf = (stored.orders || []).find((o: { id: string }) => o.id === 'wf');
  expect(wf.items[0]).toMatchObject({ name: '精托', completed: true });
  expect(wf.items[0].proofImages).toHaveLength(1);
  expect(wf.items[1]).toMatchObject({ name: '主线任务', completed: false });
  expect(wf.hostingLogs).toEqual([]);
});

test('android mini: settings can delete and reset orders, price groups and all data', async ({ page }) => {
  // 我的页齿轮进入设置页
  await open(page, 'me.html');
  await page.locator('.profile .icon-btn[aria-label="设置"]').click();
  await expect(page).toHaveURL(/settings\.html$/);
  await expect(page).toHaveTitle('设置 · 代肝台');
  await expect(page.locator('.mp-nav-title')).toHaveText('设置');

  // 取消删除：不影响数据
  await page.locator('[data-action="delete-orders"]').click();
  await expect(page.locator('#confirm-sheet')).toBeVisible();
  await page.locator('#confirm-cancel').click();
  await expect(page.locator('#confirm-sheet')).toBeHidden();
  await expect(page.locator('[data-state-for="orders"]')).toHaveText('正常');

  // 删除订单（需确认）
  await page.locator('[data-action="delete-orders"]').click();
  await page.locator('#confirm-ok').click();
  await expect(page.locator('.toast')).toHaveText('已删除订单数据');
  await expect(page.locator('[data-state-for="orders"]')).toHaveText('已清空');

  // 订单页变为空态，首页待完成订单也清空
  await page.goto(base + 'orders.html');
  await expect(page.locator('.order-list')).toBeHidden();
  await expect(page.locator('.order-empty')).toBeVisible();
  await expect(page.locator('.order-empty')).toHaveText('订单数据已清空，可在设置中重置恢复。');
  await page.goto(base + 'home.html');
  await expect(page.locator('[aria-label="待完成订单"]')).toContainText('订单数据已清空');
  await expect(page.locator('.quick[href="orders.html"] .quick-num')).toHaveText('0单');

  // 设置页重置订单：恢复默认订单
  await page.goto(base + 'settings.html');
  await expect(page.locator('[data-state-for="orders"]')).toHaveText('已清空');
  await page.locator('[data-action="reset-orders"]').click();
  await expect(page.locator('.toast')).toHaveText('已重置订单数据');
  await expect(page.locator('[data-state-for="orders"]')).toHaveText('正常');
  await page.goto(base + 'orders.html');
  await expect(page.locator('.order-list')).toBeVisible();
  await expect(page.locator('.order-list .order-card')).toHaveCount(4);

  // 删除价目表与分组数据
  await page.goto(base + 'price.html');
  await expect(page.locator('.sub-list .sub-item .sub-unit-input').first()).toHaveValue('张');
  await page.goto(base + 'settings.html');
  await page.locator('[data-action="delete-price"]').click();
  await page.locator('#confirm-ok').click();
  await expect(page.locator('.toast')).toHaveText('已删除价目表与分组数据');
  await expect(page.locator('[data-state-for="price"]')).toHaveText('已清空');
  await page.goto(base + 'price.html');
  await expect(page.locator('.group')).toHaveCount(0);
  await expect(page.locator('.android-empty-card')).toContainText('价目表数据已清空');
  await page.goto(base + 'order-new.html');
  await page.locator('#open-picker').click();
  await expect(page.locator('#picker-sheet')).toBeVisible();
  await expect(page.locator('#pk-body')).toContainText('价目表数据已清空');

  // 重置价目表：恢复默认分组、子项与单位
  await page.goto(base + 'settings.html');
  await page.locator('[data-action="reset-price"]').click();
  await expect(page.locator('.toast')).toHaveText('已重置价目表与分组数据');
  await page.goto(base + 'price.html');
  await expect(page.locator('.group')).toHaveCount(4);
  await expect(page.locator('.sub-list .sub-item .sub-unit-input').first()).toHaveValue('张');

  // 重置全部数据（确认后生效）
  await page.goto(base + 'settings.html');
  await page.locator('[data-action="delete-orders"]').click();
  await page.locator('#confirm-ok').click();
  await page.locator('[data-action="delete-price"]').click();
  await page.locator('#confirm-ok').click();
  await expect(page.locator('[data-state-for="orders"]')).toHaveText('已清空');
  await expect(page.locator('[data-state-for="price"]')).toHaveText('已清空');
  await page.locator('[data-action="reset-all"]').click();
  await page.locator('#confirm-ok').click();
  await expect(page.locator('.toast')).toHaveText('已重置全部数据');
  await expect(page.locator('[data-state-for="orders"]')).toHaveText('正常');
  await expect(page.locator('[data-state-for="price"]')).toHaveText('正常');
  await page.goto(base + 'price.html');
  await expect(page.locator('.group')).toHaveCount(4);
});

test('android mini: settings change background color or image across all pages', async ({ page }) => {
  await open(page, 'settings.html');
  await expect(page.locator('.set-sec-title', { hasText: '外观设置' })).toBeVisible();
  await expect(page.locator('.set-card', { hasText: '应用名称' })).toContainText('1.0.0');

  // 选择背景颜色 -> 所有页面生效并持久化
  const setColor = async (hex: string) => {
    await page.locator('#bg-color').evaluate((el, value) => {
      const input = el as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, hex);
  };
  await setColor('#123456');
  await expect(page.locator('.toast')).toHaveText('背景颜色已更新');
  await expect(page.locator('#bg-color-state')).toHaveText('#123456');

  await page.goto(base + 'home.html');
  const bg = await page.evaluate(() => {
    const cs = getComputedStyle(document.body);
    return { color: cs.backgroundColor, image: cs.backgroundImage };
  });
  expect(bg.color).toBe('rgb(18, 52, 86)');
  expect(bg.image).toBe('none');

  await page.goto(base + 'price.html');
  const priceBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(priceBg).toBe('rgb(18, 52, 86)');

  // 预设色块与恢复默认
  await page.goto(base + 'settings.html');
  await expect(page.locator('#bg-color-state')).toHaveText('#123456');
  await page.locator('[data-preset="#2A1F3D"]').click();
  await expect(page.locator('.toast')).toHaveText('背景颜色已更新');
  await expect(page.locator('#bg-color-state')).toHaveText('#2A1F3D');
  await page.goto(base + 'orders.html');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(42, 31, 61)');

  await page.goto(base + 'settings.html');
  await page.locator('#bg-color-reset').click();
  await expect(page.locator('.toast')).toHaveText('已恢复默认背景颜色');
  await expect(page.locator('#bg-color-state')).toHaveText('默认');
  await page.goto(base + 'home.html');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(13, 15, 19)');

  // 选择图片作为背景（经 canvas 压缩后以 data URL 保存）
  await page.goto(base + 'settings.html');
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFklEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC',
    'base64',
  );
  await page.locator('#bg-image-file').setInputFiles({ name: 'bg.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('.toast')).toHaveText('背景图片已更新');
  await expect(page.locator('#bg-image-state')).toHaveText('已设置');
  await expect(page.locator('#bg-preview')).toBeVisible();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('daigan.android.v1') || '{}').bgImage || '');
  expect(stored.startsWith('data:image/')).toBe(true);

  await page.goto(base + 'home.html');
  const bgInfo = await page.evaluate(() => ({
    attr: document.documentElement.getAttribute('data-bg-image'),
    image: getComputedStyle(document.body).backgroundImage,
  }));
  expect(bgInfo.attr).toBe('1');
  expect(bgInfo.image).toContain('data:image/');

  // 移除背景图
  await page.goto(base + 'settings.html');
  await page.locator('#bg-image-remove').click();
  await expect(page.locator('.toast')).toHaveText('已移除背景图片');
  await expect(page.locator('#bg-image-state')).toHaveText('未设置');
  await page.goto(base + 'home.html');
  const after = await page.evaluate(() => ({
    attr: document.documentElement.getAttribute('data-bg-image'),
    image: getComputedStyle(document.body).backgroundImage,
  }));
  expect(after.attr).toBeNull();
  expect(after.image).not.toContain('data:image/');
});

test('android mini: night, day and eye-care display modes apply to every page and persist', async ({ page }) => {
  await open(page, 'settings.html');

  // 默认夜间模式
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('[data-theme-option="dark"]')).toHaveAttribute('aria-checked', 'true');

  // 白天模式
  await page.locator('[data-theme-option="light"]').click();
  await expect(page.locator('.toast')).toHaveText('已切换为白天模式');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('[data-theme-option="light"]')).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(243, 245, 248)');

  for (const file of ['home.html', 'orders.html', 'price.html', 'me.html', 'order-detail.html', 'order-new.html']) {
    await page.goto(base + file);
    await expect(page.locator('html'), file).toHaveAttribute('data-theme', 'light');
    const colors = await page.evaluate(() => {
      const body = getComputedStyle(document.body);
      const tab = document.querySelector('.mp-tabbar');
      const card = document.querySelector('.card');
      return {
        bodyBg: body.backgroundColor,
        text: body.color,
        tabbarBg: tab ? getComputedStyle(tab).backgroundColor : '',
        cardBg: card ? getComputedStyle(card).backgroundColor : '',
      };
    });
    expect(colors.bodyBg, file).toBe('rgb(243, 245, 248)');
    expect(colors.text, file).toBe('rgb(21, 26, 34)');
    if (colors.tabbarBg) expect(colors.tabbarBg, file).toBe('rgba(252, 253, 255, 0.9)');
    if (colors.cardBg) expect(colors.cardBg, file).toBe('rgb(255, 255, 255)');
  }

  // 刷新后保持白天模式
  await page.goto(base + 'home.html');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  // 护眼模式
  await page.goto(base + 'settings.html');
  await page.locator('[data-theme-option="eye"]').click();
  await expect(page.locator('.toast')).toHaveText('已切换为护眼模式');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'eye');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(232, 239, 221)');
  await page.goto(base + 'orders.html');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'eye');
  const eye = await page.evaluate(() => ({
    bg: getComputedStyle(document.body).backgroundColor,
    text: getComputedStyle(document.body).color,
  }));
  expect(eye.bg).toBe('rgb(232, 239, 221)');
  expect(eye.text).toBe('rgb(31, 42, 25)');

  // 切回夜间模式
  await page.goto(base + 'settings.html');
  await page.locator('[data-theme-option="dark"]').click();
  await expect(page.locator('.toast')).toHaveText('已切换为夜间模式');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.goto(base + 'home.html');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(13, 15, 19)');
});

test('android mini: users can change their own username shown on the home greeting and me profile', async ({ page }) => {
  await open(page, 'settings.html');
  const input = page.locator('#username-input');
  await expect(input).toHaveValue('阿澈');
  await input.fill('小满');
  await page.locator('#username-save').click();
  await expect(page.locator('.toast')).toHaveText('用户名已更新');

  await page.goto(base + 'home.html');
  await expect(page.locator('.home-hello h1')).toHaveText('晚上好，小满');
  await page.goto(base + 'me.html');
  await expect(page.locator('.p-name')).toHaveText('小满');
  await expect(page.locator('.p-avatar')).toHaveText('满');

  // 刷新后保留
  await page.reload();
  await expect(page.locator('.p-name')).toHaveText('小满');
  await expect(page.locator('.p-avatar')).toHaveText('满');

  // 空用户名不允许保存
  await page.goto(base + 'settings.html');
  await expect(page.locator('#username-input')).toHaveValue('小满');
  await page.locator('#username-input').fill('   ');
  await page.locator('#username-save').click();
  await expect(page.locator('.toast')).toHaveText('用户名不能为空');
  await page.goto(base + 'home.html');
  await expect(page.locator('.home-hello h1')).toHaveText('晚上好，小满');

  // 改回默认用户名
  await page.goto(base + 'settings.html');
  await page.locator('#username-input').fill('阿澈');
  await page.locator('#username-save').click();
  await expect(page.locator('.toast')).toHaveText('用户名已更新');
  await page.goto(base + 'home.html');
  await expect(page.locator('.home-hello h1')).toHaveText('晚上好，阿澈');
});

test('android mini: price sub-items auto-sum, me switch and order-new picker work', async ({ page }) => {
  // price: edit / add / delete sub-items -> parent sum and group meta update
  await open(page, 'price.html');
  const parent = page.locator('.price-item--parent').first();
  await expect(parent.locator('[data-sum]')).toHaveText('90');
  await page.locator('.sub-list').first().locator('.sub-price').first().fill('55');
  await expect(parent.locator('[data-sum]')).toHaveText('105');
  await page.locator('.sub-list').first().locator('.add-sub').click();
  const added = page.locator('.sub-list').first().locator('.sub-item').last();
  await expect(added.locator('.sub-name')).toHaveValue('新小地图');
  await added.locator('.sub-price').fill('10');
  await expect(parent.locator('[data-sum]')).toHaveText('115');
  await expect(page.locator('[data-group-meta]').first()).toHaveText('2 张大地图 · 6 个小地图');
  await added.locator('.sub-del').click();
  await expect(parent.locator('[data-sum]')).toHaveText('105');
  await expect(page.locator('[data-group-meta]').first()).toHaveText('2 张大地图 · 5 个小地图');

  // me: sync switch and backup toast
  await open(page, 'me.html');
  // 云端同步开关改为真实持久化状态：默认关闭，点击开启，再点击关闭
  await expect(page.locator('#sync-sub')).toHaveText('已关闭，仅保存在本机');
  await page.locator('#sync-switch').click();
  await expect(page.locator('#sync-switch')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#sync-sub')).toContainText('已开启');
  await page.locator('#sync-switch').click();
  await expect(page.locator('#sync-switch')).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('#sync-sub')).toHaveText('已关闭，仅保存在本机');

  // order-new: picker with map child items, live totals, confirm back to order
  await open(page, 'order-new.html');
  await expect(page.locator('#f-subtotal')).toHaveText('¥188.00');
  await page.locator('#open-picker').click();
  await expect(page.locator('#picker-sheet')).toBeVisible();
  await page.locator('.pk-row[data-id="map-mine"] [data-step="1"]').click();
  await page.locator('.pk-row[data-id="map-factory"] [data-step="1"]').click();
  // 价目表中刚把「四号谷地·主矿区」从 40 改为 55，新建订单的价目选择器同步使用最新价格：55 + 30 = 85
  await expect(page.locator('.pk-parent[data-parent-id="sihaogudi"] [data-parent-sum]')).toHaveText('¥85.00');
  await expect(page.locator('#pk-total')).toHaveText('273.00');
  await page.locator('#pk-confirm').click();
  await expect(page.locator('#f-subtotal')).toHaveText('¥273.00');
  await expect(page.locator('#f-total')).toHaveText('273.00');
});

test('android mini: each order item can be repriced for this order only and the price list stays unchanged', async ({ page }) => {
  await open(page, 'order-new.html');
  await expect(page.locator('#f-subtotal')).toHaveText('¥188.00');
  await expect(page.locator('.price-edit-hint')).toContainText('不会改动价目表价格');

  // 1) 修改顶层项目「精托」单价 128 → 100：行小计、明细合计与实收合计实时更新
  const jingtuRow = page.locator('#pick-list .pick-item[data-id="jingtu"]');
  const jingtuPrice = page.getByLabel('精托 单价');
  await expect(jingtuPrice).toHaveValue('128.00');
  await expect(jingtuRow.locator('[data-role="item-amount"]')).toHaveText('128.00');
  await jingtuPrice.fill('100');
  await expect(jingtuRow.locator('[data-role="item-amount"]')).toHaveText('100.00');
  await expect(page.locator('#f-subtotal')).toHaveText('¥160.00');
  await expect(page.locator('#f-total')).toHaveText('160.00');
  await jingtuPrice.blur();
  await expect(jingtuPrice).toHaveValue('100.00');

  // 2) 修改子项「主线·第一章矿脉」单价 25 → 40：父组合项合计同步为 40 + 35 = 75
  const childRow = page.locator('#pick-list .pick-item--child[data-id="task-main-1"]');
  await page.getByLabel('主线·第一章矿脉 单价').fill('40');
  await expect(childRow.locator('[data-role="item-amount"]')).toHaveText('40.00');
  await expect(page.locator('#pick-list .pick-group[data-parent-id="main"] .pick-parent-sum')).toContainText('75.00');
  await expect(page.locator('#f-subtotal')).toHaveText('¥175.00');

  // 3) 调整数量时保留自定义单价：精托 ×2 = 200，合计 200 + 40 + 35 = 275
  await jingtuRow.locator('[data-step="1"]').click();
  await expect(page.getByLabel('精托 单价')).toHaveValue('100.00');
  await expect(page.locator('#f-subtotal')).toHaveText('¥275.00');
  await expect(page.locator('#f-total')).toHaveText('275.00');

  // 4) 重新打开价目表选择器并确认：已改价项目的单价保持，不被价目表原价覆盖
  await page.locator('#open-picker').click();
  await expect(page.locator('#picker-sheet')).toBeVisible();
  await expect(page.locator('#pk-total')).toHaveText('275.00');
  await page.locator('#pk-confirm').click();
  await expect(page.locator('#f-subtotal')).toHaveText('¥275.00');
  await expect(page.getByLabel('精托 单价')).toHaveValue('100.00');

  // 5) 保存订单：订单详情记录改后的单价与小计
  await page.locator('#customer').fill('改价测试');
  await page.locator('#save-btn').click();
  await expect(page.locator('.toast')).toContainText('订单已保存为待完成');
  await page.waitForURL(/orders\.html$/);
  await page.locator('.order-card', { hasText: '改价测试' }).locator('.oc-link').click();
  await expect(page).toHaveURL(/order-detail\.html\?id=/);
  await expect(page.locator('.line-item', { hasText: '精托' })).toContainText('× 2 月');
  await expect(page.locator('.line-item', { hasText: '精托' })).toContainText('单价 ¥100.00');
  await expect(page.locator('.line-item', { hasText: '精托' })).toContainText('200.00');
  await expect(page.locator('.line-item', { hasText: '主线·第一章矿脉' })).toContainText('单价 ¥40.00');
  await expect(page.locator('.sum-row--total')).toContainText('¥275.00');

  // 6) 价目表价格完全不受影响：精托仍为 128，主线任务合计仍为 60
  await page.goto(base + 'price.html');
  const priceRow = page.locator('.price-item', { hasText: '精托' }).first();
  await expect(priceRow).toContainText('128');
  await expect(page.locator('.price-item--parent', { hasText: '主线任务' }).locator('[data-sum]')).toHaveText('60');

  // 7) 再次编辑该订单：回显订单内改后的单价，再改价只更新订单
  await page.goto(base + 'orders.html');
  await page.locator('.order-card', { hasText: '改价测试' }).locator('.oc-link').click();
  await page.locator('#edit-order-btn').click();
  await expect(page).toHaveURL(/order-new\.html\?id=/);
  await expect(page.getByLabel('精托 单价')).toHaveValue('100.00');
  await expect(page.getByLabel('主线·第一章矿脉 单价')).toHaveValue('40.00');
  await expect(page.locator('#f-subtotal')).toHaveText('¥275.00');
  await page.getByLabel('精托 单价').fill('90');
  await page.getByLabel('精托 单价').blur();
  await expect(page.locator('#f-subtotal')).toHaveText('¥255.00');
  await page.locator('#save-btn').click();
  await expect(page.locator('.toast')).toContainText('订单已更新');
  await page.waitForURL(/order-detail\.html\?id=/);
  await expect(page.locator('.line-item', { hasText: '精托' })).toContainText('单价 ¥90.00');
  await expect(page.locator('.sum-row--total')).toContainText('¥255.00');
  await page.goto(base + 'price.html');
  await expect(page.locator('.price-item', { hasText: '精托' }).first()).toContainText('128');
});

test('android mini: monthly items can be billed per day by total price divided by 30 days, only for this order', async ({ page }) => {
  await open(page, 'order-new.html');
  await expect(page.locator('#f-subtotal')).toHaveText('¥188.00');
  await expect(page.locator('.price-edit-hint')).toContainText('按天计费');

  // 1) 月单位项目「精托」¥128/月 → 按天计费：128 ÷ 30 = ¥4.27/天，默认 30 天 = ¥128.10
  const jingtuRow = page.locator('#pick-list .pick-item[data-id="jingtu"]');
  const toggle = page.getByRole('button', { name: '精托 按天计费' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle).toHaveText('按天计费中');
  await expect(page.getByLabel('精托 单价')).toHaveValue('4.27');
  await expect(page.getByLabel('精托 天数')).toHaveValue('30');
  await expect(jingtuRow.locator('.pick-meta')).toContainText('按天 ¥4.27 / 天');
  await expect(jingtuRow.locator('[data-role="item-amount"]')).toHaveText('128.10');
  await expect(page.locator('#f-subtotal')).toHaveText('¥188.10');

  // 2) 按实际天数计价：改为 10 天 → 10 × 4.27 = 42.70，合计 102.70
  await page.getByLabel('精托 天数').fill('10');
  await expect(jingtuRow.locator('[data-role="item-amount"]')).toHaveText('42.70');
  await expect(page.locator('#f-subtotal')).toHaveText('¥102.70');
  await expect(page.locator('#f-total')).toHaveText('102.70');

  // 3) 数量步进器按天加减：+1 → 11 天 = 46.97，合计 106.97
  await jingtuRow.locator('[data-step="1"]').click();
  await expect(page.getByLabel('精托 天数')).toHaveValue('11');
  await expect(jingtuRow.locator('[data-role="item-amount"]')).toHaveText('46.97');
  await expect(page.locator('#f-subtotal')).toHaveText('¥106.97');

  // 4) 保存订单：订单详情按天记录（11 天 × ¥4.27）
  await page.locator('#customer').fill('按天测试');
  await page.locator('#save-btn').click();
  await expect(page.locator('.toast')).toContainText('订单已保存为待完成');
  await page.waitForURL(/orders\.html$/);
  await page.locator('.order-card', { hasText: '按天测试' }).locator('.oc-link').click();
  await expect(page).toHaveURL(/order-detail\.html\?id=/);
  const line = page.locator('.line-item', { hasText: '精托' });
  await expect(line).toContainText('× 11 天');
  await expect(line).toContainText('单价 ¥4.27');
  await expect(line).toContainText('46.97');
  await expect(page.locator('.sum-row--total')).toContainText('¥106.97');

  // 5) 价目表价格不受影响：精托仍为 128 / 月
  await page.goto(base + 'price.html');
  await expect(page.locator('.price-item', { hasText: '精托' }).first()).toContainText('128');

  // 6) 再次编辑该订单：按天计费状态回显，可改天数，也可取消按天恢复按月计价
  await page.goto(base + 'orders.html');
  await page.locator('.order-card', { hasText: '按天测试' }).locator('.oc-link').click();
  await page.locator('#edit-order-btn').click();
  await expect(page).toHaveURL(/order-new\.html\?id=/);
  await expect(page.getByRole('button', { name: '精托 按天计费' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('精托 单价')).toHaveValue('4.27');
  await expect(page.getByLabel('精托 天数')).toHaveValue('11');
  await expect(page.locator('#f-subtotal')).toHaveText('¥106.97');
  await page.getByLabel('精托 天数').fill('30');
  await expect(page.locator('#f-subtotal')).toHaveText('¥188.10');
  await page.getByRole('button', { name: '精托 按天计费' }).click();
  await expect(page.getByRole('button', { name: '精托 按天计费' })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByLabel('精托 天数')).toHaveCount(0);
  await expect(page.getByLabel('精托 单价')).toHaveValue('128.00');
  await expect(page.locator('#f-subtotal')).toHaveText('¥188.00');
});

test('android mini: yearly items can be billed per day by total price divided by 365 days', async ({ page }) => {
  // 在价目表新增一个按年计价的项目：¥365 / 年
  await open(page, 'price.html');
  const hostGroup = page.locator('.group', { hasText: '托管养护' });
  await hostGroup.locator('.group-head').click();
  await hostGroup.locator('[data-role="add-item"]').click();
  await expect(page.locator('#price-form-sheet')).toBeVisible();
  await page.locator('#pf-name').fill('年费托管');
  await page.locator('#pf-price').fill('365');
  await page.locator('#pf-unit').fill('年');
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toHaveText('已新增项目「年费托管」');

  await page.goto(base + 'order-new.html');
  await page.locator('#open-picker').click();
  const pkRow = page.locator('.pk-row', { hasText: '年费托管' });
  await pkRow.locator('[data-step="1"]').click();
  await page.locator('#pk-confirm').click();

  const row = page.locator('#pick-list .pick-item', { hasText: '年费托管' });
  await row.getByRole('button', { name: '年费托管 按天计费' }).click();
  // 365 ÷ 365 = ¥1.00/天，默认 365 天 = ¥365.00；合计 188 + 365 = 553.00
  await expect(page.getByLabel('年费托管 单价')).toHaveValue('1.00');
  await expect(page.getByLabel('年费托管 天数')).toHaveValue('365');
  await expect(row.locator('[data-role="item-amount"]')).toHaveText('365.00');
  await expect(page.locator('#f-subtotal')).toHaveText('¥553.00');

  await page.getByLabel('年费托管 天数').fill('100');
  await expect(row.locator('[data-role="item-amount"]')).toHaveText('100.00');
  await expect(page.locator('#f-subtotal')).toHaveText('¥288.00');
});

test('android mini: home pending orders show order item completion progress bar and update after confirming items', async ({ page }) => {
  await open(page, 'order-new.html');
  await page.locator('#customer').fill('进度安卓');
  await page.locator('#save-btn').click();
  await expect(page.locator('.toast')).toContainText('订单已保存为待完成');
  await page.waitForURL(/orders\.html$/);

  // 首页待完成订单初始进度 0/3
  await open(page, 'home.html');
  const mini = page.locator('.mini-order', { hasText: '进度安卓' });
  await expect(mini).toBeVisible();
  const bar = mini.getByRole('progressbar', { name: '订单完成进度 进度安卓' });
  await expect(bar).toHaveAttribute('aria-valuenow', '0');
  await expect(mini.locator('.mo-progress-text')).toHaveText('已完成 0/3 项 · 0%');
  await expect(mini.locator('.mo-progress-fill')).toHaveAttribute('style', /width:\s*0%/);

  // 进入详情确认完成 1 项后，首页进度更新为 1/3 = 33%
  await mini.locator('.mini-link').click();
  await expect(page).toHaveURL(/order-detail\.html\?id=/);
  await page.getByRole('checkbox', { name: '确认完成 精托' }).click();
  await expect(page.getByTestId('order-progress')).toContainText('已完成 1 / 3 项');
  await page.goto(base + 'home.html');
  const miniAfter = page.locator('.mini-order', { hasText: '进度安卓' });
  await expect(miniAfter.getByRole('progressbar', { name: '订单完成进度 进度安卓' })).toHaveAttribute('aria-valuenow', '33');
  await expect(miniAfter.locator('.mo-progress-text')).toHaveText('已完成 1/3 项 · 33%');
  await expect(miniAfter.locator('.mo-progress-fill')).toHaveAttribute('style', /width:\s*33%/);

  // 再确认 1 项：2/3 = 67%，刷新后仍保留
  await miniAfter.locator('.mini-link').click();
  await page.getByRole('checkbox', { name: '确认完成 主线·第一章矿脉' }).click();
  await page.goto(base + 'home.html');
  const miniDone = page.locator('.mini-order', { hasText: '进度安卓' });
  await expect(miniDone.getByRole('progressbar', { name: '订单完成进度 进度安卓' })).toHaveAttribute('aria-valuenow', '67');
  await expect(miniDone.locator('.mo-progress-text')).toHaveText('已完成 2/3 项 · 67%');
  await page.reload();
  await expect(page.locator('.mini-order', { hasText: '进度安卓' }).locator('.mo-progress-text')).toHaveText('已完成 2/3 项 · 67%');
});

test('android mini: price items, bundles and sub-items can be enabled/disabled and disabled ones are excluded from totals and order picker', async ({ page }) => {
  await open(page, 'price.html');
  const mapGroup = page.locator('.group', { hasText: '地图收集' });
  const parentRow = mapGroup.locator('.price-item--parent', { hasText: '四号谷地' });
  await expect(parentRow.locator('[data-sum]')).toHaveText('90');

  // 1) 停用子项「四号谷地·主矿区」(40)：父组合项合计 90 → 50，子项显示已停用
  const mineCheck = page.getByRole('checkbox', { name: '启用子项 四号谷地·主矿区' });
  await expect(mineCheck).toBeChecked();
  await mineCheck.uncheck();
  await expect(page.locator('.toast')).toContainText('已停用');
  await expect(parentRow.locator('[data-sum]')).toHaveText('50');
  const mineRow = page.locator('.sub-item').filter({ has: page.locator('input.sub-name[value="四号谷地·主矿区"]') });
  await expect(mineRow).toHaveClass(/is-disabled/);
  await page.reload();
  await expect(page.locator('.group', { hasText: '地图收集' }).locator('.price-item--parent', { hasText: '四号谷地' }).locator('[data-sum]')).toHaveText('50');
  await expect(page.getByRole('checkbox', { name: '启用子项 四号谷地·主矿区' })).not.toBeChecked();

  // 2) 停用子项不在新建订单的价目选择器中显示
  await page.goto(base + 'order-new.html');
  await page.locator('#open-picker').click();
  await expect(page.locator('.pk-parent[data-parent-id="sihaogudi"]')).toBeVisible();
  await expect(page.locator('.pk-row[data-id="map-mine"]')).toHaveCount(0);
  await expect(page.locator('.pk-row[data-id="map-factory"]')).toHaveCount(1);
  await page.locator('.pk-row[data-id="map-factory"] [data-step="1"]').click();
  await expect(page.locator('#pk-total')).toHaveText('218.00');

  // 3) 停用普通项目「普托」：价目表显示已停用，刷新后保留，订单选择器不显示
  await open(page, 'price.html');
  const hostGroup = page.locator('.group', { hasText: '托管养护' });
  await hostGroup.locator('.group-head').click();
  const putuoCheck = page.getByRole('checkbox', { name: '启用项目 普托' });
  await putuoCheck.uncheck();
  const putuoRow = hostGroup.locator('.price-item', { hasText: '普托' });
  await expect(putuoRow).toHaveClass(/is-disabled/);
  await expect(putuoRow).toContainText('已停用');
  await page.reload();
  await page.locator('.group', { hasText: '托管养护' }).locator('.group-head').click();
  await expect(page.getByRole('checkbox', { name: '启用项目 普托' })).not.toBeChecked();
  await page.goto(base + 'order-new.html');
  await page.locator('#open-picker').click();
  await expect(page.locator('.pk-row', { hasText: '普托' })).toHaveCount(0);
  await expect(page.locator('.pk-row', { hasText: '精托' })).toHaveCount(1);
  await page.locator('#picker-close').click();

  // 4) 停用组合项「四号谷地」：整个组合项不在选择器中显示；重新启用后恢复
  await open(page, 'price.html');
  const sgCheck = page.getByRole('checkbox', { name: '启用组合项 四号谷地' });
  await sgCheck.uncheck();
  await expect(page.locator('.group', { hasText: '地图收集' }).locator('.price-item--parent', { hasText: '四号谷地' })).toHaveClass(/is-disabled/);
  await page.goto(base + 'order-new.html');
  await page.locator('#open-picker').click();
  await expect(page.locator('.pk-parent[data-parent-id="sihaogudi"]')).toHaveCount(0);
  await expect(page.locator('.pk-parent[data-parent-id="wuling"]')).toHaveCount(1);
  await open(page, 'price.html');
  await page.getByRole('checkbox', { name: '启用组合项 四号谷地' }).check();
  await page.goto(base + 'order-new.html');
  await page.locator('#open-picker').click();
  await expect(page.locator('.pk-parent[data-parent-id="sihaogudi"]')).toHaveCount(1);
});

test('android mini: price items support type tags and timed tags (auto disable, move down and fold when expired)', async ({ page }) => {
  await open(page, 'price.html');

  // 1) 普通项目类型标签：普托 → 月卡
  const hostGroup = page.locator('.group', { hasText: '托管养护' });
  await hostGroup.locator('.group-head').click();
  await page.getByRole('button', { name: '编辑项目普托' }).click();
  await expect(page.locator('#pf-tag-category-field')).toBeVisible();
  await expect(page.locator('#pf-tag-timed-field')).toBeVisible();
  await page.locator('#pf-tag-category').fill('月卡');
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toContainText('已更新项目「普托」');
  const putuoRow = hostGroup.locator('.price-item', { hasText: '普托' });
  await expect(putuoRow).toContainText('类型：月卡');

  // 2) 子项类型标签：主线·第一章矿脉 → 日常（子项不显示限时标签）
  const mainList = page.locator('.sub-list[data-parent-id="main"]');
  await mainList.locator('.sub-item').filter({ has: page.locator('input.sub-name[value="主线·第一章矿脉"]') }).getByRole('button', { name: '编辑子项主线·第一章矿脉' }).click();
  await expect(page.locator('#pf-tag-category-field')).toBeVisible();
  await expect(page.locator('#pf-tag-timed-field')).toBeHidden();
  await page.locator('#pf-tag-category').fill('日常');
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toContainText('已更新子项目「主线·第一章矿脉」');
  const childRow = mainList.locator('.sub-item').filter({ has: page.locator('input.sub-name[value="主线·第一章矿脉"]') });
  await expect(childRow).toContainText('类型：日常');

  // 刷新后类型标签保留
  await page.reload();
  await page.locator('.group', { hasText: '托管养护' }).locator('.group-head').click();
  await expect(page.locator('.group', { hasText: '托管养护' }).locator('.price-item', { hasText: '普托' })).toContainText('类型：月卡');

  // 3) 限时标签：给「支线任务」设置 2.5 秒后到期，到期后自动停用、下移并折叠到「已到期项目」
  const expiry = await page.evaluate(() => {
    const d = new Date(Date.now() + 2500);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  });
  const sideRow = page.locator('.group', { hasText: '任务' }).locator('.price-item--parent', { hasText: '支线任务' });
  await sideRow.getByRole('button', { name: '编辑组合项支线任务' }).click();
  await page.locator('#pf-tag-timed').check();
  await expect(page.locator('#pf-tag-expires')).toBeVisible();
  await page.locator('#pf-tag-expires').fill(expiry);
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toContainText('已更新组合项「支线任务」');
  await expect(sideRow).toContainText('限时：');

  // 到期后从默认列表消失，出现「展开已到期项目（1）」折叠条
  await expect(page.locator('.group', { hasText: '任务' }).locator('.price-item--parent', { hasText: '支线任务' })).toHaveCount(0, { timeout: 12000 });
  const expiredToggle = page.locator('.group', { hasText: '任务' }).getByRole('button', { name: '展开已到期项目（1）' });
  await expect(expiredToggle).toBeVisible();
  await expect(expiredToggle).toHaveAttribute('aria-expanded', 'false');
  await expiredToggle.click();
  const revealed = page.locator('.group', { hasText: '任务' }).locator('.price-item--parent', { hasText: '支线任务' });
  await expect(revealed).toBeVisible();
  await expect(revealed).toContainText('已停用');
  await expect(revealed).toContainText('（已到期）');
  await expect(revealed.getByRole('checkbox', { name: '启用组合项 支线任务' })).not.toBeChecked();

  // 4) 订单选择器展示类型标签，且不显示已到期停用的项目
  await page.goto(base + 'order-new.html');
  await page.locator('#open-picker').click();
  await expect(page.locator('.pk-body')).toContainText('类型：月卡');
  await expect(page.locator('.pk-body')).toContainText('类型：日常');
  await expect(page.locator('.pk-parent[data-parent-id="side"]')).toHaveCount(0);
  await expect(page.locator('.pk-parent[data-parent-id="main"]')).toHaveCount(1);
  await page.locator('#picker-close').click();

  // 5) 刷新后已到期项目仍在折叠区中，默认列表不显示
  await open(page, 'price.html');
  await expect(page.locator('.group', { hasText: '任务' }).locator('.price-item--parent', { hasText: '支线任务' })).toHaveCount(0);
  await page.locator('.group', { hasText: '任务' }).getByRole('button', { name: '展开已到期项目（1）' }).click();
  await expect(page.locator('.group', { hasText: '任务' }).locator('.price-item--parent', { hasText: '支线任务' })).toContainText('已停用');
});

test('android mini: order-new price picker can search by item name, group title or sub-item name and keeps selections', async ({ page }) => {
  await open(page, 'order-new.html');
  await page.locator('#open-picker').click();
  const search = page.getByLabel('搜索价目项目');
  await expect(search).toBeVisible();
  const pkBody = page.locator('#pk-body');

  // 按项目名称搜索
  await search.fill('普托');
  await expect(pkBody.locator('.pk-row')).toHaveCount(1);
  await expect(pkBody.locator('.pk-row')).toContainText('普托');
  await expect(pkBody).not.toContainText('精托');
  await expect(pkBody.locator('.pk-group-title')).toHaveText('托管养护');

  // 按分组名称搜索
  await search.fill('地图收集');
  await expect(pkBody.locator('.pk-parent')).toHaveCount(2);
  await expect(pkBody).toContainText('四号谷地');
  await expect(pkBody).toContainText('武陵');
  await expect(pkBody).not.toContainText('托管养护');

  // 按子项名称搜索：只显示命中的子项
  await search.fill('主矿区');
  await expect(pkBody.locator('.pk-parent')).toHaveCount(1);
  await expect(pkBody.locator('.pk-parent[data-parent-id="sihaogudi"]')).toBeVisible();
  await expect(pkBody.locator('.pk-row')).toHaveCount(1);
  await expect(pkBody.locator('.pk-row')).toContainText('四号谷地·主矿区');

  // 无匹配提示
  await search.fill('不存在的项目xyz');
  await expect(pkBody.locator('.pk-row, .pk-parent')).toHaveCount(0);
  await expect(pkBody.locator('.pk-empty')).toContainText('没有匹配「不存在的项目xyz」的项目');

  // 搜索期间已选数量保留：选普托 +1，清空搜索后精托默认 1 份仍在，合计 188 + 68 = 256
  await search.fill('普托');
  await pkBody.locator('.pk-row[data-id="putuo"] [data-step="1"]').click();
  await expect(page.locator('#pk-total')).toHaveText('256.00');
  await search.fill('');
  await expect(pkBody.locator('.pk-row[data-id="putuo"] .num')).toHaveText('1');
  await expect(pkBody.locator('.pk-row[data-id="jingtu"] .num')).toHaveText('1');
  await expect(page.locator('#pk-total')).toHaveText('256.00');
  await page.locator('#pk-confirm').click();
  await expect(page.locator('#f-subtotal')).toHaveText('¥256.00');

  // 重新打开选择器时搜索框自动清空并显示完整列表
  await page.locator('#open-picker').click();
  await expect(search).toHaveValue('');
  await expect(pkBody.locator('.pk-row[data-id="jingtu"]')).toHaveCount(1);
  await expect(pkBody.locator('.pk-parent[data-parent-id="sihaogudi"]')).toHaveCount(1);
});

test('android mini: price items can link other projects with quantity and sub-item selection, and linked prices flow into order picker', async ({ page }) => {
  await open(page, 'price.html');
  const hostGroup = page.locator('.group', { hasText: '托管养护' });
  await hostGroup.locator('.group-head').click();

  // 1) 编辑普托：关联精托（128）——支持搜索关联项目
  await page.getByRole('button', { name: '编辑项目普托' }).click();
  await expect(page.locator('#pf-link-section')).toBeVisible();
  await page.locator('#pf-link-search').fill('精托');
  await expect(page.locator('#pf-link-picker .pf-link-option')).toHaveCount(1);
  await expect(page.locator('#pf-link-picker')).toContainText('托管养护 · 精托');
  await page.locator('#pf-link-search').fill('');
  await page.locator('#pf-link-toggle, [data-role="link-toggle"][data-target-id="jingtu"]').check();
  await expect(page.locator('#pf-link-summary')).toContainText('已关联 1 个项目：精托');
  await expect(page.locator('#pf-link-summary')).toContainText('¥128');
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toContainText('已更新项目「普托」');
  const putuoRow = hostGroup.locator('.price-item', { hasText: '普托' });
  await expect(putuoRow.locator('[data-linked-price]')).toHaveText('128');
  await expect(putuoRow).toContainText('关联：精托');

  // 2) 再关联四号谷地（组合项）并取消其中一个子项：128 + 30 + 20 = 178
  await page.getByRole('button', { name: '编辑项目普托' }).click();
  await page.locator('[data-role="link-toggle"][data-target-id="sihaogudi"]').check();
  await page.locator('[data-role="link-expand"][data-target-id="sihaogudi"]').click();
  const sgChildren = page.locator('.pf-link-option[data-target-id="sihaogudi"] .pf-link-children');
  await expect(sgChildren).toContainText('选择要包含的子项目（已选 3/3）');
  await sgChildren.locator('[data-role="link-child"][data-child-id="map-mine"]').uncheck();
  await expect(sgChildren).toContainText('已选 2/3');
  await expect(page.locator('#pf-link-summary')).toContainText('四号谷地（已选 2/3 子项）');
  await expect(page.locator('#pf-link-summary')).toContainText('¥178');
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toContainText('已更新项目「普托」');
  await expect(putuoRow.locator('[data-linked-price]')).toHaveText('178');
  await expect(putuoRow).toContainText('四号谷地（已选 2/3 子项）');

  // 3) 精托开启“关联时允许设置数量”，普托关联精托数量设为 2：128×2 + 50 = 306
  await page.getByRole('button', { name: '编辑项目精托' }).click();
  await page.locator('#pf-allow-linked-qty').check();
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toContainText('已更新项目「精托」');
  await page.getByRole('button', { name: '编辑项目普托' }).click();
  const qtyInput = page.locator('[data-role="link-qty"][data-target-id="jingtu"]');
  await expect(qtyInput).toHaveValue('1');
  await qtyInput.fill('2');
  await expect(page.locator('#pf-link-summary')).toContainText('精托 ×2');
  await expect(page.locator('#pf-link-summary')).toContainText('¥306');
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toContainText('已更新项目「普托」');
  await expect(putuoRow.locator('[data-linked-price]')).toHaveText('306');

  // 4) 刷新后关联配置保留
  await page.reload();
  await page.locator('.group', { hasText: '托管养护' }).locator('.group-head').click();
  const putuoAfter = page.locator('.group', { hasText: '托管养护' }).locator('.price-item', { hasText: '普托' });
  await expect(putuoAfter.locator('[data-linked-price]')).toHaveText('306');

  // 5) 订单选择器按关联合计价格显示并可下单：默认 188 + 普托 306 = 494
  await page.goto(base + 'order-new.html');
  await page.locator('#open-picker').click();
  await page.getByLabel('搜索价目项目').fill('普托');
  const pkRow = page.locator('.pk-row[data-id="putuo"]');
  await expect(pkRow).toContainText('306.00');
  await expect(pkRow).toContainText('关联合计');
  await pkRow.locator('[data-step="1"]').click();
  await expect(page.locator('#pk-total')).toHaveText('494.00');
  await page.locator('#pk-confirm').click();
  await expect(page.locator('#f-subtotal')).toHaveText('¥494.00');
  await page.locator('#customer').fill('关联安卓');
  await page.locator('#save-btn').click();
  await expect(page.locator('.toast')).toContainText('订单已保存为待完成');
  await page.waitForURL(/orders\.html$/);
  await page.locator('.order-card', { hasText: '关联安卓' }).locator('.oc-link').click();
  await expect(page.locator('.line-item', { hasText: '普托' })).toContainText('306.00');
  await expect(page.locator('.sum-row--total')).toContainText('¥494.00');
});

test('android mini: PC sync code preserves linked projects, type tags and disabled items when imported', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const PC = 'http://127.0.0.1:4180';
  const pcCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
  const pc = await pcCtx.newPage();
  try {
    await pc.goto(PC + '/#/price');
    const hostCard = pc.locator('.group-card', { hasText: '托管' });
    // 精托：类型标签 月卡
    await hostCard.locator('.price-item-row', { hasText: '精托' }).getByRole('button', { name: '编辑项目' }).click();
    let modal = pc.locator('.modal-card');
    await modal.locator('#item-price').fill('128');
    await modal.getByLabel('类型标签').fill('月卡');
    await modal.getByRole('button', { name: '保存' }).click();
    await expect(modal).toBeHidden();
    // 普托：关联 精托
    await hostCard.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '编辑项目' }).click();
    modal = pc.locator('.modal-card');
    await modal.getByTestId('item-link-options').locator('.item-link-option', { hasText: '托管 · 精托' }).locator('.item-link-option-main input[type=checkbox]').check();
    await modal.getByRole('button', { name: '保存' }).click();
    await expect(modal).toBeHidden();
    // 展开普托：在关联项目行设置本次关联的自定义价格 88 / 套（不改精托本身）
    await hostCard.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '展开子项 普托' }).click();
    const pcLinkedRow = hostCard.locator('.price-linked-target-row', { hasText: '精托' });
    await pcLinkedRow.getByRole('button', { name: '关联设置' }).click();
    modal = pc.locator('.modal-card');
    await modal.getByRole('button', { name: '自定义价格' }).click();
    await modal.locator('#link-override-price').fill('88');
    await modal.getByRole('button', { name: '自定义单位' }).click();
    await modal.locator('#link-override-unit').fill('套');
    await modal.getByRole('button', { name: '保存' }).click();
    await expect(modal).toBeHidden();
    await expect(hostCard.locator('.price-item-row:not(.child-row)').filter({ has: pc.locator('.price-item-name', { hasText: /^精托$/ }) }).locator('.price-item-price')).toContainText('¥128.00 / 月');
    // 全托：停用
    await hostCard.locator('.price-item-row', { hasText: '全托' }).getByRole('switch', { name: '启用项目 全托' }).click();
    await expect(hostCard.locator('.price-item-row', { hasText: '全托' })).toContainText('已停用');

    // 生成浏览器端同步码
    await pc.goto(PC + '/#/backup');
    await expect(pc.getByTestId('sync-panel')).toBeVisible();
    await pc.getByTestId('sync-provider').selectOption('manual');
    await pc.getByTestId('sync-code-generate').click();
    const pcCode = await pc.getByTestId('sync-code').inputValue();
    expect(pcCode).toContain('月卡');

    // 安卓端清空后导入同步码
    await open(page, 'settings.html');
    await page.evaluate(() => localStorage.clear());
    await open(page, 'settings.html');
    await page.locator('#sync-provider').selectOption('manual');
    await page.locator('#sync-code-input').fill(pcCode);
    await page.locator('#sync-code-import').click();
    await expect(page.locator('.toast')).toContainText('已导入浏览器同步码数据');
    await page.waitForTimeout(1000);

    await open(page, 'price.html');
    const hostGroup = page.locator('.group', { hasText: '托管' });
    await hostGroup.locator('.group-head').click();
    const putuoRow = hostGroup.locator('.price-item', { hasText: '普托' });
    await expect(putuoRow.locator('[data-linked-price]')).toHaveText('88');
    await expect(putuoRow).toContainText('关联：精托');
    await expect(putuoRow).toContainText('自定义价 ¥88 / 套');
    const jingtuRowAfterSync = hostGroup.locator('.price-item').filter({ has: page.locator('.pi-name', { hasText: '精托' }) });
    await expect(jingtuRowAfterSync).toContainText('类型：月卡');
    await expect(jingtuRowAfterSync).toContainText('¥128');
    await expect(jingtuRowAfterSync).not.toContainText('自定义');
    const quantuoRow = hostGroup.locator('.price-item', { hasText: '全托' });
    await expect(quantuoRow).toContainText('已停用');
    await expect(quantuoRow.locator('.price-enable-check')).not.toBeChecked();

    // 安卓订单选择器按关联合计价格显示，停用项目不显示
    await page.goto(base + 'order-new.html');
    await page.locator('#open-picker').click();
    await page.getByLabel('搜索价目项目').fill('普托');
    await expect(page.locator('.pk-row[data-id]', { hasText: '普托' })).toContainText('88.00');
    await expect(page.locator('.pk-row[data-id]', { hasText: '普托' })).toContainText('/ 套');
    await expect(page.locator('.pk-row[data-id]', { hasText: '普托' })).toContainText('关联合计');
    await page.getByLabel('搜索价目项目').fill('全托');
    await expect(page.locator('.pk-body')).toContainText('没有匹配');
  } finally {
    await pcCtx.close();
  }
});

test('android mini: perf — collapsing/expanding and quantity steppers update in place without rebuilding the list, and price edits persist', async ({ page }) => {
  // 1) 价目表折叠/展开不重建整个列表（DOM 标记保留）
  await open(page, 'price.html');
  await page.locator('.group .group-body').first().evaluate((el) => { (el as HTMLElement).dataset.marker = 'keep-group'; });
  const firstGroupHead = page.locator('.group .group-head').first();
  const firstGroup = page.locator('.group').first();
  const wasCollapsed = await firstGroup.evaluate((el) => el.classList.contains('is-collapsed'));
  await firstGroupHead.click();
  if (wasCollapsed) await expect(firstGroup).not.toHaveClass(/is-collapsed/);
  else await expect(firstGroup).toHaveClass(/is-collapsed/);
  await firstGroupHead.click();
  if (wasCollapsed) await expect(firstGroup).toHaveClass(/is-collapsed/);
  else await expect(firstGroup).not.toHaveClass(/is-collapsed/);
  await expect(page.locator('.group .group-body').first()).toHaveAttribute('data-marker', 'keep-group');

  await page.locator('.sub-list').first().evaluate((el) => { (el as HTMLElement).dataset.marker = 'keep-subs'; });
  const parentToggle = page.locator('.price-item--parent').first().locator('.pi-toggle');
  await parentToggle.click();
  await expect(page.locator('.sub-list').first()).toBeHidden();
  await parentToggle.click();
  await expect(page.locator('.sub-list').first()).toBeVisible();
  await expect(page.locator('.sub-list').first()).toHaveAttribute('data-marker', 'keep-subs');

  // 2) 子项价格连续输入只刷新价格文字，不重建 DOM；刷新后数据保留（防抖保存 + 页面隐藏时落盘）
  const priceInput = page.locator('.sub-list').first().locator('.sub-price').first();
  await priceInput.evaluate((el) => { (el as HTMLElement).dataset.marker = 'keep-input'; });
  await priceInput.fill('55');
  await expect(page.locator('.price-item--parent').first().locator('[data-sum]')).toHaveText('105');
  await expect(priceInput).toHaveAttribute('data-marker', 'keep-input');
  await page.reload();
  await expect(page.locator('.sub-list').first().locator('.sub-price').first()).toHaveValue('55');

  // 3) 新建订单数量步进器原地更新，不重建已选列表（DOM 标记保留）
  await page.goto(base + 'order-new.html');
  const jingtuRow = page.locator('.pick-item[data-id="jingtu"]');
  await jingtuRow.evaluate((el) => { (el as HTMLElement).dataset.marker = 'keep-row'; });
  await jingtuRow.locator('[data-step="1"]').click();
  await expect(jingtuRow).toHaveAttribute('data-marker', 'keep-row');
  await expect(jingtuRow.locator('.stepper .num')).toHaveText('2');
  await expect(page.locator('#f-subtotal')).toHaveText('¥316.00');
  await jingtuRow.locator('[data-step="-1"]').click();
  await expect(jingtuRow).toHaveAttribute('data-marker', 'keep-row');
  await expect(jingtuRow.locator('.stepper .num')).toHaveText('1');
  await expect(page.locator('#f-subtotal')).toHaveText('¥188.00');
});

test('android mini: linked project custom price / unit / quantity stay local to the link, show total price without unit after quantity is set, and never change the target project', async ({ page }) => {
  await open(page, 'price.html');
  const hostGroup = page.locator('.group', { hasText: '托管养护' });
  await hostGroup.locator('.group-head').click();

  // 精托开启“关联时允许设置数量”
  await page.getByRole('button', { name: '编辑项目精托' }).click();
  await page.locator('#pf-allow-linked-qty').check();
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toContainText('已更新项目「精托」');

  // 编辑普托：关联精托，自定义单价 88、自定义单位 套、数量 2（合计 176）
  await page.getByRole('button', { name: '编辑项目普托' }).click();
  await page.locator('[data-role="link-toggle"][data-target-id="jingtu"]').check();
  const priceInput = page.getByLabel('关联 精托 自定义单价');
  await expect(priceInput).toHaveAttribute('placeholder', '跟随 ¥128');
  await priceInput.fill('88');
  const followUnit = page.getByLabel('关联 精托 跟随单位');
  await expect(followUnit).toBeChecked();
  await expect(page.getByLabel('关联 精托 自定义单位')).toHaveCount(0);
  await followUnit.uncheck();
  await page.getByLabel('关联 精托 自定义单位').fill('套');
  await page.locator('[data-role="link-qty"][data-target-id="jingtu"]').fill('2');
  await expect(page.locator('#pf-link-summary')).toContainText('精托 ×2');
  await expect(page.locator('#pf-link-summary')).toContainText('¥176');
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toContainText('已更新项目「普托」');

  // 普托（关联方）展示总价 176，不再在总价后附加单位；精托在分组中的 128 / 月 保持不变
  const putuoRow = hostGroup.locator('.price-item', { hasText: '普托' });
  await expect(putuoRow.locator('[data-linked-price]')).toHaveText('176');
  await expect(putuoRow.locator('.pi-price')).not.toContainText('套');
  await expect(putuoRow).toContainText('自定义价 ¥88 / 套');
  const jingtuRow = hostGroup.locator('.price-item').filter({ has: page.locator('.pi-name', { hasText: '精托' }) });
  await expect(jingtuRow.locator('.pi-price')).toContainText('¥128');
  await expect(jingtuRow.locator('.unit-input')).toHaveValue('月');
  await expect(jingtuRow).not.toContainText('自定义');

  // 刷新后仍保留；再次打开编辑弹窗回显自定义设置
  await page.reload();
  await page.locator('.group', { hasText: '托管养护' }).locator('.group-head').click();
  await expect(page.locator('.group', { hasText: '托管养护' }).locator('.price-item', { hasText: '普托' }).locator('[data-linked-price]')).toHaveText('176');
  await page.getByRole('button', { name: '编辑项目普托' }).click();
  await expect(page.getByLabel('关联 精托 自定义单价')).toHaveValue('88');
  await expect(page.getByLabel('关联 精托 跟随单位')).not.toBeChecked();
  await expect(page.getByLabel('关联 精托 自定义单位')).toHaveValue('套');
  await expect(page.locator('[data-role="link-qty"][data-target-id="jingtu"]')).toHaveValue('2');
  await page.locator('[data-pf-cancel]').click();

  // 订单选择器：数量 2 时展示总价 176.00，不带单位；加入订单按 88 × 2 计算
  await page.goto(base + 'order-new.html');
  await page.locator('#open-picker').click();
  await page.getByLabel('搜索价目项目').fill('普托');
  const pkPutuo = page.locator('.pk-row[data-id="putuo"]');
  await expect(pkPutuo).toContainText('176.00');
  await expect(pkPutuo).not.toContainText('/ 套');
  await pkPutuo.locator('[data-step="1"]').click();
  await expect(page.locator('#pk-total')).toHaveText('364.00');
  await page.locator('#pk-confirm').click();
  await expect(page.locator('#f-subtotal')).toHaveText('¥364.00');
  await page.locator('#customer').fill('关联改价安卓');
  await page.locator('#save-btn').click();
  await expect(page.locator('.toast')).toContainText('订单已保存为待完成');
  await page.waitForURL(/orders\.html$/);
  await page.locator('.order-card', { hasText: '关联改价安卓' }).locator('.oc-link').click();
  const line = page.locator('.line-item', { hasText: '普托' });
  // 安卓端关联项目按关联合计后的总价作为订单明细单价（88 × 2 = 176）
  await expect(line).toContainText('单价 ¥176.00');
  await expect(line).toContainText('× 1 套');
  await expect(line).toContainText('176.00');

  // 删除本次关联的单位（取消跟随单位并留空）且数量改回 1：只显示 ¥88，不带单位；精托仍为 128 / 月
  await open(page, 'price.html');
  await page.locator('.group', { hasText: '托管养护' }).locator('.group-head').click();
  await page.getByRole('button', { name: '编辑项目普托' }).click();
  await page.locator('[data-role="link-qty"][data-target-id="jingtu"]').fill('1');
  await page.getByLabel('关联 精托 自定义单位').fill('');
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toContainText('已更新项目「普托」');
  const putuoNoUnit = page.locator('.group', { hasText: '托管养护' }).locator('.price-item', { hasText: '普托' });
  await expect(putuoNoUnit.locator('[data-linked-price]')).toHaveText('88');
  await expect(putuoNoUnit.locator('.pi-price')).not.toContainText('/');
  await expect(putuoNoUnit).toContainText('自定义价 ¥88');
  await expect(putuoNoUnit).not.toContainText('自定义价 ¥88 /');
  const jingtuAgain = page.locator('.group', { hasText: '托管养护' }).locator('.price-item').filter({ has: page.locator('.pi-name', { hasText: '精托' }) });
  await expect(jingtuAgain.locator('.pi-price')).toContainText('¥128');
  await expect(jingtuAgain.locator('.unit-input')).toHaveValue('月');

  // 清空自定义单价并恢复跟随单位后，回到跟随精托 128 / 月
  await page.getByRole('button', { name: '编辑项目普托' }).click();
  await page.getByLabel('关联 精托 自定义单价').fill('');
  await page.getByLabel('关联 精托 跟随单位').check();
  await page.locator('[data-pf-ok]').click();
  await expect(page.locator('.toast')).toContainText('已更新项目「普托」');
  const putuoReset = page.locator('.group', { hasText: '托管养护' }).locator('.price-item', { hasText: '普托' });
  await expect(putuoReset.locator('[data-linked-price]')).toHaveText('128');
  await expect(putuoReset.locator('.pi-price')).toContainText('月');
  await expect(putuoReset).not.toContainText('自定义');
});
test('android mini: home pending orders show the customer account for quick login and hide it when empty', async ({ page }) => {
  await open(page, 'order-new.html');
  await page.locator('#customer').fill('登号安卓');
  await page.locator('#account').fill('acc_android_7788');
  await page.locator('#password').fill('pwd_android_secret');
  await page.locator('#save-btn').click();
  await expect(page.locator('.toast')).toContainText('订单已保存为待完成');
  await page.waitForURL(/orders\.html$/);

  await open(page, 'home.html');
  const mini = page.locator('.mini-order', { hasText: '登号安卓' });
  await expect(mini).toBeVisible();
  const account = mini.locator('.mo-account');
  await expect(account).toHaveText('账号：acc_android_7788');
  await expect(mini).not.toContainText('pwd_android_secret');

  // 刷新后仍显示
  await page.reload();
  await expect(page.locator('.mini-order', { hasText: '登号安卓' }).locator('.mo-account')).toHaveText('账号：acc_android_7788');

  // 新建不填账号的订单：首页不显示账号标签
  await open(page, 'order-new.html');
  await page.locator('#customer').fill('无账号安卓');
  await page.locator('#save-btn').click();
  await expect(page.locator('.toast')).toContainText('订单已保存为待完成');
  await open(page, 'home.html');
  await expect(page.locator('.mini-order', { hasText: '无账号安卓' }).locator('.mo-account')).toHaveCount(0);
  await expect(page.locator('.mini-order', { hasText: '登号安卓' }).locator('.mo-account')).toHaveText('账号：acc_android_7788');
});

test('android mini: home pending orders expand to confirm each item and each hosting day directly', async ({ page }) => {
  await open(page, 'home.html');
  const mini = page.locator('.mini-order[data-order-id="wf"]');
  await expect(mini).toBeVisible();
  const expandBtn = mini.locator('[data-home-expand="wf"]');
  await expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
  await expect(mini.locator('.mo-expand-panel')).toHaveCount(0);

  // 下拉展开确认面板
  await expandBtn.click();
  await expect(mini.locator('.mo-expand-panel')).toBeVisible();
  await expect(mini.locator('[data-home-expand="wf"]')).toHaveAttribute('aria-expanded', 'true');
  await expect(mini.locator('.mo-expand-panel')).toContainText('代肝项目情况');
  await expect(mini.locator('.mo-expand-panel')).toContainText('每日托管确认');

  // 1) 直接勾选代肝项目，进度条实时更新
  const jingtuo = () => mini.getByRole('checkbox', { name: '确认完成 精托' });
  const mainTask = () => mini.getByRole('checkbox', { name: '确认完成 主线任务' });
  await expect(jingtuo()).toHaveAttribute('aria-checked', 'false');
  await expect(mainTask()).toHaveAttribute('aria-checked', 'false');
  await jingtuo().click();
  await expect(page.locator('.toast')).toContainText('已确认完成「精托」');
  await expect(jingtuo()).toHaveAttribute('aria-checked', 'true');
  await expect(mini.locator('.mo-progress-text')).toHaveText('已完成 1/2 项 · 50%');
  await mainTask().click();
  await expect(mini.locator('.mo-progress-text')).toHaveText('已完成 2/2 项 · 100%');
  await mainTask().click();
  await expect(page.locator('.toast')).toContainText('已取消完成「主线任务」');
  await expect(mini.locator('.mo-progress-text')).toHaveText('已完成 1/2 项 · 50%');

  // 2) 每日托管：列出 30 天，今天（第 1 天）可勾选，未来日期禁用
  const today = await page.evaluate(() => (window as any).DaiganData.todayKey());
  const tomorrow = await page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  });
  const dayList = () => mini.getByTestId('home-hosting-check-list');
  await expect(dayList().locator('.mo-check-day')).toHaveCount(30);
  await expect(mini.locator('.mo-expand-panel')).toContainText('已确认 0/30 天');
  await expect(dayList().locator(`[data-date="${today}"]`)).toContainText('今日');
  await expect(dayList().locator(`[data-date="${tomorrow}"]`)).toBeDisabled();
  await expect(dayList().locator(`[data-date="${tomorrow}"]`)).toContainText('未到日期');
  await dayList().locator(`[data-date="${today}"]`).click();
  await expect(page.locator('.toast')).toContainText('托管已完成确认');
  await expect(dayList().locator(`[data-date="${today}"]`)).toHaveAttribute('aria-checked', 'true');
  await expect(mini.locator('.mo-expand-panel')).toContainText('已确认 1/30 天');

  // 3) 刷新后确认状态保留，再次展开可看到；取消并重新确认托管日
  await page.reload();
  const miniAfter = page.locator('.mini-order[data-order-id="wf"]');
  await expect(miniAfter.locator('.mo-expand-panel')).toHaveCount(0);
  await miniAfter.locator('[data-home-expand="wf"]').click();
  await expect(miniAfter.getByRole('checkbox', { name: '确认完成 精托' })).toHaveAttribute('aria-checked', 'true');
  await expect(miniAfter.getByTestId('home-hosting-check-list').locator(`[data-date="${today}"]`)).toHaveAttribute('aria-checked', 'true');
  await miniAfter.getByTestId('home-hosting-check-list').locator(`[data-date="${today}"]`).click();
  await expect(page.locator('.toast')).toContainText('已取消');
  await expect(miniAfter.getByTestId('home-hosting-check-list').locator(`[data-date="${today}"]`)).toHaveAttribute('aria-checked', 'false');
  await expect(miniAfter.locator('.mo-expand-panel')).toContainText('已确认 0/30 天');
  await miniAfter.getByTestId('home-hosting-check-list').locator(`[data-date="${today}"]`).click();
  await expect(miniAfter.getByTestId('home-hosting-check-list').locator(`[data-date="${today}"]`)).toHaveAttribute('aria-checked', 'true');

  // 4) 收起面板
  await miniAfter.locator('[data-home-expand="wf"]').click();
  await expect(miniAfter.locator('.mo-expand-panel')).toHaveCount(0);
  await expect(miniAfter.locator('[data-home-expand="wf"]')).toHaveAttribute('aria-expanded', 'false');

  // 5) 订单详情页同步显示首页里的确认结果
  await page.goto(base + 'order-detail.html?id=wf');
  await expect(page.locator('[data-testid="order-progress"]')).toContainText('已完成 1 / 2 项');
  await expect(page.getByRole('checkbox', { name: '确认完成 精托' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[data-testid="hosting-daily"]')).toContainText('已确认 1 天');
  await expect(page.locator('[data-testid="hosting-today"]')).toContainText('已确认完成');
});
