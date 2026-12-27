import { test, expect } from '@playwright/test';
import { navTo } from './helpers';

test('price list: a sub-item can link to multiple projects, prices auto-sum and sync, and orders use the linked total', async ({ page }) => {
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

  // add one sub-item linked to multiple targets: 托管 · 普托 (¥100) + 地图收集 · 四号谷地 (¥160)
  await packRow.getByRole('button', { name: '添加子项' }).click();
  modal = page.locator('.modal-card');
  const linkOptions = modal.getByTestId('item-link-options');
  await expect(linkOptions).toBeVisible();
  await expect(modal.getByText('关联其他代肝项目（可多选）')).toBeVisible();
  await linkOptions.locator('.item-link-option', { hasText: '托管 · 普托' }).locator('input[type=checkbox]').check();
  await expect(modal.locator('#item-name')).toHaveValue('普托');
  await expect(modal.getByTestId('item-link-hint')).toContainText('已关联 1 个项目');
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥100.00');
  await linkOptions.locator('.item-link-option', { hasText: '地图收集 · 四号谷地' }).locator('input[type=checkbox]').check();
  await expect(linkOptions.locator('.item-link-option.checked')).toHaveCount(2);
  await expect(modal.getByTestId('item-link-hint')).toContainText('已关联 2 个项目');
  await expect(modal.getByTestId('item-link-hint')).toContainText('托管 / 普托');
  await expect(modal.getByTestId('item-link-hint')).toContainText('地图收集 / 四号谷地');
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥260.00');
  await expect(modal.locator('#item-price')).toHaveCount(0);
  await modal.locator('#item-name').fill('开荒套餐内容');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(packRow.locator('.price-item-price')).toContainText('¥260.00');

  // expand the bundle: linked child shows all linked names and summed auto price
  await packRow.getByRole('button', { name: '展开子项 开荒套餐A' }).click();
  const children = packCard.locator('.price-children');
  const childRow = children.locator('.child-row', { hasText: '开荒套餐内容' });
  await expect(childRow.locator('.price-item-price')).toContainText('¥260.00');
  await expect(childRow).toContainText('关联：普托、四号谷地');

  // editing preserves both checked targets; unchecking one changes the price and badge
  await childRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  const editOptions = modal.getByTestId('item-link-options');
  await expect(editOptions.locator('.item-link-option.checked')).toHaveCount(2);
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥260.00');
  await editOptions.locator('.item-link-option', { hasText: '地图收集 · 四号谷地' }).locator('input[type=checkbox]').uncheck();
  await expect(editOptions.locator('.item-link-option.checked')).toHaveCount(1);
  await expect(modal.getByTestId('item-link-hint')).toContainText('已关联 1 个项目');
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥100.00');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(childRow).toContainText('关联：普托');
  await expect(childRow).not.toContainText('四号谷地');
  await expect(childRow.locator('.price-item-price')).toContainText('¥100.00');
  await expect(packRow.locator('.price-item-price')).toContainText('¥100.00');

  // edit again to re-select the second target
  await childRow.getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await modal
    .getByTestId('item-link-options')
    .locator('.item-link-option', { hasText: '地图收集 · 四号谷地' })
    .locator('input[type=checkbox]')
    .check();
  await expect(modal.getByTestId('item-link-hint')).toContainText('已关联 2 个项目');
  await expect(modal.getByTestId('item-link-hint')).toContainText('¥260.00');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(childRow).toContainText('关联：普托、四号谷地');
  await expect(packRow.locator('.price-item-price')).toContainText('¥260.00');

  // changing a target price propagates to the multi-linked child and the bundle total
  await hostCard.locator('.price-item-row', { hasText: '普托' }).getByRole('button', { name: '编辑项目' }).click();
  modal = page.locator('.modal-card');
  await modal.locator('#item-price').fill('120');
  await modal.getByRole('button', { name: '保存' }).click();
  await expect(modal).toBeHidden();
  await expect(childRow.locator('.price-item-price')).toContainText('¥280.00');
  await expect(childRow).toContainText('关联：普托、四号谷地');
  await expect(packRow.locator('.price-item-price')).toContainText('¥280.00');

  // item picker and order form calculate with the summed linked prices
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
  const pickerChild = picker.locator('.picker-child', { hasText: '开荒套餐内容' });
  await expect(pickerChild.locator('.picker-item-price')).toContainText('¥280.00');
  await expect(pickerChild).toContainText('关联：普托、四号谷地');
  await packPicker.locator('input[type=checkbox]').check();
  await expect(foot).toContainText('已选 1 项 · 合计 ¥280.00');
  await expect(packPicker.locator('.picker-item-price')).toContainText('已选 ¥280.00');
  await picker.getByRole('button', { name: '添加所选项目' }).click();
  await expect(picker).toBeHidden();

  await expect(page.locator('.order-item-row')).toHaveCount(1);
  const orderRow = page.locator('.order-item-row', { hasText: '开荒套餐内容' });
  await expect(orderRow).toContainText('参考价 ¥280.00');
  await expect(page.getByTestId('summary-items-total')).toHaveText('¥280.00');
  await expect(page.getByTestId('summary-total')).toHaveText('¥280.00');

  await page.locator('.order-form').getByRole('button', { name: '保存为待完成' }).first().click();
  await expect(page.locator('.topbar-title')).toHaveText('订单详情');
  await expect(page.locator('.detail-side .summary-total')).toContainText('¥280.00');
  await expect(page.locator('.detail-table')).toContainText('开荒套餐内容');
});
