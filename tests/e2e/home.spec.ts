import { test, expect } from '@playwright/test';
import { confirmDialogAction, createFreeOrder, navTo } from './helpers';

test('home shows empty state on a fresh profile and no message feature', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('home-tasks')).toContainText('没有待完成的代肝订单');
  await expect(page.getByTestId('home-tasks')).toContainText('新建订单');
  await expect(page.getByTestId('home-messages')).toHaveCount(0);
  await expect(page.getByTestId('home-messages-scroll')).toHaveCount(0);
  await expect(page.locator('.nav-item', { hasText: '消息聚合' })).toHaveCount(0);
  await expect(page.locator('.topbar').getByRole('button', { name: '手动录入消息' })).toHaveCount(0);
  await expect(page.locator('.nav-item')).toHaveCount(4);
});

test('home task section is titled 待完成任务 and occupies the full row', async ({ page }) => {
  await page.goto('/');
  const tasks = page.getByTestId('home-tasks');
  await expect(tasks.locator('.section-title')).toHaveText('待完成任务');
  await expect(tasks).not.toContainText('待完成代肝任务');
  const desc = page.locator('.home-page > .page-head .page-desc');
  await expect(desc).toContainText('待完成任务');
  await expect(desc).not.toContainText('待完成代肝任务');
  // 去掉消息区后待完成区为单列且占满整行
  const cols = await page.locator('.home-grid').evaluate((el) => getComputedStyle(el).gridTemplateColumns);
  expect(cols.trim().split(/\s+/)).toHaveLength(1);
});

test('home pending tasks: mark complete requires confirm, disappears, can be reopened', async ({ page }) => {
  await page.goto('/');
  await createFreeOrder(page, '首页客户');
  await navTo(page, '首页');
  const taskRow = page.locator('.home-task-row', { hasText: '首页客户' });
  await expect(taskRow).toBeVisible();
  await expect(taskRow).toContainText('¥0.00');
  await expect(taskRow).toContainText('下单时间');

  await taskRow.getByRole('button', { name: '标记完成' }).click();
  const dialog = page.locator('.confirm-card');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('首页客户');
  await expect(dialog).toContainText('记录完成时间');
  // cancel first: nothing changes
  await dialog.getByRole('button', { name: '取消' }).click();
  await expect(taskRow).toBeVisible();

  await taskRow.getByRole('button', { name: '标记完成' }).click();
  await confirmDialogAction(page, '标记完成');
  await expect(page.locator('.home-task-row', { hasText: '首页客户' })).toHaveCount(0);
  await expect(page.getByTestId('home-tasks')).toContainText('没有待完成的代肝订单');

  // order is in completed list
  await navTo(page, '代肝订单');
  const orderRow = page.locator('.order-row', { hasText: '首页客户' });
  await expect(orderRow).toBeVisible();
  await expect(orderRow).toContainText('已完成');
  await expect(orderRow).toContainText('完成');
  await orderRow.getByRole('button', { name: '改回待完成' }).click();
  await confirmDialogAction(page, '改回待完成');
  await expect(orderRow).toContainText('待完成');
  await expect(orderRow).not.toContainText('已完成');

  await navTo(page, '首页');
  await expect(page.locator('.home-task-row', { hasText: '首页客户' })).toBeVisible();
});

test('home order click opens detail and back returns', async ({ page }) => {
  await page.goto('/');
  await createFreeOrder(page, '详情客户');
  await navTo(page, '首页');
  await page.locator('.home-task-row', { hasText: '详情客户' }).locator('.home-row-main').click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.page-title')).toHaveText('详情客户');
  await page.locator('.topbar').getByRole('button', { name: '返回' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('代肝订单');
});
