import { test, expect } from '@playwright/test';
import { addManualMessage, createFreeOrder } from './helpers';

test('home scrollbars: message and task lists scroll inside their cards, and the whole home page fits the viewport', async ({ page }) => {
  await page.goto('/');
  await addManualMessage(page, { title: '滚动测试消息 1', content: '用于验证首页消息列表内部滚动' });
  await createFreeOrder(page, '滚动客户 1');
  await page.locator('.nav-item', { hasText: '首页' }).click();

  // clone enough messages and pending orders to overflow both home lists
  await page.evaluate(() => {
    const key = 'gongzuo-shenghuo-app:v1';
    const envelope = JSON.parse(localStorage.getItem(key) || '{}');
    const data = envelope.data;
    const baseMsg = data.messages[0];
    const baseOrder = data.orders[0];
    const now = Date.now();
    for (let i = 2; i <= 14; i += 1) {
      data.messages.push({
        ...baseMsg,
        id: `scroll-msg-${i}`,
        title: `滚动测试消息 ${i}`,
        content: `第 ${i} 条用于验证首页消息列表内部滚动的内容`,
        receivedAt: new Date(now - i * 60_000).toISOString(),
        createdAt: new Date(now).toISOString(),
        updatedAt: new Date(now).toISOString(),
        read: false,
        handled: false,
        pinned: false,
      });
    }
    for (let i = 2; i <= 12; i += 1) {
      data.orders.push({
        ...baseOrder,
        id: `scroll-order-${i}`,
        customerName: `滚动客户 ${i}`,
        orderedAt: new Date(now - i * 60_000).toISOString(),
        createdAt: new Date(now).toISOString(),
        updatedAt: new Date(now).toISOString(),
        status: 'pending',
        completedAt: null,
      });
    }
    localStorage.setItem(key, JSON.stringify(envelope));
  });
  await page.reload();

  await expect(page.locator('.home-msg-row')).toHaveCount(14);
  await expect(page.locator('.home-task-row')).toHaveCount(12);

  const layout = await page.evaluate(() => {
    const msg = document.querySelector<HTMLElement>('[data-testid="home-messages-scroll"]')!;
    const task = document.querySelector<HTMLElement>('[data-testid="home-tasks-scroll"]')!;
    const revenue = document.querySelector<HTMLElement>('[data-testid="home-revenue"]')!;
    const home = document.querySelector<HTMLElement>('[data-testid="home-page"]')!;
    const msgStyle = getComputedStyle(msg);
    const taskStyle = getComputedStyle(task);
    return {
      innerHeight: window.innerHeight,
      docScrollHeight: document.documentElement.scrollHeight,
      bodyScrollHeight: document.body.scrollHeight,
      msgClientHeight: msg.clientHeight,
      msgScrollHeight: msg.scrollHeight,
      msgOverflowY: msgStyle.overflowY,
      taskClientHeight: task.clientHeight,
      taskScrollHeight: task.scrollHeight,
      taskOverflowY: taskStyle.overflowY,
      revenueBottom: revenue.getBoundingClientRect().bottom,
      homeBottom: home.getBoundingClientRect().bottom,
      scrollY: window.scrollY,
    };
  });
  expect(layout.scrollY).toBe(0);
  expect(layout.docScrollHeight).toBeLessThanOrEqual(layout.innerHeight + 1);
  expect(layout.bodyScrollHeight).toBeLessThanOrEqual(layout.innerHeight + 1);
  expect(layout.homeBottom).toBeLessThanOrEqual(layout.innerHeight + 1);
  expect(layout.revenueBottom).toBeLessThanOrEqual(layout.innerHeight + 1);
  expect(['auto', 'scroll']).toContain(layout.msgOverflowY);
  expect(['auto', 'scroll']).toContain(layout.taskOverflowY);
  expect(layout.msgScrollHeight).toBeGreaterThan(layout.msgClientHeight);
  expect(layout.taskScrollHeight).toBeGreaterThan(layout.taskClientHeight);

  // the internal scrollbars are usable with the mouse wheel
  const msgBox = (await page.getByTestId('home-messages-scroll').boundingBox())!;
  await page.mouse.move(msgBox.x + msgBox.width / 2, msgBox.y + msgBox.height / 2);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => page.getByTestId('home-messages-scroll').evaluate((el) => el.scrollTop)).toBeGreaterThan(0);

  const taskBox = (await page.getByTestId('home-tasks-scroll').boundingBox())!;
  await page.mouse.move(taskBox.x + taskBox.width / 2, taskBox.y + taskBox.height / 2);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => page.getByTestId('home-tasks-scroll').evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  // scrolling inside the lists never scrolls the browser page itself
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  // still fits at a shorter desktop viewport (1280x800)
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(150);
  const compact = await page.evaluate(() => {
    const msg = document.querySelector<HTMLElement>('[data-testid="home-messages-scroll"]')!;
    const task = document.querySelector<HTMLElement>('[data-testid="home-tasks-scroll"]')!;
    return {
      innerHeight: window.innerHeight,
      docScrollHeight: document.documentElement.scrollHeight,
      msgScrolls: msg.scrollHeight > msg.clientHeight,
      taskScrolls: task.scrollHeight > task.clientHeight,
      revenueBottom: document.querySelector<HTMLElement>('[data-testid="home-revenue"]')!.getBoundingClientRect().bottom,
    };
  });
  expect(compact.docScrollHeight).toBeLessThanOrEqual(compact.innerHeight + 1);
  expect(compact.revenueBottom).toBeLessThanOrEqual(compact.innerHeight + 1);
  expect(compact.msgScrolls).toBe(true);
  expect(compact.taskScrolls).toBe(true);
});
