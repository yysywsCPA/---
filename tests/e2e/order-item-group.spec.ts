import { test, expect } from '@playwright/test';
import { navTo } from './helpers';

test('order form: selected child items are grouped under their parent project and can be collapsed / expanded', async ({ page }) => {
  await page.goto('/#/orders/new');
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill('折叠测试客户');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  await expect(picker).toBeVisible();

  // 选中「四号谷地」下全部 6 个子区域
  const mapPicker = picker.locator('.picker-item-parent', { hasText: '四号谷地' });
  await mapPicker.locator('input[type=checkbox]').check();
  // 再选一个普通项目作为独立行
  await picker.locator('.picker-item', { hasText: '普托' }).locator('input[type=checkbox]').check();
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();

  // 6 个子项归入「四号谷地」组合项分组，普通项目单独一行
  const groupByParent = page.locator('.order-item-group', { hasText: '四号谷地' });
  await expect(groupByParent).toBeVisible();
  await expect(groupByParent.locator('.order-item-group-head')).toContainText('组合项 · 已选 6 项');
  await expect(groupByParent.locator('.order-item-group-head')).toContainText('¥160.00');
  await expect(groupByParent.locator('.order-item-row')).toHaveCount(6);
  await expect(page.locator('.order-item-row')).toHaveCount(7);
  await expect(page.locator('.order-item-row', { hasText: '普托' })).toBeVisible();

  // 折叠：子项行隐藏但合计不变
  await groupByParent.getByRole('button', { name: '收起子项 四号谷地' }).click();
  await expect(groupByParent.getByRole('button', { name: '展开子项 四号谷地' })).toHaveAttribute('aria-expanded', 'false');
  await expect(groupByParent.locator('.order-item-row')).toHaveCount(0);
  await expect(page.locator('.order-item-row')).toHaveCount(1);
  await expect(page.getByTestId('summary-items-total')).toHaveText('¥160.00');
  await expect(page.locator('.order-item-row', { hasText: '普托' })).toBeVisible();

  // 展开：子项恢复显示且仍可编辑，合计实时更新
  await groupByParent.getByRole('button', { name: '展开子项 四号谷地' }).click();
  await expect(groupByParent.locator('.order-item-row')).toHaveCount(6);
  await page.getByLabel('枢纽区 数量').fill('2');
  await page.getByLabel('枢纽区 数量').press('Tab');
  await expect(page.getByTestId('summary-items-total')).toHaveText('¥200.00');
  await expect(groupByParent.locator('.order-item-group-head')).toContainText('¥200.00');

  // 折叠状态不影响保存订单：7 条明细全部保留
  await groupByParent.getByRole('button', { name: '收起子项 四号谷地' }).click();
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.detail-table tbody tr')).toHaveCount(7);
  await expect(page.locator('.detail-table')).toContainText('枢纽区');
  await expect(page.locator('.detail-table')).toContainText('普托');
  await expect(page.locator('.detail-side .summary-total')).toContainText('¥200.00');
  void navTo;
});
