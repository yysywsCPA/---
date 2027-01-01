import { test, expect } from '@playwright/test';
import { navTo } from './helpers';

function localDateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function localDateTimeInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

test('home pending tasks: expand a row to confirm each item and each hosting day directly without opening the order detail', async ({ page }) => {
  // 创建托管订单：托管开始时间设为 2 天前，托管 5 天（第 3 天为今天）
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 0, 0, 0, 0);
  const dayKeys = [0, 1, 2, 3, 4].map((offset) => {
    const d = new Date(start);
    d.setDate(d.getDate() + offset);
    return localDateKey(d);
  });

  await page.goto('/#/orders/new');
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill('首页勾选客户');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  await expect(picker).toBeVisible();
  await picker.locator('.picker-item', { hasText: '普托' }).locator('input[type=checkbox]').check();
  await picker.locator('.picker-item', { hasText: '基建毕业蓝图' }).locator('input[type=checkbox]').check();
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();
  await page.locator('#order-hosting-days').fill('5');
  await page.locator('#order-hosting-start').fill(localDateTimeInput(start));
  await expect(page.locator('#order-hosting-start')).not.toHaveValue('');
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');

  // 首页：默认收起，点击下拉展开确认面板
  await navTo(page, '首页');
  const item = page.locator('.home-task-item', { hasText: '首页勾选客户' });
  await expect(item).toBeVisible();
  const expand = item.getByTestId(/^home-task-expand-/);
  await expect(expand).toHaveCount(0);
  const toggle = item.locator('.home-task-toggle');
  await expect(toggle).toHaveAttribute('aria-label', '展开确认 首页勾选客户');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-label', '收起确认 首页勾选客户');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(expand).toBeVisible();
  await expect(expand).toContainText('代肝项目情况');
  await expect(expand).toContainText('每日托管确认');

  // 1) 直接勾选代肝项目完成情况：进度条同步更新
  const putuoCheck = expand.getByRole('checkbox', { name: '确认完成 普托' });
  const blueprintCheck = expand.getByRole('checkbox', { name: '确认完成 基建毕业蓝图' });
  await expect(putuoCheck).toHaveAttribute('aria-checked', 'false');
  await expect(blueprintCheck).toHaveAttribute('aria-checked', 'false');
  await putuoCheck.click();
  await expect(putuoCheck).toHaveAttribute('aria-checked', 'true');
  await expect(item.locator('.home-task-progress-text')).toHaveText('已完成 1/2 项 · 50%');
  await expect(item.getByRole('progressbar', { name: '订单完成进度 首页勾选客户' })).toHaveAttribute('aria-valuenow', '50');
  await blueprintCheck.click();
  await expect(item.locator('.home-task-progress-text')).toHaveText('已完成 2/2 项 · 100%');
  await blueprintCheck.click();
  await expect(item.locator('.home-task-progress-text')).toHaveText('已完成 1/2 项 · 50%');

  // 2) 每日托管：列出 5 天，过去与今天可勾选，未来日期禁用
  const dayList = expand.getByTestId('home-hosting-check-list');
  const dayBoxes = dayList.locator('.home-check-day');
  await expect(dayBoxes).toHaveCount(5);
  await expect(expand).toContainText('已确认 0/5 天');
  const day1 = expand.getByRole('checkbox', { name: `确认托管第 1 天 ${dayKeys[0]}` });
  const day2 = expand.getByRole('checkbox', { name: `确认托管第 2 天 ${dayKeys[1]}` });
  const day3 = expand.getByRole('checkbox', { name: `确认托管第 3 天 ${dayKeys[2]}` });
  const day4 = expand.getByRole('checkbox', { name: `确认托管第 4 天 ${dayKeys[3]}` });
  await expect(day3).toContainText('今日');
  await expect(day1).toBeEnabled();
  await expect(day2).toBeEnabled();
  await expect(day3).toBeEnabled();
  await expect(day4).toBeDisabled();
  await expect(day4).toContainText('未到日期');
  await day1.click();
  await expect(day1).toHaveAttribute('aria-checked', 'true');
  await day3.click();
  await expect(day3).toHaveAttribute('aria-checked', 'true');
  await expect(expand).toContainText('已确认 2/5 天');
  // 再次点击取消第 1 天
  await day1.click();
  await expect(day1).toHaveAttribute('aria-checked', 'false');
  await expect(expand).toContainText('已确认 1/5 天');

  // 3) 刷新后仍保持展开状态与确认结果
  await page.reload();
  const itemAfter = page.locator('.home-task-item', { hasText: '首页勾选客户' });
  await itemAfter.getByRole('button', { name: '展开确认 首页勾选客户' }).click();
  const expandAfter = itemAfter.getByTestId(/^home-task-expand-/);
  await expect(expandAfter.getByRole('checkbox', { name: '确认完成 普托' })).toHaveAttribute('aria-checked', 'true');
  await expect(expandAfter.getByRole('checkbox', { name: '确认完成 基建毕业蓝图' })).toHaveAttribute('aria-checked', 'false');
  await expect(expandAfter.getByRole('checkbox', { name: `确认托管第 3 天 ${dayKeys[2]}` })).toHaveAttribute('aria-checked', 'true');
  await expect(expandAfter.getByRole('checkbox', { name: `确认托管第 1 天 ${dayKeys[0]}` })).toHaveAttribute('aria-checked', 'false');

  // 4) 收起后隐藏面板
  await itemAfter.getByRole('button', { name: '收起确认 首页勾选客户' }).click();
  await expect(itemAfter.getByTestId(/^home-task-expand-/)).toHaveCount(0);

  // 5) 订单详情页同步显示首页里的确认结果
  await itemAfter.locator('.home-row-main').click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.getByTestId('order-progress')).toContainText('已完成 1 / 2 项');
  await expect(page.getByRole('checkbox', { name: '确认完成 普托' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('hosting-daily')).toContainText('已确认 1 天');
  await expect(page.getByTestId('hosting-today')).toContainText('已确认完成');
});
