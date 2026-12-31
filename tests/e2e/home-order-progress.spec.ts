import { test, expect } from '@playwright/test';
import { navTo } from './helpers';

test('home pending tasks show order item completion progress bar and update when items are confirmed', async ({ page }) => {
  // 新建包含两个项目的订单
  await page.goto('/#/orders/new');
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill('进度条客户');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  await expect(picker).toBeVisible();
  await picker.locator('.picker-item', { hasText: '普托' }).locator('input[type=checkbox]').check();
  await picker.locator('.picker-item', { hasText: '精托' }).locator('input[type=checkbox]').check();
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');

  // 首页待完成任务显示订单完成进度条：初始 0/2
  await navTo(page, '首页');
  const row = page.locator('.home-task-row', { hasText: '进度条客户' });
  await expect(row).toBeVisible();
  const bar = row.getByRole('progressbar', { name: '订单完成进度 进度条客户' });
  await expect(bar).toHaveAttribute('aria-valuenow', '0');
  await expect(row.locator('.home-task-progress-text')).toHaveText('已完成 0/2 项 · 0%');
  await expect(row.locator('.home-task-progress-fill')).toHaveAttribute('style', /width:\s*0%/);

  // 确认完成 1 项后，首页进度条更新为 1/2 = 50%
  await row.locator('.home-row-main').click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  const detailProgress = page.getByTestId('order-progress');
  await detailProgress.getByRole('checkbox', { name: '确认完成 普托' }).click();
  await expect(detailProgress).toContainText('已完成 1 / 2 项');
  await navTo(page, '首页');
  const rowHalf = page.locator('.home-task-row', { hasText: '进度条客户' });
  await expect(rowHalf.getByRole('progressbar', { name: '订单完成进度 进度条客户' })).toHaveAttribute('aria-valuenow', '50');
  await expect(rowHalf.locator('.home-task-progress-text')).toHaveText('已完成 1/2 项 · 50%');
  await expect(rowHalf.locator('.home-task-progress-fill')).toHaveAttribute('style', /width:\s*50%/);

  // 刷新后进度仍保留
  await page.reload();
  const rowAfterReload = page.locator('.home-task-row', { hasText: '进度条客户' });
  await expect(rowAfterReload.getByRole('progressbar', { name: '订单完成进度 进度条客户' })).toHaveAttribute('aria-valuenow', '50');

  // 确认完成全部项目后，进度条变为 100%
  await rowAfterReload.locator('.home-row-main').click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await page.getByTestId('order-progress').getByRole('checkbox', { name: '确认完成 精托' }).click();
  await expect(page.getByTestId('order-progress')).toContainText('已完成 2 / 2 项');
  await navTo(page, '首页');
  const rowDone = page.locator('.home-task-row', { hasText: '进度条客户' });
  await expect(rowDone.getByRole('progressbar', { name: '订单完成进度 进度条客户' })).toHaveAttribute('aria-valuenow', '100');
  await expect(rowDone.locator('.home-task-progress-text')).toHaveText('已完成 2/2 项 · 100%');
  await expect(rowDone.locator('.home-task-progress-fill')).toHaveAttribute('style', /width:\s*100%/);
});
