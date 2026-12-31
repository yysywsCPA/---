import { test, expect } from '@playwright/test';
import { navTo } from './helpers';

test('price list: tasks can carry free-form type tags to create different task types, shown in price list and order picker', async ({ page }) => {
  await page.goto('/#/price');
  const taskCard = page.locator('.group-card', { has: page.locator('.group-title', { hasText: '任务' }) });

  // 1) 新建一个自定义任务类型（组合项）：活动任务，类型标签 = 活动
  await taskCard.getByRole('button', { name: '添加项目' }).click();
  let modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('活动任务');
  await modal.getByRole('switch', { name: '价格由子项目合计' }).click();
  await expect(modal.getByLabel('类型标签')).toHaveValue('');
  await modal.getByLabel('类型标签').fill('活动');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const activityRow = taskCard.locator('.price-item-row', { hasText: '活动任务' });
  await expect(activityRow).toContainText('类型：活动');

  // 2) 为任务添加具体任务：每日签到，类型标签 = 日常（子项同样支持类型标签）
  await activityRow.getByRole('button', { name: '添加具体任务' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('每日签到');
  await modal.locator('#item-price').fill('10');
  await modal.getByLabel('类型标签').fill('日常');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await activityRow.getByRole('button', { name: '展开子项 活动任务' }).click();
  const childRow = taskCard.locator('.price-item-row.child-row', { hasText: '每日签到' });
  await expect(childRow).toContainText('类型：日常');

  // 3) 给已有任务设置不同类型标签：主线任务 → 主线，支线任务 → 周常（自由创建不同任务类型）
  const mainRow = taskCard.locator('.price-item-row', { hasText: '主线任务' });
  await mainRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await modal.getByLabel('类型标签').fill('主线');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(mainRow).toContainText('类型：主线');

  const sideRow = taskCard.locator('.price-item-row', { hasText: '支线任务' });
  await sideRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await modal.getByLabel('类型标签').fill('周常');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(sideRow).toContainText('类型：周常');
  await expect(sideRow).not.toContainText('类型：主线');

  // 给普通可选项目也设置类型标签：常驻活动 · 蚀像寻遗 → 周常
  const eventCard = page.locator('.group-card', { has: page.locator('.group-title', { hasText: '常驻活动' }) });
  const eventRow = eventCard.locator('.price-item-row', { hasText: '蚀像寻遗' });
  await eventRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await modal.getByLabel('类型标签').fill('周常');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(eventRow).toContainText('类型：周常');

  // 4) 刷新后类型标签仍然保留
  await page.reload();
  await expect(taskCard.locator('.price-item-row', { hasText: '活动任务' })).toContainText('类型：活动');
  await expect(taskCard.locator('.price-item-row', { hasText: '主线任务' })).toContainText('类型：主线');
  await expect(taskCard.locator('.price-item-row', { hasText: '支线任务' })).toContainText('类型：周常');

  // 5) 编辑时回显类型标签，清空后类型标签移除
  await taskCard.locator('.price-item-row', { hasText: '活动任务' }).getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.getByLabel('类型标签')).toHaveValue('活动');
  await modal.getByLabel('类型标签').fill('');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(taskCard.locator('.price-item-row', { hasText: '活动任务' })).not.toContainText('类型：活动');

  // 6) 新建订单的价目选择器展示类型标签，并支持按类型关键词搜索
  await navTo(page, '代肝订单');
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  await expect(picker).toBeVisible();
  await expect(picker.locator('.picker-item', { hasText: '主线任务' })).toContainText('类型：主线');
  await picker.getByLabel('搜索价目项目名称').fill('周常');
  await expect(picker.locator('.picker-item', { hasText: '蚀像寻遗' })).toContainText('类型：周常');
  await expect(picker.locator('.picker-item', { hasText: '主线任务' })).toHaveCount(0);
  await picker.getByLabel('搜索价目项目名称').fill('日常');
  const dailyItem = picker.locator('.picker-item', { hasText: '每日签到' });
  await expect(dailyItem).toContainText('类型：日常');
  await expect(picker.locator('.picker-item', { hasText: '主线任务' })).toHaveCount(0);
  await picker.getByLabel('搜索价目项目名称').fill('');
  await picker.getByRole('button', { name: '取消' }).click();
  await expect(picker).toBeHidden();
});
