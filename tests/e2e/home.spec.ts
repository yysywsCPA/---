import { test, expect } from '@playwright/test';
import { addManualMessage, confirmDialogAction, createFreeOrder, navTo } from './helpers';

test('home shows empty states on a fresh profile', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('home-messages')).toContainText('暂无未读或待处理消息');
  await expect(page.getByTestId('home-tasks')).toContainText('没有待完成的代肝订单');
  await expect(page.getByTestId('home-messages')).toContainText('添加平台');
  await expect(page.getByTestId('home-messages')).toContainText('打开网页版');
  await expect(page.getByTestId('home-tasks')).toContainText('新建订单');
});

test('home task section is titled 待完成任务', async ({ page }) => {
  await page.goto('/');
  const tasks = page.getByTestId('home-tasks');
  await expect(tasks.locator('.section-title')).toHaveText('待完成任务');
  await expect(tasks).not.toContainText('待完成代肝任务');
  const desc = page.locator('.home-page > .page-head .page-desc');
  await expect(desc).toContainText('待完成任务');
  await expect(desc).not.toContainText('待完成代肝任务');
});

test('home messages: mark read/handled updates status and removes from home', async ({ page }) => {
  await page.goto('/');
  await addManualMessage(page, { title: '客户催单', content: '客户说希望今晚完成' });
  const row = page.locator('.home-msg-row', { hasText: '客户催单' });
  await expect(row).toBeVisible();
  await expect(row.locator('.home-msg-status')).toContainText('未读');
  await expect(row.locator('.home-msg-status')).toContainText('待处理');
  await expect(row.locator('.home-msg-excerpt')).toContainText('客户说希望今晚完成');

  await row.getByRole('button', { name: '标已读' }).click();
  await expect(row.locator('.home-msg-status')).not.toContainText('未读');
  await expect(row.locator('.home-msg-status')).toContainText('已读');
  await expect(row.locator('.home-msg-status')).toContainText('待处理');
  await expect(row).toBeVisible();

  await row.getByRole('button', { name: '标已处理' }).click();
  await expect(page.locator('.home-msg-row', { hasText: '客户催单' })).toHaveCount(0);
  await expect(page.getByTestId('home-messages')).toContainText('暂无未读或待处理消息');
});

test('home message click opens messages page and locates the message', async ({ page }) => {
  await page.goto('/');
  await addManualMessage(page, { title: '定位消息', content: '这是一条用于定位的消息内容' });
  await page.locator('.home-msg-row', { hasText: '定位消息' }).locator('.home-row-main').click();
  await expect(page.locator('.topbar-title')).toHaveText('消息聚合');
  await expect(page).toHaveURL(/\/messages\?focus=/);
  const drawer = page.locator('.drawer');
  await expect(drawer).toBeVisible();
  await expect(drawer.locator('.msg-detail-title')).toHaveText('定位消息');
  await expect(page.getByTestId('msg-full-content')).toContainText('这是一条用于定位的消息内容');
  await drawer.locator('.drawer-head').getByRole('button', { name: '关闭' }).click();
  await expect(drawer).toBeHidden();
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
