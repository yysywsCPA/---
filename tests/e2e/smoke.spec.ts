import { test, expect, chromium } from '@playwright/test';
import { addManualMessage, confirmDialogAction } from './helpers';

test('smoke: app boots, renders five nav entries and survives reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await expect(page.locator('.topbar-title')).toHaveText('首页');
  for (const label of ['首页', '消息聚合', '代肝订单', '价目表管理', '数据备份']) {
    await expect(page.locator('.nav-item', { hasText: label })).toBeVisible();
  }
  await expect(page.getByTestId('home-messages')).toBeVisible();
  await expect(page.getByTestId('home-tasks')).toBeVisible();
  await expect(page.locator('.save-indicator')).toContainText('已保存到本机');
  await page.reload();
  await expect(page.locator('.topbar-title')).toHaveText('首页');
  expect(errors).toEqual([]);
});

test('persistence: message survives reload and a newly opened page', async ({ page, context }) => {
  await page.goto('/');
  await addManualMessage(page, { title: '持久化测试消息', content: '刷新和重新打开后仍在' });
  await expect(page.getByTestId('home-messages')).toContainText('持久化测试消息');
  await page.reload();
  await expect(page.getByTestId('home-messages')).toContainText('持久化测试消息');
  const page2 = await context.newPage();
  await page2.goto('/');
  await expect(page2.getByTestId('home-messages')).toContainText('持久化测试消息');
  await page2.close();
});

test('save failure shows topbar error and retry recovers', async ({ page }) => {
  await page.addInitScript(() => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'gongzuo-shenghuo-app:v1' && (window as unknown as { __FAIL_SAVE?: boolean }).__FAIL_SAVE) {
        throw new DOMException('quota exceeded', 'QuotaExceededError');
      }
      return orig.call(this, key, value);
    };
  });
  await page.goto('/');
  await page.evaluate(() => {
    (window as unknown as { __FAIL_SAVE?: boolean }).__FAIL_SAVE = true;
  });
  await addManualMessage(page, { title: '保存失败消息', content: '会先保存失败，再重试成功' });
  const indicator = page.locator('.save-indicator');
  await expect(indicator).toHaveClass(/save-error/);
  await expect(indicator).toContainText('保存失败');
  await page.evaluate(() => {
    (window as unknown as { __FAIL_SAVE?: boolean }).__FAIL_SAVE = false;
  });
  await indicator.click();
  await expect(page.locator('.save-indicator.save-ok')).toContainText('已保存到本机');
  await page.reload();
  await expect(page.getByTestId('home-messages')).toContainText('保存失败消息');
});

test('liquid glass CSS has blur and opaque web-panel fallback', async ({ page }) => {
  await page.goto('/');
  const css = await page.evaluate(async () => {
    const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'));
    const texts = await Promise.all(links.map((l) => fetch(l.href).then((r) => r.text())));
    return texts.join('\n');
  });
  expect(css).toContain('backdrop-filter');
  expect(css).toContain('@supports not');
  const webPanelRules = Array.from(css.matchAll(/\.web-panel\{[^}]*\}/g)).map((m) => m[0]);
  expect(webPanelRules.length).toBeGreaterThan(0);
  // the base panel rule must be solid white and must not use backdrop-filter
  expect(webPanelRules.some((rule) => /background:#fff/.test(rule) && !rule.includes('backdrop-filter'))).toBe(true);
});

test('navigation switches highlight and title', async ({ page }) => {
  await page.goto('/');
  const entries: Array<[string, string]> = [
    ['消息聚合', '消息聚合'],
    ['代肝订单', '代肝订单'],
    ['价目表管理', '价目表管理'],
    ['数据备份', '数据备份'],
    ['首页', '首页'],
  ];
  for (const [nav, title] of entries) {
    await page.locator('.nav-item', { hasText: nav }).click();
    await expect(page.locator('.topbar-title')).toHaveText(title);
    await expect(page.locator('.nav-item.active')).toContainText(nav);
  }
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('新建订单');
  await expect(page.locator('.nav-item.active')).toContainText('代肝订单');
});

test('corrupt local data shows recovery screen, preserves raw data and resets with confirmation', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('__seeded_corrupt')) {
      localStorage.setItem('gongzuo-shenghuo-app:v1', '{broken-json');
      sessionStorage.setItem('__seeded_corrupt', '1');
    }
  });
  await page.goto('/');
  const screen = page.locator('.recovery-screen');
  await expect(screen).toBeVisible();
  await expect(screen).toContainText('本地数据读取失败');
  await expect(screen).toContainText('没有自动写入新数据');
  // raw corrupt data is still untouched in localStorage
  expect(await page.evaluate(() => localStorage.getItem('gongzuo-shenghuo-app:v1'))).toBe('{broken-json');

  await screen.getByRole('button', { name: '下载损坏数据副本' }).click();
  await screen.getByRole('button', { name: '重置为初始数据' }).click();
  await expect(page.locator('.confirm-card')).toContainText('覆盖');
  await page.locator('.confirm-card').getByRole('button', { name: '取消' }).click();
  await expect(screen).toBeVisible();

  await screen.getByRole('button', { name: '重置为初始数据' }).click();
  await confirmDialogAction(page, '确认重置');
  await expect(page.locator('.topbar-title')).toHaveText('首页');
  await expect(page.getByTestId('home-messages')).toBeVisible();
  await expect(page.locator('.game-item')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.topbar-title')).toHaveText('首页');
  await expect(page.locator('.nav-item', { hasText: '价目表管理' })).toBeVisible();
});

test('keyboard: modal focuses first field and Esc closes modal and drawer', async ({ page }) => {
  await page.goto('/');
  await page.locator('.topbar').getByRole('button', { name: '手动录入消息' }).click();
  await expect(page.locator('.modal-card')).toBeVisible();
  await expect(page.locator('#msg-platform')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.modal-card')).toHaveCount(0);

  await page.locator('.nav-item', { hasText: '消息聚合' }).click();
  await page.locator('.page-head').getByRole('button', { name: '管理平台' }).click();
  await expect(page.locator('.drawer')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.drawer')).toHaveCount(0);
});

test('data survives closing and reopening the browser with the same persistent profile', async ({ browserName }, testInfo) => {
  void browserName;
  const dir = testInfo.outputPath('user-data');
  const launch = () =>
    chromium.launchPersistentContext(dir, {
      channel: process.env.PW_CHANNEL || 'chrome',
      viewport: { width: 1440, height: 900 },
      locale: 'zh-CN',
    });
  let context = await launch();
  let page = context.pages()[0] ?? (await context.newPage());
  await page.goto('http://127.0.0.1:4180/');
  await addManualMessage(page, { title: '重开浏览器测试', content: '关闭浏览器后数据仍在' });
  await expect(page.getByTestId('home-messages')).toContainText('重开浏览器测试');
  await context.close();

  context = await launch();
  page = context.pages()[0] ?? (await context.newPage());
  await page.goto('http://127.0.0.1:4180/');
  await expect(page.getByTestId('home-messages')).toContainText('重开浏览器测试');
  await expect(page.getByTestId('home-messages')).toContainText('关闭浏览器后数据仍在');
  await context.close();
});
