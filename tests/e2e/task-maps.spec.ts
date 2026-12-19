import { test, expect } from '@playwright/test';
import { navTo } from './helpers';

test('task map classification: specific tasks can be assigned to maps, searched by map, and survive map deletion', async ({ page }) => {
  await page.goto('/#/price');
  const taskGroup = page.locator('.group-card', { hasText: '任务' });
  const mainRow = taskGroup.locator('.price-item-row', { hasText: '主线任务' });

  // add a main task for 四号谷地
  await mainRow.getByRole('button', { name: '添加具体任务' }).click();
  let modal = page.locator('.modal-card');
  await expect(modal.locator('#item-map')).toBeVisible();
  await expect(modal.locator('#item-map option')).toHaveText(['未指定地图', '四号谷地', '武陵']);
  await modal.locator('#item-map').selectOption({ label: '四号谷地' });
  await modal.locator('#item-name').fill('四号谷地主线');
  await modal.locator('#item-price').fill('10');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(mainRow.locator('.price-item-price')).toContainText('¥10.00');

  // add a main task for 武陵
  await mainRow.getByRole('button', { name: '添加具体任务' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-map').selectOption({ label: '武陵' });
  await modal.locator('#item-name').fill('武陵主线');
  await modal.locator('#item-price').fill('20');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(mainRow.locator('.price-item-price')).toContainText('¥30.00');

  // expand and verify map badges
  await mainRow.getByRole('button', { name: '展开子项 主线任务' }).click();
  const mainChildren = page.getByTestId(/^price-children-/).filter({ hasText: '四号谷地主线' });
  const childSg = mainChildren.locator('.child-row', { hasText: '四号谷地主线' });
  const childWl = mainChildren.locator('.child-row', { hasText: '武陵主线' });
  await expect(childSg).toContainText('地图：四号谷地');
  await expect(childWl).toContainText('地图：武陵');
  await expect(childSg).toContainText('¥10.00');
  await expect(childWl).toContainText('¥20.00');

  // edit map classification: 四号谷地 -> 未指定 -> 四号谷地
  await childSg.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('#item-map')).not.toHaveValue('');
  await modal.locator('#item-map').selectOption({ label: '未指定地图' });
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(childSg).not.toContainText('地图：');
  await childSg.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-map').selectOption({ label: '四号谷地' });
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(childSg).toContainText('地图：四号谷地');

  // add a side task for 四号谷地 as well
  const sideRow = taskGroup.locator('.price-item-row', { hasText: '支线任务' });
  await sideRow.getByRole('button', { name: '添加具体任务' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-map').selectOption({ label: '四号谷地' });
  await modal.locator('#item-name').fill('四号谷地支线');
  await modal.locator('#item-price').fill('5');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(sideRow.locator('.price-item-price')).toContainText('¥5.00');

  // order picker: map badges + search by map name
  await navTo(page, '代肝订单');
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill('地图任务客户');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  const mainPicker = picker.locator('.picker-item-parent', { hasText: '主线任务' });
  await mainPicker.getByRole('button', { name: '展开子项 主线任务' }).click();
  await expect(picker.locator('.picker-child', { hasText: '四号谷地主线' })).toContainText('地图：四号谷地');
  await expect(picker.locator('.picker-child', { hasText: '武陵主线' })).toContainText('地图：武陵');
  await picker.getByLabel('搜索价目项目名称').fill('四号谷地');
  await expect(picker.locator('.picker-child', { hasText: '四号谷地主线' })).toBeVisible();
  await expect(picker.locator('.picker-child', { hasText: '四号谷地支线' })).toBeVisible();
  await expect(picker.locator('.picker-child', { hasText: '武陵主线' })).toHaveCount(0);
  await picker.getByLabel('搜索价目项目名称').fill('');
  await expect(mainPicker.locator('.picker-item-price')).toContainText('¥30.00');
  await mainPicker.locator('input[type=checkbox]').check();
  await expect(page.getByTestId('picker-foot-info')).toContainText('已选 2 项 · 合计 ¥30.00');
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();
  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.detail-side .summary-total')).toContainText('¥30.00');
  const detailUrl = page.url();

  // delete map 武陵: task stays (map cleared), totals unchanged, historical order unchanged
  await navTo(page, '价目表管理');
  const wlMapRow = page.locator('.group-card', { hasText: '地图收集' }).locator('.price-item-row', { hasText: '武陵' }).first();
  await wlMapRow.getByRole('button', { name: '删除项目' }).click();
  const confirm = page.locator('.confirm-card');
  await expect(confirm).toContainText('12 个子项');
  await expect(confirm).toContainText('历史订单已保留价格快照');
  await confirm.getByRole('button', { name: '确认删除' }).click();
  await expect(confirm).toBeHidden();
  await expect(page.locator('.group-card', { hasText: '地图收集' }).locator('.price-item-row', { hasText: '武陵' })).toHaveCount(0);

  const mainRowAfter = page.locator('.group-card', { hasText: '任务' }).locator('.price-item-row', { hasText: '主线任务' });
  await expect(mainRowAfter.locator('.price-item-price')).toContainText('¥30.00');
  await mainRowAfter.getByRole('button', { name: '展开子项 主线任务' }).click();
  const childrenAfter = page.getByTestId(/^price-children-/).filter({ hasText: '四号谷地主线' });
  const wlChildAfter = childrenAfter.locator('.child-row', { hasText: '武陵主线' });
  await expect(wlChildAfter).toBeVisible();
  await expect(wlChildAfter).not.toContainText('地图：');
  await expect(childrenAfter.locator('.child-row', { hasText: '四号谷地主线' })).toContainText('地图：四号谷地');
  // editing the cleared task shows 未指定地图
  await wlChildAfter.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('#item-map')).toHaveValue('');
  await expect(modal.locator('#item-map option')).toHaveText(['未指定地图', '四号谷地']);
  await modal.getByRole('button', { name: '取消' }).click();

  // historical order still intact
  await page.goto(detailUrl);
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.detail-side .summary-total')).toContainText('¥30.00');
  await expect(page.locator('.detail-table')).toContainText('主线任务');
});
