import { test, expect, type Page } from '@playwright/test';
import { createFreeOrder } from './helpers';

async function injectManyPendingOrders(page: Page, count: number) {
  await page.evaluate((n) => {
    const key = 'gongzuo-shenghuo-app:v1';
    const envelope = JSON.parse(localStorage.getItem(key) || '{}');
    const data = envelope.data;
    const baseOrder = data.orders[0];
    const now = Date.now();
    for (let i = 2; i <= n; i += 1) {
      data.orders.push({
        ...baseOrder,
        id: `layout-order-${i}`,
        customerName: `布局客户 ${i}`,
        orderedAt: new Date(now - i * 60_000).toISOString(),
        createdAt: new Date(now).toISOString(),
        updatedAt: new Date(now).toISOString(),
        status: 'pending',
        completedAt: null,
      });
    }
    localStorage.setItem(key, JSON.stringify(envelope));
  }, count);
}

test.use({ viewport: { width: 1440, height: 900 } });

test('home layout: pending tasks get the main area height, revenue sits in a side column and everything fits one screen', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.topbar-title')).toHaveText('首页');
  await createFreeOrder(page, '布局客户 1');
  await page.locator('.nav-item', { hasText: '首页' }).click();
  await injectManyPendingOrders(page, 14);
  await page.reload();
  await expect(page.locator('.home-task-row')).toHaveCount(14);

  const layout = await page.evaluate(() => {
    const tasks = document.querySelector<HTMLElement>('[data-testid="home-tasks"]')!;
    const list = document.querySelector<HTMLElement>('[data-testid="home-tasks-scroll"]')!;
    const revenue = document.querySelector<HTMLElement>('[data-testid="home-revenue"]')!;
    const home = document.querySelector<HTMLElement>('[data-testid="home-page"]')!;
    const firstRow = document.querySelector<HTMLElement>('.home-task-row')!;
    const t = tasks.getBoundingClientRect();
    const r = revenue.getBoundingClientRect();
    const h = home.getBoundingClientRect();
    return {
      innerHeight: window.innerHeight,
      docScrollHeight: document.documentElement.scrollHeight,
      homeBottom: h.bottom,
      tasksHeight: t.height,
      tasksWidth: t.width,
      tasksRight: t.right,
      tasksTop: t.top,
      listClientHeight: list.clientHeight,
      listScrollHeight: list.scrollHeight,
      revenueHeight: r.height,
      revenueWidth: r.width,
      revenueLeft: r.left,
      revenueTop: r.top,
      revenueBottom: r.bottom,
      rowHeight: firstRow.getBoundingClientRect().height,
      revenueOverflowY: getComputedStyle(revenue).overflowY,
    };
  });

  // 待完成任务卡片占据主区主要面积，显著高于旧版约 240px 的列表高度
  expect(layout.tasksHeight).toBeGreaterThanOrEqual(440);
  expect(layout.listClientHeight).toBeGreaterThanOrEqual(360);
  expect(layout.listScrollHeight).toBeGreaterThan(layout.listClientHeight);
  // 每日收入位于右侧同一行，高度与待完成任务一致并受视口限制
  expect(layout.revenueLeft).toBeGreaterThanOrEqual(layout.tasksRight - 1);
  expect(Math.abs(layout.revenueTop - layout.tasksTop)).toBeLessThanOrEqual(2);
  expect(layout.revenueHeight).toBeGreaterThanOrEqual(400);
  expect(layout.revenueWidth).toBeGreaterThan(320);
  expect(layout.tasksWidth).toBeGreaterThan(layout.revenueWidth);
  expect(['auto', 'scroll']).toContain(layout.revenueOverflowY);
  // 整页仍保持一屏内，无页面级纵向滚动
  expect(layout.docScrollHeight).toBeLessThanOrEqual(layout.innerHeight + 1);
  expect(layout.homeBottom).toBeLessThanOrEqual(layout.innerHeight + 1);
  expect(layout.revenueBottom).toBeLessThanOrEqual(layout.innerHeight + 1);
  // 任务行更紧凑：一屏内可显示多行
  expect(layout.rowHeight).toBeLessThanOrEqual(96);
  expect(layout.listClientHeight / layout.rowHeight).toBeGreaterThanOrEqual(4);
});

test('home layout: compact hosting reminder strip leaves most height to pending tasks and recent orders remain easy to read', async ({ page }) => {
  await page.goto('/#/orders/new');
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill('托管布局客户');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  await expect(picker).toBeVisible();
  await picker.locator('.picker-item', { hasText: '普托' }).locator('input[type=checkbox]').check();
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await page.locator('.nav-item', { hasText: '首页' }).click();

  const reminders = page.getByTestId('home-hosting-reminders');
  await expect(reminders).toBeVisible();
  await expect(reminders).toContainText('今日托管提醒');
  await expect(reminders).toContainText('托管布局客户');
  // 托管提醒列表高度有上限，不会挤占待完成任务
  const reminderListHeight = await reminders.locator('.hosting-reminder-list').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { maxHeight: parseFloat(cs.maxHeight), overflowY: cs.overflowY };
  });
  expect(reminderListHeight.maxHeight).toBeLessThanOrEqual(120);
  expect(['auto', 'scroll']).toContain(reminderListHeight.overflowY);

  // 迷你视口 1280x800 下仍保持左右布局并一屏展示
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(150);
  const layout = await page.evaluate(() => {
    const tasks = document.querySelector<HTMLElement>('[data-testid="home-tasks"]')!.getBoundingClientRect();
    const list = document.querySelector<HTMLElement>('[data-testid="home-tasks-scroll"]')!;
    const revenue = document.querySelector<HTMLElement>('[data-testid="home-revenue"]')!.getBoundingClientRect();
    const remindersEl = document.querySelector<HTMLElement>('[data-testid="home-hosting-reminders"]')!.getBoundingClientRect();
    return {
      innerHeight: window.innerHeight,
      docScrollHeight: document.documentElement.scrollHeight,
      tasksHeight: tasks.height,
      tasksRight: tasks.right,
      listHeight: list.clientHeight,
      revenueLeft: revenue.left,
      revenueBottom: revenue.bottom,
      remindersHeight: remindersEl.height,
    };
  });
  expect(layout.remindersHeight).toBeLessThanOrEqual(160);
  expect(layout.tasksHeight).toBeGreaterThanOrEqual(340);
  expect(layout.listHeight).toBeGreaterThanOrEqual(260);
  expect(layout.revenueLeft).toBeGreaterThanOrEqual(layout.tasksRight - 1);
  expect(layout.docScrollHeight).toBeLessThanOrEqual(layout.innerHeight + 1);
  expect(layout.revenueBottom).toBeLessThanOrEqual(layout.innerHeight + 1);
});
