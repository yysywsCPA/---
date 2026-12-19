import { test, expect } from '@playwright/test';

test('perf: routes are code-split and page chunks load on demand', async ({ page }) => {
  const requested: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (/\.js(\?|$)/.test(url)) requested.push(url);
  });

  await page.goto('/#/home');
  await expect(page.locator('[data-testid="home-page"]')).toBeVisible();
  // 只加载首屏与首页 chunk，不提前下载价目表 / 消息页代码
  expect(requested.some((u) => /HomePage-/.test(u))).toBe(true);
  expect(requested.some((u) => /PricePage-/.test(u))).toBe(false);
  expect(requested.some((u) => /MessagesPage-/.test(u))).toBe(false);

  // 进入价目表时才按需加载价目表 chunk
  await page.locator('.nav-item', { hasText: '价目表管理' }).click();
  await expect(page.locator('.page-title')).toHaveText('价目表管理');
  expect(requested.some((u) => /PricePage-/.test(u))).toBe(true);
  expect(requested.some((u) => /MessagesPage-/.test(u))).toBe(false);

  // 其他懒加载页面同样可用
  await page.locator('.nav-item', { hasText: '消息聚合' }).click();
  await expect(page.locator('.page-title')).toHaveText('消息聚合');
  expect(requested.some((u) => /MessagesPage-/.test(u))).toBe(true);
  await page.locator('.nav-item', { hasText: '代肝订单' }).click();
  await expect(page.locator('.page-title')).toHaveText('代肝订单');
  await page.locator('.nav-item', { hasText: '数据备份' }).click();
  await expect(page.locator('.page-title')).toHaveText('数据备份');
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('.page-title')).toHaveText('新建订单');
});

test('perf: content cards use lightweight translucent surfaces without per-card backdrop blur', async ({ page }) => {
  await page.goto('/#/home');
  await expect(page.locator('[data-testid="home-page"]')).toBeVisible();

  // 背景改为静态径向渐变，不再渲染大面积 blur 光斑层
  await expect(page.locator('.bg-blob')).toHaveCount(0);
  const bgImage = await page.locator('.app-bg').evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(bgImage).toContain('radial-gradient');

  // 内容卡片保留半透明玻璃质感，但不再逐张做 backdrop-filter
  const cardStyle = await page.locator('.glass-card').first().evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      bg: cs.backgroundColor,
      backdrop: cs.backdropFilter || (cs as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter,
    };
  });
  expect(cardStyle.bg).toMatch(/^rgba\(/);
  expect(cardStyle.backdrop).toBe('none');

  // 固定侧栏 / 顶栏保留单一轻量模糊层
  const sidebarBlur = await page.locator('.sidebar').evaluate((el) => getComputedStyle(el).backdropFilter);
  expect(sidebarBlur).toContain('blur(');
  const topbarBlur = await page.locator('.topbar').evaluate((el) => getComputedStyle(el).backdropFilter);
  expect(topbarBlur).toContain('blur(');
});
