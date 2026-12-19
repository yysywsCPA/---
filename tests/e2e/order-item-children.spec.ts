import { test, expect } from '@playwright/test';
import { navTo } from './helpers';

test('order item picker: map and task bundles expand to selectable child items with live price totals, and the order calculates in real time', async ({ page }) => {
  // prepare one specific task under 主线任务 (priced 10, mapped to 四号谷地)
  await page.goto('/#/price');
  const mainRow = page.locator('.group-card', { hasText: '任务' }).locator('.price-item-row', { hasText: '主线任务' });
  await mainRow.getByRole('button', { name: '添加具体任务' }).click();
  let modal = page.locator('.modal-card');
  await modal.locator('#item-map').selectOption({ label: '四号谷地' });
  await modal.locator('#item-name').fill('主线子任务');
  await modal.locator('#item-price').fill('10');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  await navTo(page, '代肝订单');
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill('子项客户');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  const foot = page.getByTestId('picker-foot-info');
  await expect(foot).toContainText('已选 0 项 · 合计 ¥0.00');

  const mapPicker = picker.locator('.picker-item-parent', { hasText: '四号谷地' });
  const taskPicker = picker.locator('.picker-item-parent', { hasText: '主线任务' });
  await expect(mapPicker.locator('.picker-item-price')).toContainText('全部 ¥160.00');
  await expect(taskPicker.locator('.picker-item-price')).toContainText('全部 ¥10.00');
  // dropdown children are collapsed until expanded
  await expect(picker.locator('.picker-child')).toHaveCount(0);
  // the parent checkbox selects all selectable children even while collapsed
  await expect(mapPicker.locator('input[type=checkbox]')).toBeEnabled();

  // expand the map bundle
  await mapPicker.getByRole('button', { name: '展开子项 四号谷地' }).click();
  const mapChildren = page.getByTestId(/^picker-children-/).filter({ hasText: '枢纽区' });
  await expect(mapChildren.locator('.picker-child')).toHaveCount(6);
  await expect(mapChildren.locator('.picker-child', { hasText: '枢纽区' }).locator('.picker-item-price')).toContainText('¥40.00');
  await expect(mapPicker.locator('input[type=checkbox]')).toBeEnabled();

  // live calculation while selecting / deselecting subregions
  await mapChildren.locator('.picker-child', { hasText: '枢纽区' }).locator('input[type=checkbox]').check();
  await expect(foot).toContainText('已选 1 项 · 合计 ¥40.00');
  await expect(mapPicker.locator('.picker-item-price')).toContainText('已选 ¥40.00');
  await expect(mapPicker).toContainText('已选 1/6 项');

  await mapChildren.locator('.picker-child', { hasText: '供能高地' }).locator('input[type=checkbox]').check();
  await expect(foot).toContainText('已选 2 项 · 合计 ¥60.00');
  await expect(mapPicker.locator('.picker-item-price')).toContainText('已选 ¥60.00');
  await expect(mapPicker).toContainText('已选 2/6 项');

  await mapChildren.locator('.picker-child', { hasText: '供能高地' }).locator('input[type=checkbox]').uncheck();
  await expect(foot).toContainText('已选 1 项 · 合计 ¥40.00');
  await expect(mapPicker.locator('.picker-item-price')).toContainText('已选 ¥40.00');

  await mapChildren.locator('.picker-child', { hasText: '阿伯莉采石场' }).locator('input[type=checkbox]').check();
  await expect(foot).toContainText('已选 2 项 · 合计 ¥70.00');

  // expand task bundle and cherry-pick one specific task
  await taskPicker.getByRole('button', { name: '展开子项 主线任务' }).click();
  const taskChild = picker.locator('.picker-child', { hasText: '主线子任务' });
  await expect(taskChild).toContainText('地图：四号谷地');
  await taskChild.locator('input[type=checkbox]').check();
  await expect(foot).toContainText('已选 3 项 · 合计 ¥80.00');
  await expect(taskPicker.locator('.picker-item-price')).toContainText('已选 ¥10.00');
  await expect(taskPicker).toContainText('已选 1/1 项');

  // choosing the parent checkbox selects the whole group: 6 subregions (¥160) + 1 task (¥10)
  await mapPicker.locator('input[type=checkbox]').check();
  await expect(foot).toContainText('已选 7 项 · 合计 ¥170.00');
  await expect(mapPicker).toContainText('已选 6/6 项');
  await expect(mapPicker.locator('.picker-item-price')).toContainText('已选 ¥160.00');

  // collapsing keeps the selection and the live totals
  await mapPicker.getByRole('button', { name: '收起子项 四号谷地' }).click();
  await expect(mapChildren).toHaveCount(0);
  await expect(foot).toContainText('已选 7 项 · 合计 ¥170.00');
  await mapPicker.getByRole('button', { name: '展开子项 四号谷地' }).click();

  // add all seven child items to the order
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();
  await expect(page.locator('.order-item-row')).toHaveCount(7);
  await expect(page.getByTestId('summary-items-total')).toHaveText('¥170.00');
  await expect(page.getByTestId('summary-total')).toHaveText('¥170.00');
  const row1 = page.locator('.order-item-row', { hasText: '枢纽区' });
  const row3 = page.locator('.order-item-row', { hasText: '阿伯莉采石场' });
  await expect(row1).toContainText('参考价 ¥40.00');
  await expect(row3).toContainText('参考价 ¥30.00');
  await expect(page.locator('.order-item-row', { hasText: '主线子任务' })).toContainText('参考价 ¥10.00');

  // real-time recalculation in the order form
  await page.getByLabel('枢纽区 数量').fill('2');
  await page.getByLabel('枢纽区 数量').press('Tab');
  await expect(page.getByLabel('枢纽区 小计')).toHaveValue('80.00');
  await expect(page.getByTestId('summary-items-total')).toHaveText('¥210.00');
  await expect(page.getByTestId('summary-total')).toHaveText('¥210.00');

  await page.getByLabel('阿伯莉采石场 实际单价').fill('50');
  await page.getByLabel('阿伯莉采石场 实际单价').press('Tab');
  await expect(page.getByLabel('阿伯莉采石场 小计')).toHaveValue('50.00');
  await expect(page.getByTestId('summary-items-total')).toHaveText('¥230.00');
  await expect(page.getByTestId('summary-total')).toHaveText('¥230.00');

  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.detail-side .summary-total')).toContainText('¥230.00');
  await expect(page.locator('.detail-table tbody tr')).toHaveCount(7);
  await expect(page.locator('.detail-table')).toContainText('枢纽区');
  await expect(page.locator('.detail-table')).toContainText('阿伯莉采石场');
  await expect(page.locator('.detail-table')).toContainText('主线子任务');
});
