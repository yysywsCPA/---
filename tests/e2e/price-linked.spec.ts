import { test, expect } from '@playwright/test';
import { navTo } from './helpers';

test('price list: a sub-item can link to another group project, price auto-syncs, and orders use the linked price', async ({ page }) => {
  await page.goto('/#/price');

  // give 托管 · 普托 a real price first
  const hostCard = page.locator('.group-card', { hasText: '托管' });
  await hostCard.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '编辑项目' }).click();
  let modal = page.locator('.modal-card');
  await modal.locator('#item-price').fill('100');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(hostCard.locator('.price-item-row', { hasText: '普托' }).locator('.price-item-price')).toContainText('¥100.00');

  // create the 开荒套餐 group and a bundle project
  await page.getByRole('button', { name: '新建分组' }).first().click();
  modal = page.locator('.modal-card');
  await modal.locator('#group-name').fill('开荒套餐');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();

  const packCard = page.locator('.group-card', { hasText: '开荒套餐' });
  await packCard.getByRole('button', { name: '添加项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-name').fill('开荒套餐A');
  await modal.getByRole('switch', { name: '价格由子项目合计' }).click();
  await modal.locator('#item-unit').fill('套');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  const packRow = packCard.locator('.price-item-row', { hasText: '开荒套餐A' });
  await expect(packRow).toContainText('组合项 · 子项合计');
  await expect(packRow.locator('.price-item-price')).toContainText('¥0.00');

  // add a sub-item linked to 托管 · 普托 (¥100)
  await packRow.getByRole('button', { name: '添加子项' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('#item-link')).toBeVisible();
  await modal.locator('#item-link').selectOption({ label: '托管 · 普托（¥100.00）' });
  await expect(modal.locator('#item-name')).toHaveValue('普托');
  await expect(modal.getByTestId('item-link-hint')).toContainText('托管 / 普托');
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥100.00');
  await expect(modal.locator('#item-price')).toHaveCount(0);
  await modal.locator('#item-name').fill('关联普托');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(packRow.locator('.price-item-price')).toContainText('¥100.00');

  // expand the bundle: linked child shows its link badge and auto price
  await packRow.getByRole('button', { name: '展开子项 开荒套餐A' }).click();
  const children = packCard.locator('.price-children');
  const child1 = children.locator('.child-row', { hasText: '关联普托' });
  await expect(child1.locator('.price-item-price')).toContainText('¥100.00');
  await expect(child1).toContainText('关联：普托');

  // add a second linked child referencing the 四号谷地 bundle (¥160)
  await packRow.getByRole('button', { name: '添加子项' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-link').selectOption({ label: '地图收集 · 四号谷地（¥160.00）' });
  await modal.locator('#item-name').fill('关联四号谷地');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(packRow.locator('.price-item-price')).toContainText('¥260.00');
  const child2 = children.locator('.child-row', { hasText: '关联四号谷地' });
  await expect(child2.locator('.price-item-price')).toContainText('¥160.00');
  await expect(child2).toContainText('关联：四号谷地');

  // editing the linked child shows the selected target and current target price
  await child1.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await expect(modal.locator('#item-link')).not.toHaveValue('');
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥100.00');
  await modal.getByRole('button', { name: '取消' }).click();
  await expect(modal).toBeHidden();

  // changing the target price propagates to the linked child and the bundle total
  await hostCard.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-price').fill('120');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(child1.locator('.price-item-price')).toContainText('¥120.00');
  await expect(child1).toContainText('关联：普托');
  await expect(packRow.locator('.price-item-price')).toContainText('¥280.00');

  // item picker and order form calculate with linked prices
  await navTo(page, '代肝订单');
  await page.locator('.topbar').getByRole('button', { name: '新建订单' }).click();
  await expect(page.locator('#order-game')).not.toHaveValue('');
  await page.locator('#order-customer').fill('关联套餐客户');
  await page.locator('.order-form').getByRole('button', { name: '添加代肝项目' }).first().click();
  const picker = page.locator('.modal-card');
  const foot = page.getByTestId('picker-foot-info');
  const packPicker = picker.locator('.picker-item-parent', { hasText: '开荒套餐A' });
  await expect(packPicker.locator('.picker-item-price')).toContainText('全部 ¥280.00');
  await packPicker.getByRole('button', { name: '展开子项 开荒套餐A' }).click();
  const pickerChild1 = picker.locator('.picker-child', { hasText: '关联普托' });
  const pickerChild2 = picker.locator('.picker-child', { hasText: '关联四号谷地' });
  await expect(pickerChild1.locator('.picker-item-price')).toContainText('¥120.00');
  await expect(pickerChild1).toContainText('关联：普托');
  await expect(pickerChild2.locator('.picker-item-price')).toContainText('¥160.00');
  await expect(pickerChild2).toContainText('关联：四号谷地');
  await packPicker.locator('input[type=checkbox]').check();
  await expect(foot).toContainText('已选 2 项 · 合计 ¥280.00');
  await expect(packPicker.locator('.picker-item-price')).toContainText('已选 ¥280.00');
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();

  await expect(page.locator('.order-item-row')).toHaveCount(2);
  await expect(page.locator('.order-item-row', { hasText: '关联普托' })).toContainText('参考价 ¥120.00');
  await expect(page.locator('.order-item-row', { hasText: '关联四号谷地' })).toContainText('参考价 ¥160.00');
  await expect(page.getByTestId('summary-items-total')).toHaveText('¥280.00');
  await expect(page.getByTestId('summary-total')).toHaveText('¥280.00');

  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.detail-side .summary-total')).toContainText('¥280.00');
  await expect(page.locator('.detail-table')).toContainText('关联普托');
  await expect(page.locator('.detail-table')).toContainText('关联四号谷地');
});
